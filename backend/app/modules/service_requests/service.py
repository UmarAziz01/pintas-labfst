"""Business logic for laboratory service requests (tiket pengajuan layanan).

Satu tiket = satu pengajuan layanan. Saat tiket dibuat, nomor surat terbit
melalui :class:`~app.modules.lettering.service.LetteringService` sehingga
nomor tiket (``REQ-2026-081``) dan nomor surat (``081/Lab-FST/P/2026``)
berasal dari satu angka urut yang sama.

Semua transisi status menulis baris timeline di dalam transaksi yang sama —
timeline adalah sumber tracing tunggal untuk admin maupun pemohon.
"""

import logging
import secrets
import uuid
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.common.exceptions import BadRequestError, ConflictError, NotFoundError, ScheduleConflict
from app.modules.approvals.models import (
    APPROVER_TYPE_FIXED_UNIT,
    APPROVER_TYPE_REQUESTER_UNIT,
    APPROVER_TYPE_SUBJECT_UNIT,
)
from app.modules.assets.models import (
    LIFECYCLE_RESERVED,
    TRACKING_CONSUMABLE,
    TRACKING_QUANTITY,
)
from app.modules.assets.service import AssetService
from app.modules.lettering.service import LetteringService
from app.modules.notifications.mailer import public_base_url
from app.modules.notifications.service import NotificationService
from app.modules.service_requests.form_fields import (
    InvalidAnswersError,
    InvalidFieldOrderError,
    InvalidFieldSettingsError,
    required_custom_fields,
    required_payload_paths,
    validate_custom_answers,
    validate_field_order,
    validate_field_settings,
)
from app.modules.service_requests.models import (
    ADDITIONAL_APPROVED,
    ADDITIONAL_REJECTED,
    APPROVAL_APPROVED,
    APPROVAL_CANCELLED,
    APPROVAL_PENDING,
    APPROVAL_REJECTED,
    ITEM_ORIGIN_ADDITIONAL,
    ITEM_REJECTED,
    ITEM_RELEASED,
    ITEM_REQUESTED,
    ITEM_RETURNED,
    LIABILITY_COMPLETE,
    LIABILITY_NONE,
    LIABILITY_PENDING,
    PICKUP_NOT_REQUIRED,
    PICKUP_NOT_TAKEN,
    PICKUP_TAKEN,
    RETURN_COMPLETE,
    RETURN_INCOMPLETE,
    RETURN_NOT_RETURNED,
    STATUS_APPROVED,
    STATUS_CANCELLED,
    STATUS_CLOSED,
    STATUS_PENDING_APPROVAL,
    STATUS_PICKED_UP,
    STATUS_REJECTED,
    STATUS_RETURNED,
    STATUS_SUBMITTED,
    TIMELINE_INTERNAL,
    TIMELINE_PUBLIC,
    UNIT_ALLOC_BORROWED,
    UNIT_ALLOC_RESERVED,
    UNIT_ALLOC_RETURNED,
    ServiceRequest,
    ServiceRequestAssignee,
    ServiceRequestItem,
    ServiceRequestItemUnit,
    ServiceRequestMember,
    ServiceRequestTimeline,
    ServiceType,
    serialize_assignee,
    serialize_member,
    serialize_request,
    serialize_request_item,
    serialize_service_type,
    serialize_timeline,
)
from app.modules.service_requests.repository import ServiceRequestRepository
from app.modules.users.service import MemberService
from app.modules.users.verifiers import resolve_verifier

logger = logging.getLogger(__name__)

#: Katalog jenis layanan bawaan (isi dropdown form pengajuan).
#: Kode di sini juga menjadi segmen penomoran surat, jadi harus sama dengan
#: daftar segmen pada halaman "Penomoran Surat".
DEFAULT_SERVICE_TYPES: list[dict[str, Any]] = [
    {
        "category": "internal",
        "code": "P",
        "sub_type": None,
        "label": "Praktikum",
        "pool": 'praktikum',
        "needs_approval": True,
        "requires_tools": True,
        "requires_room": True,
        "requires_members": False,
        "requires_schedule": True,
        'min_days_before': 3,
        'max_days_before': 30,
    },
    {
        "category": "internal",
        "code": "PM",
        "sub_type": None,
        "label": "Penelitian Mahasiswa (Individu)",
        "pool": 'penelitian',
        "needs_approval": True,
        "requires_tools": True,
        "requires_room": True,
        "requires_members": False,
        "requires_schedule": True,
        'min_days_before': 1,
        'max_days_before': 30,
    },
    {
        "category": "internal",
        "code": "PMK",
        "sub_type": None,
        "label": "Penelitian Mahasiswa Kolektif",
        "pool": 'penelitian',
        "needs_approval": True,
        "requires_tools": True,
        "requires_room": True,
        "requires_members": True,
        "requires_schedule": True,
        'min_days_before': 1,
        'max_days_before': 30,
    },
    {
        "category": "internal",
        "code": "PD",
        "sub_type": None,
        "label": "Penelitian Dosen",
        "pool": 'penelitian',
        "needs_approval": True,
        "requires_tools": True,
        "requires_room": True,
        "requires_members": False,
        "requires_schedule": True,
        'min_days_before': 1,
        'max_days_before': 30,
    },
    {
        "category": "internal",
        "code": "PAL",
        "sub_type": None,
        "label": "Peminjaman Alat ke Lapangan",
        "pool": 'penelitian',
        "needs_approval": True,
        "requires_tools": True,
        "requires_room": True,
        "requires_members": False,
        "requires_schedule": True,
        'min_days_before': 1,
        'max_days_before': 14,
    },
    {
        "category": "internal",
        "code": "K",
        "sub_type": None,
        "label": "Peminjaman Ruang & Fasilitas Non-Praktikum",
        "pool": None,
        "needs_approval": True,
        "requires_tools": False,
        "requires_room": True,
        "requires_members": False,
        "requires_schedule": True,
        'min_days_before': 1,
        'max_days_before': 30,
    },
    {
        "category": "internal",
        "code": "L",
        "sub_type": 'Individu',
        "label": "Izin Lembur Individu",
        "pool": None,
        "needs_approval": True,
        "requires_tools": False,
        "requires_room": True,
        "requires_members": False,
        "requires_schedule": True,
        'min_days_before': 0,
        'max_days_before': 30,
    },
    {
        "category": "internal",
        "code": "LK",
        "sub_type": 'Kolektif',
        "label": "Izin Lembur Kolektif",
        "pool": None,
        "needs_approval": True,
        "requires_tools": False,
        "requires_room": True,
        "requires_members": True,
        "requires_schedule": True,
        'min_days_before': 0,
        'max_days_before': 30,
    },
    {
        "category": "internal",
        "code": "BL",
        "sub_type": None,
        "label": "Surat Keterangan Bebas Tanggungan Lab",
        "pool": None,
        "needs_approval": True,
        "requires_tools": False,
        "requires_room": False,
        "requires_members": False,
        "requires_schedule": False,
        'min_days_before': 0,
        'max_days_before': None,
    },
    {
        "category": "external",
        "code": "Z-P-EKS",
        "sub_type": None,
        "label": "Praktikum Eksternal",
        "pool": 'praktikum',
        "needs_approval": True,
        "requires_tools": True,
        "requires_room": True,
        "requires_members": False,
        "requires_schedule": True,
        'min_days_before': 2,
        'max_days_before': 60,
    },
    {
        "category": "external",
        "code": "Z-L-EKS",
        "sub_type": None,
        "label": "Penelitian Eksternal",
        "pool": 'penelitian',
        "needs_approval": True,
        "requires_tools": True,
        "requires_room": True,
        "requires_members": False,
        "requires_schedule": True,
        'min_days_before': 2,
        'max_days_before': 60,
    },
    {
        "category": "external",
        "code": "Z-UJI",
        "sub_type": None,
        "label": "Pengujian",
        "pool": 'penelitian',
        "needs_approval": True,
        "requires_tools": True,
        "requires_room": True,
        "requires_members": False,
        "requires_schedule": True,
        'min_days_before': 2,
        'max_days_before': 60,
    },
    {
        "category": "external",
        "code": "Z-PAL-EKS",
        "sub_type": None,
        "label": "Peminjaman Alat Eksternal",
        "pool": 'penelitian',
        "needs_approval": True,
        "requires_tools": True,
        "requires_room": True,
        "requires_members": False,
        "requires_schedule": True,
        'min_days_before': 2,
        'max_days_before': 60,
    },
]

#: Segmen penomoran khusus nomor tiket pengajuan (bukan nomor surat).
#: Tiap jenis surat punya sequence sendiri sesuai kode layanannya, sehingga
#: nomor tiket memakai segmen terpisah supaya tetap unik per tenant.
TICKET_SEGMENT = "REQ"

#: Kode jenis layanan yang merupakan praktikum (internal maupun eksternal).
PRACTICUM_SERVICE_CODES = frozenset({"P", "Z-P-EKS"})

#: Masa berlaku token persetujuan satu-klik (jam).
APPROVAL_TOKEN_TTL_HOURS = 72

#: Label status pengajuan untuk ditampilkan pada respons.
APPROVAL_LABEL = {
    APPROVAL_PENDING: "Menunggu Persetujuan",
    APPROVAL_APPROVED: "Disetujui",
    APPROVAL_REJECTED: "Ditolak",
    APPROVAL_CANCELLED: "Dibatalkan",
}

#: Label status tiap tahap alur persetujuan.
APPROVAL_STEP_LABEL = {
    "approved": "Disetujui",
    "rejected": "Ditolak",
    "returned": "Dikembalikan",
    "pending": "Menunggu",
    "skipped": "Dilewati",
    "cancelled": "Dibatalkan",
    "waiting": "Belum Mulai",
}

#: Label singkat peran approver untuk ditampilkan pada tahap alur.
APPROVAL_ROLE_LABEL = {
    "request_verifier": "Pembimbing",
    "specific_user": "Orang Tertentu",
    "role_holder": "Pemegang Peran",
    "subject_unit": "Kepala Unit sasaran",
    "requester_unit": "Kepala Unit pengaju",
    "fixed_unit": "Kepala Unit Tetap",
}

PICKUP_LABEL = {
    PICKUP_NOT_TAKEN: "Belum Diambil",
    PICKUP_TAKEN: "Sudah Diambil",
    PICKUP_NOT_REQUIRED: "Tanpa Alat",
}

RETURN_LABEL = {
    RETURN_NOT_RETURNED: "Belum Dikembalikan",
    RETURN_COMPLETE: "Dikembalikan Lengkap",
    RETURN_INCOMPLETE: "Dikembalikan Belum Lengkap",
}

LIABILITY_LABEL = {
    LIABILITY_NONE: "Belum ada tanggungan",
    LIABILITY_PENDING: "Tidak Komplit",
    LIABILITY_COMPLETE: "Komplit",
}


def approval_stage_label(
    approval_status: str, steps: list[dict[str, Any]]
) -> str:
    """Label status pengajuan yang mengikuti tahap alur yang sedang aktif.

    Saat masih menunggu, label menyebut nama tahap yang sedang berjalan —
    bukan sekadar "Menunggu Persetujuan".
    """
    if approval_status != APPROVAL_PENDING:
        return APPROVAL_LABEL.get(approval_status, approval_status)
    for status in ("pending", "waiting"):
        for step in steps:
            if step.get("status") == status:
                return f"Menunggu {step.get('name')}"
    return APPROVAL_LABEL.get(approval_status, approval_status)


def approval_stage_label_from_snapshot(
    approval_status: str, snapshot: dict[str, Any] | None, current_step_order: int | None
) -> str:
    """Label tahap aktif dari snapshot alur — tanpa membaca tugas approval.

    Dipakai pada daftar tiket, di mana yang perlu cuma nama tahap yang
    sedang berjalan, bukan riwayat status tiap tahap.
    """
    steps = [
        {
            "name": step.get("name") or f"Tahap {step.get('step_order')}",
            "status": (
                "approved"
                if current_step_order is not None
                and int(step.get("step_order") or 0) < current_step_order
                else "pending"
                if current_step_order is not None
                and int(step.get("step_order") or 0) == current_step_order
                else "waiting"
            ),
        }
        for step in (snapshot or {}).get("steps", [])
    ]
    return approval_stage_label(approval_status, steps)

#: Label event timeline (dipakai admin & pemohon).
TIMELINE_TITLE = {
    "submitted": "Pengajuan diterima",
    "pending_approval": "Menunggu verifikasi",
    "approved": "Disetujui",
    "rejected": "Ditolak",
    "picked_up": "Alat diserahkan",
    "returned": "Alat dikembalikan",
    "returned_incomplete": "Pengembalian belum lengkap",
    "liability_settled": "Tanggungan diselesaikan",
    "practicum_completed": "Praktikum selesai",
    "cancelled": "Tiket dibatalkan",
    "letter_regenerated": "Surat dibuat ulang",
    "additional_items": "Alat/Bahan ditambahkan",
    "note": "Catatan",
}


class ServiceRequestService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = ServiceRequestRepository(db)
        self.lettering = LetteringService(db)
        self.notifications = NotificationService(db)
        self.assets = AssetService(db)

    # ------------------------------------------------------- service types

    async def list_service_types(
        self, tenant_id: uuid.UUID, *, category: str | None = None
    ) -> list[dict[str, Any]]:
        await self.ensure_default_service_types(tenant_id)
        rows = await self.repo.list_service_types(tenant_id, category=category)
        return [serialize_service_type(row) for row in rows]

    async def ensure_default_service_types(self, tenant_id: uuid.UUID) -> None:
        """Pastikan katalog jenis layanan memuat seluruh entri bawaan.

        Entri yang sudah pernah dihapus (soft delete) tidak di-seed ulang,
        sehingga jenis layanan yang sengaja dihapus admin tidak muncul lagi.
        """
        from sqlalchemy import select

        from app.modules.service_requests.models import ServiceType

        rows = (
            await self.db.execute(
                select(ServiceType.category, ServiceType.code, ServiceType.sub_type).where(
                    ServiceType.tenant_id == tenant_id
                )
            )
        ).all()
        existing = {(row.category, row.code, row.sub_type) for row in rows}
        missing = [
            definition
            for definition in DEFAULT_SERVICE_TYPES
            if (definition["category"], definition["code"], definition["sub_type"]) not in existing
        ]
        if not missing:
            return
        for definition in missing:
            self.db.add(ServiceType(tenant_id=tenant_id, **definition))
        await self.db.flush()

    async def ensure_default_approval_flows(self, tenant_id: uuid.UUID) -> None:
        """Pastikan tiap layanan punya alur persetujuan bawaan.

        Alur dibuat sekali per tenant dan ditautkan ke jenis layanannya.
        Jenis layanan yang admin sudah tautkan ke alur lain tidak ditimpa;
        layanan yang tadinya tanpa persetujuan ikut memakai persetujuan
        supaya suratnya ditandatangani sebelum terbit.
        """
        from sqlalchemy import select

        from app.modules.approvals.service import ApprovalService
        from app.modules.service_requests.approval_flows import (
            DEFAULT_APPROVAL_FLOW_SPECS,
        )
        from app.modules.service_requests.models import ServiceType

        approvals = ApprovalService(self.db)
        flow_ids: dict[str, uuid.UUID] = {}
        owners: dict[uuid.UUID, set[str]] = {}
        for spec in DEFAULT_APPROVAL_FLOW_SPECS:
            flow = await approvals.ensure_flow(
                tenant_id, spec.as_payload(), sync_steps=True
            )
            flow_id = uuid.UUID(str(flow["id"]))
            flow_ids[spec.service_code] = flow_id
            owners.setdefault(flow_id, set()).add(spec.service_code)

        await self.ensure_default_service_types(tenant_id)
        rows = (
            await self.db.execute(
                select(ServiceType).where(ServiceType.tenant_id == tenant_id)
            )
        ).scalars().all()
        for row in rows:
            flow_id = flow_ids.get(row.code)
            if flow_id is None:
                continue
            if row.approval_flow_id is None:
                row.approval_flow_id = flow_id
                row.needs_approval = True
            elif row.approval_flow_id in owners and (
                row.code not in owners[row.approval_flow_id]
            ):
                # Alur bawaan milik kode layanan lain — mis. nama alur pernah
                # diubah sehingga layanan ini tertinggal ke alur lama.
                row.approval_flow_id = flow_id
        await self.db.flush()

    async def get_service_type(
        self, tenant_id: uuid.UUID, service_type_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_service_type(tenant_id, service_type_id)
        if row is None:
            raise NotFoundError("Jenis layanan tidak ditemukan.")
        return serialize_service_type(row)

    async def create_service_type(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        code = payload["code"].strip().upper()
        sub_type = payload.get("sub_type") or None
        existing = await self.repo.get_service_type_by_code(tenant_id, code, sub_type)
        if existing is not None:
            raise ConflictError(
                f"Jenis layanan dengan kode '{code}' sudah ada untuk kategori ini."
            )
        from app.modules.service_requests.models import ServiceType

        row = ServiceType(
            tenant_id=tenant_id,
            category=payload.get("category") or "internal",
            code=code,
            sub_type=sub_type,
            label=payload["label"].strip(),
            pool=payload.get("pool") or None,
            needs_approval=payload.get("needs_approval", True),
            requires_tools=payload.get("requires_tools", False),
            requires_room=payload.get("requires_room", True),
            requires_members=payload.get("requires_members", False),
            requires_schedule=payload.get("requires_schedule", True),
            min_days_before=payload.get("min_days_before") or 0,
            max_days_before=payload.get("max_days_before"),
            field_order=self._validated_field_order(payload.get("field_order")),
            field_settings=self._validated_field_settings(payload.get("field_settings")),
            is_active=payload.get("is_active", True),
            approval_flow_id=self._parse_flow_id(payload.get("approval_flow_id")),
        )
        self.db.add(row)
        await self.db.flush()
        return serialize_service_type(row)

    async def update_service_type(
        self, tenant_id: uuid.UUID, service_type_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        row = await self.repo.get_service_type(tenant_id, service_type_id)
        if row is None:
            raise NotFoundError("Jenis layanan tidak ditemukan.")
        if "approval_flow_id" in payload:
            row.approval_flow_id = self._parse_flow_id(payload["approval_flow_id"])
        if "max_days_before" in payload:
            # Nilai None berarti menghapus batas atas, jadi boleh kosong.
            row.max_days_before = payload["max_days_before"]
        if "field_order" in payload and payload["field_order"] is not None:
            row.field_order = self._validated_field_order(payload["field_order"])
        if "field_settings" in payload and payload["field_settings"] is not None:
            row.field_settings = self._validated_field_settings(payload["field_settings"])
        for field in (
            "category",
            "code",
            "sub_type",
            "label",
            "pool",
            "needs_approval",
            "requires_tools",
            "requires_room",
            "requires_members",
            "requires_schedule",
            "min_days_before",
            "is_active",
        ):
            if field in payload and payload[field] is not None:
                value = payload[field]
                if field == "code":
                    value = str(value).strip().upper()
                setattr(row, field, value)
        await self.db.flush()
        return serialize_service_type(row)

    @staticmethod
    def _parse_flow_id(value: Any) -> uuid.UUID | None:
        """Terjemahkan id alur persetujuan dari payload menjadi UUID."""
        if value in (None, ""):
            return None
        try:
            return uuid.UUID(str(value))
        except (ValueError, TypeError):
            raise BadRequestError("Alur persetujuan tidak dikenal.") from None

    async def delete_service_type(
        self, tenant_id: uuid.UUID, service_type_id: uuid.UUID
    ) -> None:
        row = await self.repo.get_service_type(tenant_id, service_type_id)
        if row is None:
            raise NotFoundError("Jenis layanan tidak ditemukan.")
        row.deleted_at = datetime.now(UTC)
        await self.db.flush()

    # ------------------------------------------------------------ requests

    async def list_requests(
        self,
        tenant_id: uuid.UUID,
        *,
        category: str | None = None,
        status: str | None = None,
        service_code: str | None = None,
        search: str | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
        requester_user_id: uuid.UUID | None = None,
        view: str | None = None,
        tool_status: str | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_requests(
            tenant_id,
            category=category,
            status=status,
            service_code=service_code,
            search=search,
            date_from=date_from,
            date_to=date_to,
            requester_user_id=requester_user_id,
            view=view,
            tool_status=tool_status,
            limit=per_page,
            offset=(page - 1) * per_page,
        )
        if not rows:
            return [], total

        request_ids = [request.id for request, _ in rows]
        items_by_request = await self.repo.list_requests_with_items(tenant_id, request_ids)
        stage_labels = await self._stage_labels(
            tenant_id, [request for request, _ in rows]
        )

        serialized = []
        for request, room_name in rows:
            data = serialize_request(
                request,
                items=[
                    serialize_request_item(item)
                    for item in items_by_request.get(request.id, [])
                ],
                room_name=room_name,
            )
            data["approval_stage_label"] = stage_labels.get(
                request.id, APPROVAL_LABEL.get(request.approval_status, request.approval_status)
            )
            serialized.append(data)
        return serialized, total

    async def _stage_labels(
        self, tenant_id: uuid.UUID, requests: list[ServiceRequest]
    ) -> dict[uuid.UUID, str]:
        """Label tahap aktif untuk setiap tiket pada daftar."""
        from app.modules.approvals.service import ApprovalService

        approval_ids = [
            request.approval_request_id
            for request in requests
            if request.approval_request_id
        ]
        if not approval_ids:
            return {}
        approvals = ApprovalService(self.db)
        rows = await approvals.repo.get_requests_by_ids(tenant_id, approval_ids)
        labels: dict[uuid.UUID, str] = {}
        for request in requests:
            if request.approval_request_id is None:
                continue
            approval = rows.get(request.approval_request_id)
            if approval is None:
                continue
            labels[request.id] = approval_stage_label_from_snapshot(
                request.approval_status, approval.flow_snapshot, approval.current_step_order
            )
        return labels

    async def get_request(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        return await self._serialize_detail(request, room_name)

    async def _serialize_detail(
        self, request: ServiceRequest, room_name: str | None
    ) -> dict[str, Any]:
        tenant_id = request.tenant_id
        items = await self.repo.list_items(tenant_id, request.id)
        assignees = await self.repo.list_assignees(tenant_id, request.id)
        members = await self.repo.list_members(tenant_id, request.id)
        timeline = await self.repo.list_timeline(tenant_id, request.id)
        item_rows = [serialize_request_item(item) for item in items]
        await self._attach_locked_units(tenant_id, request, item_rows)
        data = serialize_request(
            request,
            items=item_rows,
            assignees=[serialize_assignee(item) for item in assignees],
            members=[serialize_member(item) for item in members],
            timeline=[serialize_timeline(item) for item in timeline],
            room_name=room_name,
        )
        data["approval_steps"] = await self._approval_steps(tenant_id, request)
        data["approval_stage_label"] = approval_stage_label(
            request.approval_status, data["approval_steps"]
        )
        data["letter"] = await self._letter_summary(tenant_id, request)
        return data

    async def _attach_locked_units(
        self,
        tenant_id: uuid.UUID,
        request: ServiceRequest,
        item_rows: list[dict[str, Any]],
    ) -> None:
        """Tambahkan unit inventaris yang terkunci ke tiap baris item.

        Staff perlu melihat unit mana yang sudah dikunci untuk pengajuan ini
        supaya pencocokan barang di saat serah terima tidak keliru.
        """
        allocations = await self.repo.list_item_units(tenant_id, request.id)
        if not allocations:
            return
        grouped: dict[str, list[dict[str, Any]]] = {}
        for row in allocations:
            grouped.setdefault(str(row.item_id), []).append(
                {
                    "unit_id": str(row.asset_unit_id) if row.asset_unit_id else None,
                    "status": row.status,
                }
            )
        for item_row in item_rows:
            item_row["locked_units"] = grouped.get(str(item_row["id"]), [])

    async def _approval_steps(
        self, tenant_id: uuid.UUID, request: ServiceRequest
    ) -> list[dict[str, Any]]:
        """Tahapan alur persetujuan beserta status tiap tahap.

        Membaca snapshot alur yang dibekukan saat pengajuan dibuat, jadi
        daftar tahap yang tampil sama dengan yang benar-benar berjalan —
        mengikuti alur yang dikonfigurasi admin, bukan daftar tetap.
        """
        from app.modules.approvals.models import (
            TASK_STATUS_APPROVED,
            TASK_STATUS_CANCELLED,
            TASK_STATUS_PENDING,
            TASK_STATUS_REJECTED,
            TASK_STATUS_RETURNED,
            TASK_STATUS_SKIPPED,
        )
        from app.modules.approvals.service import ApprovalService

        if request.approval_request_id is None:
            return []
        approvals = ApprovalService(self.db)
        approval = await approvals.repo.get_request(tenant_id, request.approval_request_id)
        if approval is None:
            return []
        tasks = await approvals.repo.list_tasks(tenant_id, approval.id)
        roles = {
            row["code"]: row["name"] for row in await approvals.repo.approver_roles(tenant_id)
        }
        contacts = await approvals.repo.user_contacts(
            tenant_id,
            [task.assignee_user_id for task in tasks if task.assignee_user_id],
        )
        context = approval.context or {}

        by_step: dict[int, list[Any]] = {}
        for task in tasks:
            by_step.setdefault(task.step_order, []).append(task)

        steps: list[dict[str, Any]] = []
        for step in sorted(
            approval.flow_snapshot.get("steps", []),
            key=lambda item: int(item.get("step_order") or 0),
        ):
            order = int(step.get("step_order") or 0)
            step_tasks = by_step.get(order, [])
            statuses = {task.status for task in step_tasks}
            if TASK_STATUS_REJECTED in statuses:
                status = "rejected"
            elif TASK_STATUS_RETURNED in statuses:
                status = "returned"
            elif statuses and statuses <= {TASK_STATUS_APPROVED}:
                status = "approved"
            elif statuses and statuses <= {TASK_STATUS_SKIPPED}:
                status = "skipped"
            elif statuses and statuses <= {TASK_STATUS_CANCELLED}:
                status = "cancelled"
            elif TASK_STATUS_PENDING in statuses:
                status = "pending"
            else:
                status = "waiting"
            approver_type = str(step.get("approver_type") or "")
            role_code = step.get("approver_role_code")
            names = sorted(
                {
                    contacts[task.assignee_user_id][1]
                    for task in step_tasks
                    if task.assignee_user_id in contacts
                }
            )
            unit_name = await self._approval_unit_name(
                approvals, tenant_id, approver_type, step, context
            )
            steps.append(
                {
                    "step_order": order,
                    "name": step.get("name") or f"Tahap {order}",
                    "approver_type": approver_type,
                    "approver_role_code": role_code,
                    "approver_label": self._approver_label(
                        approver_type, role_code, roles, unit_name, names
                    ),
                    "approver_names": names,
                    "status": status,
                    "status_label": APPROVAL_STEP_LABEL.get(status, status),
                    "decided_at": next(
                        (
                            task.decided_at.isoformat()
                            for task in step_tasks
                            if task.decided_at
                        ),
                        None,
                    ),
                }
            )
        return steps

    async def _approval_unit_name(
        self,
        approvals: Any,
        tenant_id: uuid.UUID,
        approver_type: str,
        step: dict[str, Any],
        context: dict[str, Any],
    ) -> str | None:
        """Nama unit yang menjadi sasaran tahap persetujuan."""
        unit_id: str | None = None
        if approver_type == APPROVER_TYPE_SUBJECT_UNIT:
            unit_id = context.get("subject_unit_id")
        elif approver_type == APPROVER_TYPE_REQUESTER_UNIT:
            unit_id = context.get("requester_unit_id")
        elif approver_type == APPROVER_TYPE_FIXED_UNIT:
            unit_id = step.get("approver_ref")
        if not unit_id:
            return None
        try:
            unit_uuid = uuid.UUID(str(unit_id))
        except (ValueError, AttributeError):
            return None
        names = await approvals.repo.org_unit_names(tenant_id, [unit_uuid])
        return names.get(unit_uuid)

    @staticmethod
    def _approver_label(
        approver_type: str,
        role_code: str | None,
        roles: dict[str, str],
        unit_name: str | None,
        names: list[str],
    ) -> str:
        """Nama approver yang ditampilkan untuk satu tahap."""
        if names:
            return ", ".join(names)
        role_name = roles.get(role_code or "")
        if unit_name and approver_type in (
            APPROVER_TYPE_SUBJECT_UNIT,
            APPROVER_TYPE_REQUESTER_UNIT,
            APPROVER_TYPE_FIXED_UNIT,
        ):
            return f"{role_name} {unit_name}".strip() if role_name else unit_name
        if role_name:
            return role_name
        return APPROVAL_ROLE_LABEL.get(approver_type, approver_type or "-")

    async def _resolve_verifier(
        self, tenant_id: uuid.UUID, payload: dict[str, Any], *, db_only: bool
    ) -> dict[str, Any]:
        """Tentukan data pembimbing dari basis data pengguna.

        Pemohon hanya memilih dari daftar yang sudah ada, jadi nama, email,
        dan NIP selalu disalin dari ``users``/``member_profiles`` — bukan
        dari ketikan klien. Kalau ``verifier_user_id`` tidak diberikan
        tetapi nama/email dikirim, payload ditolak (mode ``db_only``).
        """
        verifier_user_id = payload.get("verifier_user_id")
        name = (payload.get("verifier_name") or "").strip() or None
        email = (payload.get("verifier_email") or "").strip() or None

        if verifier_user_id is None:
            if db_only and (name or email):
                raise BadRequestError(
                    "Pembimbing harus dipilih dari daftar yang tersedia."
                )
            return {
                "verifier_user_id": None,
                "verifier_name": name,
                "verifier_email": email,
                "verifier_nip": None,
            }

        verifier = await resolve_verifier(self.db, tenant_id, uuid.UUID(str(verifier_user_id)))
        if verifier is None:
            raise BadRequestError(
                "Pembimbing yang dipilih tidak tersedia. Pilih dari daftar yang tersedia."
            )
        return {
            "verifier_user_id": uuid.UUID(verifier["id"]),
            "verifier_name": verifier["name"],
            "verifier_email": verifier["email"],
            "verifier_nip": verifier["nip"],
        }

    async def create_request(
        self,
        tenant_id: uuid.UUID,
        payload: dict[str, Any],
        *,
        current_user: CurrentUser | None = None,
        include_tracking_token: bool = False,
        db_only_verifier: bool = False,
    ) -> dict[str, Any]:
        """Buat tiket pengajuan baru dan terbitkan nomor surat."""
        service_type = await self.repo.get_service_type(
            tenant_id, payload["service_type_id"]
        )
        if service_type is None:
            raise NotFoundError("Jenis layanan tidak ditemukan.")
        if not service_type.is_active:
            raise BadRequestError("Jenis layanan ini sedang tidak aktif.")
        await self.ensure_default_approval_flows(tenant_id)

        now = datetime.now(UTC)
        year = now.year
        month = now.month
        items_payload = list(payload.get("items") or [])
        members_payload = list(payload.get("members") or [])
        scheduled_date = payload.get("scheduled_date")

        self._validate_members(service_type, members_payload)
        self._validate_item_pools(service_type, items_payload)

        # Jenis layanan tanpa jadwal (mis. surat bebas tanggungan) tidak butuh
        # tanggal; sisanya wajib punya tanggal penggunaan.
        if service_type.requires_schedule and scheduled_date is None:
            raise BadRequestError("Tanggal penggunaan wajib diisi untuk layanan ini.")

        # Batas waktu pengajuan tiap layanan (mis. minimal H-1).
        if scheduled_date is not None:
            self._assert_schedule_window(service_type, scheduled_date)

        # Isian wajib/opsional mengikuti konfigurasi jenis layanan.
        self._assert_required_fields(service_type, payload)

        # Jawaban pertanyaan tambahan harus sesuai tipe, daftar nilai yang
        # tersedia, dan aturan validasi yang ditetapkan admin.
        await self._assert_custom_answers(tenant_id, service_type, payload)

        # Anti-bentrok: ruang lab tidak boleh dipakai dua tiket pada jam sama.
        await self._assert_room_available(
            tenant_id,
            room_id=payload.get("room_id"),
            scheduled_date=scheduled_date,
            scheduled_start=payload.get("scheduled_start"),
            scheduled_end=payload.get("scheduled_end"),
        )

        # Nomor tiket memakai counter sendiri (segmen "REQ") supaya nomor
        # tiket tetap unik per tenant meski tiap jenis surat punya sequence
        # terpisah.
        ticket_seq = await self.lettering.allocate_sequence_number(
            tenant_id, TICKET_SEGMENT, year
        )
        ticket_code = f"REQ-{year}-{ticket_seq:03d}"
        # Nomor surat memakai sequence kode layanan, mis.
        # "081/Lab-FST/P/XII/2026".
        _, letter_no = await self.lettering.allocate_next_number(
            tenant_id, service_type.code, year, month=month
        )
        # Nomor tiket unik per tenant; bila ada Nomor tiket lama yang bentrok,
        # alokasi diulang sampai nomor unik ditemukan.
        for _ in range(100):
            if not await self.repo.ticket_code_exists(tenant_id, ticket_code):
                break
            ticket_seq = await self.lettering.allocate_sequence_number(
                tenant_id, TICKET_SEGMENT, year
            )
            ticket_code = f"REQ-{year}-{ticket_seq:03d}"
        else:
            raise ConflictError("Nomor tiket tidak dapat diterbitkan, silakan coba lagi.")

        requires_tools = bool(service_type.requires_tools)
        pickup_status = (
            PICKUP_NOT_TAKEN if (requires_tools and items_payload) else PICKUP_NOT_REQUIRED
        )

        verifier = await self._resolve_verifier(
            tenant_id, payload, db_only=db_only_verifier
        )

        request = ServiceRequest(
            tenant_id=tenant_id,
            ticket_code=ticket_code,
            letter_no=letter_no,
            letter_year=year,
            service_type_id=service_type.id,
            category=service_type.category,
            service_code=service_type.code,
            service_label=service_type.label,
            title=payload["title"].strip(),
            applicant_name=payload["applicant_name"].strip(),
            applicant_id=payload["applicant_id"].strip(),
            applicant_batch=payload.get("applicant_batch") or None,
            applicant_email=payload.get("applicant_email") or None,
            applicant_phone=payload.get("applicant_phone") or None,
            applicant_org=payload.get("applicant_org") or None,
            requester_user_id=uuid.UUID(current_user.user_id) if current_user else None,
            org_unit_id=payload.get("org_unit_id"),
            room_id=payload.get("room_id"),
            scheduled_date=scheduled_date,
            scheduled_start=payload.get("scheduled_start"),
            scheduled_end=payload.get("scheduled_end"),
            form_data=payload.get("form_data") or {},
            verifier_user_id=verifier["verifier_user_id"],
            verifier_name=verifier["verifier_name"],
            verifier_email=verifier["verifier_email"],
            verifier_nip=verifier["verifier_nip"],
            nomor_surat_pengantar=payload.get("nomor_surat_pengantar") or None,
            approval_status=APPROVAL_PENDING,
            pickup_status=pickup_status,
            return_status=RETURN_NOT_RETURNED,
            liability_status=LIABILITY_NONE,
            is_practicum=service_type.code in PRACTICUM_SERVICE_CODES,
            status=(
                STATUS_PENDING_APPROVAL
                if service_type.needs_approval
                else STATUS_APPROVED
            ),
            tracking_token=secrets.token_urlsafe(32),
            submitted_at=datetime.now(UTC),
            created_by=uuid.UUID(current_user.user_id) if current_user else None,
        )
        if not service_type.needs_approval:
            request.approved_at = datetime.now(UTC)
        self.db.add(request)
        await self.db.flush()

        for item in items_payload:
            self.db.add(self._build_item(tenant_id, request.id, item))
        for assignee in payload.get("assignees") or []:
            self.db.add(
                ServiceRequestAssignee(
                    tenant_id=tenant_id,
                    request_id=request.id,
                    user_id=assignee.get("user_id"),
                    name=assignee["name"].strip(),
                    student_id=assignee.get("student_id") or None,
                    subject=assignee.get("subject") or None,
                )
            )
        for member in members_payload:
            self.db.add(
                ServiceRequestMember(
                    tenant_id=tenant_id,
                    request_id=request.id,
                    name=member["name"].strip(),
                    member_id=member.get("member_id") or None,
                    is_leader=bool(member.get("is_leader")),
                )
            )

        self._add_timeline(
            tenant_id,
            request.id,
            event_code="submitted",
            title=TIMELINE_TITLE["submitted"],
            description=f"Bukti pengajuan & nomor surat {letter_no} diterbitkan.",
            to_status=request.status,
            visibility=TIMELINE_PUBLIC,
            actor_name="Sistem",
        )
        if service_type.needs_approval:
            self._add_timeline(
                tenant_id,
                request.id,
                event_code="pending_approval",
                title=TIMELINE_TITLE["pending_approval"],
                description=(
                    "Menunggu verifikasi "
                    + (request.verifier_name or "dosen/kalab")
                    + "."
                ),
                to_status=request.status,
                visibility=TIMELINE_PUBLIC,
                actor_name="Sistem",
            )
        await self.db.flush()
        data = await self._serialize_detail(request, None)
        if include_tracking_token:
            # Token pelacakan hanya diberikan sekali, saat tiket dibuat —
            # detail tiket tidak pernah membocorkannya.
            data["tracking_token"] = request.tracking_token
        if service_type.needs_approval and service_type.approval_flow_id:
            try:
                await self._start_approval_chain(tenant_id, request, service_type)
            except Exception:  # noqa: BLE001 - alur gagal tidak boleh batalkan tiket
                logger.warning(
                    "Gagal memulai alur persetujuan untuk tiket %s", request.ticket_code
                )
        elif not service_type.needs_approval:
            # Layanan tanpa persetujuan langsung terbit suratnya.
            try:
                await self._issue_letter_for_request(tenant_id, request)
            except Exception:  # noqa: BLE001 - surat tidak boleh batalkan tiket
                logger.warning(
                    "Gagal menerbitkan surat untuk tiket %s", request.ticket_code
                )
        await self._notify_new_request(tenant_id, request, data)
        return data

    # -------------------------------------------------------- validation

    @staticmethod
    def _validated_field_order(order: list[str] | None) -> list[str]:
        """Validasi urutan blok isian form pengajuan."""
        try:
            return validate_field_order(order)
        except InvalidFieldOrderError as exc:
            raise BadRequestError(str(exc)) from exc

    @staticmethod
    def _validated_field_settings(settings: list[dict] | None) -> list[dict]:
        """Validasi metadata per pertanyaan form pengajuan."""
        try:
            return validate_field_settings(settings)
        except InvalidFieldSettingsError as exc:
            raise BadRequestError(str(exc)) from exc

    async def _assert_custom_answers(
        self, tenant_id: uuid.UUID, service_type: ServiceType, payload: dict[str, Any]
    ) -> None:
        """Tegakkan aturan validasi jawaban pertanyaan tambahan."""
        answers = (payload.get("form_data") or {}).get("custom_answers") or {}
        try:
            validate_custom_answers(service_type.field_settings, answers)
        except InvalidAnswersError as exc:
            raise BadRequestError(str(exc)) from exc
        await self._assert_uploaded_files(tenant_id, answers)

    async def _assert_uploaded_files(
        self, tenant_id: uuid.UUID, answers: dict[str, Any]
    ) -> None:
        """Pastikan berkas yang dirujuk benar-benar ada di tenant ini."""
        from sqlalchemy import select

        from app.modules.storage.models import StorageObject

        object_ids: list[str] = []
        for value in answers.values():
            items = value if isinstance(value, list) else [value]
            for item in items:
                if isinstance(item, dict) and item.get("object_id"):
                    object_ids.append(str(item["object_id"]))
        if not object_ids:
            return
        found = (
            await self.db.execute(
                select(StorageObject.id).where(
                    StorageObject.tenant_id == tenant_id,
                    StorageObject.id.in_([uuid.UUID(oid) for oid in object_ids]),
                )
            )
        ).scalars().all()
        if len(found) != len(set(object_ids)):
            raise BadRequestError("Lampiran yang dilampirkan tidak ditemukan.")

    @staticmethod
    def _assert_required_fields(service_type: ServiceType, payload: dict[str, Any]) -> None:
        """Tegakkan aturan wajib/opsional sesuai konfigurasi jenis layanan.

        Aturan bawaan modul (kolom ``NOT NULL``, jadwal wajib) tetap berlaku
        apa pun konfigurasi admin.
        """
        missing: list[str] = []
        for path, label in required_payload_paths(service_type.field_settings).items():
            value = payload.get(path)
            if value is None or (isinstance(value, str) and not value.strip()):
                missing.append(label)

        # Pertanyaan tambahan milik layanan ini: jawaban disimpan pada
        # ``form_data.custom_answers``.
        custom_answers = (payload.get("form_data") or {}).get("custom_answers") or {}
        for definition in required_custom_fields(service_type.field_settings, custom_answers):
            value = custom_answers.get(definition["key"])
            if value is None or (isinstance(value, str) and not value.strip()):
                missing.append(definition["label"])

        if missing:
            raise BadRequestError(
                "Isian berikut wajib diisi: " + ", ".join(missing) + "."
            )

    @staticmethod
    def _assert_schedule_window(service_type: ServiceType, scheduled_date: date) -> None:
        """Periksa batas waktu pengajuan tiap jenis layanan.

        ``min_days_before`` adalah jarak minimum (mis. 1 = minimal H-1) dan
        ``max_days_before`` batas atas jarak hari (None = tanpa batas atas).
        """
        today = datetime.now(UTC).date()
        distance = (scheduled_date - today).days
        min_days = service_type.min_days_before or 0
        max_days = service_type.max_days_before

        if distance < min_days:
            if min_days <= 1:
                raise BadRequestError(
                    f"Pengajuan '{service_type.label}' harus diajukan paling lambat "
                    f"H-{min_days} sebelum tanggal kegiatan."
                )
            raise BadRequestError(
                f"Pengajuan '{service_type.label}' harus diajukan minimal "
                f"{min_days} hari sebelum tanggal kegiatan."
            )

        if max_days is not None and distance > max_days:
            raise BadRequestError(
                f"Pengajuan '{service_type.label}' hanya bisa diajukan paling jauh "
                f"{max_days} hari sebelum tanggal kegiatan."
            )

    @staticmethod
    def _validate_members(
        service_type: ServiceType, members: list[dict[str, Any]]
    ) -> None:
        """Jenis layanan yang mewajibkan anggota tim harus punya anggota."""
        if service_type.requires_members and not members:
            raise BadRequestError(
                "Izin lembur kolektif wajib mencantumkan minimal satu anggota tim."
            )

    @staticmethod
    def _validate_item_pools(
        service_type: ServiceType, items: list[dict[str, Any]]
    ) -> None:
        """Alokasi stok item harus sama dengan alokasi jenis layanan."""
        expected = (service_type.pool or "").strip().lower() or None
        for item in items:
            pool = (item.get("pool") or "").strip().lower() or None
            name = item.get("item_name") or "barang"
            if expected is None:
                if pool is not None:
                    raise BadRequestError(
                        f"Jenis layanan '{service_type.label}' tidak memakai alokasi stok alat."
                    )
                continue
            if pool is None:
                item["pool"] = expected
                continue
            if pool != expected:
                raise BadRequestError(
                    f"Alokasi stok '{pool}' pada item '{name}' tidak sesuai jenis layanan "
                    f"'{service_type.label}' yang memakai alokasi '{expected}'."
                )

    async def _assert_room_available(
        self,
        tenant_id: uuid.UUID,
        *,
        room_id: uuid.UUID | None,
        scheduled_date: date | None,
        scheduled_start: time | None = None,
        scheduled_end: time | None = None,
        exclude_request_id: uuid.UUID | None = None,
        conflict_error: type[ConflictError] = ConflictError,
    ) -> None:
        """Pastikan ruang lab bebas pada jadwal tersebut (anti-bentrok)."""
        if room_id is None:
            return
        if scheduled_date is None:
            raise BadRequestError("Tanggal penggunaan wajib diisi bila ruang dipilih.")
        conflicts = await self.repo.find_room_conflicts(
            tenant_id,
            room_id=room_id,
            scheduled_date=scheduled_date,
            scheduled_start=scheduled_start,
            scheduled_end=scheduled_end,
            exclude_request_id=exclude_request_id,
        )
        if conflicts:
            other = conflicts[0]
            raise conflict_error(
                f"Ruang lab sudah dipakai pada jadwal tersebut oleh tiket {other.ticket_code}."
            )
        blocks = await self.repo.find_room_blocks(
            tenant_id,
            room_id=room_id,
            scheduled_date=scheduled_date,
            scheduled_start=scheduled_start,
            scheduled_end=scheduled_end,
        )
        if blocks:
            block = blocks[0]
            reason = f" ({block.reason})" if block.reason else ""
            raise conflict_error(f"Ruang lab sedang diblokir{reason} pada jadwal tersebut.")

    async def _applicant_recipients(
        self, tenant_id: uuid.UUID, request: ServiceRequest
    ) -> list[str]:
        """Tujuan email untuk pemohon tiket.

        Bila tiket dibuat oleh anggota yang sudah login, semua alamat email
        yang dicentangnya sebagai tujuan notifikasi dipakai. Selain itu
        memakai email pemohon yang diisi pada form layanan.
        """
        if request.requester_user_id:
            addresses = await MemberService(self.db).notification_emails(
                request.requester_user_id, tenant_id
            )
            if addresses:
                return addresses
        email = (request.applicant_email or "").strip()
        return [email] if email else []

    async def _notify_status_change(
        self,
        tenant_id: uuid.UUID,
        request: ServiceRequest,
        room_name: str | None,
        status_label: str,
        note: str | None = None,
        download_url: str | None = None,
        additional_url: str | None = None,
    ) -> None:
        """Kirim email perubahan status ke pemohon (bila emailnya diisi).

        Bila surat sudah terbit, email memakai template keberhasilan yang
        memuat tautan unduh surat.
        """
        recipients = await self._applicant_recipients(tenant_id, request)
        if not recipients:
            return
        base_url = await public_base_url(tenant_id)
        payload = await self._email_payload(request, room_name)
        payload["status_label"] = status_label
        payload["note"] = note
        track_url = f"{base_url}/public/track?kode={request.ticket_code}"
        for recipient in recipients:
            try:
                if download_url:
                    await self.notifications.send_approval_success(
                        tenant_id,
                        recipient=recipient,
                        request_data=payload,
                        track_url=track_url,
                        download_url=download_url,
                        additional_url=additional_url,
                    )
                else:
                    await self.notifications.send_status_update(
                        tenant_id,
                        recipient=recipient,
                        request_data=payload,
                        track_url=track_url,
                    )
            except Exception:  # noqa: BLE001 - notifikasi tidak boleh fatal
                logger.warning(
                    "Gagal mengirim email status untuk tiket %s", request.ticket_code
                )

    async def _notify_new_request(
        self, tenant_id: uuid.UUID, request: ServiceRequest, data: dict[str, Any]
    ) -> None:
        """Kirim email yang menyertaini tiket baru.

        Kegagalan email tidak pernah menggagalkan pembuatan tiket — hasilnya
        hanya tercatat di ``email_logs``.
        """
        if request.verifier_email and request.approval_status == APPROVAL_PENDING:
            if request.approval_request_id is not None:
                # Tiket memakai alur berjenjang — email persetujuan dikirim
                # oleh mesin alur, satu email per approver pada tiap tahap.
                pass
            else:
                try:
                    await self.send_approval_email(tenant_id, request.id)
                except Exception:  # noqa: BLE001 - notifikasi tidak boleh fatal
                    logger.warning(
                        "Gagal mengirim email verifikasi untuk tiket %s", request.ticket_code
                    )
        if request.applicant_email or request.requester_user_id:
            try:
                await self.send_ticket_issued_email(tenant_id, request.id)
            except Exception:  # noqa: BLE001 - notifikasi tidak boleh fatal
                logger.warning(
                    "Gagal mengirim email bukti pengajuan untuk tiket %s",
                    request.ticket_code,
                )

    # ------------------------------------------- email & approval one-click

    async def _start_approval_chain(
        self,
        tenant_id: uuid.UUID,
        request: ServiceRequest,
        service_type: ServiceType,
    ) -> None:
        """Mulai alur persetujuan berjenjang untuk sebuah tiket.

        Alur diambil dari ``service_types.approval_flow_id`` sehingga tiap
        layanan punya jalur persetujuan sendiri. Setiap approver pada
        tahap berjalan menerima emailnya sendiri.
        """
        from app.api.deps import CurrentUser
        from app.modules.approvals.service import ApprovalService

        approvals = ApprovalService(self.db)
        actor = (
            CurrentUser(user_id=str(request.requester_user_id), tenant_id=str(tenant_id))
            if request.requester_user_id
            else None
        )
        context = await self._approval_context(tenant_id, request)
        result = await approvals.start_request(
            tenant_id,
            {
                "flow_id": str(service_type.approval_flow_id),
                "entity_type": "service_request",
                "entity_id": str(request.id),
                "requester_user_id": (
                    str(request.requester_user_id) if request.requester_user_id else None
                ),
                "requester_unit_id": str(request.org_unit_id) if request.org_unit_id else None,
                "subject_unit_id": await self._subject_unit_id(tenant_id, request),
                "context": context,
            },
            actor,  # type: ignore[arg-type]
        )
        request.approval_request_id = uuid.UUID(str(result["id"]))
        await self.db.flush()
        # Email + notifikasi in-app untuk approver tahap pertama sudah dikirim
        # oleh `start_request` di modul approvals.

    async def _subject_unit_id(
        self, tenant_id: uuid.UUID, request: ServiceRequest
    ) -> str | None:
        """Unit pemilik ruang yang dipakai — cakupannya untuk tahap kepala lab.

        Ruanglah yang menentukan siapa yang menandatangani, jadi alur
        persetujuan memakai unit pemilik ruang sebagai cakupan tahap kepala
        laboratorium.
        """
        if request.room_id is None:
            return str(request.org_unit_id) if request.org_unit_id else None
        from sqlalchemy import select

        from app.modules.rooms.models import Room

        org_unit_id = (
            await self.db.execute(
                select(Room.org_unit_id).where(
                    Room.id == request.room_id, Room.tenant_id == tenant_id
                )
            )
        ).scalar_one_or_none()
        if org_unit_id is not None:
            return str(org_unit_id)
        return str(request.org_unit_id) if request.org_unit_id else None

    async def _approval_context(
        self, tenant_id: uuid.UUID, request: ServiceRequest
    ) -> dict[str, Any]:
        """Ringkasan tiket yang ikut di email persetujuan."""
        payload = await self._email_payload(request, None)
        return {
            "ticket_code": request.ticket_code,
            "letter_no": request.letter_no,
            "service_label": request.service_label,
            "applicant_name": request.applicant_name,
            "applicant_id": request.applicant_id,
            "applicant_org": request.applicant_org,
            "title": request.title,
            "scheduled_date": payload.get("scheduled_date"),
            "scheduled_time": payload.get("scheduled_time"),
            "items_summary": payload.get("items_summary"),
            "service_request_id": str(request.id),
            "verifier_user_id": (
                str(request.verifier_user_id) if request.verifier_user_id else None
            ),
        }

    async def _email_payload(
        self, request: ServiceRequest, room_name: str | None
    ) -> dict[str, Any]:
        """Data ringkas yang dipakai template email."""
        items = await self.repo.list_items(request.tenant_id, request.id)
        scheduled_time = ""
        if request.scheduled_start and request.scheduled_end:
            scheduled_time = (
                f"{request.scheduled_start.strftime('%H:%M')} - "
                f"{request.scheduled_end.strftime('%H:%M')}"
            )
        elif request.scheduled_start:
            scheduled_time = request.scheduled_start.strftime("%H:%M")
        items_summary = ", ".join(
            f"{item.item_name} x{float(item.quantity):g}" for item in items
        )
        return {
            "ticket_code": request.ticket_code,
            "letter_no": request.letter_no,
            "service_label": request.service_label,
            "applicant_name": request.applicant_name,
            "applicant_id": request.applicant_id,
            "applicant_org": request.applicant_org,
            "title": request.title,
            "room_name": room_name,
            "scheduled_date": (
                request.scheduled_date.isoformat() if request.scheduled_date else None
            ),
            "scheduled_time": scheduled_time or None,
            "items_summary": items_summary or None,
            "verifier_name": request.verifier_name,
        }

    async def issue_approval_tokens(
        self,
        tenant_id: uuid.UUID,
        request_id: uuid.UUID,
        *,
        ttl_hours: int = APPROVAL_TOKEN_TTL_HOURS,
    ) -> dict[str, str]:
        """Terbitkan dua token sekali-pakai (setujui & tolak) untuk satu tiket."""
        expires_at = datetime.now(UTC) + timedelta(hours=ttl_hours)
        tokens: dict[str, str] = {}
        for action in ("approve", "reject"):
            token = secrets.token_urlsafe(32)
            await self.repo.add_approval_token(
                tenant_id,
                request_id,
                token=token,
                action=action,
                expires_at=expires_at,
            )
            tokens[action] = token
        return tokens

    async def send_approval_email(
        self,
        tenant_id: uuid.UUID,
        request_id: uuid.UUID,
        *,
        recipient: str | None = None,
    ) -> bool:
        """Kirim (atau kirim ulang) email verifikasi ke dosen/kalab.

        Mengembalikan True bila email benar-benar terkirim.
        """
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        target = (recipient or request.verifier_email or "").strip()
        if not target:
            raise BadRequestError("Email verifikator belum tersedia pada tiket ini.")

        tokens = await self.issue_approval_tokens(tenant_id, request.id)
        base_url = await public_base_url(tenant_id)
        payload = await self._email_payload(request, room_name)
        return await self.notifications.send_approval_request(
            tenant_id,
            recipient=target,
            request_data=payload,
            approve_url=(
                f"{base_url}/public/approvals/one-click?token={tokens['approve']}&action=approve"
            ),
            reject_url=(
                f"{base_url}/public/approvals/one-click?token={tokens['reject']}&action=reject"
            ),
        )

    async def send_ticket_issued_email(self, tenant_id: uuid.UUID, request_id: uuid.UUID) -> bool:
        """Kirim bukti pengajuan kepada pemohon (bila emailnya diisi)."""
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        recipients = await self._applicant_recipients(tenant_id, request)
        if not recipients:
            return False
        base_url = await public_base_url(tenant_id)
        payload = await self._email_payload(request, room_name)
        sent = False
        for recipient in recipients:
            sent = await self.notifications.send_ticket_issued(
                tenant_id,
                recipient=recipient,
                request_data=payload,
                track_url=f"{base_url}/public/track?kode={request.ticket_code}",
            ) or sent
        return sent

    async def approval_token_info(
        self, tenant_id: uuid.UUID, token: str
    ) -> dict[str, Any]:
        """Ringkasan tiket untuk halaman konfirmasi persetujuan satu-klik."""
        row = await self.repo.get_approval_token(tenant_id, token)
        if row is None:
            raise NotFoundError("Tautan persetujuan tidak ditemukan atau sudah tidak berlaku.")
        if row.used_at is not None:
            raise BadRequestError("Tautan persetujuan ini sudah pernah digunakan.")
        if row.expires_at <= datetime.now(UTC):
            raise BadRequestError("Tautan persetujuan ini sudah kedaluwarsa.")

        request_row = await self.repo.get_request(tenant_id, row.request_id)
        if request_row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = request_row
        payload = await self._email_payload(request, room_name)
        return {
            "action": row.action,
            "expires_at": row.expires_at.isoformat(),
            "ticket_code": request.ticket_code,
            "letter_no": request.letter_no,
            "service_label": request.service_label,
            "applicant_name": request.applicant_name,
            "title": request.title,
            "scheduled_date": payload["scheduled_date"],
            "scheduled_time": payload["scheduled_time"],
            "room_name": room_name,
            "items_summary": payload["items_summary"],
            "approval_status": request.approval_status,
        }

    async def apply_one_click(
        self,
        tenant_id: uuid.UUID,
        token: str,
        action: str,
        note: str | None = None,
    ) -> dict[str, Any]:
        """Terapkan aksi setujui/tolak dari tautan email (tanpa login)."""
        if action not in ("approve", "reject"):
            raise BadRequestError("Aksi persetujuan tidak dikenal.")
        row = await self.repo.get_approval_token(tenant_id, token)
        if row is None:
            raise NotFoundError("Tautan persetujuan tidak ditemukan atau sudah tidak berlaku.")
        if row.used_at is not None:
            raise BadRequestError("Tautan persetujuan ini sudah pernah digunakan.")
        if row.expires_at <= datetime.now(UTC):
            raise BadRequestError("Tautan persetujuan ini sudah kedaluwarsa.")
        if row.action != action:
            raise BadRequestError(
                "Tautan persetujuan tidak cocok dengan aksi yang diminta."
            )

        if action == "approve":
            await self.approve_request(tenant_id, row.request_id, note)
        else:
            await self.reject_request(tenant_id, row.request_id, note or "Ditolak via email.")

        row.used_at = datetime.now(UTC)
        await self.db.flush()
        return await self.get_request(tenant_id, row.request_id)

    def _build_item(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID, item: dict[str, Any]
    ) -> ServiceRequestItem:
        return ServiceRequestItem(
            tenant_id=tenant_id,
            request_id=request_id,
            asset_item_id=item.get("asset_item_id"),
            asset_unit_id=item.get("asset_unit_id"),
            item_code=item.get("item_code") or None,
            item_name=item["item_name"].strip(),
            item_type=item.get("item_type") or "Alat",
            pool=item.get("pool") or None,
            quantity=Decimal(str(item.get("quantity") or 1)),
            unit=item.get("unit") or "unit",
            condition_required=item.get("condition_required") or "good",
        )

    async def update_request(
        self,
        tenant_id: uuid.UUID,
        request_id: uuid.UUID,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        if request.status in (STATUS_CLOSED, STATUS_CANCELLED, STATUS_REJECTED):
            raise BadRequestError("Tiket yang sudah ditutup tidak dapat diubah.")

        for field in (
            "title",
            "room_id",
            "scheduled_date",
            "scheduled_start",
            "scheduled_end",
            "applicant_email",
            "applicant_phone",
            "nomor_surat_pengantar",
        ):
            if field in payload and payload[field] is not None:
                setattr(request, field, payload[field])

        if payload.get("verifier_user_id") is not None:
            verifier = await self._resolve_verifier(
                tenant_id, payload, db_only=False
            )
            request.verifier_user_id = verifier["verifier_user_id"]
            request.verifier_name = verifier["verifier_name"]
            request.verifier_email = verifier["verifier_email"]
            request.verifier_nip = verifier["verifier_nip"]
        else:
            for field in ("verifier_name", "verifier_email"):
                if field in payload and payload[field] is not None:
                    setattr(request, field, payload[field])

        await self.db.flush()
        return await self._serialize_detail(request, room_name)

    async def add_item(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID, item: dict[str, Any]
    ) -> dict[str, Any]:
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        if request.pickup_status == PICKUP_TAKEN:
            raise BadRequestError(
                "Bahan susulan hanya bisa ditambahkan sebelum alat diserahkan."
            )
        service_type = await self.repo.get_service_type(tenant_id, request.service_type_id)
        if service_type is not None:
            self._validate_item_pools(service_type, [item])
        item_row = self._build_item(tenant_id, request.id, item)
        item_row.origin = ITEM_ORIGIN_ADDITIONAL
        item_row.revision_no = request.revision_no
        self.db.add(item_row)
        request.liability_status = LIABILITY_PENDING
        await self.db.flush()
        if request.approval_status == APPROVAL_APPROVED:
            # Tiket sudah disetujui — stok/unit langsung dikunci supaya isi
            # inventaris tetap sinkron dengan barang susulan ini.
            await self._reserve_request_assets(tenant_id, request, [item_row])
        return await self._serialize_detail(request, room_name)

    async def delete_item(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID, item_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        item = await self.repo.get_item(tenant_id, request.id, item_id)
        if item is None:
            raise NotFoundError("Item tidak ditemukan pada tiket ini.")
        if item.status != ITEM_REQUESTED:
            raise BadRequestError("Item yang sudah diserahkan tidak dapat dihapus.")
        await self.db.delete(item)
        await self.db.flush()
        return await self._serialize_detail(request, room_name)

    # --------------------------------------------- reservasi alat & stok

    async def _reserve_request_assets(
        self,
        tenant_id: uuid.UUID,
        request: ServiceRequest,
        items: list[ServiceRequestItem],
    ) -> dict[str, int]:
        """Kunci unit fisik dan stok untuk tiket yang disetujui."""
        summary = {"units": 0, "stocks": 0}
        actor_id = request.requester_user_id or request.created_by
        for item in items:
            if item.asset_unit_id:
                await self.assets.reserve_unit(tenant_id, item.asset_unit_id)
                summary["units"] += 1
                continue
            if not item.asset_item_id:
                continue
            tracking_mode = await self.assets.get_item_tracking_mode(
                tenant_id, item.asset_item_id
            )
            if tracking_mode in (TRACKING_QUANTITY, TRACKING_CONSUMABLE):
                stock_id = await self.assets.reserve_item_stock(
                    tenant_id,
                    item.asset_item_id,
                    item.quantity,
                    actor_id=actor_id,
                    ref_id=request.id,
                    notes=f"Reservasi tiket {request.ticket_code}",
                )
                item.asset_stock_id = stock_id
                summary["stocks"] += 1
                continue
            # Barang bertracking individual: yang dikunci adalah unit fisiknya,
            # sebanyak jumlah yang diminta — jadi inventaris tampil terkunci
            # sesuai nama barang dan jumlahnya.
            summary["units"] += await self._allocate_item_units(tenant_id, request, item)
        return summary

    async def _allocate_item_units(
        self,
        tenant_id: uuid.UUID,
        request: ServiceRequest,
        item: ServiceRequestItem,
    ) -> int:
        """Kunci unit fisik untuk satu item sesuai jumlah yang diminta."""
        if not item.asset_item_id:
            return 0
        allocations = [
            row
            for row in await self.repo.list_item_units(tenant_id, request.id)
            if row.item_id == item.id
        ]
        need = int(item.quantity) - len(allocations)
        if need <= 0:
            return 0
        excluded = {row.asset_unit_id for row in allocations if row.asset_unit_id}
        units = await self.assets.reserve_units_for_item(
            tenant_id,
            item.asset_item_id,
            need,
            exclude_unit_ids=excluded,
        )
        for unit in units:
            self.db.add(
                ServiceRequestItemUnit(
                    tenant_id=tenant_id,
                    request_id=request.id,
                    item_id=item.id,
                    asset_unit_id=unit.id,
                    status=UNIT_ALLOC_RESERVED,
                )
            )
        await self.db.flush()
        return len(units)

    async def _release_request_assets(
        self,
        tenant_id: uuid.UUID,
        request: ServiceRequest,
        items: list[ServiceRequestItem],
    ) -> dict[str, int]:
        """Lepas kunci unit & stok (tiket ditolak/dibatalkan)."""
        summary = {"units": 0, "stocks": 0}
        actor_id = request.requester_user_id or request.created_by
        for allocation in await self.repo.list_item_units(tenant_id, request.id):
            if allocation.asset_unit_id is None:
                await self.db.delete(allocation)
                continue
            unit = await self.assets.get_unit(tenant_id, allocation.asset_unit_id)
            if unit is not None and unit.lifecycle_status == LIFECYCLE_RESERVED:
                await self.assets.release_unit(tenant_id, allocation.asset_unit_id)
                summary["units"] += 1
            await self.db.delete(allocation)
        await self.db.flush()
        for item in items:
            if item.asset_unit_id:
                unit = await self.assets.get_unit(tenant_id, item.asset_unit_id)
                if unit is not None and unit.lifecycle_status == LIFECYCLE_RESERVED:
                    await self.assets.release_unit(tenant_id, item.asset_unit_id)
                    summary["units"] += 1
                continue
            if item.asset_stock_id:
                await self.assets.release_item_stock(
                    tenant_id,
                    item.asset_stock_id,
                    item.quantity,
                    actor_id=actor_id,
                    ref_id=request.id,
                    notes=f"Pelepasan reservasi tiket {request.ticket_code}",
                )
                item.asset_stock_id = None
                summary["stocks"] += 1
        return summary

    @staticmethod
    def _reservation_description(
        reserved: dict[str, int], request: ServiceRequest
    ) -> str:
        """Deskripsi timeline yang menyatakan apa yang benar-benar dikunci."""
        parts: list[str] = []
        if request.room_id:
            parts.append("jadwal ruang dikunci")
        if reserved.get("units"):
            parts.append(f"{reserved['units']} unit alat dikunci")
        if reserved.get("stocks"):
            parts.append(f"{reserved['stocks']} stok bahan dikunci")
        if not parts:
            return "Disetujui tanpa reservasi alat."
        return "Disetujui. " + ", ".join(parts) + "."

    async def approve_request(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID, note: str | None = None
    ) -> dict[str, Any]:
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        if request.approval_status != APPROVAL_PENDING:
            raise BadRequestError("Tiket ini sudah diproses.")

        # Anti-bentrok: jadwal ruang dicek ulang tepat sebelum persetujuan,
        # karena tiket lain bisa saja disetujui setelah tiket ini dibuat.
        await self._assert_room_available(
            tenant_id,
            room_id=request.room_id,
            scheduled_date=request.scheduled_date,
            scheduled_start=request.scheduled_start,
            scheduled_end=request.scheduled_end,
            exclude_request_id=request.id,
            conflict_error=ScheduleConflict,
        )

        items = await self.repo.list_items(tenant_id, request.id)
        reserved = await self._reserve_request_assets(tenant_id, request, items)

        request.approval_status = APPROVAL_APPROVED
        request.approved_at = datetime.now(UTC)
        request.rejection_reason = None
        request.status = STATUS_APPROVED
        self._add_timeline(
            tenant_id,
            request.id,
            event_code="approved",
            title=TIMELINE_TITLE["approved"],
            description=note or self._reservation_description(reserved, request),
            from_status=STATUS_PENDING_APPROVAL,
            to_status=STATUS_APPROVED,
            visibility=TIMELINE_PUBLIC,
            actor_name="Verifikator",
        )
        await self.db.flush()
        download_url = await self._issue_letter_for_request(tenant_id, request, room_name)
        await self._notify_status_change(
            tenant_id,
            request,
            room_name,
            "Disetujui",
            download_url=download_url,
            additional_url=await self._additional_items_url(tenant_id, request),
        )
        return await self._serialize_detail(request, room_name)

    async def reject_request(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID, reason: str
    ) -> dict[str, Any]:
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        if request.approval_status != APPROVAL_PENDING:
            raise BadRequestError("Tiket ini sudah diproses.")
        items = await self.repo.list_items(tenant_id, request.id)
        released = await self._release_request_assets(tenant_id, request, items)
        request.approval_status = APPROVAL_REJECTED
        request.rejection_reason = reason.strip()
        request.rejected_at = datetime.now(UTC)
        request.status = STATUS_REJECTED
        request.closed_at = datetime.now(UTC)
        self._add_timeline(
            tenant_id,
            request.id,
            event_code="rejected",
            title=TIMELINE_TITLE["rejected"],
            description=request.rejection_reason,
            from_status=STATUS_PENDING_APPROVAL,
            to_status=STATUS_REJECTED,
            visibility=TIMELINE_PUBLIC,
            actor_name="Verifikator",
        )
        if released["units"] or released["stocks"]:
            self._add_timeline(
                tenant_id,
                request.id,
                event_code="note",
                title=TIMELINE_TITLE["note"],
                description=(
                    f"Reservasi dilepas: {released['units']} unit alat, "
                    f"{released['stocks']} stok bahan."
                ),
                to_status=STATUS_REJECTED,
                visibility=TIMELINE_PUBLIC,
                actor_name="Sistem",
            )
        await self.db.flush()
        await self._notify_status_change(
            tenant_id, request, room_name, "Ditolak", request.rejection_reason
        )
        return await self._serialize_detail(request, room_name)

    async def cancel_request(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID, reason: str | None = None
    ) -> dict[str, Any]:
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        if request.status in (STATUS_CLOSED, STATUS_CANCELLED):
            raise BadRequestError("Tiket sudah dibatalkan atau ditutup.")
        items = await self.repo.list_items(tenant_id, request.id)
        released = await self._release_request_assets(tenant_id, request, items)
        previous_status = request.status
        request.approval_status = APPROVAL_CANCELLED
        request.status = STATUS_CANCELLED
        request.closed_at = datetime.now(UTC)
        self._add_timeline(
            tenant_id,
            request.id,
            event_code="cancelled",
            title=TIMELINE_TITLE["cancelled"],
            description=reason or "Tiket dibatalkan (ganti jadwal/ruang).",
            from_status=previous_status,
            to_status=STATUS_CANCELLED,
            visibility=TIMELINE_PUBLIC,
            actor_name="Verifikator",
        )
        if released["units"] or released["stocks"]:
            self._add_timeline(
                tenant_id,
                request.id,
                event_code="note",
                title=TIMELINE_TITLE["note"],
                description=(
                    f"Jadwal ruang dilepas, {released['units']} unit alat dan "
                    f"{released['stocks']} stok bahan dikembalikan ke posisi tersedia."
                ),
                to_status=STATUS_CANCELLED,
                visibility=TIMELINE_PUBLIC,
                actor_name="Sistem",
            )
        await self.db.flush()
        return await self._serialize_detail(request, room_name)

    async def pickup_request(
        self,
        tenant_id: uuid.UUID,
        request_id: uuid.UUID,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        if request.approval_status != APPROVAL_APPROVED:
            raise BadRequestError("Tiket harus disetujui sebelum serah terima.")
        if request.pickup_status == PICKUP_TAKEN:
            raise BadRequestError("Alat sudah diserahkan.")

        items = await self.repo.list_items(tenant_id, request.id)
        requested_pickup_status = payload.get("pickup_status")
        if requested_pickup_status == PICKUP_NOT_REQUIRED:
            # Petugas menandai pengajuan ini sebagai pengajuan tanpa alat.
            request.pickup_status = PICKUP_NOT_REQUIRED
            request.picked_up_at = None
            request.pickup_note = payload.get("note") or None
            request.liability_status = LIABILITY_NONE
            self._add_timeline(
                tenant_id,
                request.id,
                event_code="note",
                title=TIMELINE_TITLE["note"],
                description="Pengajuan ditandai tanpa alat (tidak ada serah terima).",
                to_status=request.status,
                visibility=TIMELINE_PUBLIC,
                actor_name="Aslab",
            )
            await self.db.flush()
            return await self._serialize_detail(request, room_name)

        if not items:
            # Tidak ada alat yang diserahkan — status "Tanpa Alat".
            request.pickup_status = PICKUP_NOT_REQUIRED
            request.picked_up_at = None
            request.pickup_note = payload.get("note") or None
            request.liability_status = LIABILITY_NONE
            self._add_timeline(
                tenant_id,
                request.id,
                event_code="note",
                title=TIMELINE_TITLE["note"],
                description="Pengajuan tanpa alat (status: Tanpa Alat).",
                to_status=request.status,
                visibility=TIMELINE_PUBLIC,
                actor_name="Aslab",
            )
            await self.db.flush()
            return await self._serialize_detail(request, room_name)

        # Serah terima boleh per item: petugas menyerahkan sebagian alat dulu,
        # sisanya menyusul. Tanpa rincian, seluruh alat diserahkan sekaligus.
        plan = self._pickup_plan(items, payload.get("items") or [])
        if not plan:
            raise BadRequestError("Tidak ada alat yang perlu diserahkan.")

        handed_over = 0
        for item, quantity in plan:
            item.released_qty = item.released_qty + quantity
            item.status = (
                ITEM_RELEASED if item.released_qty >= item.quantity else ITEM_REQUESTED
            )
            handed_over += 1
            await self._borrow_allocated_units(tenant_id, request, item, quantity)
            if item.asset_unit_id:
                await self.assets.mark_unit_borrowed(tenant_id, item.asset_unit_id)

        complete = all(
            item.released_qty >= item.quantity
            for item in items
            if item.status != ITEM_REJECTED
        )
        request.pickup_note = payload.get("note") or None
        if complete:
            request.pickup_status = PICKUP_TAKEN
            request.picked_up_at = datetime.now(UTC)
            request.liability_status = LIABILITY_PENDING
            request.status = STATUS_PICKED_UP
            self._add_timeline(
                tenant_id,
                request.id,
                event_code="picked_up",
                title=TIMELINE_TITLE["picked_up"],
                description=payload.get("note")
                or "Alat diserahkan ke pemohon (status: Sudah Diambil).",
                from_status=STATUS_APPROVED,
                to_status=STATUS_PICKED_UP,
                visibility=TIMELINE_PUBLIC,
                actor_name="Aslab",
            )
        else:
            # Sebagian alat keluar — tiket tetap terbuka untuk sisanya.
            request.liability_status = LIABILITY_PENDING
            self._add_timeline(
                tenant_id,
                request.id,
                event_code="picked_up",
                title=TIMELINE_TITLE["picked_up"],
                description=(
                    payload.get("note")
                    or f"{handed_over} jenis alat diserahkan sebagian; sisanya menyusul."
                ),
                to_status=request.status,
                visibility=TIMELINE_PUBLIC,
                actor_name="Aslab",
            )
        await self.db.flush()
        return await self._serialize_detail(request, room_name)

    @staticmethod
    def _pickup_plan(
        items: list[ServiceRequestItem], payload_items: list[dict[str, Any]]
    ) -> list[tuple[ServiceRequestItem, Decimal]]:
        """Rencana serah terima per item.

        ``payload_items`` berisi ``{item_id, quantity}``. Bila kosong, seluruh
        alat yang belum diserahkan dianggap diserahkan sekaligus.
        """
        plan: list[tuple[ServiceRequestItem, Decimal]] = []
        if payload_items:
            entries = {str(entry.get("item_id")): entry for entry in payload_items}
            for item in items:
                entry = entries.get(str(item.id))
                if entry is None:
                    continue
                quantity = Decimal(str(entry.get("quantity") or 0))
                if quantity <= 0:
                    continue
                remaining = Decimal(str(item.quantity)) - Decimal(str(item.released_qty))
                if quantity > remaining:
                    raise BadRequestError(
                        f"Jumlah '{item.item_name}' yang diserahkan melebihi sisa alat."
                    )
                plan.append((item, quantity))
            return plan
        for item in items:
            remaining = Decimal(str(item.quantity)) - Decimal(str(item.released_qty))
            if remaining > 0:
                plan.append((item, remaining))
        return plan

    async def _borrow_allocated_units(
        self,
        tenant_id: uuid.UUID,
        request: ServiceRequest,
        item: ServiceRequestItem,
        quantity: Decimal,
    ) -> None:
        """Tandai unit inventaris yang keluar sebagai sedang dipinjam."""
        allocations = [
            row
            for row in await self.repo.list_item_units(tenant_id, request.id)
            if row.item_id == item.id and row.status == UNIT_ALLOC_RESERVED
        ]
        remaining = int(quantity)
        for allocation in allocations:
            if remaining <= 0:
                break
            if allocation.asset_unit_id is not None:
                await self.assets.mark_unit_borrowed(tenant_id, allocation.asset_unit_id)
            allocation.status = UNIT_ALLOC_BORROWED
            remaining -= 1
        await self.db.flush()

    async def _release_borrowed_units(
        self,
        tenant_id: uuid.UUID,
        request: ServiceRequest,
        item: ServiceRequestItem,
        quantity: int,
        condition: str,
    ) -> None:
        """Lepas unit inventaris yang sudah dikembalikan pemohon."""
        allocations = [
            row
            for row in await self.repo.list_item_units(tenant_id, request.id)
            if row.item_id == item.id and row.status == UNIT_ALLOC_BORROWED
        ]
        remaining = int(quantity)
        for allocation in allocations:
            if remaining <= 0:
                break
            if allocation.asset_unit_id is not None:
                await self.assets.apply_returned_condition(
                    tenant_id, allocation.asset_unit_id, condition
                )
            allocation.status = UNIT_ALLOC_RETURNED
            remaining -= 1
        await self.db.flush()

    async def return_request(
        self,
        tenant_id: uuid.UUID,
        request_id: uuid.UUID,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row

        items = await self.repo.list_items(tenant_id, request.id)
        if not items:
            raise BadRequestError("Tiket ini tidak memiliki alat untuk dikembalikan.")
        if not any(item.released_qty > 0 for item in items):
            raise BadRequestError("Alat belum diserahkan ke pemohon.")

        fallback_condition = payload.get("condition") or "good"
        claimed_completeness = payload.get("completeness") or RETURN_COMPLETE
        payload_items = list(payload.get("items") or [])
        entries: dict[str, dict[str, Any]] = {
            str(entry.get("item_id")): entry for entry in payload_items
        }

        # Rencana pengembalian dihitung lebih dulu supaya ketidaksesuaian
        # jumlah tidak meninggalkan perubahan setengah jadi. ``returned_qty``
        # adalah jumlah yang kembali pada sesi ini, bukan total kumulatif.
        plan: list[tuple[ServiceRequestItem, Decimal, str]] = []
        incomplete = False
        for item in items:
            entry = entries.get(str(item.id))
            quantity = Decimal(str(item.quantity))
            already = Decimal(str(item.returned_qty))
            if entry is None:
                # Tidak ada rincian per item: sisa alat dianggap kembali
                # dengan kondisi pada level tiket (kompatibilitas lama).
                returned_qty = Decimal("0") if payload_items else quantity - already
                condition = fallback_condition
            else:
                returned_qty = Decimal(str(entry.get("returned_qty") or 0))
                condition = entry.get("condition") or fallback_condition
            if returned_qty < 0:
                raise BadRequestError("Jumlah yang dikembalikan tidak boleh negatif.")
            if returned_qty > quantity - already:
                raise BadRequestError(
                    "Jumlah yang dikembalikan melebihi jumlah alat yang dipinjam."
                )
            if already + returned_qty < quantity:
                incomplete = True
            plan.append((item, returned_qty, condition))

        derived_completeness = RETURN_INCOMPLETE if incomplete else RETURN_COMPLETE
        if claimed_completeness == RETURN_COMPLETE and derived_completeness == RETURN_INCOMPLETE:
            raise BadRequestError(
                "Jumlah alat yang kembali tidak lengkap; kelengkapan tidak dapat "
                "dinyatakan lengkap."
            )
        completeness = derived_completeness

        all_good = all(condition == "good" for _, _, condition in plan)
        for item, returned_qty, condition in plan:
            if returned_qty > 0:
                item.returned_qty = Decimal(str(item.returned_qty)) + returned_qty
                item.status = ITEM_RETURNED
                item.unit_condition = condition
            elif item.released_qty > 0 and item.status != ITEM_RETURNED:
                # Barang yang masih ada di tangan pemohon tetap berstatus
                # "diserahkan"; barang yang belum keluar tidak diubah.
                item.status = ITEM_RELEASED
            if item.asset_unit_id and returned_qty > 0:
                await self.assets.apply_returned_condition(
                    tenant_id, item.asset_unit_id, condition
                )
            if item.asset_stock_id and returned_qty > 0:
                await self.assets.release_item_stock(
                    tenant_id,
                    item.asset_stock_id,
                    returned_qty,
                    actor_id=request.requester_user_id or request.created_by,
                    ref_id=request.id,
                    notes=f"Pengembalian tiket {request.ticket_code}",
                )
            if returned_qty > 0:
                await self._release_borrowed_units(
                    tenant_id, request, item, int(returned_qty), condition
                )

        request.return_status = completeness
        request.returned_at = datetime.now(UTC)
        request.return_note = payload.get("note") or None
        request.liability_status = (
            LIABILITY_COMPLETE
            if completeness == RETURN_COMPLETE and all_good
            else LIABILITY_PENDING
        )
        request.status = STATUS_RETURNED if completeness == RETURN_COMPLETE else STATUS_PICKED_UP
        self._add_timeline(
            tenant_id,
            request.id,
            event_code=(
                "returned" if completeness == RETURN_COMPLETE else "returned_incomplete"
            ),
            title=TIMELINE_TITLE[
                "returned" if completeness == RETURN_COMPLETE else "returned_incomplete"
            ],
            description=payload.get("note") or RETURN_LABEL[completeness],
            from_status=STATUS_PICKED_UP,
            to_status=request.status,
            visibility=TIMELINE_PUBLIC,
            actor_name="Aslab",
        )
        if request.liability_status == LIABILITY_COMPLETE:
            self._add_timeline(
                tenant_id,
                request.id,
                event_code="liability_settled",
                title=TIMELINE_TITLE["liability_settled"],
                description="Tanggungan pemohon dinyatakan komplit.",
                to_status=request.status,
                visibility=TIMELINE_PUBLIC,
                actor_name="Aslab",
            )
        else:
            damaged = [
                condition for _, _, condition in plan if condition != "good"
            ]
            detail = (
                "Sebagian alat belum kembali"
                if completeness == RETURN_INCOMPLETE
                else "Ada alat yang kembali dalam kondisi rusak/hilang"
            )
            self._add_timeline(
                tenant_id,
                request.id,
                event_code="note",
                title=TIMELINE_TITLE["note"],
                description=(
                    f"{detail} ({', '.join(sorted(set(damaged)))}). "
                    "Tanggungan pemohon belum komplit."
                ),
                to_status=request.status,
                visibility=TIMELINE_PUBLIC,
                actor_name="Aslab",
            )
        await self.db.flush()
        return await self._serialize_detail(request, room_name)

    async def complete_practicum(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        request.practicum_completed = True
        request.liability_status = LIABILITY_COMPLETE
        request.status = STATUS_CLOSED
        request.closed_at = datetime.now(UTC)
        self._add_timeline(
            tenant_id,
            request.id,
            event_code="practicum_completed",
            title=TIMELINE_TITLE["practicum_completed"],
            description="Praktikum selesai dikonfirmasi; tanggungan komplit.",
            from_status=request.status,
            to_status=STATUS_CLOSED,
            visibility=TIMELINE_PUBLIC,
            actor_name="Aslab",
        )
        await self.db.flush()
        return await self._serialize_detail(request, room_name)

    async def add_timeline_note(
        self,
        tenant_id: uuid.UUID,
        request_id: uuid.UUID,
        payload: dict[str, Any],
        *,
        actor_name: str | None = None,
    ) -> dict[str, Any]:
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        self._add_timeline(
            tenant_id,
            request.id,
            event_code="note",
            title=payload.get("title") or TIMELINE_TITLE["note"],
            description=payload.get("description"),
            to_status=request.status,
            visibility=payload.get("visibility") or TIMELINE_INTERNAL,
            actor_name=actor_name or "Petugas Lab",
        )
        await self.db.flush()
        return await self._serialize_detail(request, room_name)

    # --------------------------------------------------------------- stats

    async def summary(
        self,
        tenant_id: uuid.UUID,
        *,
        requester_user_id: uuid.UUID | None = None,
        category: str | None = None,
    ) -> dict[str, Any]:
        counts = await self.repo.count_tickets_by_category(tenant_id, requester_user_id)
        by_status = await self.repo.count_requests_by_status(tenant_id, requester_user_id)
        by_view = await self.repo.count_requests_by_view(
            tenant_id, category=category, requester_user_id=requester_user_id
        )
        return {
            "all": counts.get("all", 0),
            "internal": counts.get("internal", 0),
            "external": counts.get("external", 0),
            "by_status": by_status,
            "by_view": by_view,
        }

    # ------------------------------------------------------- public helpers

    async def track_public(
        self,
        tenant_id: uuid.UUID,
        *,
        ticket_code: str,
        letter_no: str | None,
        applicant_id: str | None,
    ) -> dict[str, Any]:
        """Lacak tiket secara publik dengan anti-enumerasi.

        Wajib kombinasi nomor tiket + (nomor surat atau NIM/ID pemohon).
        """
        request = await self.repo.get_request_by_ticket(tenant_id, ticket_code)
        if request is None:
            raise NotFoundError("Tiket tidak ditemukan.")

        matched = False
        if letter_no and letter_no.strip().lower() == request.letter_no.lower():
            matched = True
        if applicant_id and applicant_id.strip().lower() == request.applicant_id.lower():
            matched = True
        if not matched:
            raise NotFoundError("Tiket tidak ditemukan.")

        items = await self.repo.list_items(tenant_id, request.id)
        timeline = await self.repo.list_timeline(tenant_id, request.id, public_only=True)
        data = serialize_request(
            request,
            items=[serialize_request_item(item) for item in items],
            timeline=[serialize_timeline(item) for item in timeline],
        )
        # Data pribadi kontak tidak pernah dikembalikan ke endpoint publik.
        data.pop("applicant_email", None)
        data.pop("applicant_phone", None)
        data.pop("tracking_token", None)
        data["approval_status_label"] = APPROVAL_LABEL.get(
            request.approval_status, request.approval_status
        )
        steps = await self._approval_steps(tenant_id, request)
        data["approval_steps"] = steps
        data["approval_stage_label"] = approval_stage_label(request.approval_status, steps)
        data["pickup_status_label"] = PICKUP_LABEL.get(
            request.pickup_status, request.pickup_status
        )
        data["return_status_label"] = RETURN_LABEL.get(
            request.return_status, request.return_status
        )
        data["liability_status_label"] = LIABILITY_LABEL.get(
            request.liability_status, request.liability_status
        )
        return data

    async def prefill_public(
        self,
        tenant_id: uuid.UUID,
        *,
        ticket_code: str,
        applicant_id: str,
    ) -> dict[str, Any]:
        """Data siap salin untuk "Ajukan Ulang" (butuh NIM/ID yang cocok)."""
        request = await self.repo.get_request_by_ticket(tenant_id, ticket_code)
        if request is None:
            raise NotFoundError("Tiket tidak ditemukan.")
        if request.applicant_id.strip().lower() != applicant_id.strip().lower():
            raise NotFoundError("Tiket tidak ditemukan.")
        items = await self.repo.list_items(tenant_id, request.id)
        members = await self.repo.list_members(tenant_id, request.id)
        assignees = await self.repo.list_assignees(tenant_id, request.id)
        return {
            "ticket_code": request.ticket_code,
            "service_type_id": str(request.service_type_id),
            "category": request.category,
            "service_code": request.service_code,
            "service_label": request.service_label,
            "title": request.title,
            "applicant_name": request.applicant_name,
            "applicant_id": request.applicant_id,
            "applicant_batch": request.applicant_batch,
            "applicant_org": request.applicant_org,
            "room_id": str(request.room_id) if request.room_id else None,
            "scheduled_date": (
                request.scheduled_date.isoformat() if request.scheduled_date else None
            ),
            "scheduled_start": (
                request.scheduled_start.strftime("%H:%M") if request.scheduled_start else None
            ),
            "scheduled_end": (
                request.scheduled_end.strftime("%H:%M") if request.scheduled_end else None
            ),
            "form_data": request.form_data or {},
            "verifier_user_id": str(request.verifier_user_id) if request.verifier_user_id else None,
            "verifier_name": request.verifier_name,
            "verifier_email": request.verifier_email,
            "verifier_nip": request.verifier_nip,
            "items": [serialize_request_item(item) for item in items],
            "members": [serialize_member(member) for member in members],
            "assignees": [serialize_assignee(item) for item in assignees],
        }

    # ----------------------------------------------------- aksi mandiri

    @staticmethod
    def _matches_owner(
        request: ServiceRequest, tracking_token: str, applicant_id: str
    ) -> bool:
        """Cocokkan tiket dengan token pelacakan + NIM/ID pemohon."""
        token_ok = secrets.compare_digest(
            request.tracking_token or "", (tracking_token or "").strip()
        )
        id_ok = request.applicant_id.strip().lower() == (applicant_id or "").strip().lower()
        return token_ok and id_ok

    async def letter_pdf_public(
        self,
        tenant_id: uuid.UUID,
        *,
        ticket_code: str,
        tracking_token: str,
    ) -> bytes:
        """PDF surat pengikut pengajuan, diambil tanpa login.

        Token pelacakan yang sama dengan yang dipakai untuk lacak status
        menjadi otorisasinya — pemohon yang menerima email pengajuan
        disetujui punya tautan ini.
        """
        request = await self.repo.get_request_by_ticket(tenant_id, ticket_code)
        if request is None:
            raise NotFoundError("Surat tidak ditemukan.")
        if not secrets.compare_digest(
            request.tracking_token or "", (tracking_token or "").strip()
        ):
            raise NotFoundError("Surat tidak ditemukan.")

        from app.modules.letters.service import LettersService

        data = await LettersService(self.db).pdf_bytes_for_service_request(
            tenant_id, request.id
        )
        if not data:
            raise NotFoundError("Surat belum tersedia untuk diunduh.")
        return data

    async def letter_filename_public(
        self,
        tenant_id: uuid.UUID,
        *,
        ticket_code: str,
        tracking_token: str,
    ) -> str:
        """Nama berkas PDF surat untuk unduhan publik.

        Mengikuti nomor surat yang dicetak, mis.
        ``001.Lab-FST.PMK.XII.2026-Umar_Abdul_Aziz.pdf``.
        """
        from app.modules.letters.filenames import build_letter_filename

        request = await self.repo.get_request_by_ticket(tenant_id, ticket_code)
        if request is None:
            raise NotFoundError("Surat tidak ditemukan.")
        if not secrets.compare_digest(
            request.tracking_token or "", (tracking_token or "").strip()
        ):
            raise NotFoundError("Surat tidak ditemukan.")
        return build_letter_filename(
            request.letter_no, applicant_name=request.applicant_name
        )

    async def sync_from_approval(
        self,
        tenant_id: uuid.UUID,
        request_id: uuid.UUID,
        approval_status: str,
        note: str | None = None,
    ) -> dict[str, Any]:
        """Terapkan hasil alur persetujuan ke tiket pengajuan.

        Dipanggil mesin alur setelah tahap terakhir diputuskan: tiket yang
        disetujui dirinci ke surat dan pemohon diberi email keberhasilan,
        tiket yang ditolak ditutup dengan alasannya.
        """
        row = await self.repo.get_request(tenant_id, request_id)
        if row is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = row
        if request.approval_status != APPROVAL_PENDING:
            return await self._serialize_detail(request, room_name)

        if approval_status == APPROVAL_APPROVED:
            return await self.approve_request(tenant_id, request.id, note)
        if approval_status == APPROVAL_REJECTED:
            return await self.reject_request(
                tenant_id, request.id, note or "Ditolak pada alur persetujuan."
            )
        return await self._serialize_detail(request, room_name)

    async def _approval_actors(
        self, tenant_id: uuid.UUID, request: ServiceRequest
    ) -> list[dict[str, Any]]:
        """Profil tanda tangan para approver yang sudah menyetujui.

        Urutannya mengikuti urutan tahap alur supaya tanda tangan pertama
        masuk ke placeholder pertama pada template.
        """
        if request.approval_request_id is None:
            return []
        from app.modules.approvals.models import TASK_STATUS_APPROVED
        from app.modules.approvals.service import ApprovalService
        from app.modules.service_requests.approval_flows import (
            ROLE_TO_SIGNATURE_SLOT,
        )
        from app.modules.signatures.service import SignaturesService

        approvals = ApprovalService(self.db)
        signatures = SignaturesService(self.db)
        tasks = await approvals.repo.list_tasks(tenant_id, request.approval_request_id)
        approved_tasks = [
            task
            for task in sorted(tasks, key=lambda item: (item.step_order, str(item.id)))
            if task.status == TASK_STATUS_APPROVED and task.assignee_user_id is not None
        ]
        if not approved_tasks:
            return []
        from app.modules.users.service import MemberService

        members = MemberService(self.db)
        identifiers = await members.identifiers_by_user(
            tenant_id, [task.assignee_user_id for task in approved_tasks]
        )
        contacts = await approvals.repo.user_contacts(
            tenant_id, [task.assignee_user_id for task in approved_tasks]
        )
        actors: list[dict[str, Any]] = []
        for task in approved_tasks:
            profile = await signatures.ensure_default_profile(
                tenant_id, task.assignee_user_id
            )
            if profile is None:
                continue
            actors.append(
                {
                    "profile_id": str(profile.id),
                    "user_id": str(task.assignee_user_id),
                    # Kebijakan TTE: setiap approver memakai QR Code sendiri,
                    # bukan gambar tanda tangan statis.
                    "mode": "qr",
                    "name": profile.signer_name
                    or (contacts.get(task.assignee_user_id) or ("", ""))[1]
                    or "",
                    # Nomor induk diambil dari data anggota; profil tanda tangan
                    # hanya cadangan karena sering diisi email.
                    "identifier": identifiers.get(task.assignee_user_id)
                    or self._profile_identifier(profile.signer_identifier),
                    "slot": ROLE_TO_SIGNATURE_SLOT.get(
                        task.assignee_role_code or "", "pembimbing"
                    ),
                }
            )
        return actors

    @staticmethod
    def _profile_identifier(value: str | None) -> str:
        """Nomor induk dari profil tanda tangan, bila bukan email."""
        text = str(value or "").strip()
        if not text or "@" in text:
            return ""
        return text

    async def _letter_issuer(
        self, tenant_id: uuid.UUID, request: ServiceRequest
    ) -> CurrentUser | None:
        """Pengguna yang tercatat menerbitkan surat.

        Penyimpanan PDF surat butuh pemilik berkas, jadi surat diterbitkan atas
        nama approver yang giving persetujuan terakhir; bila tidak ada alur
        persetujuan, atas nama pemohon.
        """
        user_id = request.requester_user_id
        if request.approval_request_id is not None:
            from app.modules.approvals.models import TASK_STATUS_APPROVED
            from app.modules.approvals.service import ApprovalService

            tasks = await ApprovalService(self.db).repo.list_tasks(
                tenant_id, request.approval_request_id
            )
            decided = [
                task
                for task in tasks
                if task.status == TASK_STATUS_APPROVED and task.assignee_user_id
            ]
            if decided:
                latest = max(
                    decided,
                    key=lambda task: (task.decided_at or task.created_at, task.step_order),
                )
                user_id = latest.assignee_user_id
        if user_id is None:
            return None
        return CurrentUser(user_id=str(user_id), tenant_id=str(tenant_id))

    async def regenerate_letter(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> dict[str, Any]:
        """Terbitkan ulang surat pengikut pengajuan yang sudah disetujui.

        Isi surat dirender ulang dari data pengajuan terbaru (mis. daftar
        alat/bahan yang baru direkam), sementara nomor surat dan token QR
        tetap sama. Bila pengajuan belum punya surat, surat baru
        diterbitkan memakai nomor yang sudah dialokasikan.
        """
        from app.modules.letters.service import LettersService

        found = await self.repo.get_request(tenant_id, request_id)
        if found is None:
            raise NotFoundError("Tiket pengajuan tidak ditemukan.")
        request, room_name = found
        if request.approval_status != APPROVAL_APPROVED:
            raise BadRequestError(
                "Surat hanya bisa diterbitkan ulang untuk pengajuan yang sudah disetujui."
            )

        letters = LettersService(self.db)
        try:
            issued = await letters.regenerate_letter_for_service_request(
                tenant_id,
                request,
                actors=await self._approval_actors(tenant_id, request),
                tenant_slug=await letters.repo.get_tenant_slug(tenant_id),
                room_name=room_name,
                current_user=await self._letter_issuer(tenant_id, request),
            )
        except Exception as exc:  # noqa: BLE001 - staff perlu tahu penyebabnya
            logger.warning(
                "Gagal menerbitkan ulang surat untuk tiket %s",
                request.ticket_code,
                exc_info=exc,
            )
            raise BadRequestError("Surat gagal diterbitkan ulang.") from exc
        if not issued:
            raise BadRequestError(
                "Surat belum bisa diterbitkan ulang: jenis surat untuk layanan ini belum tersedia."
            )

        self._add_timeline(
            tenant_id,
            request.id,
            event_code="letter_regenerated",
            title=TIMELINE_TITLE["letter_regenerated"],
            description=(
                f"Surat {issued.get('letter_no') or request.letter_no} "
                "diterbitkan ulang dengan data terbaru."
            ),
            to_status=request.status,
            visibility=TIMELINE_PUBLIC,
            actor_name="Sistem",
        )
        await self.db.flush()

        return {
            "letter": await self._letter_summary(tenant_id, request),
            "letter_id": issued.get("id"),
            "letter_no": issued.get("letter_no") or request.letter_no,
            "pdf_object_id": issued.get("pdf_object_id"),
        }

    async def _letter_summary(
        self, tenant_id: uuid.UUID, request: ServiceRequest
    ) -> dict[str, Any] | None:
        """Ringkasan surat yang dibuat dari sebuah pengajuan."""
        from app.modules.letters.service import LettersService

        rows = await LettersService(self.db).repo.list_letters_by_service_request(
            tenant_id, request.id
        )
        row = rows[0] if rows else None
        if row is None:
            return None
        return {
            "id": str(row.id),
            "letter_no": row.letter_no,
            "status": row.status,
            "subject": row.subject,
            "doc_code": row.doc_code,
            "pdf_object_id": str(row.pdf_object_id) if row.pdf_object_id else None,
            "issued_at": row.issued_at.isoformat() if row.issued_at else None,
        }

    async def _additional_items_url(
        self, tenant_id: uuid.UUID, request: ServiceRequest
    ) -> str | None:
        """Tautan halaman lacak untuk menambah alat/bahan.

        Token pelacakan ikut di URL supaya pemohon bisa langsung membuka
        form tambahan tanpa login.
        """
        if not request.tracking_token:
            return None
        base_url = await public_base_url(tenant_id)
        return (
            f"{base_url}/public/track?kode={request.ticket_code}"
            f"&token={request.tracking_token}"
        )

    async def _issue_letter_for_request(
        self, tenant_id: uuid.UUID, request: ServiceRequest, room_name: str | None = None
    ) -> str | None:
        """Terbitkan surat pengikut pengajuan dan kembalikan tautan unduhnya."""
        from app.modules.letters.service import LettersService
        from app.modules.notifications.mailer import public_api_base_url

        letters = LettersService(self.db)
        actors = await self._approval_actors(tenant_id, request)
        try:
            issued = await letters.issue_for_service_request(
                tenant_id,
                request,
                actors=actors,
                tenant_slug=await letters.repo.get_tenant_slug(tenant_id),
                room_name=room_name,
                current_user=await self._letter_issuer(tenant_id, request),
            )
        except Exception as exc:  # noqa: BLE001 - surat tidak boleh menggagalkan pengajuan
            logger.warning(
                "Gagal menerbitkan surat untuk tiket %s",
                request.ticket_code,
                exc_info=exc,
            )
            return None
        if not issued or not issued.get("pdf_object_id"):
            return None
        base_url = await public_api_base_url(tenant_id)
        return (
            f"{base_url}/public/service-requests/{request.ticket_code}"
            f"/letter.pdf?token={request.tracking_token}"
        )

    async def cancel_public(
        self,
        tenant_id: uuid.UUID,
        *,
        ticket_code: str,
        tracking_token: str,
        applicant_id: str,
        reason: str | None = None,
    ) -> dict[str, Any]:
        """Pemohon membatalkan tiketnya sendiri tanpa login.

        Hanya boleh selama tiket belum diproses (diajukan/menunggu/disetujui)
        dan alat belum diserahkan. Reservasi ruang dan stok dilepas.
        """
        request = await self.repo.get_request_by_ticket(tenant_id, ticket_code)
        if request is None:
            raise NotFoundError("Tiket tidak ditemukan.")
        if not self._matches_owner(request, tracking_token, applicant_id):
            raise NotFoundError("Tiket tidak ditemukan.")
        if request.status not in (
            STATUS_SUBMITTED,
            STATUS_PENDING_APPROVAL,
            STATUS_APPROVED,
        ):
            raise BadRequestError("Tiket tidak dapat dibatalkan pada tahap ini.")
        if request.pickup_status == PICKUP_TAKEN:
            raise BadRequestError(
                "Alat sudah diserahkan; pembatalan dan pengembalian diproses petugas."
            )

        items = await self.repo.list_items(tenant_id, request.id)
        released = await self._release_request_assets(tenant_id, request, items)
        previous_status = request.status
        request.approval_status = APPROVAL_CANCELLED
        request.status = STATUS_CANCELLED
        request.closed_at = datetime.now(UTC)
        self._add_timeline(
            tenant_id,
            request.id,
            event_code="cancelled",
            title=TIMELINE_TITLE["cancelled"],
            description=reason or "Tiket dibatalkan oleh pemohon.",
            from_status=previous_status,
            to_status=STATUS_CANCELLED,
            visibility=TIMELINE_PUBLIC,
            actor_name="Pemohon",
        )
        if released["units"] or released["stocks"]:
            self._add_timeline(
                tenant_id,
                request.id,
                event_code="note",
                title=TIMELINE_TITLE["note"],
                description=(
                    f"Jadwal ruang dilepas, {released['units']} unit alat dan "
                    f"{released['stocks']} stok bahan dikembalikan ke posisi tersedia."
                ),
                to_status=STATUS_CANCELLED,
                visibility=TIMELINE_PUBLIC,
                actor_name="Sistem",
            )
        await self.db.flush()
        return {
            "ticket_code": request.ticket_code,
            "status": request.status,
            "approval_status": request.approval_status,
            "released_units": released["units"],
            "released_stocks": released["stocks"],
        }

    async def practicum_complete_public(
        self,
        tenant_id: uuid.UUID,
        *,
        ticket_code: str,
        tracking_token: str,
        applicant_id: str,
    ) -> dict[str, Any]:
        """Pemohon mengonfirmasi praktikum tanpa alat sudah selesai.

        Tombbol ini yang melepas tanggungan pemohon untuk praktikum yang
        tidak meminjam alat (spesifikasi §G.4).
        """
        request = await self.repo.get_request_by_ticket(tenant_id, ticket_code)
        if request is None:
            raise NotFoundError("Tiket tidak ditemukan.")
        if not self._matches_owner(request, tracking_token, applicant_id):
            raise NotFoundError("Tiket tidak ditemukan.")
        if request.status in (STATUS_CANCELLED, STATUS_REJECTED):
            raise BadRequestError("Tiket ini tidak aktif.")

        items = await self.repo.list_items(tenant_id, request.id)
        service_type = await self.repo.get_service_type(tenant_id, request.service_type_id)
        requires_tools = bool(service_type.requires_tools) if service_type else True
        if requires_tools and items:
            raise BadRequestError(
                "Konfirmasi praktikum selesai hanya untuk praktikum tanpa alat."
            )
        if not request.is_practicum:
            raise BadRequestError("Tiket ini bukan pengajuan praktikum.")

        if not request.practicum_completed:
            request.practicum_completed = True
            request.liability_status = LIABILITY_COMPLETE
            request.status = STATUS_CLOSED
            request.closed_at = datetime.now(UTC)
            self._add_timeline(
                tenant_id,
                request.id,
                event_code="practicum_completed",
                title=TIMELINE_TITLE["practicum_completed"],
                description=(
                    "Praktikum selesai dikonfirmasi oleh pemohon; tanggungan komplit."
                ),
                to_status=STATUS_CLOSED,
                visibility=TIMELINE_PUBLIC,
                actor_name="Pemohon",
            )
            await self.db.flush()
        return {
            "ticket_code": request.ticket_code,
            "status": request.status,
            "practicum_completed": request.practicum_completed,
            "liability_status": request.liability_status,
        }

    async def add_items_public(
        self,
        tenant_id: uuid.UUID,
        *,
        ticket_code: str,
        tracking_token: str,
        applicant_id: str,
        reason: str,
        items: list[dict[str, Any]],
    ) -> dict[str, Any]:
        """Tambah alat/bahan pada tiket yang sudah disetujui, tanpa login.

        Otorisasinya sama dengan aksi mandiri lain: nomor tiket + token
        pelacakan + NIM/ID pemohon. Barang yang stoknya tersedia langsung
        dikunci dan surat diterbitkan ulang sebagai revisi (nomor surat tetap
        sama). Barang yang stoknya habis ditolak otomatis, tetapi tiket
        tetap terbuka supaya petugas bisa mengecek fisiknya.
        """
        from app.modules.app_config.lab_policies import get_additional_items_policy

        request = await self.repo.get_request_by_ticket(tenant_id, ticket_code)
        if request is None or not self._matches_owner(request, tracking_token, applicant_id):
            raise NotFoundError("Tiket tidak ditemukan.")

        policy = await get_additional_items_policy(tenant_id)
        if not policy.enabled:
            raise BadRequestError("Penambahan alat/bahan sedang tidak dibuka.")
        if request.approval_status != APPROVAL_APPROVED:
            raise BadRequestError(
                "Penambahan alat/bahan hanya bisa dilakukan setelah pengajuan disetujui."
            )
        if request.pickup_status == PICKUP_TAKEN:
            raise BadRequestError(
                "Alat sudah diserahkan, penambahan alat/bahan tidak bisa dilakukan."
            )
        if request.revision_no >= policy.max_revisions:
            raise BadRequestError(
                f"Batas revisi ({policy.max_revisions}) penambahan alat/bahan sudah tercapai."
            )
        if len(items) > policy.max_items:
            raise BadRequestError(
                f"Maksimal {policy.max_items} barang per satu kali penambahan."
            )
        if policy.deadline_hours > 0 and request.approved_at is not None:
            deadline = request.approved_at + timedelta(hours=policy.deadline_hours)
            if datetime.now(UTC) > deadline:
                raise BadRequestError(
                    "Batas waktu penambahan alat/bahan sudah lewat. Hubungi petugas lab."
                )

        service_type = await self.repo.get_service_type(tenant_id, request.service_type_id)
        if service_type is not None:
            self._validate_item_pools(service_type, items)

        approved: list[ServiceRequestItem] = []
        rejected: list[ServiceRequestItem] = []
        for raw in items:
            item_row = self._build_item(tenant_id, request.id, raw)
            item_row.origin = ITEM_ORIGIN_ADDITIONAL
            item_row.revision_no = request.revision_no + 1
            self.db.add(item_row)
            await self.db.flush()
            try:
                await self._reserve_request_assets(tenant_id, request, [item_row])
            except ConflictError:
                # Stok/unit tidak cukup: barang ditolak otomatis, tiket tetap
                # terbuka supaya petugas bisa mengecek fisiknya.
                item_row.status = ITEM_REJECTED
                rejected.append(item_row)
                continue
            approved.append(item_row)

        letter_revised = False
        if approved:
            request.revision_no += 1
            request.additional_status = ADDITIONAL_APPROVED
            request.liability_status = LIABILITY_PENDING
            letter_revised = await self._revise_letter_for_request(tenant_id, request)
        else:
            request.additional_status = ADDITIONAL_REJECTED

        if approved:
            summary = ", ".join(
                f"{row.item_name} ({row.quantity:g} {row.unit})" for row in approved
            )
            description = (
                f"Alat/bahan ditambahkan pada revisi ke-{request.revision_no}: {summary}."
            )
            event_code = "additional_items"
        else:
            summary = ", ".join(
                f"{row.item_name} ({row.quantity:g} {row.unit})" for row in rejected
            )
            description = (
                "Permintaan alat/bahan tambahan otomatis ditolak karena stok tidak "
                f"mencukupi ({summary}). Tiket tetap terbuka untuk pemeriksaan fisik."
            )
            event_code = "additional_items_rejected"

        self._add_timeline(
            tenant_id,
            request.id,
            event_code=event_code,
            title=TIMELINE_TITLE["additional_items"],
            description=description,
            to_status=request.status,
            visibility=TIMELINE_PUBLIC,
            actor_name=request.applicant_name or "Pemohon",
        )
        await self.db.flush()

        await self._notify_additional_items(
            tenant_id, request, approved=approved, rejected=rejected, reason=reason
        )


        return {
            "ticket_code": request.ticket_code,
            "revision_no": request.revision_no,
            "additional_status": request.additional_status,
            "approved": [
                {"item_name": row.item_name, "quantity": float(row.quantity), "unit": row.unit}
                for row in approved
            ],
            "rejected": [
                {"item_name": row.item_name, "quantity": float(row.quantity), "unit": row.unit}
                for row in rejected
            ],
            "letter_revised": letter_revised,
        }

    async def _revise_letter_for_request(
        self, tenant_id: uuid.UUID, request: ServiceRequest
    ) -> bool:
        """Terbitkan ulang surat pengikut sebagai revisi isi terbaru.

        Nomor surat dan token QR tetap sama; yang berubah isi, lampiran, dan
        sidik jari berkasnya. Kegagalan tidak menggagalkan penambahan barang
        -- petugas bisa menerbitkan ulang surat dari halaman pengajuan.
        """
        from app.modules.letters.service import LettersService

        letters = LettersService(self.db)
        try:
            issued = await letters.revise_letter_for_service_request(
                tenant_id,
                request,
                revision_no=int(request.revision_no or 0),
                actors=await self._approval_actors(tenant_id, request),
                tenant_slug=await letters.repo.get_tenant_slug(tenant_id),
                room_name=None,
                current_user=await self._letter_issuer(tenant_id, request),
            )
        except Exception as exc:  # noqa: BLE001 - revisi surat tidak boleh fatal
            logger.warning(
                "Gagal merevisi surat untuk tiket %s", request.ticket_code, exc_info=exc
            )
            return False
        return issued is not None

    async def _notify_additional_items(
        self,
        tenant_id: uuid.UUID,
        request: ServiceRequest,
        *,
        approved: list[ServiceRequestItem],
        rejected: list[ServiceRequestItem],
        reason: str,
    ) -> None:
        """Beri tahu pemohon hasil penambahan dan petugas bila ada yang ditolak."""
        recipients = await self._applicant_recipients(tenant_id, request)
        if recipients:
            base_url = await public_base_url(tenant_id)
            track_url = f"{base_url}/public/track?kode={request.ticket_code}"
            found = await self.repo.get_request(tenant_id, request.id)
            room_name = found[1] if found else None
            payload = await self._email_payload(request, room_name)
            payload["revision_no"] = request.revision_no
            for recipient in recipients:
                try:
                    await self.notifications.send_additional_items(
                        tenant_id,
                        recipient=recipient,
                        request_data=payload,
                        track_url=track_url,
                        reason=reason,
                        approved=[
                            {
                                "item_name": row.item_name,
                                "quantity": float(row.quantity),
                                "unit": row.unit,
                            }
                            for row in approved
                        ],
                        rejected=[
                            {
                                "item_name": row.item_name,
                                "quantity": float(row.quantity),
                                "unit": row.unit,
                            }
                            for row in rejected
                        ],
                    )
                except Exception:  # noqa: BLE001 - notifikasi tidak boleh fatal
                    logger.warning(
                        "Gagal mengirim email tambahan alat/bahan untuk tiket %s",
                        request.ticket_code,
                    )

        if rejected:
            names = ", ".join(row.item_name for row in rejected)
            await self._notify_roles_in_app(
                tenant_id,
                roles=("STAFF_LAB", "ASLAB"),
                title="Pemeriksaan fisik alat/bahan",
                body=(
                    f"Tiket {request.ticket_code} meminta tambahan yang stoknya tidak "
                    f"cukup: {names}. Mohon dicek langsung ke gudang."
                ),
                link=f"/pengajuan/{request.ticket_code}",
            )

    async def _notify_roles_in_app(
        self,
        tenant_id: uuid.UUID,
        *,
        roles: tuple[str, ...],
        title: str,
        body: str,
        link: str | None = None,
    ) -> None:
        """Kirim notifikasi in-app ke semua pengguna yang punya salah satu peran."""
        from app.modules.iam.models import Role, UserRole

        codes = {role.strip().upper() for role in roles if role.strip()}
        if not codes:
            return
        stmt = (
            select(UserRole.user_id)
            .join(Role, Role.id == UserRole.role_id)
            .where(
                UserRole.tenant_id == tenant_id,
                UserRole.revoked_at.is_(None),
                Role.code.in_(codes),
                Role.is_active.is_(True),
                Role.deleted_at.is_(None),
            )
            .distinct()
        )
        user_ids = (await self.db.execute(stmt)).scalars().all()
        for user_id in user_ids:
            try:
                await self.notifications.notify_in_app(
                    tenant_id,
                    user_id=user_id,
                    title=title,
                    body=body,
                    category="service_request",
                    link=link,
                )
            except Exception:  # noqa: BLE001 - notifikasi tidak boleh fatal
                logger.warning("Gagal mengirim notifikasi in-app ke %s", user_id)


    async def list_selectable_units(
        self,
        tenant_id: uuid.UUID,
        *,
        item_id: uuid.UUID | None = None,
    ) -> list[dict[str, Any]]:
        """Unit fisik yang boleh dipilih pemohon (mis. PAL)."""
        return await self.assets.list_available_units(tenant_id, item_id=item_id)

    # ------------------------------------------------------------ timeline

    def _add_timeline(
        self,
        tenant_id: uuid.UUID,
        request_id: uuid.UUID,
        *,
        event_code: str,
        title: str,
        description: str | None,
        from_status: str | None = None,
        to_status: str | None = None,
        visibility: str = TIMELINE_PUBLIC,
        actor_name: str | None = None,
    ) -> ServiceRequestTimeline:
        event = ServiceRequestTimeline(
            tenant_id=tenant_id,
            request_id=request_id,
            event_code=event_code,
            title=title,
            description=description,
            from_status=from_status,
            to_status=to_status,
            actor_name=actor_name,
            visibility=visibility,
        )
        self.db.add(event)
        return event
