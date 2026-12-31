"""Tenant-scoped models for the people module (Asprak & Aslab directories).

Lima tabel, mengikuti rancangan spesifikasi "sistem manajemen tracing layanan
laboratorium" bagian D (form pengajuan publik) dan H (database Asprak):

``AsprakProfile``
    Direktori utama Asisten Praktikum (Asprak): NIM, angkatan, prodi, dan
    laboratorium yang dibantu. Sumber data tunggal untuk
    form pengajuan publik — bukan teks bebas.

``AsprakSubjectAssignment``
    Mata kuliah yang diampu oleh seorang Asprak pada satu periode
    akademik. Inilah yang membuat data Asprak "valid dan terdokumentasi"
    untuk pelaporan honorarium/sertifikat.

``AsprakSubmission``
    Pengajuan Asprak ke Kaprodi. Disetujui → baris profil dan penugasan
    mata kuliah terbentuk otomatis.

``LabAssignment``
    Struktur kepengurusan laboratorium (koordinator, asisten,
    teknisi) per periode akademik, beserta acuan Surat Keputusan.

``AsprakCertificate``
    Sertifikat yang terbit otomatis dari penugasan mata kuliah yang
    disetujui, dengan nomor seri dan token QR untuk verifikasi publik.
"""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    Date,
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

# ------------------------------------------------------------------- asprak

#: Status kelayakan Asprak.
ASPRAK_STATUS_ACTIVE = "active"
ASPRAK_STATUS_ON_LEAVE = "on_leave"
ASPRAK_STATUS_GRADUATED = "graduated"
ASPRAK_STATUS_INACTIVE = "inactive"
ASPRAK_STATUSES = (
    ASPRAK_STATUS_ACTIVE,
    ASPRAK_STATUS_ON_LEAVE,
    ASPRAK_STATUS_GRADUATED,
    ASPRAK_STATUS_INACTIVE,
)

#: Prefix nomor seri sertifikat.
CERTIFICATE_PREFIX = "LAB-FST"
CERTIFICATE_SEGMENT = "ASPRAK"

#: Kode role yang menandai pengajar praktikum. Daftar Asprak diambil dari
#: user yang memegang salah satu role ini, bukan dari baris direktori.
ASPRAK_ROLE_CODES = ("ASPRAK", "ASISTEN_PRAKTIKUM")


class AsprakProfile(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Direktori Asprak (Asisten Praktikum) — satu baris per orang."""

    __tablename__ = "asprak_profiles"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id", "student_id", name="uq_asprak_profiles_tenant_student_id"
        ),
        Index("ix_asprak_profiles_tenant_status", "tenant_id", "status"),
        Index(
            "ix_asprak_profiles_tenant_org_unit", "tenant_id", "assigned_to_org_unit_id"
        ),
        Index("ix_asprak_profiles_tenant_cohort", "tenant_id", "cohort_year"),
        Index("ix_asprak_profiles_tenant_study_program", "tenant_id", "study_program"),
    )

    #: Akun pengguna — boleh kosong bila Asprak belum punya akun.
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    #: Nomor Induk Mahasiswa (NIM) — unik per tenant.
    student_id: Mapped[str] = mapped_column(String(50), nullable=False)
    study_program: Mapped[str | None] = mapped_column(String(150), nullable=True)
    class_name: Mapped[str | None] = mapped_column(String(60), nullable=True)
    #: Tahun angkatan.
    cohort_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    current_semester: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=ASPRAK_STATUS_ACTIVE,
        server_default=text("'active'"),
    )
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    email: Mapped[str | None] = mapped_column(String(150), nullable=True)
    #: Laboratorium yang dibantu Asprak.
    assigned_to_org_unit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("org_units.id", ondelete="SET NULL"), nullable=True
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class AsprakSubjectAssignment(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Mata kuliah yang diampu Asprak pada satu periode akademik."""

    __tablename__ = "asprak_subject_assignments"
    __table_args__ = (
        # Unik per acara (bukan per mata kuliah): satu Asprak boleh mengampu
        # beberapa kelas dari mata kuliah yang sama. COALESCE dipakai supaya
        # penugasan lama tanpa acara tetap ikut terlindungi.
        Index(
            "uq_asprak_assignments_profile_subject_period_course",
            "tenant_id",
            "asprak_profile_id",
            "subject_code",
            "academic_period",
            text(
                "(COALESCE(practicum_course_id, "
                "'00000000-0000-0000-0000-000000000000'::uuid))"
            ),
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index(
            "ix_asprak_subject_assignments_tenant_subject",
            "tenant_id",
            "subject_code",
            "academic_period",
        ),
        Index(
            "ix_asprak_subject_assignments_tenant_profile",
            "tenant_id",
            "asprak_profile_id",
        ),
    )

    asprak_profile_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("asprak_profiles.id", ondelete="CASCADE"),
        nullable=False,
    )
    #: Acara praktikum yang diampu. Nullable supaya penugasan lama tetap sah
    #: walau katalog praktikum belum ada.
    practicum_course_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey(
            "practicum_courses.id",
            ondelete="SET NULL",
            name="fk_asprak_subject_assignments_course_id_practicum_courses",
        ),
        nullable=True,
    )
    subject_code: Mapped[str] = mapped_column(String(30), nullable=False)
    subject_name: Mapped[str] = mapped_column(String(150), nullable=False)
    class_name: Mapped[str | None] = mapped_column(String(60), nullable=True)
    #: Contoh: "2025/2026 Ganjil".
    academic_period: Mapped[str] = mapped_column(String(30), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )


# --------------------------------------------------------------- submission

#: Status pengajuan Asprak ke Kaprodi.
SUBMISSION_STATUS_SUBMITTED = "submitted"
SUBMISSION_STATUS_APPROVED = "approved"
SUBMISSION_STATUS_REJECTED = "rejected"
SUBMISSION_STATUSES = (
    SUBMISSION_STATUS_SUBMITTED,
    SUBMISSION_STATUS_APPROVED,
    SUBMISSION_STATUS_REJECTED,
)


class AsprakSubmission(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Pengajuan Asprak ke Kaprodi — sumber sah bagi profil Asprak."""

    __tablename__ = "asprak_submissions"
    __table_args__ = (
        Index("ix_asprak_submissions_tenant_status", "tenant_id", "status"),
        Index(
            "ix_asprak_submissions_tenant_period", "tenant_id", "academic_period"
        ),
        Index(
            "ix_asprak_submissions_tenant_profile",
            "tenant_id",
            "asprak_profile_id",
        ),
    )

    #: Profil Asprak — terisi otomatis saat pengajuan memakai data master.
    asprak_profile_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("asprak_profiles.id", ondelete="SET NULL"),
        nullable=True,
    )
    # --- Data usulan (dipakai bila Asprak belum punya profil)
    proposed_full_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    proposed_student_id: Mapped[str | None] = mapped_column(String(50), nullable=True)
    proposed_study_program: Mapped[str | None] = mapped_column(String(150), nullable=True)
    proposed_cohort_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    #: Periode akademik, mis. "2025/2026 Ganjil".
    academic_period: Mapped[str] = mapped_column(String(30), nullable=False)
    subject_code: Mapped[str | None] = mapped_column(String(30), nullable=True)
    subject_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=SUBMISSION_STATUS_SUBMITTED,
        server_default=text("'submitted'"),
    )
    submitted_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    #: Kaprodi yang menilai.
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    #: Referensi lampiran Surat Keputusan (nama objek atau tautan storage).
    sk_document_ref: Mapped[str | None] = mapped_column(String(500), nullable=True)


# ------------------------------------------------------------ lab assignment

#: Peran dalam kepengurusan laboratorium.
LAB_ROLE_COORDINATOR = "coordinator"
LAB_ROLE_ASSISTANT = "assistant"
LAB_ROLE_TECHNICIAN = "technician"
LAB_ROLES = (LAB_ROLE_COORDINATOR, LAB_ROLE_ASSISTANT, LAB_ROLE_TECHNICIAN)

#: Status penugasan laboran.
LAB_STATUS_ACTIVE = "active"
LAB_STATUS_ENDED = "ended"
LAB_STATUSES = (LAB_STATUS_ACTIVE, LAB_STATUS_ENDED)


class LabAssignment(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Penugasan tenaga laboratorium per periode akademik."""

    __tablename__ = "lab_assignments"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "user_id",
            "org_unit_id",
            "academic_period",
            name="uq_lab_assignments_tenant_user_org_period",
        ),
        Index(
            "ix_lab_assignments_tenant_period_status",
            "tenant_id",
            "academic_period",
            "status",
        ),
        Index("ix_lab_assignments_tenant_org_unit", "tenant_id", "org_unit_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    org_unit_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("org_units.id", ondelete="RESTRICT"), nullable=False
    )
    role_in_lab: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=LAB_ROLE_ASSISTANT,
        server_default=text("'assistant'"),
    )
    academic_period: Mapped[str] = mapped_column(String(30), nullable=False)
    valid_from: Mapped[date | None] = mapped_column(Date, nullable=True)
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default=LAB_STATUS_ACTIVE, server_default=text("'active'")
    )
    sk_document_ref: Mapped[str | None] = mapped_column(String(500), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


# --------------------------------------------------------------- certificate

#: Jenis sertifikat yang dapat diterbitkan.
CERTIFICATE_TYPE_PRAKTIKUM = "praktikum"
CERTIFICATE_TYPE_KELAS = "kelas"
CERTIFICATE_TYPE_KOMPETENSI = "sertifikat_kompetensi"
CERTIFICATE_TYPES = (
    CERTIFICATE_TYPE_PRAKTIKUM,
    CERTIFICATE_TYPE_KELAS,
    CERTIFICATE_TYPE_KOMPETENSI,
)

#: Status sertifikat.
CERTIFICATE_STATUS_ISSUED = "issued"
CERTIFICATE_STATUS_REVOKED = "revoked"
CERTIFICATE_STATUSES = (CERTIFICATE_STATUS_ISSUED, CERTIFICATE_STATUS_REVOKED)


class AsprakCertificate(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Sertifikat Asprak — terbit otomatis dari penugasan yang disetujui."""

    __tablename__ = "asprak_certificates"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id", "serial_number", name="uq_asprak_certificates_tenant_serial"
        ),
        UniqueConstraint("qr_token", name="uq_asprak_certificates_qr_token"),
        Index("ix_asprak_certificates_tenant_profile", "tenant_id", "asprak_profile_id"),
        Index(
            "ix_asprak_certificates_tenant_period",
            "tenant_id",
            "academic_period",
            "status",
        ),
    )

    asprak_profile_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("asprak_profiles.id", ondelete="CASCADE"),
        nullable=False,
    )
    certificate_type: Mapped[str] = mapped_column(String(30), nullable=False)
    academic_period: Mapped[str] = mapped_column(String(30), nullable=False)
    subject_name: Mapped[str] = mapped_column(String(150), nullable=False)
    #: Nomor seri, mis. "LAB-FST/ASPRAK/2025-2026 Ganjil/001".
    serial_number: Mapped[str] = mapped_column(String(120), nullable=False)
    #: Token QR kriptografis untuk verifikasi publik.
    qr_token: Mapped[str] = mapped_column(String(64), nullable=False)
    issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    issued_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    #: Data yang dirender ke sertifikat (nama, NIM, prodi, dsb.).
    payload: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=CERTIFICATE_STATUS_ISSUED,
        server_default=text("'issued'"),
    )
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    revocation_reason: Mapped[str | None] = mapped_column(Text, nullable=True)


# ---------------------------------------------------------------- serializers


def serialize_asprak_profile(
    profile: AsprakProfile, *, org_unit_name: str | None = None
) -> dict[str, Any]:
    return {
        "id": str(profile.id),
        "tenant_id": str(profile.tenant_id),
        "user_id": str(profile.user_id) if profile.user_id else None,
        "full_name": profile.full_name,
        "student_id": profile.student_id,
        "study_program": profile.study_program,
        "class_name": profile.class_name,
        "cohort_year": profile.cohort_year,
        "current_semester": profile.current_semester,
        "status": profile.status,
        "phone": profile.phone,
        "email": profile.email,
        "assigned_to_org_unit_id": (
            str(profile.assigned_to_org_unit_id) if profile.assigned_to_org_unit_id else None
        ),
        "assigned_to_org_unit_name": org_unit_name,
        "notes": profile.notes,
        "created_at": profile.created_at.isoformat() if profile.created_at else None,
        "updated_at": profile.updated_at.isoformat() if profile.updated_at else None,
    }


def serialize_subject_assignment(
    assignment: AsprakSubjectAssignment,
    *,
    practicum_course_code: str | None = None,
    practicum_course_title: str | None = None,
) -> dict[str, Any]:
    return {
        "id": str(assignment.id),
        "tenant_id": str(assignment.tenant_id),
        "asprak_profile_id": str(assignment.asprak_profile_id),
        "practicum_course_id": (
            str(assignment.practicum_course_id) if assignment.practicum_course_id else None
        ),
        "practicum_course_code": practicum_course_code,
        "practicum_course_title": practicum_course_title,
        "subject_code": assignment.subject_code,
        "subject_name": assignment.subject_name,
        "class_name": assignment.class_name,
        "academic_period": assignment.academic_period,
        "is_active": assignment.is_active,
        "created_at": assignment.created_at.isoformat() if assignment.created_at else None,
        "updated_at": assignment.updated_at.isoformat() if assignment.updated_at else None,
    }


def serialize_submission(submission: AsprakSubmission) -> dict[str, Any]:
    return {
        "id": str(submission.id),
        "tenant_id": str(submission.tenant_id),
        "asprak_profile_id": (
            str(submission.asprak_profile_id) if submission.asprak_profile_id else None
        ),
        "proposed_full_name": submission.proposed_full_name,
        "proposed_student_id": submission.proposed_student_id,
        "proposed_study_program": submission.proposed_study_program,
        "proposed_cohort_year": submission.proposed_cohort_year,
        "academic_period": submission.academic_period,
        "subject_code": submission.subject_code,
        "subject_name": submission.subject_name,
        "status": submission.status,
        "submitted_by": str(submission.submitted_by) if submission.submitted_by else None,
        "submitted_at": submission.submitted_at.isoformat() if submission.submitted_at else None,
        "reviewed_by": str(submission.reviewed_by) if submission.reviewed_by else None,
        "reviewed_at": submission.reviewed_at.isoformat() if submission.reviewed_at else None,
        "review_note": submission.review_note,
        "sk_document_ref": submission.sk_document_ref,
        "created_at": submission.created_at.isoformat() if submission.created_at else None,
    }


def serialize_lab_assignment(
    assignment: LabAssignment,
    *,
    org_unit_name: str | None = None,
    user_name: str | None = None,
) -> dict[str, Any]:
    return {
        "id": str(assignment.id),
        "tenant_id": str(assignment.tenant_id),
        "user_id": str(assignment.user_id),
        "user_name": user_name,
        "org_unit_id": str(assignment.org_unit_id),
        "org_unit_name": org_unit_name,
        "role_in_lab": assignment.role_in_lab,
        "academic_period": assignment.academic_period,
        "valid_from": assignment.valid_from.isoformat() if assignment.valid_from else None,
        "valid_until": assignment.valid_until.isoformat() if assignment.valid_until else None,
        "status": assignment.status,
        "sk_document_ref": assignment.sk_document_ref,
        "notes": assignment.notes,
        "created_at": assignment.created_at.isoformat() if assignment.created_at else None,
        "updated_at": assignment.updated_at.isoformat() if assignment.updated_at else None,
    }


def serialize_certificate(
    certificate: AsprakCertificate,
    *,
    asprak_name: str | None = None,
    student_id: str | None = None,
) -> dict[str, Any]:
    return {
        "id": str(certificate.id),
        "tenant_id": str(certificate.tenant_id),
        "asprak_profile_id": str(certificate.asprak_profile_id),
        "asprak_name": asprak_name,
        "student_id": student_id,
        "certificate_type": certificate.certificate_type,
        "academic_period": certificate.academic_period,
        "subject_name": certificate.subject_name,
        "serial_number": certificate.serial_number,
        "qr_token": certificate.qr_token,
        "issued_at": certificate.issued_at.isoformat() if certificate.issued_at else None,
        "issued_by": str(certificate.issued_by) if certificate.issued_by else None,
        "payload": certificate.payload or {},
        "status": certificate.status,
        "revoked_at": (
            certificate.revoked_at.isoformat() if certificate.revoked_at else None
        ),
        "revocation_reason": certificate.revocation_reason,
        "created_at": certificate.created_at.isoformat() if certificate.created_at else None,
    }
