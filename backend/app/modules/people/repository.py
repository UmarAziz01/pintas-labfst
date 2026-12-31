"""Tenant-scoped data access for the people module (Asprak & Aslab)."""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.iam.models import Role, UserRole
from app.modules.org_units.models import OrgUnit
from app.modules.people.models import (
    ASPRAK_STATUS_ACTIVE,
    AsprakCertificate,
    AsprakProfile,
    AsprakSubjectAssignment,
    AsprakSubmission,
    LabAssignment,
)
from app.modules.practicums.models import PracticumCourse, PracticumSubject
from app.modules.users.models import MemberProfile, TenantMember, User


class PeopleRepository:
    """Semua query database untuk modul people."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # ------------------------------------------------------- asprak profiles

    async def list_profiles(
        self,
        tenant_id: uuid.UUID,
        *,
        org_unit_id: uuid.UUID | None = None,
        cohort_year: int | None = None,
        status: str | None = None,
        study_program: str | None = None,
        search: str | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[tuple[AsprakProfile, str | None]], int]:
        """Daftar Asprak dengan filter + pencarian nama/NIM."""
        filters = [
            AsprakProfile.tenant_id == tenant_id,
            AsprakProfile.deleted_at.is_(None),
        ]
        if org_unit_id is not None:
            filters.append(AsprakProfile.assigned_to_org_unit_id == org_unit_id)
        if cohort_year is not None:
            filters.append(AsprakProfile.cohort_year == cohort_year)
        if status:
            filters.append(AsprakProfile.status == status)
        if study_program:
            filters.append(AsprakProfile.study_program.ilike(f"%{study_program}%"))
        if search:
            pattern = f"%{search.strip().lower()}%"
            filters.append(
                or_(
                    AsprakProfile.full_name.ilike(pattern),
                    AsprakProfile.student_id.ilike(pattern),
                )
            )

        total_stmt = select(func.count(AsprakProfile.id)).where(*filters)
        total = int((await self.db.execute(total_stmt)).scalar_one() or 0)

        stmt = (
            select(AsprakProfile, OrgUnit.name.label("org_unit_name"))
            .outerjoin(OrgUnit, OrgUnit.id == AsprakProfile.assigned_to_org_unit_id)
            .where(*filters)
            .order_by(AsprakProfile.full_name)
            .offset(offset)
            .limit(limit)
        )
        rows = list((await self.db.execute(stmt)).all())
        return [(row[0], row[1]) for row in rows], total

    async def get_profile(
        self, tenant_id: uuid.UUID, profile_id: uuid.UUID
    ) -> tuple[AsprakProfile, str | None] | None:
        stmt = (
            select(AsprakProfile, OrgUnit.name.label("org_unit_name"))
            .outerjoin(OrgUnit, OrgUnit.id == AsprakProfile.assigned_to_org_unit_id)
            .where(
                AsprakProfile.id == profile_id,
                AsprakProfile.tenant_id == tenant_id,
                AsprakProfile.deleted_at.is_(None),
            )
        )
        row = (await self.db.execute(stmt)).first()
        if row is None:
            return None
        return row[0], row[1]

    async def get_profile_by_student_id(
        self, tenant_id: uuid.UUID, student_id: str
    ) -> AsprakProfile | None:
        stmt = select(AsprakProfile).where(
            AsprakProfile.tenant_id == tenant_id,
            AsprakProfile.student_id == student_id.strip(),
            AsprakProfile.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_profile_by_user_id(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID
    ) -> AsprakProfile | None:
        stmt = select(AsprakProfile).where(
            AsprakProfile.tenant_id == tenant_id,
            AsprakProfile.user_id == user_id,
            AsprakProfile.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_asprak_users(
        self, tenant_id: uuid.UUID, role_codes: tuple[str, ...]
    ) -> list[dict[str, Any]]:
        """Pengguna yang memegang role Asprak pada tenant ini.

        Sumber daftar Asprak adalah role yang dipegang user, bukan baris
        direktori: setiap user yang ber-role Asprak disebut satu kali saja
        walau ia punya beberapa role Asprak.
        """
        now = datetime.now(UTC)
        stmt = (
            select(
                User.id.label("user_id"),
                User.full_name.label("full_name"),
                User.email.label("email"),
                User.status.label("user_status"),
                Role.code.label("role_code"),
                MemberProfile.nim.label("nim"),
                MemberProfile.member_group.label("member_group"),
                AsprakProfile.id.label("asprak_profile_id"),
            )
            .join(UserRole, UserRole.role_id == Role.id)
            .join(User, User.id == UserRole.user_id)
            .join(TenantMember, TenantMember.user_id == User.id)
            .outerjoin(
                MemberProfile,
                and_(
                    MemberProfile.member_id == TenantMember.id,
                    MemberProfile.tenant_id == tenant_id,
                    MemberProfile.deleted_at.is_(None),
                ),
            )
            .outerjoin(
                AsprakProfile,
                and_(
                    AsprakProfile.user_id == User.id,
                    AsprakProfile.tenant_id == tenant_id,
                    AsprakProfile.deleted_at.is_(None),
                ),
            )
            .where(
                Role.tenant_id == tenant_id,
                Role.code.in_(role_codes),
                Role.deleted_at.is_(None),
                Role.is_active.is_(True),
                UserRole.tenant_id == tenant_id,
                UserRole.revoked_at.is_(None),
                UserRole.valid_from <= now,
                or_(UserRole.valid_until.is_(None), UserRole.valid_until > now),
                TenantMember.tenant_id == tenant_id,
                TenantMember.deleted_at.is_(None),
                TenantMember.status == "active",
                User.deleted_at.is_(None),
            )
            .order_by(User.full_name)
        )
        rows = (await self.db.execute(stmt)).all()

        merged: dict[uuid.UUID, dict[str, Any]] = {}
        for row in rows:
            entry = merged.setdefault(
                row.user_id,
                {
                    "user_id": str(row.user_id),
                    "full_name": row.full_name,
                    "email": row.email,
                    "user_status": row.user_status,
                    "nim": row.nim,
                    "member_group": row.member_group,
                    "asprak_profile_id": (
                        str(row.asprak_profile_id) if row.asprak_profile_id else None
                    ),
                    "role_codes": [],
                },
            )
            if row.role_code not in entry["role_codes"]:
                entry["role_codes"].append(row.role_code)
        return list(merged.values())

    async def get_user_for_asprak(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID
    ) -> tuple[User, MemberProfile | None] | None:
        """Akun pengguna beserta profil anggotanya — sumber data Asprak."""
        stmt = (
            select(User, MemberProfile)
            .join(TenantMember, TenantMember.user_id == User.id)
            .outerjoin(
                MemberProfile,
                and_(
                    MemberProfile.member_id == TenantMember.id,
                    MemberProfile.tenant_id == tenant_id,
                    MemberProfile.deleted_at.is_(None),
                ),
            )
            .where(
                User.id == user_id,
                TenantMember.tenant_id == tenant_id,
                TenantMember.deleted_at.is_(None),
                User.deleted_at.is_(None),
            )
        )
        row = (await self.db.execute(stmt)).first()
        if row is None:
            return None
        return row[0], row[1]

    async def user_has_role(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID, role_codes: tuple[str, ...]
    ) -> bool:
        """Apakah user memegang salah satu role yang diberikan."""
        now = datetime.now(UTC)
        stmt = (
            select(func.count(UserRole.id))
            .join(Role, Role.id == UserRole.role_id)
            .where(
                UserRole.tenant_id == tenant_id,
                UserRole.user_id == user_id,
                UserRole.revoked_at.is_(None),
                UserRole.valid_from <= now,
                or_(UserRole.valid_until.is_(None), UserRole.valid_until > now),
                Role.tenant_id == tenant_id,
                Role.code.in_(role_codes),
                Role.deleted_at.is_(None),
                Role.is_active.is_(True),
            )
        )
        return int((await self.db.execute(stmt)).scalar_one() or 0) > 0

    # --------------------------------------------------- subject assignments

    async def list_subject_assignments(
        self,
        tenant_id: uuid.UUID,
        *,
        asprak_profile_id: uuid.UUID | None = None,
        subject_code: str | None = None,
        academic_period: str | None = None,
        is_active: bool | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[AsprakSubjectAssignment], int]:
        filters = [
            AsprakSubjectAssignment.tenant_id == tenant_id,
            AsprakSubjectAssignment.deleted_at.is_(None),
        ]
        if asprak_profile_id is not None:
            filters.append(AsprakSubjectAssignment.asprak_profile_id == asprak_profile_id)
        if subject_code:
            filters.append(
                func.lower(AsprakSubjectAssignment.subject_code)
                == subject_code.strip().lower()
            )
        if academic_period:
            filters.append(AsprakSubjectAssignment.academic_period == academic_period)
        if is_active is not None:
            filters.append(AsprakSubjectAssignment.is_active.is_(is_active))

        total = int(
            (
                await self.db.execute(
                    select(func.count(AsprakSubjectAssignment.id)).where(*filters)
                )
            ).scalar_one()
            or 0
        )
        stmt = (
            select(AsprakSubjectAssignment)
            .where(*filters)
            .order_by(
                AsprakSubjectAssignment.academic_period.desc(),
                AsprakSubjectAssignment.subject_code,
            )
            .offset(offset)
            .limit(limit)
        )
        rows = list((await self.db.execute(stmt)).scalars().all())
        return rows, total

    async def get_subject_assignment(
        self, tenant_id: uuid.UUID, assignment_id: uuid.UUID
    ) -> AsprakSubjectAssignment | None:
        stmt = select(AsprakSubjectAssignment).where(
            AsprakSubjectAssignment.id == assignment_id,
            AsprakSubjectAssignment.tenant_id == tenant_id,
            AsprakSubjectAssignment.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def find_subject_assignment(
        self,
        tenant_id: uuid.UUID,
        *,
        asprak_profile_id: uuid.UUID,
        subject_code: str,
        academic_period: str,
        practicum_course_id: uuid.UUID | None = None,
    ) -> AsprakSubjectAssignment | None:
        stmt = select(AsprakSubjectAssignment).where(
            AsprakSubjectAssignment.tenant_id == tenant_id,
            AsprakSubjectAssignment.asprak_profile_id == asprak_profile_id,
            AsprakSubjectAssignment.subject_code == subject_code,
            AsprakSubjectAssignment.academic_period == academic_period,
            AsprakSubjectAssignment.deleted_at.is_(None),
        )
        if practicum_course_id is None:
            stmt = stmt.where(AsprakSubjectAssignment.practicum_course_id.is_(None))
        else:
            stmt = stmt.where(
                AsprakSubjectAssignment.practicum_course_id == practicum_course_id
            )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_practicum_course_subject(
        self, tenant_id: uuid.UUID, course_id: uuid.UUID
    ) -> tuple[str | None, str | None] | None:
        """Kode & nama mata kuliah dari acara, kalau acaranya punya mata kuliah."""
        stmt = (
            select(PracticumSubject.code, PracticumSubject.name)
            .join(PracticumCourse, PracticumCourse.subject_id == PracticumSubject.id)
            .where(
                PracticumCourse.id == course_id,
                PracticumCourse.tenant_id == tenant_id,
                PracticumCourse.deleted_at.is_(None),
                PracticumSubject.deleted_at.is_(None),
            )
        )
        row = (await self.db.execute(stmt)).first()
        return (row[0], row[1]) if row is not None else None

    async def practicum_course_info(
        self, tenant_id: uuid.UUID, course_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, tuple[str, str]]:
        """Peta course_id → (kode, judul) acara praktikum yang ditautkan."""
        if not course_ids:
            return {}
        stmt = select(
            PracticumCourse.id, PracticumCourse.code, PracticumCourse.title
        ).where(
            PracticumCourse.tenant_id == tenant_id,
            PracticumCourse.id.in_(course_ids),
            PracticumCourse.deleted_at.is_(None),
        )
        return {
            course_id: (code, title)
            for course_id, code, title in (await self.db.execute(stmt)).all()
        }

    async def get_practicum_course(
        self, tenant_id: uuid.UUID, course_id: uuid.UUID
    ) -> PracticumCourse | None:
        stmt = select(PracticumCourse).where(
            PracticumCourse.id == course_id,
            PracticumCourse.tenant_id == tenant_id,
            PracticumCourse.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    # ------------------------------------------------------------ submissions

    async def list_submissions(
        self,
        tenant_id: uuid.UUID,
        *,
        status: str | None = None,
        academic_period: str | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[AsprakSubmission], int]:
        filters = [
            AsprakSubmission.tenant_id == tenant_id,
            AsprakSubmission.deleted_at.is_(None),
        ]
        if status:
            filters.append(AsprakSubmission.status == status)
        if academic_period:
            filters.append(AsprakSubmission.academic_period == academic_period)

        total = int(
            (
                await self.db.execute(
                    select(func.count(AsprakSubmission.id)).where(*filters)
                )
            ).scalar_one()
            or 0
        )
        stmt = (
            select(AsprakSubmission)
            .where(*filters)
            .order_by(AsprakSubmission.submitted_at.desc())
            .offset(offset)
            .limit(limit)
        )
        rows = list((await self.db.execute(stmt)).scalars().all())
        return rows, total

    async def get_submission(
        self, tenant_id: uuid.UUID, submission_id: uuid.UUID
    ) -> AsprakSubmission | None:
        stmt = select(AsprakSubmission).where(
            AsprakSubmission.id == submission_id,
            AsprakSubmission.tenant_id == tenant_id,
            AsprakSubmission.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    # -------------------------------------------------------- lab assignments

    async def list_lab_assignments(
        self,
        tenant_id: uuid.UUID,
        *,
        academic_period: str | None = None,
        org_unit_id: uuid.UUID | None = None,
        status: str | None = None,
        role_in_lab: str | None = None,
        user_id: uuid.UUID | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[tuple[LabAssignment, str | None, str | None]], int]:
        filters = [
            LabAssignment.tenant_id == tenant_id,
            LabAssignment.deleted_at.is_(None),
        ]
        if academic_period:
            filters.append(LabAssignment.academic_period == academic_period)
        if org_unit_id is not None:
            filters.append(LabAssignment.org_unit_id == org_unit_id)
        if status:
            filters.append(LabAssignment.status == status)
        if role_in_lab:
            filters.append(LabAssignment.role_in_lab == role_in_lab)
        if user_id is not None:
            filters.append(LabAssignment.user_id == user_id)

        total = int(
            (
                await self.db.execute(select(func.count(LabAssignment.id)).where(*filters))
            ).scalar_one()
            or 0
        )
        stmt = (
            select(
                LabAssignment,
                OrgUnit.name.label("org_unit_name"),
                User.full_name.label("user_name"),
            )
            .outerjoin(OrgUnit, OrgUnit.id == LabAssignment.org_unit_id)
            .outerjoin(User, User.id == LabAssignment.user_id)
            .where(*filters)
            .order_by(LabAssignment.academic_period.desc(), LabAssignment.role_in_lab)
            .offset(offset)
            .limit(limit)
        )
        rows = list((await self.db.execute(stmt)).all())
        return [(row[0], row[1], row[2]) for row in rows], total

    async def get_lab_assignment(
        self, tenant_id: uuid.UUID, assignment_id: uuid.UUID
    ) -> tuple[LabAssignment, str | None, str | None] | None:
        stmt = (
            select(
                LabAssignment,
                OrgUnit.name.label("org_unit_name"),
                User.full_name.label("user_name"),
            )
            .outerjoin(OrgUnit, OrgUnit.id == LabAssignment.org_unit_id)
            .outerjoin(User, User.id == LabAssignment.user_id)
            .where(
                LabAssignment.id == assignment_id,
                LabAssignment.tenant_id == tenant_id,
                LabAssignment.deleted_at.is_(None),
            )
        )
        row = (await self.db.execute(stmt)).first()
        if row is None:
            return None
        return row[0], row[1], row[2]

    async def has_active_lab_assignment(
        self,
        tenant_id: uuid.UUID,
        *,
        academic_period: str,
        org_unit_id: uuid.UUID | None = None,
    ) -> bool:
        """True bila ada tenaga laboratorium aktif pada periode (dan lab) itu."""
        filters = [
            LabAssignment.tenant_id == tenant_id,
            LabAssignment.deleted_at.is_(None),
            LabAssignment.status == "active",
            LabAssignment.academic_period == academic_period,
        ]
        if org_unit_id is not None:
            filters.append(LabAssignment.org_unit_id == org_unit_id)
        stmt = select(func.count(LabAssignment.id)).where(*filters)
        return int((await self.db.execute(stmt)).scalar_one() or 0) > 0

    # ----------------------------------------------------------- certificates

    async def list_certificates(
        self,
        tenant_id: uuid.UUID,
        *,
        asprak_profile_id: uuid.UUID | None = None,
        academic_period: str | None = None,
        certificate_type: str | None = None,
        status: str | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[tuple[AsprakCertificate, str | None, str | None]], int]:
        filters = [
            AsprakCertificate.tenant_id == tenant_id,
            AsprakCertificate.deleted_at.is_(None),
        ]
        if asprak_profile_id is not None:
            filters.append(AsprakCertificate.asprak_profile_id == asprak_profile_id)
        if academic_period:
            filters.append(AsprakCertificate.academic_period == academic_period)
        if certificate_type:
            filters.append(AsprakCertificate.certificate_type == certificate_type)
        if status:
            filters.append(AsprakCertificate.status == status)

        total = int(
            (
                await self.db.execute(
                    select(func.count(AsprakCertificate.id)).where(*filters)
                )
            ).scalar_one()
            or 0
        )
        stmt = (
            select(
                AsprakCertificate,
                AsprakProfile.full_name.label("asprak_name"),
                AsprakProfile.student_id.label("student_id"),
            )
            .outerjoin(
                AsprakProfile, AsprakProfile.id == AsprakCertificate.asprak_profile_id
            )
            .where(*filters)
            .order_by(AsprakCertificate.issued_at.desc())
            .offset(offset)
            .limit(limit)
        )
        rows = list((await self.db.execute(stmt)).all())
        return [(row[0], row[1], row[2]) for row in rows], total

    async def get_certificate(
        self, tenant_id: uuid.UUID, certificate_id: uuid.UUID
    ) -> tuple[AsprakCertificate, str | None, str | None] | None:
        stmt = (
            select(
                AsprakCertificate,
                AsprakProfile.full_name.label("asprak_name"),
                AsprakProfile.student_id.label("student_id"),
            )
            .outerjoin(
                AsprakProfile, AsprakProfile.id == AsprakCertificate.asprak_profile_id
            )
            .where(
                AsprakCertificate.id == certificate_id,
                AsprakCertificate.tenant_id == tenant_id,
                AsprakCertificate.deleted_at.is_(None),
            )
        )
        row = (await self.db.execute(stmt)).first()
        if row is None:
            return None
        return row[0], row[1], row[2]

    async def get_certificate_by_token(
        self, qr_token: str
    ) -> tuple[AsprakCertificate, str | None, str | None] | None:
        """Cari sertifikat berdasarkan token QR (tanpa filter tenant)."""
        stmt = (
            select(
                AsprakCertificate,
                AsprakProfile.full_name.label("asprak_name"),
                AsprakProfile.student_id.label("student_id"),
            )
            .outerjoin(
                AsprakProfile, AsprakProfile.id == AsprakCertificate.asprak_profile_id
            )
            .where(
                AsprakCertificate.qr_token == qr_token,
                AsprakCertificate.deleted_at.is_(None),
            )
        )
        row = (await self.db.execute(stmt)).first()
        if row is None:
            return None
        return row[0], row[1], row[2]

    async def count_certificates(
        self,
        tenant_id: uuid.UUID,
        *,
        asprak_profile_id: uuid.UUID | None = None,
        academic_period: str | None = None,
        status: str | None = None,
    ) -> int:
        filters = [
            AsprakCertificate.tenant_id == tenant_id,
            AsprakCertificate.deleted_at.is_(None),
        ]
        if asprak_profile_id is not None:
            filters.append(AsprakCertificate.asprak_profile_id == asprak_profile_id)
        if academic_period:
            filters.append(AsprakCertificate.academic_period == academic_period)
        if status:
            filters.append(AsprakCertificate.status == status)
        stmt = select(func.count(AsprakCertificate.id)).where(*filters)
        return int((await self.db.execute(stmt)).scalar_one() or 0)

    # ------------------------------------------------------------ public list

    async def list_approved_asprak(
        self,
        tenant_id: uuid.UUID,
        *,
        subject_code: str | None = None,
        academic_period: str | None = None,
        limit: int = 200,
    ) -> list[dict[str, Any]]:
        """Asprak aktif yang punya penugasan mata kuliah aktif.

        Dipakai form pengajuan publik: pemohon memilih Asprak dari database,
        bukan mengetik nama bebas.
        """
        filters = [
            AsprakProfile.tenant_id == tenant_id,
            AsprakProfile.deleted_at.is_(None),
            AsprakProfile.status == ASPRAK_STATUS_ACTIVE,
            AsprakSubjectAssignment.tenant_id == tenant_id,
            AsprakSubjectAssignment.deleted_at.is_(None),
            AsprakSubjectAssignment.is_active.is_(True),
        ]
        if subject_code:
            filters.append(
                func.lower(AsprakSubjectAssignment.subject_code)
                == subject_code.strip().lower()
            )
        if academic_period:
            filters.append(AsprakSubjectAssignment.academic_period == academic_period)
        stmt = (
            select(
                AsprakProfile.id,
                AsprakProfile.full_name,
                AsprakProfile.student_id,
                AsprakProfile.cohort_year,
                AsprakProfile.study_program,
                AsprakSubjectAssignment.subject_name,
            )
            .join(
                AsprakSubjectAssignment,
                AsprakSubjectAssignment.asprak_profile_id == AsprakProfile.id,
            )
            .where(*filters)
            .distinct()
            .order_by(AsprakProfile.full_name)
            .limit(limit)
        )
        rows = (await self.db.execute(stmt)).all()
        return [
            {
                "id": str(row[0]),
                "full_name": row[1],
                "student_id": row[2],
                "cohort_year": row[3],
                "study_program": row[4],
                "subject_name": row[5],
            }
            for row in rows
        ]
