"""Request & response DTOs untuk modul surat dinamis.

Semua DTO mengikuti Pydantic v2. Field yang boleh dikosongkan pada request
perubahan (``*Update``) memakai ``None`` sebagai default agar pembedaan antara
"tidak diubah" dan "dikosongkan" tetap jelas saat dump.
"""

from __future__ import annotations

import uuid
from typing import Any

from pydantic import BaseModel, Field, field_validator

from app.modules.letters.models import (
    LETTERHEAD_LEVELS,
    RESEARCH_OUTPUT_TYPES,
    RESET_POLICIES,
)

# ------------------------------------------------------------- kop surat


class LetterheadCreate(BaseModel):
    """Permintaan membuat kop surat."""

    name: str = Field(min_length=1, max_length=150)
    level: str = Field(default="platform", max_length=20)
    logo_left_url: str | None = Field(default=None, max_length=500)
    logo_right_url: str | None = Field(default=None, max_length=500)
    watermark_url: str | None = Field(default=None, max_length=500)
    html_template: str = ""
    is_default: bool = False

    @field_validator("level")
    @classmethod
    def _check_level(cls, value: str) -> str:
        if value not in LETTERHEAD_LEVELS:
            raise ValueError(
                "Tingkat kop surat harus salah satu dari: "
                + ", ".join(LETTERHEAD_LEVELS)
            )
        return value


class LetterheadUpdate(BaseModel):
    """Permintaan mengubah kop surat."""

    name: str | None = Field(default=None, min_length=1, max_length=150)
    level: str | None = Field(default=None, max_length=20)
    logo_left_url: str | None = Field(default=None, max_length=500)
    logo_right_url: str | None = Field(default=None, max_length=500)
    watermark_url: str | None = Field(default=None, max_length=500)
    html_template: str | None = None
    is_default: bool | None = None

    @field_validator("level")
    @classmethod
    def _check_level(cls, value: str | None) -> str | None:
        if value is not None and value not in LETTERHEAD_LEVELS:
            raise ValueError(
                "Tingkat kop surat harus salah satu dari: "
                + ", ".join(LETTERHEAD_LEVELS)
            )
        return value


# -------------------------------------------------------- format nomor


class NumberFormatCreate(BaseModel):
    """Permintaan membuat aturan penomoran variabel."""

    name: str = Field(min_length=1, max_length=150)
    pattern: str = Field(
        default="{{SEQ}}/Lab-FST/{{DOC_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}", max_length=255
    )
    reset_policy: str = Field(default="yearly", max_length=20)
    reset_at_month_day: str | None = Field(default=None, max_length=5)
    is_active: bool = True

    @field_validator("reset_policy")
    @classmethod
    def _check_policy(cls, value: str) -> str:
        if value not in RESET_POLICIES:
            raise ValueError(
                "Kebijakan reset harus salah satu dari: " + ", ".join(RESET_POLICIES)
            )
        return value


class NumberFormatUpdate(BaseModel):
    """Permintaan mengubah aturan penomoran variabel."""

    name: str | None = Field(default=None, min_length=1, max_length=150)
    pattern: str | None = Field(default=None, max_length=255)
    reset_policy: str | None = Field(default=None, max_length=20)
    reset_at_month_day: str | None = Field(default=None, max_length=5)
    is_active: bool | None = None

    @field_validator("reset_policy")
    @classmethod
    def _check_policy(cls, value: str | None) -> str | None:
        if value is not None and value not in RESET_POLICIES:
            raise ValueError(
                "Kebijakan reset harus salah satu dari: " + ", ".join(RESET_POLICIES)
            )
        return value


class NumberPreviewRequest(BaseModel):
    """Permintaan pratinjau nomor tanpa mengalokasikan counter."""

    pattern: str = Field(
        default="{{SEQ}}/Lab-FST/{{DOC_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}", max_length=255
    )
    doc_code: str | None = Field(default=None, max_length=50)
    unit_code: str | None = Field(default=None, max_length=50)
    tenant_code: str | None = Field(default=None, max_length=30)
    seq: int | None = Field(default=None, ge=0)
    date: str | None = Field(default=None, max_length=10)


# --------------------------------------------------------- jenis surat


class LetterTypeCreate(BaseModel):
    """Permintaan membuat jenis surat."""

    code: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=150)
    category: str = Field(default="umum", max_length=40)
    requires_approval: bool = True
    is_active: bool = True
    letterhead_id: uuid.UUID | None = None
    number_format_id: uuid.UUID | None = None
    service_code: str | None = Field(default=None, max_length=50)
    approval_flow_id: uuid.UUID | None = None

    @field_validator("code")
    @classmethod
    def _upper(cls, value: str) -> str:
        return value.strip().upper()

    @field_validator("service_code")
    @classmethod
    def _upper_service(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().upper()
        return value or None


class LetterTypeUpdate(BaseModel):
    """Permintaan mengubah jenis surat."""

    name: str | None = Field(default=None, min_length=1, max_length=150)
    category: str | None = Field(default=None, max_length=40)
    requires_approval: bool | None = None
    is_active: bool | None = None
    letterhead_id: uuid.UUID | None = None
    number_format_id: uuid.UUID | None = None
    service_code: str | None = Field(default=None, max_length=50)
    approval_flow_id: uuid.UUID | None = None

    @field_validator("service_code")
    @classmethod
    def _upper_service(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().upper()
        return value or None


class LetterTypeVersionCreate(BaseModel):
    """Permintaan membuat versi template baru."""

    form_schema: dict[str, Any] = Field(default_factory=dict)
    html_template: str = ""
    change_note: str | None = None
    is_published: bool = False


class LetterTypeVersionUpdate(BaseModel):
    """Permintaan mengubah versi template."""

    form_schema: dict[str, Any] | None = None
    html_template: str | None = None
    change_note: str | None = None
    is_published: bool | None = None


class LetterHtmlPreviewRequest(BaseModel):
    """Permintaan pratinjau PDF template HTML.

    ``html_template`` boleh berisi draf yang belum tersimpan — panel editor
    memakainya supaya perubahan terlihat langsung tanpa menyimpan dulu.
    """

    html_template: str | None = None
    body_data: dict[str, Any] | None = None


# ---------------------------------------------------------------- surat


class LetterCreate(BaseModel):
    """Permintaan membuat surat (draft)."""

    letter_type_id: uuid.UUID
    letter_type_version_id: uuid.UUID | None = None
    subject: str | None = Field(default=None, max_length=255)
    doc_code: str | None = Field(default=None, max_length=50)
    recipients: list[Any] = Field(default_factory=list)
    body_data: dict[str, Any] = Field(default_factory=dict)
    source_service_request_id: uuid.UUID | None = None
    related_letter_type_id: uuid.UUID | None = None


class LetterUpdate(BaseModel):
    """Permintaan mengubah surat yang masih draft."""

    subject: str | None = Field(default=None, max_length=255)
    recipients: list[Any] | None = None
    body_data: dict[str, Any] | None = None
    letter_type_version_id: uuid.UUID | None = None
    related_letter_type_id: uuid.UUID | None = None
    source_service_request_id: uuid.UUID | None = None


class LetterIssueRequest(BaseModel):
    """Permintaan menerbitkan surat."""

    subject: str | None = Field(default=None, max_length=255)
    recipients: list[Any] | None = None
    body_data: dict[str, Any] | None = None
    unit_code: str | None = Field(default=None, max_length=50)
    issued_at: str | None = Field(default=None, max_length=40)


class LetterRevokeRequest(BaseModel):
    """Permintaan mencabut surat."""

    reason: str = Field(min_length=1, max_length=1000)


class LetterPreviewRequest(BaseModel):
    """Permintaan pratinjau surat (tanpa menyimpan)."""

    body_data: dict[str, Any] | None = None


class LetterSaveAsTemplate(BaseModel):
    """Permintaan menyimpan surat sebagai template yang bisa dipakai ulang.

    ``target="type"`` membuat jenis surat baru beserta versi pertamanya,
    ``target="version"`` menambah versi baru pada jenis surat yang dipilih.
    """

    name: str = Field(min_length=1, max_length=150)
    code: str | None = Field(default=None, max_length=50)
    category: str | None = Field(default=None, max_length=40)
    change_note: str | None = Field(default=None, max_length=255)
    target: str = Field(default="type", pattern="^(type|version)$")
    letter_type_id: uuid.UUID | None = None


class LetterAttachmentCreate(BaseModel):
    """Permintaan menautkan lampiran yang sudah ada di object storage."""

    storage_object_id: uuid.UUID
    filename: str = Field(min_length=1, max_length=255)
    content_type: str | None = Field(default=None, max_length=150)
    size_bytes: int | None = Field(default=None, ge=0)


# ------------------------------------------------------------ clearance


class ClearanceCheckRequest(BaseModel):
    """Permintaan memeriksa kelayakan Surat Bebas Tanggungan Lab."""

    requester_user_id: uuid.UUID | None = None
    applicant_id: str | None = Field(default=None, max_length=50)
    applicant_name: str | None = Field(default=None, max_length=150)


class ClearanceIssueRequest(ClearanceCheckRequest):
    """Permintaan menerbitkan Surat Bebas Tanggungan Lab."""

    letter_type_id: uuid.UUID | None = None
    body_data: dict[str, Any] = Field(default_factory=dict)
    recipients: list[Any] = Field(default_factory=list)


# ----------------------------------------------------- luaran penelitian


class ResearchOutputCreate(BaseModel):
    """Permintaan membuat luaran penelitian."""

    requester_user_id: uuid.UUID | None = None
    applicant_name: str = Field(min_length=1, max_length=150)
    applicant_id: str | None = Field(default=None, max_length=50)
    output_type: str = Field(default="logbook", max_length=30)
    title: str = Field(min_length=1, max_length=255)
    source_request_id: uuid.UUID | None = None
    file_ref: str | None = Field(default=None, max_length=500)

    @field_validator("output_type")
    @classmethod
    def _check_type(cls, value: str) -> str:
        if value not in RESEARCH_OUTPUT_TYPES:
            raise ValueError(
                "Jenis luaran harus salah satu dari: " + ", ".join(RESEARCH_OUTPUT_TYPES)
            )
        return value


class ResearchOutputUpdate(BaseModel):
    """Permintaan mengubah luaran penelitian."""

    applicant_name: str | None = Field(default=None, min_length=1, max_length=150)
    applicant_id: str | None = Field(default=None, max_length=50)
    output_type: str | None = Field(default=None, max_length=30)
    title: str | None = Field(default=None, min_length=1, max_length=255)
    source_request_id: uuid.UUID | None = None
    file_ref: str | None = Field(default=None, max_length=500)


class ResearchOutputVerifyRequest(BaseModel):
    """Permintaan memverifikasi luaran penelitian."""

    verified: bool = True
    note: str | None = Field(default=None, max_length=1000)


# ------------------------------------------------------------- sampel


class SampleSubmissionCreate(BaseModel):
    """Permintaan membuat penerimaan sampel (Form F-06)."""

    letter_id: uuid.UUID | None = None
    reference_no: str | None = Field(default=None, max_length=60)
    applicant_name: str = Field(min_length=1, max_length=150)
    applicant_id: str | None = Field(default=None, max_length=50)
    sample_description: str = Field(min_length=1)
    quantity: float = Field(default=1, gt=0)
    unit: str = Field(default="sampel", max_length=30)
    received_at: str | None = Field(default=None, max_length=40)
    condition_on_receipt: str | None = Field(default=None, max_length=100)
    notes: str | None = None


class SampleSubmissionUpdate(BaseModel):
    """Permintaan mengubah penerimaan sampel."""

    reference_no: str | None = Field(default=None, max_length=60)
    applicant_name: str | None = Field(default=None, min_length=1, max_length=150)
    applicant_id: str | None = Field(default=None, max_length=50)
    sample_description: str | None = Field(default=None, min_length=1)
    quantity: float | None = Field(default=None, gt=0)
    unit: str | None = Field(default=None, max_length=50)
    received_at: str | None = Field(default=None, max_length=40)
    condition_on_receipt: str | None = Field(default=None, max_length=100)
    notes: str | None = None


class DocxFieldMapping(BaseModel):
    """Satu field formulir yang berasal dari placeholder DOCX."""

    key: str = Field(min_length=1, max_length=120)
    label: str = Field(default="", max_length=200)
    placeholder: str = Field(default="", max_length=200)
    type: str = Field(default="string", max_length=20)
    required: bool = True


class DocxMappingsUpdate(BaseModel):
    """Permintaan menyimpan pemetaan placeholder DOCX."""

    fields: list[DocxFieldMapping] = Field(default_factory=list)
    system: dict[str, str] = Field(default_factory=dict)
    signatures: dict[str, str] = Field(default_factory=dict)


class DocxPreviewRequest(BaseModel):
    """Permintaan pratinjau PDF dari template DOCX."""

    body_data: dict[str, Any] | None = None


class LetterLayoutSave(BaseModel):
    """Permintaan menyimpan layout desainer untuk satu versi template."""

    layout: dict[str, Any] = Field(default_factory=dict)


class LetterLayoutPreviewRequest(BaseModel):
    """Permintaan pratinjau PDF dari layout yang belum disimpan."""

    layout: dict[str, Any] = Field(default_factory=dict)
    body_data: dict[str, Any] | None = None


__all__ = [
    "ClearanceCheckRequest",
    "ClearanceIssueRequest",
    "DocxFieldMapping",
    "DocxMappingsUpdate",
    "DocxPreviewRequest",
    "LetterAttachmentCreate",
    "LetterCreate",
    "LetterIssueRequest",
    "LetterLayoutPreviewRequest",
    "LetterLayoutSave",
    "LetterRevokeRequest",
    "LetterTypeCreate",
    "LetterTypeUpdate",
    "LetterTypeVersionCreate",
    "LetterTypeVersionUpdate",
    "LetterUpdate",
    "LetterheadCreate",
    "LetterheadUpdate",
    "NumberFormatCreate",
    "NumberFormatUpdate",
    "NumberPreviewRequest",
    "ResearchOutputCreate",
    "ResearchOutputUpdate",
    "ResearchOutputVerifyRequest",
    "SampleSubmissionCreate",
    "SampleSubmissionUpdate",
]
