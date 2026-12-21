"""Request & response DTOs for the approvals module."""

import uuid
from typing import Any, Literal

from pydantic import BaseModel, Field

ApproverType = Literal[
    "subject_unit",
    "requester_unit",
    "fixed_unit",
    "specific_user",
    "role_holder",
    "request_verifier",
]

Decision = Literal["approve", "reject", "return"]


class ApprovalFlowStepInput(BaseModel):
    """Satu tahap dalam alur — dipakai saat membuat alur."""

    name: str = Field(min_length=1, max_length=150)
    approver_type: ApproverType
    approver_ref: str | None = Field(default=None, max_length=64)
    approver_role_code: str | None = Field(default=None, max_length=50)
    min_approvals: int = Field(default=1, ge=1, le=50)
    condition: dict[str, Any] | None = None
    sla_hours: int | None = Field(default=None, ge=1, le=24 * 365)
    allow_return: bool = True


class ApprovalFlowStepCreateRequest(ApprovalFlowStepInput):
    """Tambah tahap baru ke alur yang sudah ada."""

    step_order: int | None = Field(default=None, ge=1, le=999)


class ApprovalFlowStepUpdateRequest(BaseModel):
    """Perbarui sebagian atribut sebuah tahap."""

    name: str | None = Field(default=None, min_length=1, max_length=150)
    approver_type: ApproverType | None = None
    approver_ref: str | None = Field(default=None, max_length=64)
    approver_role_code: str | None = Field(default=None, max_length=50)
    min_approvals: int | None = Field(default=None, ge=1, le=50)
    condition: dict[str, Any] | None = None
    sla_hours: int | None = Field(default=None, ge=1, le=24 * 365)
    allow_return: bool | None = None


class ApprovalFlowCreateRequest(BaseModel):
    """Buat template alur persetujuan."""

    name: str = Field(min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    entity_type: str = Field(min_length=1, max_length=50)
    is_active: bool = True
    steps: list[ApprovalFlowStepInput] = Field(default_factory=list)


class ApprovalFlowUpdateRequest(BaseModel):
    """Perbarui template alur persetujuan."""

    name: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    entity_type: str | None = Field(default=None, min_length=1, max_length=50)
    is_active: bool | None = None
    steps: list[ApprovalFlowStepInput] | None = None
    """Kalau diisi, daftar tahap alur diganti seluruhnya dengan daftar ini."""


class ApprovalRequestCreateRequest(BaseModel):
    """Mulai persetujuan untuk sebuah subjek."""

    flow_id: uuid.UUID
    entity_type: str = Field(min_length=1, max_length=50)
    entity_id: str = Field(min_length=1, max_length=64)
    context: dict[str, Any] = Field(default_factory=dict)
    requester_user_id: uuid.UUID | None = None
    requester_unit_id: uuid.UUID | None = None
    subject_unit_id: uuid.UUID | None = None


class ApprovalDecisionRequest(BaseModel):
    """Keputusan approver atas satu tugas."""

    decision: Decision
    note: str | None = Field(default=None, max_length=2000)


class ApprovalOneClickRequest(BaseModel):
    """Keputusan satu-klik dari tautan email."""

    token: str = Field(min_length=8, max_length=200)
    decision: Decision
    note: str | None = Field(default=None, max_length=2000)


class ApprovalStepReorderRequest(BaseModel):
    """Urutkan ulang tahap-tahap sebuah alur."""

    steps: list[uuid.UUID] = Field(default_factory=list)
