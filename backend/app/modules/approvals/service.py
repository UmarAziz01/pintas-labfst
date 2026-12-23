"""Business logic for the generic approval engine.

Modul ini berdiri sendiri di samping modul ``service_requests`` (yang punya
persetujuan satu langkah datar). Di sini alur persetujuan bisa berjenjang:
beberapa tahap, approver ditentukan secara dinamis, tahap bisa bersyarat,
sistem bisa memilih memang kuorum, dan keputusan punya tanda tangan
``signature_hash``.

Snapshot alur dibekukan saat request dibuat supaya perubahan aturan di
tengah jalan tidak merusak transaksi yang sedang berjalan.
"""

import logging
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.common.exceptions import BadRequestError, NotFoundError, PermissionDenied
from app.core.config import settings
from app.modules.approvals.engine import (
    AdvanceOutcome,
    StepPlan,
    TaskPlan,
    TokenState,
    build_flow_snapshot,
    compute_signature_hash,
    evaluate_condition,
    plan_advance,
    select_approvers,
    snapshot_step_plans,
    task_visible_to,
    validate_action_token,
)
from app.modules.approvals.models import (
    ACTION_APPROVE,
    ACTION_REJECT,
    ACTION_TOKEN_TTL_HOURS,
    APPROVER_TYPE_FIXED_UNIT,
    APPROVER_TYPE_REQUEST_VERIFIER,
    APPROVER_TYPE_REQUESTER_UNIT,
    APPROVER_TYPE_SPECIFIC_USER,
    APPROVER_TYPE_SUBJECT_UNIT,
    APPROVER_TYPES,
    DECISION_APPROVE,
    DECISION_REJECT,
    DECISION_RETURN,
    REQUEST_STATUS_APPROVED,
    REQUEST_STATUS_PENDING,
    REQUEST_STATUS_REJECTED,
    REQUEST_STATUS_RETURNED,
    TASK_STATUS_APPROVED,
    TASK_STATUS_CANCELLED,
    TASK_STATUS_PENDING,
    TASK_STATUS_REJECTED,
    TASK_STATUS_RETURNED,
    TASK_STATUS_SKIPPED,
    ApprovalActionToken,
    ApprovalFlow,
    ApprovalFlowStep,
    ApprovalRequest,
    ApprovalRequestTimeline,
    ApprovalTask,
    serialize_flow,
    serialize_request,
    serialize_step,
    serialize_task,
    serialize_timeline,
)
from app.modules.approvals.repository import ApprovalRepository
from app.modules.users.service import MemberService

logger = logging.getLogger(__name__)

#: Kode event timeline.
EVENT_REQUEST_CREATED = "request_created"
EVENT_STEP_SKIPPED = "step_skipped"
EVENT_STEP_ADVANCED = "step_advanced"
EVENT_TASK_APPROVED = "task_approved"
EVENT_TASK_REJECTED = "task_rejected"
EVENT_TASK_RETURNED = "task_returned"
EVENT_REQUEST_APPROVED = "request_approved"
EVENT_REQUEST_REJECTED = "request_rejected"
EVENT_REQUEST_RETURNED = "request_returned"
EVENT_SLA_OVERDUE = "sla_overdue"

#: Kunci konteks yang isinya id; di layar diganti menjadi nama.
_CONTEXT_ID_KEYS = frozenset(
    {
        "subject_unit_id",
        "requester_unit_id",
        "verifier_user_id",
        "service_request_id",
    }
)


class ApprovalService:
    """ Orkestrasi mesin persetujuan."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = ApprovalRepository(db)
        # ``now()`` Postgres bernilai sama untuk seluruh baris dalam satu
        # transaksi, jadi urutan timeline tidak boleh bergantung pada
        # ``created_at`` server-side. Kita menyimpan stempel waktu klien yang
        # dijamin naik monotonis per instance service.
        self._last_stamp: datetime | None = None

    # ----------------------------------------------------------------- util

    @staticmethod
    def _now() -> datetime:
        return datetime.now(UTC)

    def _next_stamp(self) -> datetime:
        """Stempel waktu klien yang selalu naik (timeline & due_at)."""
        now = datetime.now(UTC)
        if self._last_stamp is not None and now <= self._last_stamp:
            now = self._last_stamp + timedelta(microseconds=1)
        self._last_stamp = now
        return now

    @staticmethod
    def _as_uuid(value: Any) -> uuid.UUID | None:
        """Ubah nilai menjadi UUID; nilai tidak valid diabaikan."""
        try:
            return uuid.UUID(str(value))
        except (TypeError, ValueError):
            return None

    async def _display_context(
        self, tenant_id: uuid.UUID, context: dict[str, Any] | None
    ) -> dict[str, Any]:
        """Konteks pengajuan yang siap ditampilkan.

        Konteks disimpan sebagai data mentah supaya mesin alur tetap bisa
        memakainya. Untuk layar, id diganti menjadi nama: unit organisasi,
        nama pengguna, dan nomor tiket.
        """
        raw = context or {}
        display: dict[str, Any] = {
            key: value for key, value in raw.items() if key not in _CONTEXT_ID_KEYS
        }

        unit_ids = [
            unit_id
            for key in ("subject_unit_id", "requester_unit_id")
            if (unit_id := self._as_uuid(raw.get(key))) is not None
        ]
        unit_names = await self.repo.org_unit_names(tenant_id, unit_ids)
        for key, name_key in (
            ("subject_unit_id", "subject_unit_name"),
            ("requester_unit_id", "requester_unit_name"),
        ):
            unit_id = self._as_uuid(raw.get(key))
            if unit_id is None:
                continue
            name = unit_names.get(unit_id)
            if name:
                display[name_key] = name

        verifier_id = self._as_uuid(raw.get("verifier_user_id"))
        if verifier_id is not None:
            contacts = await self.repo.user_contacts(tenant_id, [verifier_id])
            name = contacts.get(verifier_id, ("", ""))[1]
            if name:
                display["verifier_name"] = name

        return display

    def _timeline(
        self,
        request: ApprovalRequest,
        *,
        event_code: str,
        title: str,
        description: str | None = None,
        from_status: str | None = None,
        to_status: str | None = None,
        actor_user_id: uuid.UUID | None = None,
        actor_name: str | None = None,
    ) -> ApprovalRequestTimeline:
        row = ApprovalRequestTimeline(
            tenant_id=request.tenant_id,
            approval_request_id=request.id,
            event_code=event_code,
            title=title,
            description=description,
            from_status=from_status,
            to_status=to_status,
            actor_user_id=actor_user_id,
            actor_name=actor_name,
            # Diisi di sisi klien: ``now()`` Postgres bernilai sama untuk semua
            # baris dalam satu transaksi, sehingga urutan timeline jadi acak.
            created_at=self._next_stamp(),
        )
        self.db.add(row)
        return row

    @staticmethod
    def _step_dicts(snapshot: dict[str, Any] | None) -> list[dict[str, Any]]:
        return list((snapshot or {}).get("steps", []))

    @staticmethod
    def _task_plans(tasks: list[ApprovalTask]) -> list[TaskPlan]:
        return [
            TaskPlan(
                step_order=task.step_order,
                status=task.status,
                assignee_user_id=task.assignee_user_id,
            )
            for task in tasks
        ]

    def _due_at_for(
        self, step_order: int | None, snapshot: dict[str, Any] | None
    ) -> datetime | None:
        """Tenggat waktu tahap aktif = now + sla_hours tahap tersebut."""
        if step_order is None:
            return None
        for step in self._step_dicts(snapshot):
            if int(step.get("step_order") or 0) != step_order:
                continue
            sla = step.get("sla_hours")
            if not sla:
                return None
            return self._now() + timedelta(hours=int(sla))
        return None

    # ---------------------------------------------------------------- flows

    async def list_flows(
        self,
        tenant_id: uuid.UUID,
        *,
        entity_type: str | None = None,
        include_inactive: bool = False,
    ) -> list[dict[str, Any]]:
        rows = await self.repo.list_flows(
            tenant_id, entity_type=entity_type, include_inactive=include_inactive
        )
        if not rows:
            return []
        steps = await self.repo.list_steps_for_flows(tenant_id, [row.id for row in rows])
        grouped: dict[uuid.UUID, list[dict[str, Any]]] = {}
        for step in steps:
            grouped.setdefault(step.flow_id, []).append(serialize_step(step))
        return [serialize_flow(row, steps=grouped.get(row.id, [])) for row in rows]

    async def get_flow(self, tenant_id: uuid.UUID, flow_id: uuid.UUID) -> dict[str, Any]:
        flow = await self.repo.get_flow(tenant_id, flow_id)
        if flow is None:
            raise NotFoundError("Alur persetujuan tidak ditemukan.")
        steps = await self.repo.list_steps(tenant_id, flow.id)
        return serialize_flow(flow, steps=[serialize_step(step) for step in steps])

    async def create_flow(
        self, tenant_id: uuid.UUID, payload: dict[str, Any], current_user: CurrentUser
    ) -> dict[str, Any]:
        name = str(payload.get("name") or "").strip()
        if not name:
            raise BadRequestError("Nama alur wajib diisi.")
        if await self.repo.get_flow_by_name(tenant_id, name) is not None:
            raise BadRequestError("Alur dengan nama tersebut sudah ada.")

        flow = ApprovalFlow(
            tenant_id=tenant_id,
            name=name,
            description=payload.get("description"),
            entity_type=str(payload.get("entity_type") or "").strip(),
            is_active=bool(payload.get("is_active", True)),
            created_by=self._actor_uuid(current_user),
        )
        self.db.add(flow)
        await self.db.flush()

        for index, step_payload in enumerate(payload.get("steps") or [], start=1):
            await self._validate_specific_user(tenant_id, step_payload)
            self.db.add(
                self._build_step(tenant_id, flow.id, step_payload, index)
            )
        await self.db.flush()
        return await self.get_flow(tenant_id, flow.id)

    async def ensure_flow(
        self, tenant_id: uuid.UUID, payload: dict[str, Any], *, sync_steps: bool = False
    ) -> dict[str, Any]:
        """Pastikan sebuah alur ada — dibuat bila belum, dilengkapi bila kosong.

        Dipakai untuk alur bawaan sistem: namanya menjadi kunci, sehingga
        pemanggilan berulang tidak membuat alur ganda.

        ``sync_steps`` menyelaraskan tahap alur yang sudah ada dengan
        definisi terbaru. Hanya dipakai untuk alur bawaan, dan dilewati
        bila tahap alur itu sudah diubah admin atau masih ada pengajuan
        yang berjalan di alur itu — permintaan yang berjalan memakai
        ``flow_snapshot`` bekuannya sendiri sehingga perubahan tahap tidak
        menggeser pending approval yang sedang berjalan.
        """
        name = str(payload.get("name") or "").strip()
        if not name:
            raise BadRequestError("Nama alur wajib diisi.")
        flow = await self.repo.get_flow_by_name(tenant_id, name)
        if flow is None:
            # Alur yang pernah dihapus admin dihidupkan kembali — nama alur
            # unik per tenant, jadi membuat baris baru akan bentrok.
            archived = await self.repo.get_flow_by_name(
                tenant_id, name, include_deleted=True
            )
            if archived is not None:
                archived.deleted_at = None
                archived.is_active = True
                flow = archived
                await self.db.flush()
            else:
                return await self.create_flow(tenant_id, payload, None)
        steps = await self.repo.list_steps(tenant_id, flow.id)
        if not steps:
            for index, step_payload in enumerate(payload.get("steps") or [], start=1):
                await self._validate_specific_user(tenant_id, step_payload)
                self.db.add(self._build_step(tenant_id, flow.id, step_payload, index))
            await self.db.flush()
        elif (
            sync_steps
            and self._steps_are_untouched(steps, payload.get("steps") or [])
            and await self._can_sync_steps(tenant_id, flow.id)
        ):
            await self._replace_steps(tenant_id, flow.id, payload.get("steps") or [])
        return await self.get_flow(tenant_id, flow.id)

    @staticmethod
    def _steps_are_untouched(
        steps: list[ApprovalFlowStep], step_payloads: list[dict[str, Any]]
    ) -> bool:
        """Apakah tahap alur yang tersimpan masih sama persis dengan bawaan.

        Admin yang mengubah alur lewat "Konfigurasi Alur Persetujuan"
        tidak boleh ditimpa lagi oleh definisi bawaan sistem — isinya sudah
        customized, bukan lagi bawaan yang bisa diselaraskan.
        """
        if len(steps) != len(step_payloads):
            return False
        for index, (step, payload) in enumerate(
            zip(steps, step_payloads, strict=False), start=1
        ):
            if int(step.step_order) != index:
                return False
            if (step.name or "") != str(payload.get("name") or ""):
                return False
            if (step.approver_type or "") != str(payload.get("approver_type") or ""):
                return False
            if (step.approver_role_code or "") != str(
                payload.get("approver_role_code") or ""
            ):
                return False
            if (step.approver_ref or "") != str(payload.get("approver_ref") or ""):
                return False
        return True

    async def _can_sync_steps(self, tenant_id: uuid.UUID, flow_id: uuid.UUID) -> bool:
        """Bolehkah tahap-tahap alur bawaan diselaraskan dengan definisi terbaru.

        Selama masih ada pengajuan yang berjalan di alur tersebut, tahap
        lamanya tidak boleh dihapus supaya persetujuan yang sedang berjalan
        tetap punya tugas yang bisa diselesaikan.
        """
        requests, _ = await self.repo.list_requests(
            tenant_id, flow_id=flow_id, status=REQUEST_STATUS_PENDING, limit=1
        )
        return not requests

    async def _replace_steps(
        self, tenant_id: uuid.UUID, flow_id: uuid.UUID, step_payloads: list[dict[str, Any]]
    ) -> None:
        """Ganti seluruh tahap sebuah alur dengan definisi yang baru."""
        await self.db.execute(
            delete(ApprovalFlowStep).where(ApprovalFlowStep.flow_id == flow_id)
        )
        for index, step_payload in enumerate(step_payloads, start=1):
            await self._validate_specific_user(tenant_id, step_payload)
            self.db.add(self._build_step(tenant_id, flow_id, step_payload, index))
        await self.db.flush()

    async def _validate_specific_user(
        self, tenant_id: uuid.UUID, step_payload: dict[str, Any]
    ) -> None:
        """Pastikan approver ``specific_user`` benar-benar pengguna yang ada."""
        if step_payload.get("approver_type") != APPROVER_TYPE_SPECIFIC_USER:
            return
        ref = step_payload.get("approver_ref")
        if not ref:
            raise BadRequestError("approver_ref wajib diisi untuk approver_type=specific_user.")
        try:
            user_id = uuid.UUID(str(ref))
        except ValueError as exc:
            raise BadRequestError("approver_ref bukan UUID yang valid.") from exc
        if not await self.repo.user_exists(user_id):
            raise BadRequestError("Pengguna approver tidak ditemukan.")
        if not await self.repo.tenant_member_exists(tenant_id, user_id):
            raise BadRequestError("Pengguna approver bukan anggota tenant ini.")

    def _build_step(
        self,
        tenant_id: uuid.UUID,
        flow_id: uuid.UUID,
        step_payload: dict[str, Any],
        step_order: int,
    ) -> ApprovalFlowStep:
        approver_type = str(step_payload.get("approver_type") or "")
        if approver_type not in APPROVER_TYPES:
            raise BadRequestError(f"Jenis approver '{approver_type}' tidak dikenal.")
        role_code = step_payload.get("approver_role_code")
        if (
            approver_type
            not in (APPROVER_TYPE_SPECIFIC_USER, APPROVER_TYPE_REQUEST_VERIFIER)
            and not role_code
        ):
            raise BadRequestError("Kode peran approver wajib diisi untuk jenis approver ini.")
        if approver_type == APPROVER_TYPE_SPECIFIC_USER and not step_payload.get("approver_ref"):
            raise BadRequestError("approver_ref wajib diisi untuk approver_type=specific_user.")
        return ApprovalFlowStep(
            tenant_id=tenant_id,
            flow_id=flow_id,
            step_order=step_order,
            name=str(step_payload.get("name") or f"Tahap {step_order}"),
            approver_type=approver_type,
            approver_ref=(
                str(step_payload["approver_ref"]) if step_payload.get("approver_ref") else None
            ),
            approver_role_code=role_code,
            min_approvals=int(step_payload.get("min_approvals") or 1),
            condition=step_payload.get("condition"),
            sla_hours=step_payload.get("sla_hours"),
            allow_return=bool(step_payload.get("allow_return", True)),
        )

    async def update_flow(
        self, tenant_id: uuid.UUID, flow_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        flow = await self.repo.get_flow(tenant_id, flow_id)
        if flow is None:
            raise NotFoundError("Alur persetujuan tidak ditemukan.")
        if payload.get("name") is not None:
            flow.name = str(payload["name"]).strip()
        if "description" in payload:
            flow.description = payload["description"]
        if payload.get("entity_type") is not None:
            flow.entity_type = str(payload["entity_type"]).strip()
        if payload.get("is_active") is not None:
            flow.is_active = bool(payload["is_active"])
        if payload.get("steps") is not None:
            await self._replace_steps(tenant_id, flow.id, payload["steps"] or [])
        await self.db.flush()
        return await self.get_flow(tenant_id, flow.id)

    async def _replace_steps(
        self, tenant_id: uuid.UUID, flow_id: uuid.UUID, steps: list[dict[str, Any]]
    ) -> None:
        """Ganti seluruh tahap sebuah alur dengan daftar baru.

        Request yang sedang berjalan memakai ``flow_snapshot`` yang dibekukan
        saat request dibuat, jadi mengganti tahap tidak merusak request
        yang sedang berjalan.
        """
        for existing in await self.repo.list_steps(tenant_id, flow_id):
            await self.db.delete(existing)
        await self.db.flush()
        for index, step_payload in enumerate(steps, start=1):
            await self._validate_specific_user(tenant_id, step_payload)
            self.db.add(self._build_step(tenant_id, flow_id, step_payload, index))
        await self.db.flush()

    async def delete_flow(self, tenant_id: uuid.UUID, flow_id: uuid.UUID) -> None:
        flow = await self.repo.get_flow(tenant_id, flow_id)
        if flow is None:
            raise NotFoundError("Alur persetujuan tidak ditemukan.")
        flow.deleted_at = self._now()
        flow.is_active = False
        await self.db.flush()

    async def add_step(
        self, tenant_id: uuid.UUID, flow_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        flow = await self.repo.get_flow(tenant_id, flow_id)
        if flow is None:
            raise NotFoundError("Alur persetujuan tidak ditemukan.")
        step_order = payload.get("step_order") or await self.repo.next_step_order(
            tenant_id, flow.id
        )
        await self._validate_specific_user(tenant_id, payload)
        self.db.add(self._build_step(tenant_id, flow.id, payload, int(step_order)))
        await self.db.flush()
        return await self.get_flow(tenant_id, flow.id)

    async def update_step(
        self, tenant_id: uuid.UUID, step_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        step = await self.repo.get_step(tenant_id, step_id)
        if step is None:
            raise NotFoundError("Tahap persetujuan tidak ditemukan.")
        if payload.get("name") is not None:
            step.name = str(payload["name"]).strip()
        if payload.get("approver_type") is not None:
            if payload["approver_type"] not in APPROVER_TYPES:
                raise BadRequestError("Jenis approver tidak dikenal.")
            step.approver_type = payload["approver_type"]
        if "approver_ref" in payload:
            step.approver_ref = payload["approver_ref"]
        if "approver_role_code" in payload:
            step.approver_role_code = payload["approver_role_code"]
        if payload.get("min_approvals") is not None:
            step.min_approvals = int(payload["min_approvals"])
        if "condition" in payload:
            step.condition = payload["condition"]
        if "sla_hours" in payload:
            step.sla_hours = payload["sla_hours"]
        if payload.get("allow_return") is not None:
            step.allow_return = bool(payload["allow_return"])
        if step.approver_type == APPROVER_TYPE_SPECIFIC_USER:
            await self._validate_specific_user(
                tenant_id,
                {"approver_type": step.approver_type, "approver_ref": step.approver_ref},
            )
        await self.db.flush()
        return await self.get_flow(tenant_id, step.flow_id)

    async def delete_step(self, tenant_id: uuid.UUID, step_id: uuid.UUID) -> None:
        step = await self.repo.get_step(tenant_id, step_id)
        if step is None:
            raise NotFoundError("Tahap persetujuan tidak ditemukan.")
        await self.db.delete(step)
        await self.db.flush()

    async def reorder_steps(
        self, tenant_id: uuid.UUID, flow_id: uuid.UUID, step_ids: list[uuid.UUID]
    ) -> dict[str, Any]:
        """Urutkan ulang tahap-tahap sebuah alur.

        Request yang sedang berjalan tidak terpengaruh — ia memakai
        ``flow_snapshot`` yang dibekukan saat request dibuat.
        """
        flow = await self.repo.get_flow(tenant_id, flow_id)
        if flow is None:
            raise NotFoundError("Alur persetujuan tidak ditemukan.")
        steps = await self.repo.list_steps(tenant_id, flow.id)
        by_id = {step.id: step for step in steps}
        unknown = [str(sid) for sid in step_ids if sid not in by_id]
        if unknown:
            raise BadRequestError("Tahap tidak dikenal pada alur ini.")
        ordered = [by_id[sid] for sid in step_ids]
        remaining = [step for step in steps if step.id not in set(step_ids)]
        for index, step in enumerate([*ordered, *remaining], start=1):
            step.step_order = index
        await self.db.flush()
        return await self.get_flow(tenant_id, flow.id)

    # ------------------------------------------------------------- requests

    async def start_request(
        self, tenant_id: uuid.UUID, payload: dict[str, Any], current_user: CurrentUser
    ) -> dict[str, Any]:
        flow_id = payload.get("flow_id")
        flow = await self.repo.get_flow(tenant_id, flow_id)
        if flow is None:
            raise NotFoundError("Alur persetujuan tidak ditemukan.")
        if not flow.is_active:
            raise BadRequestError("Alur persetujuan sedang tidak aktif.")

        steps = await self.repo.list_steps(tenant_id, flow.id)
        if not steps:
            raise BadRequestError("Alur persetujuan belum memiliki tahap.")

        snapshot = build_flow_snapshot(
            {
                "id": str(flow.id),
                "name": flow.name,
                "description": flow.description,
                "entity_type": flow.entity_type,
            },
            [
                {
                    "step_order": step.step_order,
                    "name": step.name,
                    "approver_type": step.approver_type,
                    "approver_ref": step.approver_ref,
                    "approver_role_code": step.approver_role_code,
                    "min_approvals": step.min_approvals,
                    "condition": step.condition,
                    "sla_hours": step.sla_hours,
                    "allow_return": step.allow_return,
                }
                for step in steps
            ],
        )

        context: dict[str, Any] = dict(payload.get("context") or {})
        requester_user_id = payload.get("requester_user_id") or self._actor_uuid(current_user)
        if requester_user_id is not None and not await self.repo.tenant_member_exists(
            tenant_id, requester_user_id
        ):
            raise BadRequestError("Pemohon bukan anggota tenant ini.")
        requester_unit_id = payload.get("requester_unit_id") or context.get("requester_unit_id")
        subject_unit_id = payload.get("subject_unit_id") or context.get("subject_unit_id")
        context.setdefault(
            "requester_unit_id", str(requester_unit_id) if requester_unit_id else None
        )
        context.setdefault("subject_unit_id", str(subject_unit_id) if subject_unit_id else None)

        now = self._now()
        request = ApprovalRequest(
            tenant_id=tenant_id,
            flow_id=flow.id,
            flow_snapshot=snapshot,
            entity_type=str(payload.get("entity_type") or flow.entity_type),
            entity_id=str(payload.get("entity_id") or ""),
            requester_user_id=requester_user_id,
            requester_unit_id=requester_unit_id,
            subject_unit_id=subject_unit_id,
            status=REQUEST_STATUS_PENDING,
            current_step_order=min(step.step_order for step in steps),
            started_at=now,
            context=context,
        )
        self.db.add(request)
        await self.db.flush()

        self._timeline(
            request,
            event_code=EVENT_REQUEST_CREATED,
            title="Persetujuan dimulai",
            description=f"Alur: {flow.name}",
            to_status=REQUEST_STATUS_PENDING,
            actor_user_id=self._actor_uuid(current_user),
            actor_name=current_user.email if current_user else "Sistem",
        )

        tasks: list[ApprovalTask] = []
        for step in steps:
            tasks.extend(await self._create_tasks(request, step, context))
        await self.db.flush()

        self._replan(request, snapshot, tasks, request.current_step_order or 1, context)
        await self.db.flush()

        # Approver tahap pertama langsung diberi tahu lewat email dan
        # notifikasi in-app. Kegagalan notifikasi tidak membatalkan pengajuan.
        await self._notify_step(tenant_id, request, request.current_step_order)
        return await self.get_request(tenant_id, request.id)

    async def _create_tasks(
        self,
        request: ApprovalRequest,
        step: ApprovalFlowStep,
        context: dict[str, Any],
    ) -> list[ApprovalTask]:
        """Buat tugas-tugas approval untuk satu tahap."""
        scope_unit_id, scope_path = await self._scope_for_step(request, step)
        assignee_ids = await self._resolve_assignees(request, step, scope_path)
        if not assignee_ids and step.approver_type == APPROVER_TYPE_SPECIFIC_USER:
            raise BadRequestError(
                f"Pengguna approver untuk tahap '{step.name}' tidak valid."
            )

        condition_ok = True
        if step.condition:
            condition_ok = evaluate_condition(step.condition, context)

        due_at = None
        if step.sla_hours:
            due_at = self._now() + timedelta(hours=int(step.sla_hours))

        created: list[ApprovalTask] = []
        if assignee_ids:
            for user_id in assignee_ids:
                task = ApprovalTask(
                    tenant_id=request.tenant_id,
                    approval_request_id=request.id,
                    step_order=step.step_order,
                    assignee_user_id=user_id,
                    assignee_role_code=step.approver_role_code,
                    assignee_unit_id=scope_unit_id,
                    status=TASK_STATUS_PENDING if condition_ok else TASK_STATUS_SKIPPED,
                    due_at=due_at,
                )
                self.db.add(task)
                created.append(task)
        else:
            # Tidak ada approver konkret: satu tugas peran terbuka agar tetap
            # bisa diambil pemegang peran di unit yang sama.
            task = ApprovalTask(
                tenant_id=request.tenant_id,
                approval_request_id=request.id,
                step_order=step.step_order,
                assignee_user_id=None,
                assignee_role_code=step.approver_role_code,
                assignee_unit_id=scope_unit_id,
                status=TASK_STATUS_PENDING if condition_ok else TASK_STATUS_SKIPPED,
                due_at=due_at,
            )
            self.db.add(task)
            created.append(task)
        return created

    async def _scope_for_step(
        self, request: ApprovalRequest, step: ApprovalFlowStep
    ) -> tuple[uuid.UUID | None, str | None]:
        """Unit yang menjadi cakupan pencarian approver untuk satu tahap."""
        scope_unit_id: uuid.UUID | None = None
        if step.approver_type == APPROVER_TYPE_SUBJECT_UNIT:
            scope_unit_id = request.subject_unit_id or request.requester_unit_id
        elif step.approver_type == APPROVER_TYPE_REQUESTER_UNIT:
            scope_unit_id = request.requester_unit_id
        elif step.approver_type == APPROVER_TYPE_FIXED_UNIT and step.approver_ref:
            try:
                scope_unit_id = uuid.UUID(step.approver_ref)
            except ValueError:
                scope_unit_id = None
        scope_path = await self.repo.org_unit_path(request.tenant_id, scope_unit_id)
        return scope_unit_id, scope_path

    async def _resolve_assignees(
        self,
        request: ApprovalRequest,
        step: ApprovalFlowStep,
        scope_path: str | None,
    ) -> list[uuid.UUID]:
        """Tentukan approver konkret untuk satu tahap."""
        if step.approver_type == APPROVER_TYPE_SPECIFIC_USER:
            if not step.approver_ref:
                return []
            try:
                user_id = uuid.UUID(step.approver_ref)
            except ValueError:
                return []
            if not await self.repo.user_exists(user_id):
                return []
            return [user_id]

        if step.approver_type == APPROVER_TYPE_REQUEST_VERIFIER:
            # Pembimbing/verifikator diambil dari pengajuan itu sendiri.
            raw = (request.context or {}).get("verifier_user_id")
            if not raw:
                return []
            try:
                user_id = uuid.UUID(str(raw))
            except ValueError:
                return []
            if not await self.repo.user_exists(user_id):
                return []
            return [user_id]

        if not step.approver_role_code:
            return []
        candidates = await self.repo.role_candidates(
            request.tenant_id, step.approver_role_code
        )
        return select_approvers(
            candidates=candidates,
            approver_type=step.approver_type,
            role_code=step.approver_role_code,
            scope_path=scope_path,
        )

    def _replan(
        self,
        request: ApprovalRequest,
        snapshot: dict[str, Any],
        tasks: list[ApprovalTask],
        current_step_order: int,
        context: dict[str, Any],
    ) -> AdvanceOutcome:
        """Hitung ulang posisi alur dan terapkan ke request + tugas."""
        plans: list[StepPlan] = snapshot_step_plans(snapshot)
        outcome = plan_advance(plans, self._task_plans(tasks), current_step_order, context)

        by_step: dict[int, list[ApprovalTask]] = {}
        for task in tasks:
            by_step.setdefault(task.step_order, []).append(task)

        for step_order in outcome.skip_steps:
            for task in by_step.get(step_order, []):
                if task.status == TASK_STATUS_PENDING:
                    task.status = TASK_STATUS_SKIPPED
            self._timeline(
                request,
                event_code=EVENT_STEP_SKIPPED,
                title=f"Tahap {step_order} dilewati",
                description="Kondisi tahap tidak terpenuhi.",
                actor_name="system",
            )
        for step_order in outcome.cancel_steps:
            for task in by_step.get(step_order, []):
                if task.status == TASK_STATUS_PENDING:
                    task.status = TASK_STATUS_CANCELLED

        previous_status = request.status
        request.status = outcome.status
        request.current_step_order = outcome.active_step_order
        request.due_at = self._due_at_for(outcome.active_step_order, snapshot)
        if outcome.status != REQUEST_STATUS_PENDING and request.completed_at is None:
            request.completed_at = self._now()
        if outcome.status != REQUEST_STATUS_PENDING:
            self._timeline(
                request,
                event_code={
                    REQUEST_STATUS_APPROVED: EVENT_REQUEST_APPROVED,
                    REQUEST_STATUS_REJECTED: EVENT_REQUEST_REJECTED,
                    REQUEST_STATUS_RETURNED: EVENT_REQUEST_RETURNED,
                }.get(outcome.status, EVENT_STEP_ADVANCED),
                title={
                    REQUEST_STATUS_APPROVED: "Persetujuan selesai",
                    REQUEST_STATUS_REJECTED: "Persetujuan ditolak",
                    REQUEST_STATUS_RETURNED: "Dikembalikan untuk revisi",
                }.get(outcome.status, "Status persetujuan berubah"),
                from_status=previous_status,
                to_status=outcome.status,
                actor_name="system",
            )
        return outcome

    async def list_requests(
        self,
        tenant_id: uuid.UUID,
        *,
        status: str | None = None,
        entity_type: str | None = None,
        entity_id: str | None = None,
        requester_user_id: uuid.UUID | None = None,
        flow_id: uuid.UUID | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_requests(
            tenant_id,
            status=status,
            entity_type=entity_type,
            entity_id=entity_id,
            requester_user_id=requester_user_id,
            flow_id=flow_id,
            limit=per_page,
            offset=(page - 1) * per_page,
        )
        return [await self._request_brief(row) for row in rows], total

    async def _request_brief(self, request: ApprovalRequest) -> dict[str, Any]:
        tasks = await self.repo.list_tasks(request.tenant_id, request.id)
        return serialize_request(
            request,
            steps=self._step_dicts(request.flow_snapshot),
            tasks=[serialize_task(task) for task in tasks],
        )

    async def get_request(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> dict[str, Any]:
        request = await self.repo.get_request(tenant_id, request_id)
        if request is None:
            raise NotFoundError("Permintaan persetujuan tidak ditemukan.")
        tasks = await self.repo.list_tasks(tenant_id, request.id)
        timeline = await self.repo.list_timeline(tenant_id, request.id)
        flow_name = None
        if request.flow_id:
            flow = await self.repo.get_flow(tenant_id, request.flow_id)
            flow_name = flow.name if flow else None
        return serialize_request(
            request,
            steps=self._step_dicts(request.flow_snapshot),
            tasks=[serialize_task(task) for task in tasks],
            timeline=[serialize_timeline(row) for row in timeline],
            flow_name=flow_name,
        )

    # ------------------------------------------------------------- decisions

    async def decide_task(
        self,
        tenant_id: uuid.UUID,
        task_id: uuid.UUID,
        *,
        decision: str,
        note: str | None = None,
        actor_user_id: uuid.UUID,
        actor_name: str | None = None,
    ) -> dict[str, Any]:
        """Catat keputusan approver atas satu tugas lalu majukan alur."""
        if decision not in (DECISION_APPROVE, DECISION_REJECT, DECISION_RETURN):
            raise BadRequestError("Keputusan tidak dikenal.")

        task = await self.repo.get_task(tenant_id, task_id)
        if task is None:
            raise NotFoundError("Tugas persetujuan tidak ditemukan.")
        request = await self.repo.get_request(tenant_id, task.approval_request_id)
        if request is None:
            raise NotFoundError("Permintaan persetujuan tidak ditemukan.")
        if request.status != REQUEST_STATUS_PENDING:
            raise BadRequestError("Permintaan persetujuan ini sudah selesai.")
        if task.status != TASK_STATUS_PENDING:
            raise BadRequestError("Tugas ini sudah pernah diputuskan.")

        await self._assert_may_decide(tenant_id, task, actor_user_id)

        if decision == DECISION_APPROVE:
            await self._assert_has_signature(tenant_id, actor_user_id)

        step = self._step_for(request, task.step_order)
        if decision == DECISION_RETURN and step and not step.get("allow_return", True):
            raise BadRequestError("Tahap ini tidak mengizinkan pengembalian untuk revisi.")

        now = self._now()
        task.status = {
            DECISION_APPROVE: TASK_STATUS_APPROVED,
            DECISION_REJECT: TASK_STATUS_REJECTED,
            DECISION_RETURN: TASK_STATUS_RETURNED,
        }[decision]
        task.decision_note = note
        task.decided_at = now
        task.decided_by = actor_user_id
        task.signature_hash = compute_signature_hash(
            request_id=request.id,
            step_order=task.step_order,
            actor_user_id=actor_user_id,
            decision=decision,
            decided_at=now,
        )

        self._timeline(
            request,
            event_code={
                DECISION_APPROVE: EVENT_TASK_APPROVED,
                DECISION_REJECT: EVENT_TASK_REJECTED,
                DECISION_RETURN: EVENT_TASK_RETURNED,
            }[decision],
            title=f"Keputusan tahap {task.step_order}",
            description=note,
            actor_user_id=actor_user_id,
            actor_name=actor_name,
        )

        await self.db.flush()
        tasks = await self.repo.list_tasks(tenant_id, request.id)
        previous_step = request.current_step_order
        outcome = self._replan(
            request,
            request.flow_snapshot or {},
            tasks,
            request.current_step_order or task.step_order,
            request.context or {},
        )
        await self.db.flush()
        await self._sync_entity(tenant_id, request)
        await self._notify_requester(tenant_id, request, decision=decision, note=note)
        if outcome.active_step_order and outcome.active_step_order != previous_step:
            # Tahap berikutnya aktif — approvernya belum tahu, jadi kirimi email
            # dan notifikasi in-app.
            await self._notify_step(tenant_id, request, outcome.active_step_order)
        return await self.get_request(tenant_id, request.id)

    async def _notify_step(
        self, tenant_id: uuid.UUID, request: ApprovalRequest, step_order: int | None
    ) -> None:
        """Beri tahu approver satu tahap lewat email dan notifikasi in-app.

        Kegagalan notifikasi dicatat, tidak pernah membatalkan transaksi
        bisnis — pengajuan tetap jalan walau email gagal terkirim.
        """
        from app.modules.notifications.service import NotificationService

        try:
            tasks = await self.repo.list_tasks(tenant_id, request.id)
        except Exception:  # noqa: BLE001
            logger.warning("Gagal membaca tugas untuk notifikasi %s", request.id)
            return

        pending = [task for task in tasks if task.status == TASK_STATUS_PENDING]
        if step_order is not None:
            pending = [task for task in pending if task.step_order == step_order]
        assignees = [task.assignee_user_id for task in pending if task.assignee_user_id]
        if not assignees:
            return

        contacts = await self.repo.user_contacts(tenant_id, list(set(assignees)))
        notifier = NotificationService(self.db)
        subject = self._email_payload(request)

        for task in pending:
            assignee = task.assignee_user_id
            if assignee is None:
                continue
            step = self._step_for(request, task.step_order)
            step_name = str((step or {}).get("name") or f"Tahap {task.step_order}")
            title = subject.get("title") or "Pengajuan"
            try:
                await notifier.notify_in_app(
                    tenant_id,
                    user_id=assignee,
                    title="Ada persetujuan yang menunggu Anda",
                    body=(
                        f"“{title}” menunggu persetujuan Anda pada tahap "
                        f"“{step_name}”."
                    ),
                    category="approval",
                    link="/approvals",
                )
            except Exception:  # noqa: BLE001 - notifikasi tak boleh menggagalkan alur
                logger.warning(
                    "Gagal membuat notifikasi in-app untuk %s (%s)", assignee, request.id
                )

        # Email persetujuan (tautan setuju/tolak atau undangan tanda tangan)
        # dikirim ke alamat email yang terdaftar pada approver.
        try:
            await self.send_approver_emails(tenant_id, request.id, step_order=step_order)
        except Exception:  # noqa: BLE001 - notifikasi tak boleh menggagalkan alur
            logger.warning("Gagal mengirim email persetujuan untuk %s", request.id)

    async def _notify_requester(
        self,
        tenant_id: uuid.UUID,
        request: ApprovalRequest,
        *,
        decision: str,
        note: str | None,
    ) -> None:
        """Beri tahu pemohon tentang keputusan approver lewat email dan in-app."""
        from app.modules.notifications.mailer import public_base_url
        from app.modules.notifications.service import NotificationService

        requester = request.requester_user_id
        if requester is None:
            return

        contacts = await self.repo.user_contacts(tenant_id, [requester])
        contact = contacts.get(requester)
        if not contact:
            return

        label = {
            DECISION_APPROVE: "Disetujui",
            DECISION_REJECT: "Ditolak",
            DECISION_RETURN: "Dikembalikan untuk revisi",
        }.get(decision, decision)
        subject = self._email_payload(request)
        payload = {
            "ticket_code": subject.get("ticket_code") or request.entity_id,
            "applicant_name": subject.get("applicant_name"),
            "status_label": label,
            "note": note,
            "title": subject.get("title"),
        }

        notifier = NotificationService(self.db)
        try:
            await notifier.notify_in_app(
                tenant_id,
                user_id=requester,
                title=f"Persetujuan {label.lower()}",
                body=(
                    f"“{subject.get('title') or 'Pengajuan'}” {label.lower()}"
                    + (f" — {note}" if note else "")
                ),
                category="approval",
                link="/approvals",
            )
        except Exception:  # noqa: BLE001 - notifikasi tak boleh menggagalkan alur
            logger.warning("Gagal membuat notifikasi in-app untuk pemohon %s", requester)

        try:
            base = await public_base_url(tenant_id)
            track_url = f"{base.rstrip('/')}/approvals"
            sent = await notifier.send_status_update(
                tenant_id,
                recipient=contact[0],
                request_data=payload,
                track_url=track_url,
            )
            if not sent:
                logger.warning("Email status persetujuan gagal terkirim ke %s", contact[0])
        except Exception:  # noqa: BLE001 - notifikasi tak boleh menggagalkan alur
            logger.warning("Gagal mengirim email status persetujuan ke %s", contact[0])

    async def _sync_entity(
        self, tenant_id: uuid.UUID, request: ApprovalRequest
    ) -> None:
        """Terjemahkan hasil alur ke modul pemilik entitas.

        Untuk pengajuan layanan, tiket ikut berubah status: disetujui berarti
        nomor surat terbit dan pemohon menerima email keberhasilan, ditolak
        berarti tiket ditutup beserta alasannya.
        """
        if request.entity_type != "service_request":
            return
        if request.status not in (REQUEST_STATUS_APPROVED, REQUEST_STATUS_REJECTED):
            return
        try:
            entity_id = uuid.UUID(str(request.entity_id))
        except (ValueError, TypeError):
            return

        from app.modules.service_requests.service import ServiceRequestService

        note = None
        if request.status == REQUEST_STATUS_REJECTED:
            note = "Ditolak pada alur persetujuan."
        try:
            await ServiceRequestService(self.db).sync_from_approval(
                tenant_id,
                entity_id,
                request.status,
                note,
            )
        except Exception:  # noqa: BLE001 - kegagalan sinkron tidak membatalkan alur
            logger.warning(
                "Gagal menyinkronkan tiket %s dari alur persetujuan %s",
                request.entity_id,
                request.id,
            )

    def _step_for(
        self, request: ApprovalRequest, step_order: int
    ) -> dict[str, Any] | None:
        for step in self._step_dicts(request.flow_snapshot):
            if int(step.get("step_order") or 0) == step_order:
                return step
        return None

    async def _assert_has_signature(
        self, tenant_id: uuid.UUID, actor_user_id: uuid.UUID
    ) -> None:
        """Pastikan approver sudah mengisi tanda tangan digital.

        Surat yang terbit memakai tanda tangan para approver, jadi persetujuan
        tanpa tanda tangan akan menghasilkan surat dengan slot kosong.
        """
        from app.modules.signatures.service import SignaturesService

        signatures = SignaturesService(self.db)
        if not await signatures.has_active_signature(tenant_id, actor_user_id):
            raise BadRequestError(
                "Tanda tangan digital belum diisi. Isi tanda tangan terlebih "
                "dahulu sebelum menyetujui pengajuan ini."
            )

    async def _assert_may_decide(
        self, tenant_id: uuid.UUID, task: ApprovalTask, actor_user_id: uuid.UUID
    ) -> None:
        """Pastikan pemanggil memang berhak memutuskan tugas ini."""
        if task.assignee_user_id is not None:
            if task.assignee_user_id != actor_user_id:
                raise PermissionDenied("Tugas ini bukan untuk Anda.")
            return
        scopes = await self.repo.user_scopes(tenant_id, actor_user_id)
        unit_path = await self.repo.org_unit_path(tenant_id, task.assignee_unit_id)
        allowed = task_visible_to(
            assignee_user_id=task.assignee_user_id,
            assignee_role_code=task.assignee_role_code,
            assignee_unit_path=unit_path,
            user_id=actor_user_id,
            user_scopes=scopes,
        )
        if not allowed:
            raise PermissionDenied("Anda tidak memegang peran approver pada unit ini.")

    # ------------------------------------------------------------- metadata

    async def list_approver_candidates(self, tenant_id: uuid.UUID) -> list[dict[str, Any]]:
        """Orang yang bisa dipilih sebagai approver di tenant ini."""
        return await self.repo.approver_candidates(tenant_id)

    async def list_approver_roles(self, tenant_id: uuid.UUID) -> list[dict[str, Any]]:
        """Peran yang bisa dipilih sebagai kode peran approver di tenant ini."""
        return await self.repo.approver_roles(tenant_id)

    # ---------------------------------------------------------------- inbox

    async def list_inbox(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        """Tugas yang menunggu keputusan pengguna ini."""
        scopes = await self.repo.user_scopes(tenant_id, user_id)
        rows = await self.repo.list_pending_tasks(tenant_id)

        visible: list[tuple[ApprovalTask, ApprovalRequest]] = []
        unit_paths: dict[uuid.UUID, str | None] = {}
        for task, request in rows:
            unit_id = task.assignee_unit_id
            if unit_id is not None and unit_id not in unit_paths:
                unit_paths[unit_id] = await self.repo.org_unit_path(tenant_id, unit_id)
            allowed = task_visible_to(
                assignee_user_id=task.assignee_user_id,
                assignee_role_code=task.assignee_role_code,
                assignee_unit_path=unit_paths.get(unit_id) if unit_id else None,
                user_id=user_id,
                user_scopes=scopes,
            )
            if allowed:
                visible.append((task, request))

        requester_ids = [req.requester_user_id for _, req in visible if req.requester_user_id]
        contacts = await self.repo.user_contacts(tenant_id, list(set(requester_ids)))

        items: list[dict[str, Any]] = []
        for task, request in visible:
            requester_name = None
            if request.requester_user_id:
                contact = contacts.get(request.requester_user_id)
                requester_name = contact[1] if contact else None
            items.append(
                {
                    "task": serialize_task(task),
                    "request": {
                        "id": str(request.id),
                        "entity_type": request.entity_type,
                        "entity_id": request.entity_id,
                        "status": request.status,
                        "current_step_order": request.current_step_order,
                        "due_at": request.due_at.isoformat() if request.due_at else None,
                        "requester_user_id": (
                            str(request.requester_user_id) if request.requester_user_id else None
                        ),
                        "requester_name": requester_name,
                        "context": request.context or {},
                    },
                }
            )
        return items

    # ------------------------------------------------------------------ SLA

    async def check_sla(self, tenant_id: uuid.UUID) -> dict[str, Any]:
        """Tandai request yang melewati tenggat SLA dan kembalikan jumlahnya."""
        overdue = await self.repo.list_overdue_requests(tenant_id)
        items: list[dict[str, Any]] = []
        for request in overdue:
            timeline = await self.repo.list_timeline(tenant_id, request.id)
            already = any(row.event_code == EVENT_SLA_OVERDUE for row in timeline)
            if not already:
                self._timeline(
                    request,
                    event_code=EVENT_SLA_OVERDUE,
                    title="Melewati tenggat SLA",
                    description=f"Tenggat: {request.due_at.isoformat() if request.due_at else '-'}",
                    actor_name="system",
                )
            items.append(
                {
                    "id": str(request.id),
                    "entity_type": request.entity_type,
                    "entity_id": request.entity_id,
                    "current_step_order": request.current_step_order,
                    "due_at": request.due_at.isoformat() if request.due_at else None,
                    "status": request.status,
                }
            )
        await self.db.flush()
        return {"overdue_count": len(items), "requests": items}

    # --------------------------------------------------------------- tokens

    async def issue_action_tokens(
        self,
        tenant_id: uuid.UUID,
        request_id: uuid.UUID,
        *,
        base_url: str | None = None,
        ttl_hours: int = ACTION_TOKEN_TTL_HOURS,
        task_ids: list[uuid.UUID] | None = None,
    ) -> list[dict[str, Any]]:
        """Terbitkan token aksi (setuju/tolak) untuk email approver.

        Hasilnya adalah daftar tautan siap kirim —irim lewat modul
        notifications (lihat :meth:`send_approver_emails`).

        ``task_ids`` membatasi penerbitan token ke tugas tertentu; dipakai
        ketika hanya approver yang sudah punya tanda tangan yang boleh
        menerima tautan persetujuan.
        """
        request = await self.repo.get_request(tenant_id, request_id)
        if request is None:
            raise NotFoundError("Permintaan persetujuan tidak ditemukan.")
        tasks = await self.repo.list_tasks(tenant_id, request.id)
        pending = [task for task in tasks if task.status == TASK_STATUS_PENDING]
        if task_ids is not None:
            wanted = {str(task_id) for task_id in task_ids}
            pending = [task for task in pending if str(task.id) in wanted]

        base = (base_url or "").rstrip("/")
        # info_url menuju endpoint backend, action_url menuju halaman SPA.
        api_base = f"{base}{settings.API_V1_PREFIX}"
        expires_at = self._now() + timedelta(hours=ttl_hours)
        issued: list[dict[str, Any]] = []
        for task in pending:
            for action in (ACTION_APPROVE, ACTION_REJECT):
                token = secrets.token_urlsafe(32)
                row = ApprovalActionToken(
                    tenant_id=tenant_id,
                    approval_request_id=request.id,
                    task_id=task.id,
                    token=token,
                    action=action,
                    expires_at=expires_at,
                )
                self.db.add(row)
                issued.append(
                    {
                        "task_id": str(task.id),
                        "assignee_user_id": (
                            str(task.assignee_user_id) if task.assignee_user_id else None
                        ),
                        "action": action,
                        "token": token,
                        "expires_at": expires_at.isoformat(),
                        "info_url": f"{api_base}/public/approvals/token-info/{token}",
                        "action_url": (
                            f"{base}/public/approvals/decision?token={token}&action={action}"
                        ),
                    }
                )
        await self.db.flush()
        return issued

    async def send_approver_emails(
        self,
        tenant_id: uuid.UUID,
        request_id: uuid.UUID,
        *,
        base_url: str | None = None,
        task_id: uuid.UUID | None = None,
        step_order: int | None = None,
    ) -> list[dict[str, Any]]:
        """Terbitkan token lalu kirim email persetujuan ke tiap approver.

        Modul ``notifications`` dimiliki agen lain; modul ini hanya memakai
        antarmuka publiknya (:meth:`NotificationService.send_approval_request`).

        Cakupan penerima bisa dibatasi ke satu tugas (``task_id``) atau satu
        tahap (``step_order``) — dipakai ketika tahap berikutnya aktif.

        **Gerbang tanda tangan.** Approver yang belum punya tanda tangan
        digital tidak menerima tautan persetujuan. Ia menerima email
        specialise yang berisi tautan pengisian tanda tangan tanpa login;
        tautan setuju/tolak menyusul pada email berikutnya, setelah tanda
        tangannya tersimpan.
        """
        from app.modules.notifications.mailer import public_base_url
        from app.modules.notifications.service import NotificationService
        from app.modules.signatures.service import SignaturesService

        request = await self.repo.get_request(tenant_id, request_id)
        if request is None:
            raise NotFoundError("Permintaan persetujuan tidak ditemukan.")

        base = base_url or await public_base_url(tenant_id)
        tasks = await self.repo.list_tasks(tenant_id, request.id)
        pending = [task for task in tasks if task.status == TASK_STATUS_PENDING]
        if task_id is not None:
            pending = [task for task in pending if str(task.id) == str(task_id)]
        if step_order is not None:
            pending = [task for task in pending if task.step_order == step_order]

        assignee_ids = [
            task.assignee_user_id for task in pending if task.assignee_user_id is not None
        ]
        contacts = await self.repo.user_contacts(tenant_id, list(set(assignee_ids)))
        members = MemberService(self.db)
        signatures = SignaturesService(self.db)
        notifier = NotificationService(self.db)

        results: list[dict[str, Any]] = []
        for task in pending:
            assignee = task.assignee_user_id
            if assignee is None:
                # Tugas tanpa assignee (peran terbuka) tidak bisa dikirimi email.
                continue
            contact = contacts.get(assignee)
            if not contact:
                continue
            # Semua alamat yang dicentang approver dipakai sebagai tujuan
            # notifikasi; alamat email akun tetap menjadi cadangan.
            recipients = await members.notification_emails(assignee, tenant_id)
            if not recipients:
                recipients = [contact[0]]

            payload = self._email_payload(request, contact[1])

            if not await signatures.has_active_signature(tenant_id, assignee):
                invitation = await signatures.create_invitation(
                    tenant_id,
                    assignee,
                    label="Tanda Tangan Digital",
                    signer_name=contact[1],
                    context={
                        "approval_request_id": str(request.id),
                        "task_id": str(task.id),
                    },
                )
                sign_url = f"{base.rstrip('/')}/sign/invite/{invitation.token}"
                for recipient in recipients:
                    sent = await notifier.send_signature_request(
                        tenant_id,
                        recipient=recipient,
                        request_data=payload,
                        sign_url=sign_url,
                    )
                    results.append(
                        {
                            "task_id": str(task.id),
                            "recipient": recipient,
                            "sent": sent,
                            "awaiting_signature": True,
                        }
                    )
                continue

            issued = await self.issue_action_tokens(
                tenant_id, request_id, base_url=base, task_ids=[task.id]
            )
            approve_url = next(
                (item["action_url"] for item in issued if item["action"] == ACTION_APPROVE),
                "",
            )
            reject_url = next(
                (item["action_url"] for item in issued if item["action"] == ACTION_REJECT),
                "",
            )
            for recipient in recipients:
                sent = await notifier.send_approval_request(
                    tenant_id,
                    recipient=recipient,
                    request_data=payload,
                    approve_url=approve_url,
                    reject_url=reject_url,
                )
                results.append(
                    {
                        "task_id": str(task.id),
                        "recipient": recipient,
                        "sent": sent,
                        "awaiting_signature": False,
                    }
                )
        await self.db.flush()
        return results

    def _email_payload(
        self, request: ApprovalRequest, approver_name: str | None = None
    ) -> dict[str, Any]:
        """Data pengajuan yang dipamerkan pada email persetujuan.

        Konteks permintaan (yang diisi pemanggil saat memulai alur) jadi
        sumber utama; sisanya dipakai sebagai cadangan agar email tetap
        informatif meski konteksnya kosong.
        """
        context = request.context or {}
        payload = {
            "ticket_code": context.get("ticket_code") or request.entity_id,
            "letter_no": context.get("letter_no"),
            "service_label": context.get("service_label"),
            "applicant_name": context.get("applicant_name"),
            "applicant_id": context.get("applicant_id"),
            "applicant_org": context.get("applicant_org"),
            "title": context.get("title") or f"Persetujuan {request.entity_type}",
            "room_name": context.get("room_name"),
            "scheduled_date": context.get("scheduled_date"),
            "scheduled_time": context.get("scheduled_time"),
            "items_summary": context.get("items_summary"),
            "verifier_name": approver_name,
        }
        return {key: value for key, value in payload.items() if value is not None}

    async def token_info(self, tenant_id: uuid.UUID, token: str) -> dict[str, Any]:
        """Ringkasan "apa yang sedang saya setujui?" untuk halaman konfirmasi."""
        row = await self.repo.get_token(tenant_id, token)
        if row is None:
            raise NotFoundError("Tautan persetujuan tidak dikenal.")
        request = await self.repo.get_request(tenant_id, row.approval_request_id)
        if request is None:
            raise NotFoundError("Permintaan persetujuan tidak ditemukan.")
        task = None
        if row.task_id:
            task = await self.repo.get_task(tenant_id, row.task_id)
        return {
            "token": row.token,
            "action": row.action,
            "expires_at": row.expires_at.isoformat() if row.expires_at else None,
            "used_at": row.used_at.isoformat() if row.used_at else None,
            "is_expired": row.expires_at is not None and row.expires_at < self._now(),
            "request": {
                "id": str(request.id),
                "entity_type": request.entity_type,
                "entity_id": request.entity_id,
                "status": request.status,
                "current_step_order": request.current_step_order,
                "due_at": request.due_at.isoformat() if request.due_at else None,
                "context": await self._display_context(tenant_id, request.context),
            },
            "task": serialize_task(task) if task is not None else None,
        }

    async def apply_one_click_by_token(
        self,
        token: str,
        decision: str,
        note: str | None = None,
    ) -> dict[str, Any]:
        """Versi publik: tenant diturunkan dari token itu sendiri."""
        row = await self.repo.get_token_any(token)
        if row is None:
            raise NotFoundError("Tautan persetujuan tidak dikenal.")
        return await self.apply_one_click(row.tenant_id, token, decision, note)

    async def token_info_by_token(self, token: str) -> dict[str, Any]:
        """Versi publik dari :meth:`token_info`."""
        row = await self.repo.get_token_any(token)
        if row is None:
            raise NotFoundError("Tautan persetujuan tidak dikenal.")
        return await self.token_info(row.tenant_id, token)

    async def apply_one_click(
        self,
        tenant_id: uuid.UUID,
        token: str,
        decision: str,
        note: str | None = None,
    ) -> dict[str, Any]:
        """Terapkan keputusan dari tautan email (token sekali-pakai)."""
        if decision not in (DECISION_APPROVE, DECISION_REJECT, DECISION_RETURN):
            raise BadRequestError("Keputusan tidak dikenal.")
        row = await self.repo.get_token(tenant_id, token)
        if row is None:
            raise NotFoundError("Tautan persetujuan tidak dikenal.")
        validate_action_token(
            TokenState(
                used_at=row.used_at,
                expires_at=row.expires_at,
                action=row.action,
                task_id=row.task_id,
            ),
            now=self._now(),
            decision=decision,
        )

        task = await self.repo.get_task(tenant_id, row.task_id)
        if task is None:
            raise NotFoundError("Tugas persetujuan tidak ditemukan.")

        row.used_at = self._now()

        result = await self.decide_task(
            tenant_id,
            task.id,
            decision=decision,
            note=note,
            actor_user_id=task.assignee_user_id or uuid.uuid4(),
            actor_name="one-click",
        )
        return {
            "request_id": result["id"],
            "entity_type": result["entity_type"],
            "entity_id": result["entity_id"],
            "status": result["status"],
            "current_step_order": result["current_step_order"],
        }

    # ------------------------------------------------------------- helpers

    @staticmethod
    def _actor_uuid(current_user: CurrentUser | None) -> uuid.UUID | None:
        if current_user is None:
            return None
        try:
            return uuid.UUID(current_user.user_id)
        except (ValueError, AttributeError, TypeError):
            return None
