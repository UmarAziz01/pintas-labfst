"""Tenant-scoped models for the dynamic letters module.

Sembilan tabel mengikuti rancangan ``note/feature_system_v1.md`` §6:

``TenantLetterhead``
    Kop surat multi-level (platform / fakultas / laboratorium) beserta logo
    kiri-kanan dan template HTML.

``DocumentNumberFormat``
    Aturan penomoran variabel per tenant: pattern ``{{SEQ}}/{{DOC_CODE}}/...``
    beserta reset policy (tahunan / bulanan / periode akademik / tidak pernah).

``LetterType`` & ``LetterTypeVersion``
    Katalog jenis surat dan riwayat versi template + JSON Schema form.

``Letter`` & ``LetterAttachment``
    Surat yang terbit beserta lampiran yang menunjuk objek di object storage.

``ResearchOutput`` & ``SampleSubmission``
    Luaran penelitian (prasyarat Surat Bebas Lab) dan penerimaan sampel
    (Form F-06).

Counter atomiknya ada di modul ``lettering`` (``LetterCounter``) sehingga
penomoran baku dan penomoran variabel tidak pernah bentrok.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, SoftDeleteMixin, TenantMixin, TimestampMixin, UUIDMixin

# --------------------------------------------------------------- kop surat

#: Tingkat kop surat: institusi, fakultas, atau laboratorium.
LETTERHEAD_PLATFORM = "platform"
LETTERHEAD_FACULTY = "faculty"
LETTERHEAD_LABORATORY = "laboratory"
LETTERHEAD_LEVELS = (LETTERHEAD_PLATFORM, LETTERHEAD_FACULTY, LETTERHEAD_LABORATORY)

# ------------------------------------------------------- format penomoran

#: Reset counter tiap tahun.
RESET_YEARLY = "yearly"
#: Reset counter tiap bulan.
RESET_MONTHLY = "monthly"
#: Reset counter tiap periode akademik (per academic year).
RESET_ACADEMIC_PERIOD = "academic_period"
#: Counter tidak pernah direset.
RESET_NEVER = "never"
RESET_POLICIES = (RESET_YEARLY, RESET_MONTHLY, RESET_ACADEMIC_PERIOD, RESET_NEVER)

#: Render template surat berbasis HTML + Jinja (jalur bawaan).
RENDER_MODE_HTML = "html"
RENDER_MODES = (RENDER_MODE_HTML,)

#: Placeholder sistem yang diisi otomatis tanpa perlu isian manual.
SYSTEM_FIELD_LETTER_NO = "letter_no"
SYSTEM_FIELD_DATE = "date"
SYSTEM_FIELD_VERIFY_URL = "verify_url"
SYSTEM_FIELDS = (SYSTEM_FIELD_LETTER_NO, SYSTEM_FIELD_DATE, SYSTEM_FIELD_VERIFY_URL)

#: Variabel yang boleh dipakai pada pattern penomoran.
PATTERN_SEQ = "SEQ"
PATTERN_DOC_CODE = "DOC_CODE"
PATTERN_UNIT_CODE = "UNIT_CODE"
PATTERN_TENANT_CODE = "TENANT_CODE"
PATTERN_ROMAN_MONTH = "ROMAN_MONTH"
PATTERN_MONTH = "MONTH"
PATTERN_YEAR = "YEAR"
PATTERN_VARIABLES = (
    PATTERN_SEQ,
    PATTERN_DOC_CODE,
    PATTERN_UNIT_CODE,
    PATTERN_TENANT_CODE,
    PATTERN_ROMAN_MONTH,
    PATTERN_MONTH,
    PATTERN_YEAR,
)

# ----------------------------------------------------------- status surat

STATUS_DRAFT = "draft"
STATUS_ISSUED = "issued"
STATUS_REVOKED = "revoked"
STATUSES = (STATUS_DRAFT, STATUS_ISSUED, STATUS_REVOKED)

# -------------------------------------------------------- luaran penelitian

RESEARCH_LOGBOOK = "logbook"
RESEARCH_ARTIKEL = "artikel"
RESEARCH_SERTIFIKAT = "sertifikat"
RESEARCH_LAINNYA = "lainnya"
RESEARCH_OUTPUT_TYPES = (RESEARCH_LOGBOOK, RESEARCH_ARTIKEL, RESEARCH_SERTIFIKAT, RESEARCH_LAINNYA)

#: Kode jenis surat bawaan yang disiapkan otomatis untuk tenant baru.
DEFAULT_SURAT_IZIN_PENELITIAN = "SURAT_IZIN_PENELITIAN"
DEFAULT_SURAT_PENGANTAR_PRAKTIKUM = "SURAT_PENGANTAR_PRAKTIKUM"
DEFAULT_SURAT_BEBAS_LAB = "SURAT_BEBAS_LAB"
DEFAULT_FORM_F06 = "FORM_F06"
DEFAULT_LETTER_TYPE_CODES = (
    DEFAULT_SURAT_IZIN_PENELITIAN,
    DEFAULT_SURAT_PENGANTAR_PRAKTIKUM,
    DEFAULT_SURAT_BEBAS_LAB,
    DEFAULT_FORM_F06,
)


class TenantLetterhead(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Kop surat resmi untuk satu tenant."""

    __tablename__ = "tenant_letterheads"
    __table_args__ = (
        Index("ix_tenant_letterheads_tenant_level", "tenant_id", "level"),
        Index("ix_tenant_letterheads_tenant_default", "tenant_id", "is_default"),
    )

    name: Mapped[str] = mapped_column(String(150), nullable=False)
    level: Mapped[str] = mapped_column(
        String(20), nullable=False, default=LETTERHEAD_PLATFORM, server_default=text("'platform'")
    )
    logo_left_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    logo_right_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    watermark_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    html_template: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_default: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )


class DocumentNumberFormat(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Aturan penomoran surat berbasis variabel."""

    __tablename__ = "document_number_formats"
    __table_args__ = (
        Index("ix_document_number_formats_tenant_active", "tenant_id", "is_active"),
    )

    name: Mapped[str] = mapped_column(String(150), nullable=False)
    pattern: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        default="{{SEQ}}/Lab-FST/{{DOC_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}",
        server_default=text("'{{SEQ}}/Lab-FST/{{DOC_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}'"),
    )
    reset_policy: Mapped[str] = mapped_column(
        String(20), nullable=False, default=RESET_YEARLY, server_default=text("'yearly'")
    )
    reset_at_month_day: Mapped[str | None] = mapped_column(String(5), nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )


class LetterType(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Katalog jenis surat beserta kop dan format nomornya."""

    __tablename__ = "letter_types"
    __table_args__ = (
        UniqueConstraint("tenant_id", "code", name="uq_letter_types_tenant_code"),
        Index("ix_letter_types_tenant_category", "tenant_id", "category"),
        Index("ix_letter_types_tenant_active", "tenant_id", "is_active"),
    )

    code: Mapped[str] = mapped_column(String(50), nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False, default="umum")
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    requires_approval: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    letterhead_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenant_letterheads.id", ondelete="SET NULL"),
        nullable=True,
    )
    number_format_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("document_number_formats.id", ondelete="SET NULL"),
        nullable=True,
    )
    service_code: Mapped[str | None] = mapped_column(String(50), nullable=True)
    approval_flow_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("approval_flows.id", ondelete="SET NULL"),
        nullable=True,
    )


class LetterTypeVersion(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Versi template surat — form schema JSON + HTML placeholder."""

    __tablename__ = "letter_type_versions"
    __table_args__ = (
        UniqueConstraint("letter_type_id", "version", name="uq_letter_type_versions_type_version"),
        Index("ix_letter_type_versions_tenant_type", "tenant_id", "letter_type_id"),
    )

    letter_type_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("letter_types.id", ondelete="CASCADE"),
        nullable=False,
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    form_schema: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    html_template: Mapped[str] = mapped_column(Text, nullable=False, default="")
    change_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_published: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    render_mode: Mapped[str] = mapped_column(
        String(10), nullable=False, default=RENDER_MODE_HTML, server_default=text("'html'")
    )
    template_mappings: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )


class Letter(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Surat yang disusun dan diterbitkan."""

    __tablename__ = "letters"
    __table_args__ = (
        UniqueConstraint("tenant_id", "letter_no", name="uq_letters_tenant_letter_no"),
        UniqueConstraint("qr_token", name="uq_letters_qr_token"),
        Index("ix_letters_tenant_type", "tenant_id", "letter_type_id"),
        Index("ix_letters_tenant_status", "tenant_id", "status"),
        Index("ix_letters_tenant_request", "tenant_id", "source_service_request_id"),
        Index("ix_letters_tenant_issued", "tenant_id", "issued_at"),
    )

    letter_type_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("letter_types.id", ondelete="RESTRICT"),
        nullable=False,
    )
    letter_type_version_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("letter_type_versions.id", ondelete="RESTRICT"),
        nullable=False,
    )
    letter_no: Mapped[str | None] = mapped_column(String(120), nullable=True)
    doc_code: Mapped[str | None] = mapped_column(String(50), nullable=True)
    subject: Mapped[str | None] = mapped_column(String(255), nullable=True)
    recipients: Mapped[list[Any]] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    body_data: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    rendered_html: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default=STATUS_DRAFT, server_default=text("'draft'")
    )
    issued_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    issued_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    qr_token: Mapped[str] = mapped_column(String(80), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revocation_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_service_request_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("service_requests.id", ondelete="SET NULL"),
        nullable=True,
    )
    related_letter_type_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("letter_types.id", ondelete="SET NULL"),
        nullable=True,
    )
    letterhead_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenant_letterheads.id", ondelete="SET NULL"),
        nullable=True,
    )
    pdf_object_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("storage_objects.id", ondelete="SET NULL"),
        nullable=True,
    )
    #: Hash SHA-256 (hex) berkas PDF yang diterbitkan — dasar verifikasi TTE.
    file_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)


class LetterAttachment(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Lampiran surat — menunjuk objek di object storage."""

    __tablename__ = "letter_attachments"
    __table_args__ = (
        UniqueConstraint(
            "letter_id", "storage_object_id", name="uq_letter_attachments_letter_object"
        ),
        Index("ix_letter_attachments_tenant_letter", "tenant_id", "letter_id"),
    )

    letter_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("letters.id", ondelete="CASCADE"),
        nullable=False,
    )
    storage_object_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("storage_objects.id", ondelete="CASCADE"),
        nullable=False,
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str | None] = mapped_column(String(150), nullable=True)
    size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    #: Hash SHA-256 (hex) berkas lampiran — dasar verifikasi TTE lampiran.
    file_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)


class LetterApprovalLog(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Riwayat keputusan persetujuan sebuah surat (TTE).

    Setiap approver yang menyetujui atau menolak dicatat satu baris:
    siapa yang menolak/menyetujui, jenjang perannya, keputusannya,
    catatannya, dan kapan keputusannya diambil. Baris ini menjadi sumber
    riwayat TTE pada halaman verifikasi publik.
    """

    __tablename__ = "letter_approval_logs"
    __table_args__ = (
        Index("ix_letter_approval_logs_tenant_letter", "tenant_id", "letter_id"),
        Index("ix_letter_approval_logs_tenant_approver", "tenant_id", "approver_id"),
    )

    letter_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("letters.id", ondelete="CASCADE"),
        nullable=False,
    )
    approver_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    #: Jenjang peran approver, mis. ``KALAB`` atau ``DEKAN_KAPRODI``.
    role_level: Mapped[str] = mapped_column(String(50), nullable=False, default="")
    #: ``APPROVED`` atau ``REJECTED``.
    action: Mapped[str] = mapped_column(String(20), nullable=False, default="APPROVED")
    #: Catatan approver (alasan penolakan, keterangan persetujuan).
    catatan: Mapped[str | None] = mapped_column(Text, nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    #: SHA-256 atas tupel keputusan — membuat keputusan tidak bisa dirapikan diam-diam.
    signature_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)


class ResearchOutput(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Luaran penelitian — prasyarat penerbitan Surat Bebas Lab."""

    __tablename__ = "research_outputs"
    __table_args__ = (
        Index("ix_research_outputs_tenant_requester", "tenant_id", "requester_user_id"),
        Index("ix_research_outputs_tenant_verified", "tenant_id", "verified"),
        Index("ix_research_outputs_tenant_source", "tenant_id", "source_request_id"),
    )

    requester_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    applicant_name: Mapped[str] = mapped_column(String(150), nullable=False)
    applicant_id: Mapped[str | None] = mapped_column(String(50), nullable=True)
    output_type: Mapped[str] = mapped_column(
        String(30), nullable=False, default=RESEARCH_LOGBOOK, server_default=text("'logbook'")
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    source_request_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("service_requests.id", ondelete="SET NULL"),
        nullable=True,
    )
    file_ref: Mapped[str | None] = mapped_column(String(500), nullable=True)
    verified: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    verified_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class SampleSubmission(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Penerimaan sampel (Form F-06) — 1:1 dengan surat F-06 bila ada."""

    __tablename__ = "sample_submissions"
    __table_args__ = (
        Index("ix_sample_submissions_tenant_letter", "tenant_id", "letter_id"),
        Index("ix_sample_submissions_tenant_received", "tenant_id", "received_at"),
    )

    letter_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("letters.id", ondelete="SET NULL"),
        nullable=True,
    )
    reference_no: Mapped[str | None] = mapped_column(String(60), nullable=True)
    applicant_name: Mapped[str] = mapped_column(String(150), nullable=False)
    applicant_id: Mapped[str | None] = mapped_column(String(50), nullable=True)
    sample_description: Mapped[str] = mapped_column(Text, nullable=False)
    quantity: Mapped[float] = mapped_column(
        Numeric(12, 2), nullable=False, default=1, server_default=text("1")
    )
    unit: Mapped[str] = mapped_column(String(30), nullable=False, default="sampel")
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    received_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    condition_on_receipt: Mapped[str | None] = mapped_column(String(100), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


# ------------------------------------------------------------ serializers


def serialize_letterhead(row: TenantLetterhead) -> dict[str, Any]:
    """Serialisasi kop surat."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "name": row.name,
        "level": row.level,
        "logo_left_url": row.logo_left_url,
        "logo_right_url": row.logo_right_url,
        "watermark_url": row.watermark_url,
        "html_template": row.html_template,
        "is_default": row.is_default,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_number_format(row: DocumentNumberFormat) -> dict[str, Any]:
    """Serialisasi aturan penomoran."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "name": row.name,
        "pattern": row.pattern,
        "reset_policy": row.reset_policy,
        "reset_at_month_day": row.reset_at_month_day,
        "is_active": row.is_active,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_letter_type(row: LetterType) -> dict[str, Any]:
    """Serialisasi jenis surat."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "code": row.code,
        "category": row.category,
        "name": row.name,
        "requires_approval": row.requires_approval,
        "is_active": row.is_active,
        "letterhead_id": str(row.letterhead_id) if row.letterhead_id else None,
        "number_format_id": str(row.number_format_id) if row.number_format_id else None,
        "service_code": row.service_code,
        "approval_flow_id": str(row.approval_flow_id) if row.approval_flow_id else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_letter_type_version(row: LetterTypeVersion) -> dict[str, Any]:
    """Serialisasi versi template surat."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "letter_type_id": str(row.letter_type_id),
        "version": row.version,
        "form_schema": row.form_schema or {},
        "html_template": row.html_template,
        "change_note": row.change_note,
        "is_published": row.is_published,
        "render_mode": row.render_mode,
        "template_mappings": row.template_mappings or {},
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_letter(
    row: Letter, *, attachments: list[dict[str, Any]] | None = None
) -> dict[str, Any]:
    """Serialisasi surat beserta lampirannya (opsional)."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "letter_type_id": str(row.letter_type_id),
        "letter_type_version_id": str(row.letter_type_version_id),
        "letter_no": row.letter_no,
        "doc_code": row.doc_code,
        "subject": row.subject,
        "recipients": row.recipients or [],
        "body_data": row.body_data or {},
        "rendered_html": row.rendered_html,
        "status": row.status,
        "issued_at": row.issued_at.isoformat() if row.issued_at else None,
        "issued_by": str(row.issued_by) if row.issued_by else None,
        "qr_token": row.qr_token,
        "revoked_at": row.revoked_at.isoformat() if row.revoked_at else None,
        "revocation_reason": row.revocation_reason,
        "source_service_request_id": (
            str(row.source_service_request_id) if row.source_service_request_id else None
        ),
        "related_letter_type_id": (
            str(row.related_letter_type_id) if row.related_letter_type_id else None
        ),
        "letterhead_id": str(row.letterhead_id) if row.letterhead_id else None,
        "pdf_object_id": str(row.pdf_object_id) if row.pdf_object_id else None,
        "file_hash": row.file_hash,
        "attachments": attachments or [],
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_approval_log(row: LetterApprovalLog) -> dict[str, Any]:
    """Serialisasi satu baris riwayat persetujuan surat."""
    return {
        "id": str(row.id),
        "letter_id": str(row.letter_id),
        "approver_id": str(row.approver_id) if row.approver_id else None,
        "role_level": row.role_level,
        "action": row.action,
        "catatan": row.catatan,
        "approved_at": row.approved_at.isoformat() if row.approved_at else None,
        "signature_hash": row.signature_hash,
    }


def serialize_attachment(row: LetterAttachment) -> dict[str, Any]:
    """Serialisasi lampiran surat."""
    return {
        "id": str(row.id),
        "letter_id": str(row.letter_id),
        "storage_object_id": str(row.storage_object_id),
        "filename": row.filename,
        "content_type": row.content_type,
        "size_bytes": row.size_bytes,
        "file_hash": row.file_hash,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def serialize_research_output(row: ResearchOutput) -> dict[str, Any]:
    """Serialisasi luaran penelitian."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "requester_user_id": str(row.requester_user_id) if row.requester_user_id else None,
        "applicant_name": row.applicant_name,
        "applicant_id": row.applicant_id,
        "output_type": row.output_type,
        "title": row.title,
        "source_request_id": str(row.source_request_id) if row.source_request_id else None,
        "file_ref": row.file_ref,
        "verified": row.verified,
        "verified_at": row.verified_at.isoformat() if row.verified_at else None,
        "verified_by": str(row.verified_by) if row.verified_by else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_sample_submission(row: SampleSubmission) -> dict[str, Any]:
    """Serialisasi penerimaan sampel."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "letter_id": str(row.letter_id) if row.letter_id else None,
        "reference_no": row.reference_no,
        "applicant_name": row.applicant_name,
        "applicant_id": row.applicant_id,
        "sample_description": row.sample_description,
        "quantity": float(row.quantity),
        "unit": row.unit,
        "received_at": row.received_at.isoformat() if row.received_at else None,
        "received_by": str(row.received_by) if row.received_by else None,
        "condition_on_receipt": row.condition_on_receipt,
        "notes": row.notes,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }
