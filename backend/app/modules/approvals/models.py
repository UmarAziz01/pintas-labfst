"""Generic multi-stage approval engine (persetujuan berjenjang dinamis).

Enam tabel:

``ApprovalFlow``
    Template alur persetujuan yang bisa dipakai ulang lintas jenis entitas
    (pengajuan layanan, surat, peminjaman ruang, dan seterusnya).

``ApprovalFlowStep``
    Satu tahap dalam sebuah alur: cara pencarian approver, kuorum minimal,
    kondisi aktivasi, tenggat SLA, dan apakah boleh dikembalikan untuk revisi.

``ApprovalRequest``
    Penerapan sebuah alur atas sebuah subjek. Menyimpan ``flow_snapshot`` —
    salinan alur + tahap saat pengajuan dibuat — supaya perubahan aturan di
    tengah jalan tidak merusak transaksi yang sedang berjalan.

``ApprovalTask``
    Satu tugas yang harus diputuskan oleh satu approver.

``ApprovalActionToken``
    Token sekali-pakai untuk persetujuan satu-klik dari email.

``ApprovalRequestTimeline``
    Jejak append-only setiap perubahan status.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, SoftDeleteMixin, TenantMixin, TimestampMixin, UUIDMixin

# --------------------------------------------------------------- approver type

#: Approver diambil dari unit tempat objek/subjek berada.
APPROVER_TYPE_SUBJECT_UNIT = "subject_unit"
#: Approver diambil dari unit asal pemohon.
APPROVER_TYPE_REQUESTER_UNIT = "requester_unit"
#: Approver diambil dari unit tetap yang ditentukan di awal.
APPROVER_TYPE_FIXED_UNIT = "fixed_unit"
#: Approver adalah orang tertentu.
APPROVER_TYPE_SPECIFIC_USER = "specific_user"
#: Approver adalah semua pemegang peran tertentu di tenant ini.
APPROVER_TYPE_ROLE_HOLDER = "role_holder"
#: Approver adalah pembimbing/verifikator yang dipilih pada pengajuan.
APPROVER_TYPE_REQUEST_VERIFIER = "request_verifier"

APPROVER_TYPES = (
    APPROVER_TYPE_SUBJECT_UNIT,
    APPROVER_TYPE_REQUESTER_UNIT,
    APPROVER_TYPE_FIXED_UNIT,
    APPROVER_TYPE_SPECIFIC_USER,
    APPROVER_TYPE_ROLE_HOLDER,
    APPROVER_TYPE_REQUEST_VERIFIER,
)

#: Metadata tiap jenis approver — label, penjelasan, dan kolom yang wajib
#: diisi. Dipakai endpoint ``/approvals/approver-types`` supaya frontend
#: tidak perlu menduplikasi definisi jenis approver.
APPROVER_TYPE_META: dict[str, dict[str, Any]] = {
    APPROVER_TYPE_SUBJECT_UNIT: {
        "label": "Unit Subjek",
        "description": "Semua pemegang peran ini pada unit tempat objek yang diajukan berada.",
        "requires_role_code": True,
        "requires_ref": False,
    },
    APPROVER_TYPE_REQUESTER_UNIT: {
        "label": "Unit Pemohon",
        "description": "Semua pemegang peran ini pada unit asal orang yang mengajukan.",
        "requires_role_code": True,
        "requires_ref": False,
    },
    APPROVER_TYPE_FIXED_UNIT: {
        "label": "Unit Tetap",
        "description": "Semua pemegang peran ini pada unit tetap yang ditentukan di awal alur.",
        "requires_role_code": True,
        "requires_ref": False,
    },
    APPROVER_TYPE_SPECIFIC_USER: {
        "label": "Pengguna Tertentu",
        "description": "Hanya satu orang yang dipilih manual sebagai approver.",
        "requires_role_code": False,
        "requires_ref": True,
    },
    APPROVER_TYPE_ROLE_HOLDER: {
        "label": "Pemegang Peran",
        "description": "Semua pemegang peran ini di tenant ini, tanpa batas unit.",
        "requires_role_code": True,
        "requires_ref": False,
    },
    APPROVER_TYPE_REQUEST_VERIFIER: {
        "label": "Verifikator Pengajuan",
        "description": "Verifikator yang dicantumkan pada pengajuan itu sendiri.",
        "requires_role_code": False,
        "requires_ref": False,
    },
}

# ------------------------------------------------------------- request status

REQUEST_STATUS_PENDING = "pending"
REQUEST_STATUS_APPROVED = "approved"
REQUEST_STATUS_REJECTED = "rejected"
REQUEST_STATUS_RETURNED = "returned"
REQUEST_STATUS_CANCELLED = "cancelled"

REQUEST_STATUSES = (
    REQUEST_STATUS_PENDING,
    REQUEST_STATUS_APPROVED,
    REQUEST_STATUS_REJECTED,
    REQUEST_STATUS_RETURNED,
    REQUEST_STATUS_CANCELLED,
)

# ----------------------------------------------------------------- task status

TASK_STATUS_PENDING = "pending"
TASK_STATUS_APPROVED = "approved"
TASK_STATUS_REJECTED = "rejected"
TASK_STATUS_RETURNED = "returned"
TASK_STATUS_SKIPPED = "skipped"
TASK_STATUS_CANCELLED = "cancelled"

TASK_STATUSES = (
    TASK_STATUS_PENDING,
    TASK_STATUS_APPROVED,
    TASK_STATUS_REJECTED,
    TASK_STATUS_RETURNED,
    TASK_STATUS_SKIPPED,
    TASK_STATUS_CANCELLED,
)

#: Keputusan yang boleh diberikan approver.
DECISION_APPROVE = "approve"
DECISION_REJECT = "reject"
DECISION_RETURN = "return"

DECISIONS = (DECISION_APPROVE, DECISION_REJECT, DECISION_RETURN)

#: Aksi yang Offered lewat tautan email (satu-klik).
ACTION_APPROVE = "approve"
ACTION_REJECT = "reject"
ACTION_RETURN = "return"

ACTIONS = (ACTION_APPROVE, ACTION_REJECT, ACTION_RETURN)

#: Masa berlaku token persetujuan satu-klik (jam).
ACTION_TOKEN_TTL_HOURS = 72


class ApprovalFlow(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Template alur persetujuan yang dapat dipakai ulang."""

    __tablename__ = "approval_flows"
    __table_args__ = (
        UniqueConstraint("tenant_id", "name", name="uq_approval_flows_tenant_name"),
        Index("ix_approval_flows_tenant_entity_type", "tenant_id", "entity_type"),
        Index("ix_approval_flows_tenant_is_active", "tenant_id", "is_active"),
    )

    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    entity_type: Mapped[str] = mapped_column(String(50), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class ApprovalFlowStep(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Satu tahap persetujuan dalam sebuah alur."""

    __tablename__ = "approval_flow_steps"
    __table_args__ = (
        UniqueConstraint(
            "flow_id", "step_order", name="uq_approval_flow_steps_flow_step_order"
        ),
        Index("ix_approval_flow_steps_tenant_flow", "tenant_id", "flow_id"),
    )

    flow_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("approval_flows.id", ondelete="CASCADE"),
        nullable=False,
    )
    step_order: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    approver_type: Mapped[str] = mapped_column(String(30), nullable=False)
    approver_ref: Mapped[str | None] = mapped_column(String(64), nullable=True)
    approver_role_code: Mapped[str | None] = mapped_column(String(50), nullable=True)
    min_approvals: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default=text("1")
    )
    condition: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    sla_hours: Mapped[int | None] = mapped_column(Integer, nullable=True)
    allow_return: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )


class ApprovalRequest(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Penerapan sebuah alur atas sebuah subjek (entitas yang diajukan)."""

    __tablename__ = "approval_requests"
    __table_args__ = (
        Index("ix_approval_requests_tenant_status", "tenant_id", "status"),
        Index("ix_approval_requests_tenant_entity", "tenant_id", "entity_type", "entity_id"),
        Index("ix_approval_requests_tenant_requester", "tenant_id", "requester_user_id"),
        Index("ix_approval_requests_tenant_due_at", "tenant_id", "due_at"),
    )

    flow_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("approval_flows.id", ondelete="SET NULL"),
        nullable=True,
    )
    #: Salinan alur + tahap saat request dibuat. Tidak pernah berubah.
    flow_snapshot: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    entity_type: Mapped[str] = mapped_column(String(50), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(64), nullable=False)
    requester_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    requester_unit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("org_units.id", ondelete="SET NULL"), nullable=True
    )
    subject_unit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("org_units.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=REQUEST_STATUS_PENDING,
        server_default=text("'pending'"),
    )
    current_step_order: Mapped[int | None] = mapped_column(Integer, nullable=True)
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    context: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)


class ApprovalTask(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Satu tugas keputusan untuk satu approver pada satu tahap."""

    __tablename__ = "approval_tasks"
    __table_args__ = (
        UniqueConstraint(
            "approval_request_id",
            "step_order",
            "assignee_user_id",
            name="uq_approval_tasks_request_step_assignee",
        ),
        Index("ix_approval_tasks_tenant_request", "tenant_id", "approval_request_id"),
        Index("ix_approval_tasks_tenant_assignee", "tenant_id", "assignee_user_id", "status"),
    )

    approval_request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("approval_requests.id", ondelete="CASCADE"),
        nullable=False,
    )
    step_order: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    assignee_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    assignee_role_code: Mapped[str | None] = mapped_column(String(50), nullable=True)
    assignee_unit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("org_units.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=TASK_STATUS_PENDING,
        server_default=text("'pending'"),
    )
    decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    decided_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    #: SHA-256 atas tupel keputusan — membuat keputusan tidak bisa dirapikan diam-diam.
    signature_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ApprovalActionToken(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Token sekali-pakai untuk persetujuan satu-klik dari email."""

    __tablename__ = "approval_action_tokens"
    __table_args__ = (
        UniqueConstraint("token", name="uq_approval_action_tokens_token"),
        Index("ix_approval_action_tokens_tenant_request", "tenant_id", "approval_request_id"),
    )

    approval_request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("approval_requests.id", ondelete="CASCADE"),
        nullable=False,
    )
    task_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("approval_tasks.id", ondelete="SET NULL"),
        nullable=True,
    )
    token: Mapped[str] = mapped_column(String(80), nullable=False)
    action: Mapped[str] = mapped_column(
        String(20), nullable=False, default=ACTION_APPROVE, server_default=text("'approve'")
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ApprovalRequestTimeline(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Jejak append-only perubahan status sebuah approval request."""

    __tablename__ = "approval_request_timeline"
    __table_args__ = (
        Index("ix_approval_request_timeline_tenant_request", "tenant_id", "approval_request_id"),
        Index("ix_approval_request_timeline_tenant_created", "tenant_id", "created_at"),
    )

    approval_request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey(
            "approval_requests.id",
            ondelete="CASCADE",
            name="fk_approval_request_timeline_approval_request_id_requests",
        ),
        nullable=False,
    )
    event_code: Mapped[str] = mapped_column(String(40), nullable=False)
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    from_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    to_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    actor_name: Mapped[str | None] = mapped_column(String(150), nullable=True)


# ------------------------------------------------------------ serializers


def serialize_flow(
    row: ApprovalFlow, *, steps: list[dict[str, Any]] | None = None
) -> dict[str, Any]:
    """Serialisasi template alur beserta tahap-tahapnya."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "name": row.name,
        "description": row.description,
        "entity_type": row.entity_type,
        "is_active": row.is_active,
        "created_by": str(row.created_by) if row.created_by else None,
        "steps": steps or [],
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_step(row: ApprovalFlowStep) -> dict[str, Any]:
    """Serialisasi satu tahap alur."""
    return {
        "id": str(row.id),
        "flow_id": str(row.flow_id),
        "step_order": row.step_order,
        "name": row.name,
        "approver_type": row.approver_type,
        "approver_ref": row.approver_ref,
        "approver_role_code": row.approver_role_code,
        "min_approvals": row.min_approvals,
        "condition": row.condition,
        "sla_hours": row.sla_hours,
        "allow_return": row.allow_return,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_request(
    row: ApprovalRequest,
    *,
    steps: list[dict[str, Any]] | None = None,
    tasks: list[dict[str, Any]] | None = None,
    timeline: list[dict[str, Any]] | None = None,
    flow_name: str | None = None,
) -> dict[str, Any]:
    """Serialisasi approval request beserta relasinya."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "flow_id": str(row.flow_id) if row.flow_id else None,
        "flow_name": flow_name,
        "entity_type": row.entity_type,
        "entity_id": row.entity_id,
        "requester_user_id": str(row.requester_user_id) if row.requester_user_id else None,
        "requester_unit_id": str(row.requester_unit_id) if row.requester_unit_id else None,
        "subject_unit_id": str(row.subject_unit_id) if row.subject_unit_id else None,
        "status": row.status,
        "current_step_order": row.current_step_order,
        "due_at": row.due_at.isoformat() if row.due_at else None,
        "started_at": row.started_at.isoformat() if row.started_at else None,
        "completed_at": row.completed_at.isoformat() if row.completed_at else None,
        "context": row.context or {},
        "steps": steps or [],
        "tasks": tasks or [],
        "timeline": timeline or [],
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_task(row: ApprovalTask) -> dict[str, Any]:
    """Serialisasi satu tugas approval."""
    return {
        "id": str(row.id),
        "approval_request_id": str(row.approval_request_id),
        "step_order": row.step_order,
        "assignee_user_id": str(row.assignee_user_id) if row.assignee_user_id else None,
        "assignee_role_code": row.assignee_role_code,
        "assignee_unit_id": str(row.assignee_unit_id) if row.assignee_unit_id else None,
        "status": row.status,
        "decision_note": row.decision_note,
        "decided_at": row.decided_at.isoformat() if row.decided_at else None,
        "decided_by": str(row.decided_by) if row.decided_by else None,
        "signature_hash": row.signature_hash,
        "due_at": row.due_at.isoformat() if row.due_at else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def serialize_timeline(row: ApprovalRequestTimeline) -> dict[str, Any]:
    """Serialisasi satu event timeline."""
    return {
        "id": str(row.id),
        "approval_request_id": str(row.approval_request_id),
        "event_code": row.event_code,
        "title": row.title,
        "description": row.description,
        "from_status": row.from_status,
        "to_status": row.to_status,
        "actor_user_id": str(row.actor_user_id) if row.actor_user_id else None,
        "actor_name": row.actor_name,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def serialize_token(row: ApprovalActionToken) -> dict[str, Any]:
    """Serialisasi token aksi satu-klik."""
    return {
        "id": str(row.id),
        "approval_request_id": str(row.approval_request_id),
        "task_id": str(row.task_id) if row.task_id else None,
        "token": row.token,
        "action": row.action,
        "expires_at": row.expires_at.isoformat() if row.expires_at else None,
        "used_at": row.used_at.isoformat() if row.used_at else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }
