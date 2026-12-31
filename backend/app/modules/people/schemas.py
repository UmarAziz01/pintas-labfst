"""Request & response DTOs for the people module (Asprak & Aslab)."""

import uuid
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, Field

AsprakStatus = Literal["active", "on_leave", "graduated", "inactive"]
SubmissionStatus = Literal["submitted", "approved", "rejected"]
LabRole = Literal["coordinator", "assistant", "technician"]
LabStatus = Literal["active", "ended"]
CertificateType = Literal["praktikum", "kelas", "sertifikat_kompetensi"]
CertificateStatus = Literal["issued", "revoked"]


# ------------------------------------------------------------ asprak profiles


class AsprakCreateRequest(BaseModel):
    """Buat profil Asprak baru di direktori."""

    user_id: uuid.UUID | None = None
    full_name: str = Field(min_length=1, max_length=150)
    student_id: str = Field(min_length=1, max_length=50)
    study_program: str | None = Field(default=None, max_length=150)
    class_name: str | None = Field(default=None, max_length=60)
    cohort_year: int | None = Field(default=None, ge=1900, le=2200)
    current_semester: int | None = Field(default=None, ge=1, le=24)
    status: AsprakStatus = "active"
    phone: str | None = Field(default=None, max_length=30)
    email: str | None = Field(default=None, max_length=150)
    assigned_to_org_unit_id: uuid.UUID | None = None
    notes: str | None = None


class AsprakUpdateRequest(BaseModel):
    """Ubah profil Asprak."""

    user_id: uuid.UUID | None = None
    full_name: str | None = Field(default=None, min_length=1, max_length=150)
    student_id: str | None = Field(default=None, min_length=1, max_length=50)
    study_program: str | None = Field(default=None, max_length=150)
    class_name: str | None = Field(default=None, max_length=60)
    cohort_year: int | None = Field(default=None, ge=1900, le=2200)
    current_semester: int | None = Field(default=None, ge=1, le=24)
    status: AsprakStatus | None = None
    phone: str | None = Field(default=None, max_length=30)
    email: str | None = Field(default=None, max_length=150)
    assigned_to_org_unit_id: uuid.UUID | None = None
    notes: str | None = None


# ---------------------------------------------------- subject assignments


class SubjectAssignmentCreateRequest(BaseModel):
    """Catat mata kuliah yang diampu sebuah Asprak."""

    subject_code: str | None = Field(default=None, max_length=30)
    subject_name: str | None = Field(default=None, max_length=150)
    practicum_course_id: uuid.UUID | None = None
    class_name: str | None = Field(default=None, max_length=60)
    academic_period: str = Field(min_length=1, max_length=30)
    is_active: bool = True


class SubjectAssignmentUpdateRequest(BaseModel):
    """Ubah penugasan mata kuliah."""

    subject_code: str | None = Field(default=None, max_length=30)
    subject_name: str | None = Field(default=None, max_length=150)
    practicum_course_id: uuid.UUID | None = None
    class_name: str | None = Field(default=None, max_length=60)
    academic_period: str | None = Field(default=None, max_length=30)
    is_active: bool | None = None


# ------------------------------------------------------------- submissions


class SubmissionCreateRequest(BaseModel):
    """Ajukan Asprak ke Kaprodi.

    Boleh menyertakan ``asprak_profile_id`` (Asprak sudah ada di direktori)
    atau data usulan lengkap (Asprak belum punya profil).
    """

    asprak_profile_id: uuid.UUID | None = None
    proposed_full_name: str | None = Field(default=None, max_length=150)
    proposed_student_id: str | None = Field(default=None, max_length=50)
    proposed_study_program: str | None = Field(default=None, max_length=150)
    proposed_cohort_year: int | None = Field(default=None, ge=1900, le=2200)
    academic_period: str = Field(min_length=1, max_length=30)
    subject_code: str | None = Field(default=None, max_length=30)
    subject_name: str | None = Field(default=None, max_length=150)
    sk_document_ref: str | None = Field(default=None, max_length=500)


class SubmissionReviewRequest(BaseModel):
    """Catatan hasil review Kaprodi."""

    review_note: str | None = None
    sk_document_ref: str | None = Field(default=None, max_length=500)


# ---------------------------------------------------------- lab assignments


class LabAssignmentCreateRequest(BaseModel):
    """Tunjuk tenaga laboratorium untuk satu periode."""

    user_id: uuid.UUID
    org_unit_id: uuid.UUID
    role_in_lab: LabRole = "assistant"
    academic_period: str = Field(min_length=1, max_length=30)
    valid_from: date | None = None
    valid_until: date | None = None
    status: LabStatus = "active"
    sk_document_ref: str | None = Field(default=None, max_length=500)
    notes: str | None = None


class LabAssignmentUpdateRequest(BaseModel):
    """Ubah penugasan tenaga laboratorium."""

    org_unit_id: uuid.UUID | None = None
    role_in_lab: LabRole | None = None
    academic_period: str | None = Field(default=None, min_length=1, max_length=30)
    valid_from: date | None = None
    valid_until: date | None = None
    status: LabStatus | None = None
    sk_document_ref: str | None = Field(default=None, max_length=500)
    notes: str | None = None


# ------------------------------------------------------------- certificates


class CertificateIssueRequest(BaseModel):
    """Terbitkan sertifikat untuk seorang Asprak.

    Terbit hanya bila Asprak punya penugasan mata kuliah yang disetujui
    untuk periode yang sama dan ada penugasan laboran aktif pada periode itu.
    """

    asprak_profile_id: uuid.UUID
    certificate_type: CertificateType = "praktikum"
    academic_period: str = Field(min_length=1, max_length=30)
    subject_name: str = Field(min_length=1, max_length=150)
    payload: dict[str, Any] | None = None


class CertificateRevokeRequest(BaseModel):
    """Cabut sertifikat yang sudah terbit."""

    revocation_reason: str = Field(min_length=1, max_length=500)
