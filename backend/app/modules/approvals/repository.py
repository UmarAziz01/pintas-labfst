"""Tenant-scoped data access for the approvals module."""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.approvals.engine import ApproverCandidate, UserScope
from app.modules.approvals.models import (
    REQUEST_STATUS_PENDING,
    TASK_STATUS_PENDING,
    ApprovalActionToken,
    ApprovalFlow,
    ApprovalFlowStep,
    ApprovalRequest,
    ApprovalRequestTimeline,
    ApprovalTask,
)
from app.modules.iam.models import Role, UserRole
from app.modules.org_units.models import OrgUnit
from app.modules.users.models import TenantMember, User


class ApprovalRepository:
    """Semua query di modul ini dibatasi satu tenant."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # ---------------------------------------------------------------- flows

    async def list_flows(
        self,
        tenant_id: uuid.UUID,
        *,
        entity_type: str | None = None,
        include_inactive: bool = False,
    ) -> list[ApprovalFlow]:
        filters = [ApprovalFlow.tenant_id == tenant_id, ApprovalFlow.deleted_at.is_(None)]
        if entity_type:
            filters.append(ApprovalFlow.entity_type == entity_type)
        if not include_inactive:
            filters.append(ApprovalFlow.is_active.is_(True))
        stmt = select(ApprovalFlow).where(*filters).order_by(ApprovalFlow.name)
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_flow(self, tenant_id: uuid.UUID, flow_id: uuid.UUID) -> ApprovalFlow | None:
        stmt = select(ApprovalFlow).where(
            ApprovalFlow.id == flow_id,
            ApprovalFlow.tenant_id == tenant_id,
            ApprovalFlow.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_flow_by_name(
        self, tenant_id: uuid.UUID, name: str, *, include_deleted: bool = False
    ) -> ApprovalFlow | None:
        stmt = select(ApprovalFlow).where(
            ApprovalFlow.tenant_id == tenant_id,
            func.lower(ApprovalFlow.name) == name.strip().lower(),
        )
        if not include_deleted:
            stmt = stmt.where(ApprovalFlow.deleted_at.is_(None))
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_steps(
        self, tenant_id: uuid.UUID, flow_id: uuid.UUID
    ) -> list[ApprovalFlowStep]:
        stmt = (
            select(ApprovalFlowStep)
            .where(
                ApprovalFlowStep.tenant_id == tenant_id,
                ApprovalFlowStep.flow_id == flow_id,
            )
            .order_by(ApprovalFlowStep.step_order)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def list_steps_for_flows(
        self, tenant_id: uuid.UUID, flow_ids: list[uuid.UUID]
    ) -> list[ApprovalFlowStep]:
        """Semua tahap dari beberapa alur sekaligus, urut per alur."""
        if not flow_ids:
            return []
        stmt = (
            select(ApprovalFlowStep)
            .where(
                ApprovalFlowStep.tenant_id == tenant_id,
                ApprovalFlowStep.flow_id.in_(flow_ids),
            )
            .order_by(ApprovalFlowStep.flow_id, ApprovalFlowStep.step_order)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_step(
        self, tenant_id: uuid.UUID, step_id: uuid.UUID
    ) -> ApprovalFlowStep | None:
        stmt = select(ApprovalFlowStep).where(
            ApprovalFlowStep.id == step_id, ApprovalFlowStep.tenant_id == tenant_id
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def next_step_order(self, tenant_id: uuid.UUID, flow_id: uuid.UUID) -> int:
        stmt = select(func.max(ApprovalFlowStep.step_order)).where(
            ApprovalFlowStep.tenant_id == tenant_id, ApprovalFlowStep.flow_id == flow_id
        )
        current = (await self.db.execute(stmt)).scalar_one_or_none()
        return int(current or 0) + 1

    # ------------------------------------------------------------- requests

    def _request_filters(
        self,
        tenant_id: uuid.UUID,
        *,
        status: str | None = None,
        entity_type: str | None = None,
        entity_id: str | None = None,
        requester_user_id: uuid.UUID | None = None,
        flow_id: uuid.UUID | None = None,
        overdue_only: bool = False,
    ) -> list[Any]:
        filters: list[Any] = [ApprovalRequest.tenant_id == tenant_id]
        if status:
            filters.append(ApprovalRequest.status == status)
        if entity_type:
            filters.append(ApprovalRequest.entity_type == entity_type)
        if entity_id:
            filters.append(ApprovalRequest.entity_id == entity_id)
        if requester_user_id:
            filters.append(ApprovalRequest.requester_user_id == requester_user_id)
        if flow_id:
            filters.append(ApprovalRequest.flow_id == flow_id)
        if overdue_only:
            filters.extend(
                [
                    ApprovalRequest.status == REQUEST_STATUS_PENDING,
                    ApprovalRequest.due_at.is_not(None),
                    ApprovalRequest.due_at < datetime.now(UTC),
                ]
            )
        return filters

    async def list_requests(
        self,
        tenant_id: uuid.UUID,
        *,
        status: str | None = None,
        entity_type: str | None = None,
        entity_id: str | None = None,
        requester_user_id: uuid.UUID | None = None,
        flow_id: uuid.UUID | None = None,
        overdue_only: bool = False,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[ApprovalRequest], int]:
        filters = self._request_filters(
            tenant_id,
            status=status,
            entity_type=entity_type,
            entity_id=entity_id,
            requester_user_id=requester_user_id,
            flow_id=flow_id,
            overdue_only=overdue_only,
        )
        total_stmt = select(func.count()).select_from(ApprovalRequest).where(*filters)
        total = int((await self.db.execute(total_stmt)).scalar_one())
        stmt = (
            select(ApprovalRequest)
            .where(*filters)
            .order_by(ApprovalRequest.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        return list((await self.db.execute(stmt)).scalars().all()), total

    async def get_request(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> ApprovalRequest | None:
        stmt = select(ApprovalRequest).where(
            ApprovalRequest.id == request_id, ApprovalRequest.tenant_id == tenant_id
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_requests_by_ids(
        self, tenant_id: uuid.UUID, request_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, ApprovalRequest]:
        """Beberapa request persetujuan sekaligus — untuk daftar tiket."""
        if not request_ids:
            return {}
        stmt = select(ApprovalRequest).where(
            ApprovalRequest.id.in_(request_ids),
            ApprovalRequest.tenant_id == tenant_id,
        )
        rows = (await self.db.execute(stmt)).scalars().all()
        return {row.id: row for row in rows}

    # ---------------------------------------------------------------- tasks

    async def list_tasks(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> list[ApprovalTask]:
        stmt = (
            select(ApprovalTask)
            .where(
                ApprovalTask.tenant_id == tenant_id,
                ApprovalTask.approval_request_id == request_id,
            )
            .order_by(ApprovalTask.step_order, ApprovalTask.created_at)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_task(self, tenant_id: uuid.UUID, task_id: uuid.UUID) -> ApprovalTask | None:
        stmt = select(ApprovalTask).where(
            ApprovalTask.id == task_id, ApprovalTask.tenant_id == tenant_id
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_pending_tasks(
        self, tenant_id: uuid.UUID
    ) -> list[tuple[ApprovalTask, ApprovalRequest]]:
        """Semua tugas menunggu keputusan pada request yang masih berjalan."""
        stmt = (
            select(ApprovalTask, ApprovalRequest)
            .join(ApprovalRequest, ApprovalRequest.id == ApprovalTask.approval_request_id)
            .where(
                ApprovalTask.tenant_id == tenant_id,
                ApprovalTask.status == TASK_STATUS_PENDING,
                ApprovalRequest.tenant_id == tenant_id,
                ApprovalRequest.status == REQUEST_STATUS_PENDING,
            )
            .order_by(ApprovalTask.due_at.is_(None), ApprovalTask.due_at, ApprovalTask.created_at)
        )
        return list((await self.db.execute(stmt)).all())

    async def list_overdue_requests(
        self, tenant_id: uuid.UUID
    ) -> list[ApprovalRequest]:
        stmt = select(ApprovalRequest).where(
            *self._request_filters(tenant_id, overdue_only=True)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    # ------------------------------------------------------------- timeline

    async def list_timeline(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> list[ApprovalRequestTimeline]:
        stmt = (
            select(ApprovalRequestTimeline)
            .where(
                ApprovalRequestTimeline.tenant_id == tenant_id,
                ApprovalRequestTimeline.approval_request_id == request_id,
            )
            .order_by(ApprovalRequestTimeline.created_at, ApprovalRequestTimeline.id)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    # --------------------------------------------------------------- tokens

    async def get_token(
        self, tenant_id: uuid.UUID, token: str
    ) -> ApprovalActionToken | None:
        stmt = select(ApprovalActionToken).where(
            ApprovalActionToken.tenant_id == tenant_id,
            ApprovalActionToken.token == token,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_token_any(self, token: str) -> ApprovalActionToken | None:
        """Cari token tanpa filter tenant.

        Dipakai endpoint publik: token adalah kredensial dan kolom ``token``
        unik global, jadi tenant bisa diturunkan dari token itu sendiri.
        """
        stmt = select(ApprovalActionToken).where(ApprovalActionToken.token == token)
        return (await self.db.execute(stmt)).scalar_one_or_none()

    # ------------------------------------------------------------------ IAM

    async def role_candidates(
        self, tenant_id: uuid.UUID, role_code: str | None = None
    ) -> list[ApproverCandidate]:
        """Semua pemegang peran di tenant ini beserta cakupan unitnya.

        Query read-only langsung ke ``user_roles``/``roles``/``org_units`` —
        :mod:`app.modules.iam.service` hanya mengekspos hak akses milik user
        tertentu, bukan pencarian pemegang peran.
        """
        stmt = (
            select(
                UserRole.user_id,
                Role.code,
                UserRole.include_descendants,
                OrgUnit.path,
            )
            .join(Role, Role.id == UserRole.role_id)
            .outerjoin(OrgUnit, OrgUnit.id == UserRole.org_unit_id)
            .where(
                UserRole.tenant_id == tenant_id,
                UserRole.revoked_at.is_(None),
                UserRole.valid_from <= datetime.now(UTC),
                or_(UserRole.valid_until.is_(None), UserRole.valid_until > datetime.now(UTC)),
                Role.deleted_at.is_(None),
                Role.is_active.is_(True),
            )
        )
        if role_code:
            stmt = stmt.where(Role.code == role_code)
        rows = (await self.db.execute(stmt)).all()
        return [
            ApproverCandidate(
                user_id=row.user_id,
                role_code=row.code,
                org_path=row.path,
                include_descendants=bool(row.include_descendants),
            )
            for row in rows
        ]

    async def approver_candidates(
        self, tenant_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        """Daftar orang yang bisa menjadi approver di tenant ini.

        Semua pemegang peran aktif dikelompokkan dengan nama & email-nya
        supaya form konfigurasi alur bisa memilih orang tanpa mengetik UUID.
        """
        stmt = (
            select(
                User.id,
                User.full_name,
                User.username,
                User.email,
                Role.code,
                OrgUnit.name,
            )
            .join(UserRole, UserRole.user_id == User.id)
            .join(Role, Role.id == UserRole.role_id)
            .outerjoin(OrgUnit, OrgUnit.id == UserRole.org_unit_id)
            .where(
                UserRole.tenant_id == tenant_id,
                UserRole.revoked_at.is_(None),
                UserRole.valid_from <= datetime.now(UTC),
                or_(UserRole.valid_until.is_(None), UserRole.valid_until > datetime.now(UTC)),
                Role.deleted_at.is_(None),
                Role.is_active.is_(True),
                User.deleted_at.is_(None),
                User.status == "active",
            )
            .order_by(User.full_name, Role.code)
        )
        rows = (await self.db.execute(stmt)).all()

        grouped: dict[uuid.UUID, dict[str, Any]] = {}
        for row in rows:
            entry = grouped.setdefault(
                row.id,
                {
                    "id": str(row.id),
                    "full_name": row.full_name,
                    "username": row.username,
                    "email": row.email,
                    "role_codes": [],
                    "org_unit_names": [],
                },
            )
            if row.code not in entry["role_codes"]:
                entry["role_codes"].append(row.code)
            if row.name and row.name not in entry["org_unit_names"]:
                entry["org_unit_names"].append(row.name)
        return list(grouped.values())

    async def approver_roles(self, tenant_id: uuid.UUID) -> list[dict[str, Any]]:
        """Daftar peran aktif di tenant ini untuk dipilih sebagai kode peran approver.

        Dipisah dari endpoint `/iam/roles` supaya pengelola alur tidak perlu
        izin `role:read` — cukup izin alur persetujuan.
        """
        stmt = (
            select(Role.code, Role.name)
            .where(
                Role.tenant_id == tenant_id,
                Role.deleted_at.is_(None),
                Role.is_active.is_(True),
            )
            .order_by(Role.name)
        )
        rows = (await self.db.execute(stmt)).all()
        return [{"code": row.code, "name": row.name} for row in rows]

    async def user_scopes(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID
    ) -> list[UserScope]:
        """Peran yang dipegang seorang user beserta cakupan unitnya."""
        stmt = (
            select(Role.code, UserRole.include_descendants, OrgUnit.path)
            .join(Role, Role.id == UserRole.role_id)
            .outerjoin(OrgUnit, OrgUnit.id == UserRole.org_unit_id)
            .where(
                UserRole.tenant_id == tenant_id,
                UserRole.user_id == user_id,
                UserRole.revoked_at.is_(None),
                UserRole.valid_from <= datetime.now(UTC),
                or_(UserRole.valid_until.is_(None), UserRole.valid_until > datetime.now(UTC)),
                Role.deleted_at.is_(None),
                Role.is_active.is_(True),
            )
        )
        rows = (await self.db.execute(stmt)).all()
        return [
            UserScope(
                role_code=row.code,
                org_path=row.path,
                include_descendants=bool(row.include_descendants),
            )
            for row in rows
        ]

    # ------------------------------------------------------------ org units

    async def org_unit_path(
        self, tenant_id: uuid.UUID, unit_id: uuid.UUID | None
    ) -> str | None:
        if unit_id is None:
            return None
        stmt = select(OrgUnit.path).where(
            OrgUnit.id == unit_id, OrgUnit.tenant_id == tenant_id
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def org_unit_names(
        self, tenant_id: uuid.UUID, unit_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, str]:
        """Nama beberapa unit organisasi (untuk ditampilkan, bukan id)."""
        if not unit_ids:
            return {}
        stmt = select(OrgUnit.id, OrgUnit.name).where(
            OrgUnit.id.in_(unit_ids),
            OrgUnit.tenant_id == tenant_id,
            OrgUnit.deleted_at.is_(None),
        )
        rows = (await self.db.execute(stmt)).all()
        return {row.id: row.name for row in rows}

    async def org_unit_exists(self, tenant_id: uuid.UUID, unit_id: uuid.UUID) -> bool:
        stmt = select(func.count())
        stmt = stmt.select_from(OrgUnit).where(
            OrgUnit.id == unit_id,
            OrgUnit.tenant_id == tenant_id,
            OrgUnit.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one()) > 0

    # ---------------------------------------------------------------- users

    async def user_contacts(
        self, tenant_id: uuid.UUID, user_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, tuple[str, str]]:
        """Email + nama lengkap beberapa user (untuk pengiriman email)."""
        if not user_ids:
            return {}
        stmt = select(User.id, User.email, User.full_name).where(
            User.id.in_(user_ids), User.deleted_at.is_(None)
        )
        rows = (await self.db.execute(stmt)).all()
        return {row.id: (row.email, row.full_name) for row in rows}

    async def user_exists(self, user_id: uuid.UUID) -> bool:
        stmt = select(func.count()).select_from(User).where(
            User.id == user_id, User.deleted_at.is_(None)
        )
        return int((await self.db.execute(stmt)).scalar_one()) > 0

    async def tenant_member_exists(self, tenant_id: uuid.UUID, user_id: uuid.UUID) -> bool:
        """Apakah user merupakan anggota aktif tenant ini."""
        stmt = select(func.count())
        stmt = stmt.select_from(TenantMember).where(
            TenantMember.tenant_id == tenant_id,
            TenantMember.user_id == user_id,
            TenantMember.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one()) > 0
