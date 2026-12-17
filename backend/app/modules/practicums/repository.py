"""Tenant-scoped data access for the practicums module."""

import uuid
from typing import Any

from sqlalchemy import distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.org_units.models import OrgUnit
from app.modules.practicums.models import (
    PracticumCourse,
    PracticumCourseSupervisor,
    PracticumModule,
    PracticumModuleFile,
    PracticumModuleItem,
    StudyProgram,
    StudyProgramOrgUnit,
)
from app.modules.storage.models import StorageObject
from app.modules.users.models import User


class PracticumRepository:
    """Semua query di modul ini dibatasi satu tenant."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # -------------------------------------------------------- study program

    async def list_study_programs(
        self,
        tenant_id: uuid.UUID,
        *,
        scope: str | None = None,
        is_active: bool | None = True,
        search: str | None = None,
    ) -> list[StudyProgram]:
        filters = [
            StudyProgram.tenant_id == tenant_id,
            StudyProgram.deleted_at.is_(None),
        ]
        if scope is not None:
            filters.append(StudyProgram.scope == scope)
        if is_active is not None:
            filters.append(StudyProgram.is_active.is_(is_active))
        if search:
            pattern = f"%{search.lower()}%"
            filters.append(
                func.lower(StudyProgram.name).like(pattern)
                | func.lower(StudyProgram.code).like(pattern)
            )
        stmt = select(StudyProgram).where(*filters).order_by(StudyProgram.name)
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_study_program(
        self, tenant_id: uuid.UUID, program_id: uuid.UUID
    ) -> StudyProgram | None:
        stmt = select(StudyProgram).where(
            StudyProgram.id == program_id,
            StudyProgram.tenant_id == tenant_id,
            StudyProgram.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_study_program_by_code(
        self, tenant_id: uuid.UUID, code: str
    ) -> StudyProgram | None:
        stmt = select(StudyProgram).where(
            StudyProgram.tenant_id == tenant_id,
            func.lower(StudyProgram.code) == code.strip().lower(),
            StudyProgram.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def count_courses_in_program(
        self, tenant_id: uuid.UUID, program_id: uuid.UUID
    ) -> int:
        stmt = select(func.count()).select_from(PracticumCourse).where(
            PracticumCourse.tenant_id == tenant_id,
            PracticumCourse.study_program_id == program_id,
            PracticumCourse.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one())

    # ------------------------------------------------------ program org unit

    async def org_units_by_program(
        self, tenant_id: uuid.UUID, program_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, list[dict[str, Any]]]:
        """Peta program_id → laboratorium/departemen yang tertaut."""
        if not program_ids:
            return {}
        stmt = (
            select(
                StudyProgramOrgUnit.study_program_id,
                OrgUnit.id,
                OrgUnit.code,
                OrgUnit.name,
                OrgUnit.type,
                OrgUnit.path,
            )
            .join(OrgUnit, OrgUnit.id == StudyProgramOrgUnit.org_unit_id)
            .where(
                StudyProgramOrgUnit.tenant_id == tenant_id,
                StudyProgramOrgUnit.study_program_id.in_(program_ids),
                OrgUnit.tenant_id == tenant_id,
                OrgUnit.deleted_at.is_(None),
            )
            .order_by(OrgUnit.path, OrgUnit.name)
        )
        result: dict[uuid.UUID, list[dict[str, Any]]] = {}
        for program_id, unit_id, code, name, unit_type, path in (
            (await self.db.execute(stmt)).all()
        ):
            result.setdefault(program_id, []).append(
                {
                    "id": str(unit_id),
                    "code": code,
                    "name": name,
                    "type": unit_type,
                    "path": path,
                }
            )
        return result

    async def org_unit_ids_by_program(
        self, tenant_id: uuid.UUID, program_id: uuid.UUID
    ) -> list[uuid.UUID]:
        stmt = select(StudyProgramOrgUnit.org_unit_id).where(
            StudyProgramOrgUnit.tenant_id == tenant_id,
            StudyProgramOrgUnit.study_program_id == program_id,
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def replace_org_units(
        self,
        tenant_id: uuid.UUID,
        program_id: uuid.UUID,
        org_unit_ids: list[uuid.UUID],
    ) -> None:
        """Ganti daftar laboratorium/departemen yang tertaut ke program studi."""
        existing = select(StudyProgramOrgUnit).where(
            StudyProgramOrgUnit.tenant_id == tenant_id,
            StudyProgramOrgUnit.study_program_id == program_id,
        )
        for row in (await self.db.execute(existing)).scalars().all():
            await self.db.delete(row)
        await self.db.flush()

        for unit_id in dict.fromkeys(org_unit_ids):
            self.db.add(
                StudyProgramOrgUnit(
                    tenant_id=tenant_id,
                    study_program_id=program_id,
                    org_unit_id=unit_id,
                )
            )
        await self.db.flush()

    async def list_linkable_org_units(
        self,
        tenant_id: uuid.UUID,
        *,
        types: tuple[str, ...],
        search: str | None = None,
    ) -> list[tuple[uuid.UUID, str, str, str]]:
        """Daftar org unit yang boleh ditautkan ke program studi.

        Hanya laboratorium dan departemen yang boleh; fakultas & prodi di
        ``org_units`` bukan unit kerja praktis yang dipakai praktikum.
        """
        filters = [
            OrgUnit.tenant_id == tenant_id,
            OrgUnit.deleted_at.is_(None),
            OrgUnit.type.in_(types),
        ]
        if search:
            pattern = f"%{search.strip().lower()}%"
            filters.append(
                func.lower(OrgUnit.name).like(pattern)
                | func.lower(OrgUnit.code).like(pattern)
            )
        stmt = (
            select(OrgUnit.id, OrgUnit.code, OrgUnit.name, OrgUnit.type)
            .where(*filters)
            .order_by(OrgUnit.path, OrgUnit.name)
        )
        return list((await self.db.execute(stmt)).all())

    # ---------------------------------------------------------------- course

    async def list_courses(
        self,
        tenant_id: uuid.UUID,
        *,
        study_program_id: uuid.UUID | None = None,
        scope: str | None = None,
        is_active: bool | None = True,
        search: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[tuple[PracticumCourse, str | None, str | None]], int]:
        filters = [
            PracticumCourse.tenant_id == tenant_id,
            PracticumCourse.deleted_at.is_(None),
        ]
        if study_program_id is not None:
            filters.append(PracticumCourse.study_program_id == study_program_id)
        if scope is not None:
            filters.append(StudyProgram.scope == scope)
        if is_active is not None:
            filters.append(PracticumCourse.is_active.is_(is_active))
        if search:
            pattern = f"%{search.lower()}%"
            filters.append(
                func.lower(PracticumCourse.title).like(pattern)
                | func.lower(PracticumCourse.code).like(pattern)
            )

        join_clause = StudyProgram.id == PracticumCourse.study_program_id
        total_stmt = (
            select(func.count())
            .select_from(PracticumCourse)
            .join(StudyProgram, join_clause)
            .where(*filters)
        )
        total = int((await self.db.execute(total_stmt)).scalar_one())

        stmt = (
            select(PracticumCourse, StudyProgram.name, StudyProgram.code)
            .join(StudyProgram, join_clause)
            .where(*filters)
            .order_by(PracticumCourse.title)
            .limit(limit)
            .offset(offset)
        )
        rows = list((await self.db.execute(stmt)).all())
        return rows, total

    async def get_course(
        self, tenant_id: uuid.UUID, course_id: uuid.UUID
    ) -> tuple[PracticumCourse, str | None, str | None] | None:
        stmt = (
            select(PracticumCourse, StudyProgram.name, StudyProgram.code)
            .join(StudyProgram, StudyProgram.id == PracticumCourse.study_program_id)
            .where(
                PracticumCourse.id == course_id,
                PracticumCourse.tenant_id == tenant_id,
                PracticumCourse.deleted_at.is_(None),
            )
        )
        return (await self.db.execute(stmt)).one_or_none()

    async def get_course_by_code(
        self, tenant_id: uuid.UUID, code: str
    ) -> PracticumCourse | None:
        stmt = select(PracticumCourse).where(
            PracticumCourse.tenant_id == tenant_id,
            func.lower(PracticumCourse.code) == code.strip().lower(),
            PracticumCourse.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_supervisors(
        self, tenant_id: uuid.UUID, course_id: uuid.UUID
    ) -> list[tuple[uuid.UUID, str, str | None]]:
        """Dosen pembimbing sebuah acara: (user_id, full_name, email)."""
        stmt = (
            select(User.id, User.full_name, User.email)
            .join(
                PracticumCourseSupervisor,
                PracticumCourseSupervisor.supervisor_user_id == User.id,
            )
            .where(
                PracticumCourseSupervisor.tenant_id == tenant_id,
                PracticumCourseSupervisor.course_id == course_id,
                User.deleted_at.is_(None),
            )
            .order_by(User.full_name)
        )
        return list((await self.db.execute(stmt)).all())

    async def supervisors_by_course(
        self, tenant_id: uuid.UUID, course_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, list[dict[str, Any]]]:
        """Peta course_id → daftar dosen pembimbing."""
        if not course_ids:
            return {}
        stmt = (
            select(
                PracticumCourseSupervisor.course_id,
                User.id,
                User.full_name,
                User.email,
            )
            .join(
                PracticumCourseSupervisor,
                PracticumCourseSupervisor.supervisor_user_id == User.id,
            )
            .where(
                PracticumCourseSupervisor.tenant_id == tenant_id,
                PracticumCourseSupervisor.course_id.in_(course_ids),
                User.deleted_at.is_(None),
            )
            .order_by(User.full_name)
        )
        result: dict[uuid.UUID, list[dict[str, Any]]] = {}
        for course_id, user_id, full_name, email in (await self.db.execute(stmt)).all():
            result.setdefault(course_id, []).append(
                {
                    "id": str(user_id),
                    "full_name": full_name,
                    "email": email,
                }
            )
        return result

    async def module_counts_by_course(
        self, tenant_id: uuid.UUID, course_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, int]:
        """Peta course_id → jumlah modul aktif."""
        if not course_ids:
            return {}
        stmt = (
            select(PracticumModule.course_id, func.count())
            .where(
                PracticumModule.tenant_id == tenant_id,
                PracticumModule.course_id.in_(course_ids),
                PracticumModule.deleted_at.is_(None),
            )
            .group_by(PracticumModule.course_id)
        )
        return {
            course_id: int(count)
            for course_id, count in (await self.db.execute(stmt)).all()
        }

    async def module_summaries_by_course(
        self, tenant_id: uuid.UUID, course_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, list[dict[str, Any]]]:
        """Peta course_id → ringkasan modul (judul + jumlah berkas & baris alat)."""
        if not course_ids:
            return {}
        stmt = (
            select(
                PracticumModule.id,
                PracticumModule.course_id,
                PracticumModule.title,
                func.count(distinct(PracticumModuleFile.id)),
                func.count(distinct(PracticumModuleItem.id)),
            )
            .outerjoin(
                PracticumModuleFile,
                PracticumModuleFile.module_id == PracticumModule.id,
            )
            .outerjoin(
                PracticumModuleItem,
                PracticumModuleItem.module_id == PracticumModule.id,
            )
            .where(
                PracticumModule.tenant_id == tenant_id,
                PracticumModule.course_id.in_(course_ids),
                PracticumModule.deleted_at.is_(None),
            )
            .group_by(
                PracticumModule.id,
                PracticumModule.course_id,
                PracticumModule.title,
            )
            .order_by(PracticumModule.title)
        )
        result: dict[uuid.UUID, list[dict[str, Any]]] = {}
        for module_id, course_id, title, file_count, item_count in (
            (await self.db.execute(stmt)).all()
        ):
            result.setdefault(course_id, []).append(
                {
                    "id": str(module_id),
                    "title": title,
                    "file_count": int(file_count),
                    "item_count": int(item_count),
                }
            )
        return result

    async def replace_supervisors(
        self,
        tenant_id: uuid.UUID,
        course_id: uuid.UUID,
        supervisor_user_ids: list[uuid.UUID],
    ) -> None:
        """Ganti daftar dosen pembimbing sebuah acara."""
        existing = (
            select(PracticumCourseSupervisor).where(
                PracticumCourseSupervisor.tenant_id == tenant_id,
                PracticumCourseSupervisor.course_id == course_id,
            )
        )
        for row in (await self.db.execute(existing)).scalars().all():
            await self.db.delete(row)
        await self.db.flush()

        for user_id in dict.fromkeys(supervisor_user_ids):
            self.db.add(
                PracticumCourseSupervisor(
                    tenant_id=tenant_id,
                    course_id=course_id,
                    supervisor_user_id=user_id,
                )
            )
        await self.db.flush()

    async def existing_supervisor_ids(
        self, tenant_id: uuid.UUID, course_id: uuid.UUID
    ) -> set[uuid.UUID]:
        stmt = select(PracticumCourseSupervisor.supervisor_user_id).where(
            PracticumCourseSupervisor.tenant_id == tenant_id,
            PracticumCourseSupervisor.course_id == course_id,
        )
        return set((await self.db.execute(stmt)).scalars().all())

    # ---------------------------------------------------------------- module

    async def list_modules(
        self, tenant_id: uuid.UUID, course_id: uuid.UUID
    ) -> list[PracticumModule]:
        stmt = (
            select(PracticumModule)
            .where(
                PracticumModule.tenant_id == tenant_id,
                PracticumModule.course_id == course_id,
                PracticumModule.deleted_at.is_(None),
            )
            .order_by(PracticumModule.title)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_module(
        self, tenant_id: uuid.UUID, module_id: uuid.UUID
    ) -> PracticumModule | None:
        stmt = select(PracticumModule).where(
            PracticumModule.id == module_id,
            PracticumModule.tenant_id == tenant_id,
            PracticumModule.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def count_modules_in_course(
        self, tenant_id: uuid.UUID, course_id: uuid.UUID
    ) -> int:
        stmt = select(func.count()).select_from(PracticumModule).where(
            PracticumModule.tenant_id == tenant_id,
            PracticumModule.course_id == course_id,
            PracticumModule.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one())

    # ----------------------------------------------------------- module file

    async def list_module_files(
        self, tenant_id: uuid.UUID, module_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, list[dict[str, Any]]]:
        """Peta module_id → daftar berkas modul (lengkap dengan metadata storage)."""
        if not module_ids:
            return {}
        stmt = (
            select(
                PracticumModuleFile,
                StorageObject.filename,
                StorageObject.content_type,
                StorageObject.size_bytes,
                StorageObject.public_object_key,
            )
            .join(
                StorageObject,
                StorageObject.id == PracticumModuleFile.storage_object_id,
            )
            .where(
                PracticumModuleFile.tenant_id == tenant_id,
                PracticumModuleFile.module_id.in_(module_ids),
                StorageObject.deleted_at.is_(None),
            )
            .order_by(StorageObject.filename)
        )
        result: dict[uuid.UUID, list[dict[str, Any]]] = {}
        for row, filename, content_type, size_bytes, public_key in (
            (await self.db.execute(stmt)).all()
        ):
            result.setdefault(row.module_id, []).append(
                {
                    "id": str(row.id),
                    "module_id": str(row.module_id),
                    "storage_object_id": str(row.storage_object_id),
                    "label": row.label,
                    "filename": filename,
                    "content_type": content_type,
                    "size_bytes": size_bytes,
                    "public": bool(public_key),
                }
            )
        return result

    async def get_module_file(
        self, tenant_id: uuid.UUID, file_id: uuid.UUID
    ) -> PracticumModuleFile | None:
        stmt = select(PracticumModuleFile).where(
            PracticumModuleFile.id == file_id,
            PracticumModuleFile.tenant_id == tenant_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def module_file_exists(
        self, tenant_id: uuid.UUID, module_id: uuid.UUID, storage_object_id: uuid.UUID
    ) -> bool:
        stmt = select(func.count()).select_from(PracticumModuleFile).where(
            PracticumModuleFile.tenant_id == tenant_id,
            PracticumModuleFile.module_id == module_id,
            PracticumModuleFile.storage_object_id == storage_object_id,
        )
        return int((await self.db.execute(stmt)).scalar_one()) > 0

    # ----------------------------------------------------------- module item

    async def list_module_items(
        self, tenant_id: uuid.UUID, module_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, list[PracticumModuleItem]]:
        if not module_ids:
            return {}
        stmt = (
            select(PracticumModuleItem)
            .where(
                PracticumModuleItem.tenant_id == tenant_id,
                PracticumModuleItem.module_id.in_(module_ids),
            )
            .order_by(
                PracticumModuleItem.module_id,
                PracticumModuleItem.sort_order,
                PracticumModuleItem.item_name,
            )
        )
        result: dict[uuid.UUID, list[PracticumModuleItem]] = {}
        for item in (await self.db.execute(stmt)).scalars().all():
            result.setdefault(item.module_id, []).append(item)
        return result

    async def get_module_item(
        self, tenant_id: uuid.UUID, item_id: uuid.UUID
    ) -> PracticumModuleItem | None:
        stmt = select(PracticumModuleItem).where(
            PracticumModuleItem.id == item_id,
            PracticumModuleItem.tenant_id == tenant_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def next_item_sort_order(
        self, tenant_id: uuid.UUID, module_id: uuid.UUID
    ) -> int:
        stmt = select(func.max(PracticumModuleItem.sort_order)).where(
            PracticumModuleItem.tenant_id == tenant_id,
            PracticumModuleItem.module_id == module_id,
        )
        current = (await self.db.execute(stmt)).scalar_one_or_none()
        return int(current or 0) + 1
