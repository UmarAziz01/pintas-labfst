"""Business logic for the people module (Asprak & Aslab directories).

Alur utama yang dijaga di sini:

* **Pengajuan ke Kaprodi** — pengajuan Asprak yang disetujui otomatis
  membentuk baris ``asprak_profiles`` dan ``asprak_subject_assignments``,
  sehingga direktori Asprak selalu berasal dari data yang sudah disetujui.
* **Sertifikat** — terbit hanya bila Asprak punya penugasan mata kuliah
  yang disetujui untuk periode yang sama **dan** ada tenaga laboratorium
  aktif pada periode itu (acuan Surat Keputusan).
"""

import uuid
import zlib
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.exceptions import BadRequestError, ConflictError, NotFoundError
from app.common.utils import generate_qr_token
from app.modules.people.models import (
    ASPRAK_ROLE_CODES,
    ASPRAK_STATUS_ACTIVE,
    CERTIFICATE_PREFIX,
    CERTIFICATE_SEGMENT,
    CERTIFICATE_STATUS_ISSUED,
    CERTIFICATE_STATUS_REVOKED,
    SUBMISSION_STATUS_APPROVED,
    SUBMISSION_STATUS_REJECTED,
    SUBMISSION_STATUS_SUBMITTED,
    AsprakCertificate,
    AsprakProfile,
    AsprakSubjectAssignment,
    AsprakSubmission,
    LabAssignment,
    serialize_asprak_profile,
    serialize_certificate,
    serialize_lab_assignment,
    serialize_subject_assignment,
    serialize_submission,
)
from app.modules.people.repository import PeopleRepository

#: Berapa banyak baris maksimum yang boleh dikembalikan list publik.
PUBLIC_LIST_LIMIT = 200


class PeopleService:
    """Service layer untuk direktori Asprak/Aslab, pengajuan, dan sertifikat."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = PeopleRepository(db)

    # ------------------------------------------------------- asprak profiles

    async def create_asprak(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Buat profil Asprak baru. NIM harus unik di dalam tenant."""
        student_id = str(payload["student_id"]).strip()
        if not student_id:
            raise BadRequestError("NIM wajib diisi.")

        existing = await self.repo.get_profile_by_student_id(tenant_id, student_id)
        if existing is not None:
            raise ConflictError(
                f"NIM {student_id} sudah terdaftar di direktori Asprak tenant ini."
            )

        profile = AsprakProfile(
            tenant_id=tenant_id,
            user_id=payload.get("user_id"),
            full_name=str(payload["full_name"]).strip(),
            student_id=student_id,
            study_program=payload.get("study_program"),
            class_name=payload.get("class_name"),
            cohort_year=payload.get("cohort_year"),
            current_semester=payload.get("current_semester"),
            status=payload.get("status") or ASPRAK_STATUS_ACTIVE,
            phone=payload.get("phone"),
            email=payload.get("email"),
            assigned_to_org_unit_id=payload.get("assigned_to_org_unit_id"),
            notes=payload.get("notes"),
        )
        self.db.add(profile)
        await self.db.flush()
        return serialize_asprak_profile(profile)

    async def update_asprak(
        self, tenant_id: uuid.UUID, profile_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Ubah profil Asprak."""
        found = await self.repo.get_profile(tenant_id, profile_id)
        if found is None:
            raise NotFoundError("Profil Asprak tidak ditemukan.")
        profile, org_unit_name = found

        if payload.get("student_id"):
            new_sid = str(payload["student_id"]).strip()
            other = await self.repo.get_profile_by_student_id(tenant_id, new_sid)
            if other is not None and other.id != profile.id:
                raise ConflictError(
                    f"NIM {new_sid} sudah dipakai Asprak lain di tenant ini."
                )

        for field in (
            "user_id",
            "full_name",
            "student_id",
            "study_program",
            "class_name",
            "cohort_year",
            "current_semester",
            "status",
            "phone",
            "email",
            "assigned_to_org_unit_id",
            "notes",
        ):
            if field in payload:
                setattr(profile, field, payload[field])
        if payload.get("student_id"):
            profile.student_id = str(payload["student_id"]).strip()
        if payload.get("full_name"):
            profile.full_name = str(payload["full_name"]).strip()

        await self.db.flush()
        return serialize_asprak_profile(profile, org_unit_name=org_unit_name)

    async def get_asprak(self, tenant_id: uuid.UUID, profile_id: uuid.UUID) -> dict[str, Any]:
        found = await self.repo.get_profile(tenant_id, profile_id)
        if found is None:
            raise NotFoundError("Profil Asprak tidak ditemukan.")
        profile, org_unit_name = found
        return serialize_asprak_profile(profile, org_unit_name=org_unit_name)

    async def delete_asprak(self, tenant_id: uuid.UUID, profile_id: uuid.UUID) -> None:
        """Soft-delete profil Asprak."""
        found = await self.repo.get_profile(tenant_id, profile_id)
        if found is None:
            raise NotFoundError("Profil Asprak tidak ditemukan.")
        profile, _ = found
        profile.deleted_at = datetime.now(UTC)

    async def list_aspraks(
        self,
        tenant_id: uuid.UUID,
        *,
        org_unit_id: uuid.UUID | None = None,
        cohort_year: int | None = None,
        status: str | None = None,
        study_program: str | None = None,
        search: str | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_profiles(
            tenant_id,
            org_unit_id=org_unit_id,
            cohort_year=cohort_year,
            status=status,
            study_program=study_program,
            search=search,
            offset=(page - 1) * per_page,
            limit=per_page,
        )
        return [serialize_asprak_profile(p, org_unit_name=name) for p, name in rows], total

    # ------------------------------------------------------ asprak dari role

    async def list_asprak_users(self, tenant_id: uuid.UUID) -> list[dict[str, Any]]:
        """Daftar Asprak — diambil dari user yang memegang role Asprak.

        Kolom ``asprak_profile_id`` terisi kalau user itu sudah punya baris
        di direktori Asprak; kalau belum, profilnya dibuat otomatis saat
        penugasan mata kuliah dicatat.
        """
        rows = await self.repo.list_asprak_users(tenant_id, ASPRAK_ROLE_CODES)
        return [
            {
                "user_id": row["user_id"],
                "full_name": row["full_name"],
                "email": row["email"],
                "nim": row["nim"],
                "member_group": row["member_group"],
                "role_codes": row["role_codes"],
                "asprak_profile_id": row["asprak_profile_id"],
            }
            for row in rows
        ]

    async def resolve_profile_for_user(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID
    ) -> AsprakProfile:
        """Profil Asprak milik user — dibuat otomatis bila belum ada.

        NIM diambil dari data anggota; kalau anggota belum punya NIM, kode
        turunan dari id user dipakai supaya tetap unik per tenant.
        """
        existing = await self.repo.get_profile_by_user_id(tenant_id, user_id)
        if existing is not None:
            return existing

        found = await self.repo.get_user_for_asprak(tenant_id, user_id)
        if found is None:
            raise NotFoundError("Pengguna tidak ditemukan pada tenant ini.")
        user, member_profile = found

        student_id = (member_profile.nim if member_profile else None) or (
            f"ASPRAK-{str(user_id).split('-')[0].upper()}"
        )
        clash = await self.repo.get_profile_by_student_id(tenant_id, student_id)
        if clash is not None:
            raise ConflictError(
                f"NIM {student_id} sudah dipakai Asprak lain di tenant ini."
            )

        profile = AsprakProfile(
            tenant_id=tenant_id,
            user_id=user_id,
            full_name=user.full_name,
            student_id=student_id,
            status=ASPRAK_STATUS_ACTIVE,
            email=user.email,
        )
        self.db.add(profile)
        await self.db.flush()
        return profile

    # --------------------------------------------------- subject assignments

    async def create_subject_assignment(
        self, tenant_id: uuid.UUID, profile_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Catat mata kuliah yang diampu Asprak.

        ``practicum_course_id`` menautkan penugasan ke acara praktikum di
        katalog; kode & nama mata kuliah otomatis diambil dari acara itu
        kalau tidak diisi manual.
        """
        profile = await self.repo.get_profile(tenant_id, profile_id)
        if profile is None:
            raise NotFoundError("Profil Asprak tidak ditemukan.")
        return await self._create_subject_assignment(tenant_id, profile, payload)

    async def create_subject_assignment_for_user(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Catat mata kuliah yang diampu user ber-role Asprak.

        Profil Asprak dibuat otomatis bila user itu belum punya baris di
        direktori, sehingga penugasan tetap bisa dicatat.
        """
        if not await self.repo.user_has_role(tenant_id, user_id, ASPRAK_ROLE_CODES):
            raise BadRequestError("Pengguna ini tidak memegang role Asprak.")
        profile = await self.resolve_profile_for_user(tenant_id, user_id)
        return await self._create_subject_assignment(tenant_id, profile, payload)

    async def _create_subject_assignment(
        self, tenant_id: uuid.UUID, profile: AsprakProfile, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Buat penugasan mata kuliah untuk sebuah profil Asprak."""
        profile_id = profile.id
        course = None
        course_id = payload.get("practicum_course_id")
        subject = None
        if course_id is not None:
            course = await self.repo.get_practicum_course(tenant_id, course_id)
            if course is None:
                raise NotFoundError("Acara praktikum tidak ditemukan.")
            subject = await self.repo.get_practicum_course_subject(tenant_id, course_id)

        # Mata kuliah yang diampu = mata kuliah milik acara. Kalau acaranya belum
        # punya mata kuliah, kode & judul acara dipakai supaya tetap terisi.
        subject_code = str(
            payload.get("subject_code")
            or (subject[0] if subject and subject[0] else "")
            or (course.code if course else "")
        ).strip()
        if not subject_code:
            raise BadRequestError("Kode mata kuliah wajib diisi.")
        subject_name = str(
            payload.get("subject_name")
            or (subject[1] if subject and subject[1] else "")
            or (course.title if course else "")
        ).strip()
        if not subject_name:
            raise BadRequestError("Nama mata kuliah wajib diisi.")

        academic_period = str(payload["academic_period"]).strip()
        existing = await self.repo.find_subject_assignment(
            tenant_id,
            asprak_profile_id=profile_id,
            subject_code=subject_code,
            academic_period=academic_period,
            practicum_course_id=course.id if course else None,
        )
        if existing is not None:
            raise ConflictError(
                f"Penugasan {subject_code} pada periode {academic_period} sudah ada."
            )

        assignment = AsprakSubjectAssignment(
            tenant_id=tenant_id,
            asprak_profile_id=profile_id,
            practicum_course_id=course.id if course else None,
            subject_code=subject_code,
            subject_name=subject_name,
            class_name=payload.get("class_name"),
            academic_period=academic_period,
            is_active=bool(payload.get("is_active", True)),
        )
        self.db.add(assignment)
        await self.db.flush()
        return serialize_subject_assignment(assignment)

    async def update_subject_assignment(
        self, tenant_id: uuid.UUID, assignment_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        assignment = await self.repo.get_subject_assignment(tenant_id, assignment_id)
        if assignment is None:
            raise NotFoundError("Penugasan mata kuliah tidak ditemukan.")
        if payload.get("practicum_course_id") is not None:
            course = await self.repo.get_practicum_course(
                tenant_id, payload["practicum_course_id"]
            )
            if course is None:
                raise NotFoundError("Acara praktikum tidak ditemukan.")
            assignment.practicum_course_id = course.id
        for field in (
            "subject_code",
            "subject_name",
            "class_name",
            "academic_period",
            "is_active",
        ):
            if field in payload:
                setattr(assignment, field, payload[field])
        await self.db.flush()
        return serialize_subject_assignment(assignment)

    async def delete_subject_assignment(
        self, tenant_id: uuid.UUID, assignment_id: uuid.UUID
    ) -> None:
        assignment = await self.repo.get_subject_assignment(tenant_id, assignment_id)
        if assignment is None:
            raise NotFoundError("Penugasan mata kuliah tidak ditemukan.")
        assignment.deleted_at = datetime.now(UTC)

    async def list_subject_assignments(
        self,
        tenant_id: uuid.UUID,
        *,
        asprak_profile_id: uuid.UUID | None = None,
        subject_code: str | None = None,
        academic_period: str | None = None,
        is_active: bool | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_subject_assignments(
            tenant_id,
            asprak_profile_id=asprak_profile_id,
            subject_code=subject_code,
            academic_period=academic_period,
            is_active=is_active,
            offset=(page - 1) * per_page,
            limit=per_page,
        )
        courses = await self.repo.practicum_course_info(
            tenant_id,
            [
                row.practicum_course_id
                for row in rows
                if row.practicum_course_id is not None
            ],
        )
        return [
            serialize_subject_assignment(
                row,
                practicum_course_code=(
                    courses[row.practicum_course_id][0]
                    if row.practicum_course_id in courses
                    else None
                ),
                practicum_course_title=(
                    courses[row.practicum_course_id][1]
                    if row.practicum_course_id in courses
                    else None
                ),
            )
            for row in rows
        ], total

    # ------------------------------------------------------------ submissions

    async def submit_asprak(
        self, tenant_id: uuid.UUID, payload: dict[str, Any], *, submitted_by: str | None = None
    ) -> dict[str, Any]:
        """Ajukan Asprak ke Kaprodi."""
        profile_id = payload.get("asprak_profile_id")
        if profile_id is not None:
            found = await self.repo.get_profile(tenant_id, profile_id)
            if found is None:
                raise NotFoundError("Profil Asprak tidak ditemukan.")
        elif not payload.get("proposed_full_name") or not payload.get("proposed_student_id"):
            raise BadRequestError(
                "Pengajuan harus menunjuk profil Asprak existing atau memuat "
                "nama lengkap dan NIM usulan."
            )

        submission = AsprakSubmission(
            tenant_id=tenant_id,
            asprak_profile_id=profile_id,
            proposed_full_name=payload.get("proposed_full_name"),
            proposed_student_id=payload.get("proposed_student_id"),
            proposed_study_program=payload.get("proposed_study_program"),
            proposed_cohort_year=payload.get("proposed_cohort_year"),
            academic_period=str(payload["academic_period"]).strip(),
            subject_code=payload.get("subject_code"),
            subject_name=payload.get("subject_name"),
            status=SUBMISSION_STATUS_SUBMITTED,
            sk_document_ref=payload.get("sk_document_ref"),
        )
        if submitted_by:
            try:
                submission.submitted_by = uuid.UUID(submitted_by)
            except ValueError:
                submission.submitted_by = None
        self.db.add(submission)
        await self.db.flush()
        return serialize_submission(submission)

    async def list_submissions(
        self,
        tenant_id: uuid.UUID,
        *,
        status: str | None = None,
        academic_period: str | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_submissions(
            tenant_id,
            status=status,
            academic_period=academic_period,
            offset=(page - 1) * per_page,
            limit=per_page,
        )
        return [serialize_submission(row) for row in rows], total

    async def approve_submission(
        self,
        tenant_id: uuid.UUID,
        submission_id: uuid.UUID,
        *,
        reviewed_by: str | None = None,
        review_note: str | None = None,
        sk_document_ref: str | None = None,
    ) -> dict[str, Any]:
        """Setujui pengajuan: profil Asprak + penugasan mata kuliah terbentuk."""
        submission = await self.repo.get_submission(tenant_id, submission_id)
        if submission is None:
            raise NotFoundError("Pengajuan tidak ditemukan.")
        if submission.status != SUBMISSION_STATUS_SUBMITTED:
            raise BadRequestError(
                f"Pengajuan sudah berstatus {submission.status} dan tidak bisa disetujui lagi."
            )

        profile = await self._resolve_profile_for_submission(tenant_id, submission)
        submission.asprak_profile_id = profile.id
        submission.status = SUBMISSION_STATUS_APPROVED
        submission.reviewed_at = datetime.now(UTC)
        submission.review_note = review_note
        if sk_document_ref:
            submission.sk_document_ref = sk_document_ref
        if reviewed_by:
            try:
                submission.reviewed_by = uuid.UUID(reviewed_by)
            except ValueError:
                submission.reviewed_by = None

        assignment = await self._ensure_subject_assignment(tenant_id, profile, submission)

        await self.db.flush()
        data = serialize_submission(submission)
        data["asprak_profile"] = serialize_asprak_profile(profile)
        data["subject_assignment"] = serialize_subject_assignment(assignment)
        return data

    async def reject_submission(
        self,
        tenant_id: uuid.UUID,
        submission_id: uuid.UUID,
        *,
        reviewed_by: str | None = None,
        review_note: str | None = None,
    ) -> dict[str, Any]:
        """Tolak pengajuan dengan alasan."""
        submission = await self.repo.get_submission(tenant_id, submission_id)
        if submission is None:
            raise NotFoundError("Pengajuan tidak ditemukan.")
        if submission.status != SUBMISSION_STATUS_SUBMITTED:
            raise BadRequestError(
                f"Pengajuan sudah berstatus {submission.status} dan tidak bisa ditinjau lagi."
            )
        submission.status = SUBMISSION_STATUS_REJECTED
        submission.reviewed_at = datetime.now(UTC)
        submission.review_note = review_note
        if reviewed_by:
            try:
                submission.reviewed_by = uuid.UUID(reviewed_by)
            except ValueError:
                submission.reviewed_by = None
        await self.db.flush()
        return serialize_submission(submission)

    async def _resolve_profile_for_submission(
        self, tenant_id: uuid.UUID, submission: AsprakSubmission
    ) -> AsprakProfile:
        """Ambil profil Asprak dari pengajuan — buat bila belum ada."""
        if submission.asprak_profile_id:
            found = await self.repo.get_profile(tenant_id, submission.asprak_profile_id)
            if found is not None:
                profile, _ = found
                if profile.status != ASPRAK_STATUS_ACTIVE:
                    profile.status = ASPRAK_STATUS_ACTIVE
                return profile

        student_id = (submission.proposed_student_id or "").strip()
        if not student_id:
            raise BadRequestError(
                "Pengajuan tidak memuat NIM usulan sehingga profil tidak dapat dibuat."
            )

        profile = await self.repo.get_profile_by_student_id(tenant_id, student_id)
        if profile is None:
            profile = AsprakProfile(
                tenant_id=tenant_id,
                full_name=(submission.proposed_full_name or student_id).strip(),
                student_id=student_id,
                study_program=submission.proposed_study_program,
                cohort_year=submission.proposed_cohort_year,
                status=ASPRAK_STATUS_ACTIVE,
            )
            self.db.add(profile)
            await self.db.flush()
        return profile

    async def _ensure_subject_assignment(
        self, tenant_id: uuid.UUID, profile: AsprakProfile, submission: AsprakSubmission
    ) -> AsprakSubjectAssignment:
        """Pastikan penugasan mata kuliah ada dan aktif."""
        subject_code = (submission.subject_code or "").strip()
        subject_name = (submission.subject_name or "").strip()
        if not subject_code or not subject_name:
            raise BadRequestError(
                "Mata kuliah (kode dan nama) wajib diisi agar penugasan Asprak "
                "terbentuk dan dapat dipakai untuk penerbitan sertifikat."
            )
        period = submission.academic_period

        assignment = await self.repo.find_subject_assignment(
            tenant_id,
            asprak_profile_id=profile.id,
            subject_code=subject_code,
            academic_period=period,
        )
        if assignment is None:
            assignment = AsprakSubjectAssignment(
                tenant_id=tenant_id,
                asprak_profile_id=profile.id,
                subject_code=subject_code,
                subject_name=subject_name,
                academic_period=period,
                is_active=True,
            )
            self.db.add(assignment)
            await self.db.flush()
        elif not assignment.is_active:
            assignment.is_active = True
            assignment.subject_name = subject_name
        return assignment

    # -------------------------------------------------------- lab assignments

    async def create_lab_assignment(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Tunjuk tenaga laboratorium untuk satu periode."""
        assignment = LabAssignment(
            tenant_id=tenant_id,
            user_id=payload["user_id"],
            org_unit_id=payload["org_unit_id"],
            role_in_lab=payload.get("role_in_lab") or "assistant",
            academic_period=str(payload["academic_period"]).strip(),
            valid_from=payload.get("valid_from"),
            valid_until=payload.get("valid_until"),
            status=payload.get("status") or "active",
            sk_document_ref=payload.get("sk_document_ref"),
            notes=payload.get("notes"),
        )
        self.db.add(assignment)
        await self.db.flush()
        return serialize_lab_assignment(assignment)

    async def update_lab_assignment(
        self, tenant_id: uuid.UUID, assignment_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        found = await self.repo.get_lab_assignment(tenant_id, assignment_id)
        if found is None:
            raise NotFoundError("Penugasan laboratorium tidak ditemukan.")
        assignment, org_unit_name, user_name = found
        for field in (
            "org_unit_id",
            "role_in_lab",
            "academic_period",
            "valid_from",
            "valid_until",
            "status",
            "sk_document_ref",
            "notes",
        ):
            if field in payload:
                setattr(assignment, field, payload[field])
        await self.db.flush()
        return serialize_lab_assignment(
            assignment, org_unit_name=org_unit_name, user_name=user_name
        )

    async def get_lab_assignment(
        self, tenant_id: uuid.UUID, assignment_id: uuid.UUID
    ) -> dict[str, Any]:
        found = await self.repo.get_lab_assignment(tenant_id, assignment_id)
        if found is None:
            raise NotFoundError("Penugasan laboratorium tidak ditemukan.")
        assignment, org_unit_name, user_name = found
        return serialize_lab_assignment(
            assignment, org_unit_name=org_unit_name, user_name=user_name
        )

    async def delete_lab_assignment(
        self, tenant_id: uuid.UUID, assignment_id: uuid.UUID
    ) -> None:
        found = await self.repo.get_lab_assignment(tenant_id, assignment_id)
        if found is None:
            raise NotFoundError("Penugasan laboratorium tidak ditemukan.")
        assignment, _, _ = found
        assignment.deleted_at = datetime.now(UTC)

    async def list_lab_assignments(
        self,
        tenant_id: uuid.UUID,
        *,
        academic_period: str | None = None,
        org_unit_id: uuid.UUID | None = None,
        status: str | None = None,
        role_in_lab: str | None = None,
        user_id: uuid.UUID | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_lab_assignments(
            tenant_id,
            academic_period=academic_period,
            org_unit_id=org_unit_id,
            status=status,
            role_in_lab=role_in_lab,
            user_id=user_id,
            offset=(page - 1) * per_page,
            limit=per_page,
        )
        return [
            serialize_lab_assignment(a, org_unit_name=name, user_name=uname)
            for a, name, uname in rows
        ], total

    async def list_current_lab_assignments(
        self, tenant_id: uuid.UUID, *, academic_period: str
    ) -> list[dict[str, Any]]:
        """Penugasan laboran aktif pada satu periode (untuk struktur kepengurusan)."""
        rows, _ = await self.repo.list_lab_assignments(
            tenant_id,
            academic_period=academic_period,
            status="active",
            offset=0,
            limit=100,
        )
        return [
            serialize_lab_assignment(a, org_unit_name=name, user_name=uname)
            for a, name, uname in rows
        ]

    # ----------------------------------------------------------- certificates

    async def issue_certificate(
        self, tenant_id: uuid.UUID, payload: dict[str, Any], *, issued_by: str | None = None
    ) -> dict[str, Any]:
        """Terbitkan sertifikat Asprak.

        Ditolak bila penugasan mata kuliah yang disetujui untuk periode itu
        tidak ada, atau belum ada tenaga laboratorium aktif pada periode itu.
        """
        profile_id = payload["asprak_profile_id"]
        found = await self.repo.get_profile(tenant_id, profile_id)
        if found is None:
            raise NotFoundError("Profil Asprak tidak ditemukan.")
        profile, _ = found

        period = str(payload["academic_period"]).strip()
        subject_name = str(payload["subject_name"]).strip()

        assignment, available = await self._find_approved_assignment(
            tenant_id, profile, period, subject_name
        )
        if assignment is None:
            available_txt = ", ".join(available) if available else "(tidak ada)"
            raise BadRequestError(
                f"Sertifikat tidak dapat diterbitkan: Asprak {profile.full_name} "
                f"belum punya penugasan mata kuliah yang disetujui untuk "
                f"periode {period} pada mata kuliah {subject_name}. "
                f"Mata kuliah yang tersedia: {available_txt}."
            )

        covered = await self.repo.has_active_lab_assignment(
            tenant_id,
            academic_period=period,
            org_unit_id=profile.assigned_to_org_unit_id,
        )
        if not covered:
            raise BadRequestError(
                f"Sertifikat tidak dapat diterbitkan: belum ada penugasan "
                f"tenaga laboratorium aktif pada periode {period}"
                + (
                    " untuk laboratorium yang ditugaskan ke Asprak ini."
                    if profile.assigned_to_org_unit_id
                    else "."
                )
            )

        serial_number = await self._allocate_serial_number(tenant_id, period)

        certificate = AsprakCertificate(
            tenant_id=tenant_id,
            asprak_profile_id=profile.id,
            certificate_type=payload.get("certificate_type") or "praktikum",
            academic_period=period,
            subject_name=subject_name,
            serial_number=serial_number,
            qr_token=generate_qr_token(),
            issued_by=None,
            payload={
                "full_name": profile.full_name,
                "student_id": profile.student_id,
                "study_program": profile.study_program,
                "cohort_year": profile.cohort_year,
                "class_name": assignment.class_name,
                "subject_code": assignment.subject_code,
                "subject_name": assignment.subject_name,
                "academic_period": period,
                **(payload.get("payload") or {}),
            },
            status=CERTIFICATE_STATUS_ISSUED,
        )
        if issued_by:
            try:
                certificate.issued_by = uuid.UUID(issued_by)
            except ValueError:
                certificate.issued_by = None
        self.db.add(certificate)
        await self.db.flush()
        return serialize_certificate(
            certificate, asprak_name=profile.full_name, student_id=profile.student_id
        )

    async def _find_approved_assignment(
        self,
        tenant_id: uuid.UUID,
        profile: AsprakProfile,
        academic_period: str,
        subject_name: str,
    ) -> tuple[AsprakSubjectAssignment | None, list[str]]:
        """Cari penugasan aktif Asprak untuk periode + mata kuliah tertentu.

        Mengembalikan ``(assignment, daftar mata kuliah yang tersedia)``.
        """
        stmt = select(AsprakSubjectAssignment).where(
            AsprakSubjectAssignment.tenant_id == tenant_id,
            AsprakSubjectAssignment.asprak_profile_id == profile.id,
            AsprakSubjectAssignment.academic_period == academic_period,
            AsprakSubjectAssignment.deleted_at.is_(None),
            AsprakSubjectAssignment.is_active.is_(True),
        )
        assignments = list((await self.db.execute(stmt)).scalars().all())
        available = [a.subject_name for a in assignments]
        wanted = subject_name.strip().lower()
        for assignment in assignments:
            if assignment.subject_name.strip().lower() == wanted:
                return assignment, available
        return None, available

    async def _allocate_serial_number(self, tenant_id: uuid.UUID, academic_period: str) -> str:
        """Terbitkan nomor seri sertifikat, mis. ``LAB-FST/ASPRAK/2025-2026/001``.

        Urutan dijaga dengan advisory lock tingkat transaksi agar dua
        penerbitan paralel tidak mendapat nomor yang sama.
        """
        lock_key = zlib.crc32(
            f"{tenant_id}:{CERTIFICATE_SEGMENT}:{academic_period}".encode()
        )
        await self.db.execute(
            text("SELECT pg_advisory_xact_lock(:key)"), {"key": lock_key}
        )
        stmt = select(func.count(AsprakCertificate.id)).where(
            AsprakCertificate.tenant_id == tenant_id,
            AsprakCertificate.academic_period == academic_period,
            AsprakCertificate.deleted_at.is_(None),
        )
        seq = int((await self.db.execute(stmt)).scalar_one() or 0) + 1
        return f"{CERTIFICATE_PREFIX}/{CERTIFICATE_SEGMENT}/{academic_period}/{seq:03d}"

    async def revoke_certificate(
        self, tenant_id: uuid.UUID, certificate_id: uuid.UUID, *, reason: str
    ) -> dict[str, Any]:
        """Cabut sertifikat yang sudah terbit."""
        found = await self.repo.get_certificate(tenant_id, certificate_id)
        if found is None:
            raise NotFoundError("Sertifikat tidak ditemukan.")
        certificate, asprak_name, student_id = found
        if certificate.status == CERTIFICATE_STATUS_REVOKED:
            raise BadRequestError(
                f"Sertifikat {certificate.serial_number} sudah dicabut sebelumnya."
            )
        certificate.status = CERTIFICATE_STATUS_REVOKED
        certificate.revoked_at = datetime.now(UTC)
        certificate.revocation_reason = reason
        await self.db.flush()
        return serialize_certificate(
            certificate, asprak_name=asprak_name, student_id=student_id
        )

    async def list_certificates(
        self,
        tenant_id: uuid.UUID,
        *,
        asprak_profile_id: uuid.UUID | None = None,
        academic_period: str | None = None,
        certificate_type: str | None = None,
        status: str | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_certificates(
            tenant_id,
            asprak_profile_id=asprak_profile_id,
            academic_period=academic_period,
            certificate_type=certificate_type,
            status=status,
            offset=(page - 1) * per_page,
            limit=per_page,
        )
        return [
            serialize_certificate(c, asprak_name=name, student_id=sid)
            for c, name, sid in rows
        ], total

    async def get_certificate(
        self, tenant_id: uuid.UUID, certificate_id: uuid.UUID
    ) -> dict[str, Any]:
        found = await self.repo.get_certificate(tenant_id, certificate_id)
        if found is None:
            raise NotFoundError("Sertifikat tidak ditemukan.")
        certificate, asprak_name, student_id = found
        return serialize_certificate(
            certificate, asprak_name=asprak_name, student_id=student_id
        )

    # ------------------------------------------------------------------ public

    async def list_public_asprak(
        self,
        tenant_id: uuid.UUID,
        *,
        subject_code: str | None = None,
        academic_period: str | None = None,
    ) -> list[dict[str, Any]]:
        """Daftar Asprak yang sudah disetujui Kaprodi untuk form pengajuan."""
        return await self.repo.list_approved_asprak(
            tenant_id,
            subject_code=subject_code,
            academic_period=academic_period,
            limit=PUBLIC_LIST_LIMIT,
        )

    async def verify_certificate(self, qr_token: str) -> dict[str, Any]:
        """Verifikasi sertifikat lewat token QR (publik, tanpa login)."""
        found = await self.repo.get_certificate_by_token(qr_token)
        if found is None:
            return {
                "valid": False,
                "status": "not_found",
                "qr_token": qr_token,
                "message": "Sertifikat tidak ditemukan.",
            }
        certificate, asprak_name, student_id = found
        revoked = certificate.status == CERTIFICATE_STATUS_REVOKED
        return {
            "valid": not revoked,
            "status": certificate.status,
            "qr_token": certificate.qr_token,
            "serial_number": certificate.serial_number,
            "certificate_type": certificate.certificate_type,
            "academic_period": certificate.academic_period,
            "subject_name": certificate.subject_name,
            "asprak_name": asprak_name,
            "student_id": student_id,
            "issued_at": certificate.issued_at.isoformat() if certificate.issued_at else None,
            "revoked_at": (
                certificate.revoked_at.isoformat() if certificate.revoked_at else None
            ),
            "revocation_reason": certificate.revocation_reason,
            "payload": certificate.payload or {},
        }

    # ----------------------------------------------------------------- reports

    async def honorarium_report(
        self,
        tenant_id: uuid.UUID,
        *,
        academic_period: str | None = None,
    ) -> dict[str, Any]:
        """Rekap per Asprak: sesi praktikum yang diikuti + sertifikat terbit.

        Sesi praktikum dihitung dari tabel ``service_request_assignees``
        (milik modul service_requests) yang dicocokkan lewat NIM — modul
        tersebut dibaca saja, tanpa perubahan.
        """
        profiles, _ = await self.repo.list_profiles(
            tenant_id,
            offset=0,
            limit=1000,
        )
        certificate_counts = await self._certificate_counts(tenant_id, academic_period)
        session_counts = await self._practicum_session_counts(tenant_id)

        rows: list[dict[str, Any]] = []
        for profile, _ in profiles:
            rows.append(
                {
                    "asprak_profile_id": str(profile.id),
                    "full_name": profile.full_name,
                    "student_id": profile.student_id,
                    "study_program": profile.study_program,
                    "cohort_year": profile.cohort_year,
                    "status": profile.status,
                    "practicum_sessions": session_counts.get(
                        profile.student_id.strip().lower(), 0
                    ),
                    "certificates_issued": certificate_counts.get(profile.id, 0),
                }
            )

        return {
            "academic_period": academic_period,
            "items": rows,
            "total_asprak": len(rows),
            "notes": (
                "Sesi praktikum dihitung dari service_request_assignees "
                "(dicocokkan lewat NIM). Sertifikat dihitung dari status 'issued'."
            ),
        }

    async def _certificate_counts(
        self, tenant_id: uuid.UUID, academic_period: str | None
    ) -> dict[uuid.UUID, int]:
        stmt = select(
            AsprakCertificate.asprak_profile_id,
            func.count(AsprakCertificate.id),
        ).where(
            AsprakCertificate.tenant_id == tenant_id,
            AsprakCertificate.deleted_at.is_(None),
            AsprakCertificate.status == CERTIFICATE_STATUS_ISSUED,
        )
        if academic_period:
            stmt = stmt.where(AsprakCertificate.academic_period == academic_period)
        stmt = stmt.group_by(AsprakCertificate.asprak_profile_id)
        rows = (await self.db.execute(stmt)).all()
        return {row[0]: int(row[1]) for row in rows}

    async def _practicum_session_counts(self, tenant_id: uuid.UUID) -> dict[str, int]:
        """Hitung sesi praktikum per NIM dari ``service_request_assignees``.

        Modul service_requests dimiliki agent lain dan hanya dibaca di sini.
        Bila tabelnya belum tersedia, hitungan sesi dikembalikan kosong.
        """
        try:
            from app.modules.service_requests.models import ServiceRequestAssignee
        except ImportError:  # pragma: no cover - modul belum terpasang
            return {}

        stmt = select(
            ServiceRequestAssignee.student_id,
            func.count(ServiceRequestAssignee.id),
        ).where(
            ServiceRequestAssignee.tenant_id == tenant_id,
            ServiceRequestAssignee.student_id.is_not(None),
        )
        stmt = stmt.group_by(ServiceRequestAssignee.student_id)
        rows = (await self.db.execute(stmt)).all()
        return {
            str(row[0]).strip().lower(): int(row[1])
            for row in rows
            if row[0]
        }
