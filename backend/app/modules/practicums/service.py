"""Business logic for the practicum catalog.

Hierarki data:

``StudyProgram`` → ``PracticumCourse`` → ``PracticumModule`` → berkas & alat/bahan.

Preset alat/bahan pada modul (``PracticumModuleItem``) adalah sumber data
untuk mengisi otomatis form pengajuan praktikum: ketika pemohon memilih
judul acara, modul-modul acara tersebut Supplies daftar alat/bahan yang
langsung terpakai di form. Nilainya tetap bisa diubah pemohon.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.common.exceptions import BadRequestError, ConflictError, NotFoundError
from app.modules.assets.repository import AssetRepository
from app.modules.org_units.models import OrgUnit
from app.modules.practicums.models import (
    ORG_UNIT_LINKABLE_TYPES,
    PRACTICUM_ITEM_TYPE_DEFAULT,
    STUDY_PROGRAM_SCOPE_STUDENT,
    PracticumCourse,
    PracticumModule,
    PracticumModuleFile,
    PracticumModuleItem,
    StudyProgram,
    serialize_practicum_course,
    serialize_practicum_module,
    serialize_practicum_module_item,
    serialize_study_program,
)
from app.modules.practicums.repository import PracticumRepository
from app.modules.storage.repository import StorageRepository
from app.modules.users.models import TenantMember
from app.modules.users.nim import FST_STUDY_PROGRAMS


class PracticumService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = PracticumRepository(db)
        self.assets = AssetRepository(db)
        self.storage = StorageRepository(db)

    # -------------------------------------------------------- study program

    async def list_study_programs(
        self,
        tenant_id: uuid.UUID,
        *,
        scope: str | None = None,
        is_active: bool | None = True,
        search: str | None = None,
    ) -> list[dict[str, Any]]:
        if scope == STUDY_PROGRAM_SCOPE_STUDENT:
            await self.ensure_default_student_programs(tenant_id)
        rows = await self.repo.list_study_programs(
            tenant_id, scope=scope, is_active=is_active, search=search
        )
        org_units = await self.repo.org_units_by_program(
            tenant_id, [row.id for row in rows]
        )
        return [
            serialize_study_program(row, org_units=org_units.get(row.id, []))
            for row in rows
        ]

    async def ensure_default_student_programs(self, tenant_id: uuid.UUID) -> None:
        """Pastikan daftar prodi FST (scope student) tersedia.

        Prodi ini dipakai dropdown "Program Studi" pada form pengajuan dan
        buat mengenali prodi pemohon dari NIM-nya, jadi harus ada di setiap
        tenant. Entri yang sudah pernah dihapus (soft delete) tidak di-seed
        ulang, sehingga pilihan admin tidak muncul lagi.
        """
        from sqlalchemy import select

        rows = (
            await self.db.execute(
                select(StudyProgram.code).where(StudyProgram.tenant_id == tenant_id)
            )
        ).scalars().all()
        existing = set(rows)
        missing = [
            program
            for program in FST_STUDY_PROGRAMS
            if program["code"] not in existing
        ]
        if not missing:
            return
        for program in missing:
            self.db.add(
                StudyProgram(
                    tenant_id=tenant_id,
                    code=program["code"],
                    name=program["name"],
                    scope=STUDY_PROGRAM_SCOPE_STUDENT,
                    description="Program studi asal mahasiswa FST jenjang S1",
                    nim_code=program["nim_code"],
                    is_active=True,
                )
            )
        await self.db.flush()

    async def list_linkable_org_units(
        self,
        tenant_id: uuid.UUID,
        *,
        search: str | None = None,
    ) -> list[dict[str, Any]]:
        """Laboratorium/departemen yang bisa ditautkan ke program studi."""
        rows = await self.repo.list_linkable_org_units(
            tenant_id, types=ORG_UNIT_LINKABLE_TYPES, search=search
        )
        return [
            {"id": str(unit_id), "code": code, "name": name, "type": unit_type}
            for unit_id, code, name, unit_type in rows
        ]

    async def get_study_program(
        self, tenant_id: uuid.UUID, program_id: uuid.UUID
    ) -> dict[str, Any]:
        program = await self.repo.get_study_program(tenant_id, program_id)
        if program is None:
            raise NotFoundError("Program studi tidak ditemukan.")
        org_units = await self.repo.org_units_by_program(tenant_id, [program.id])
        return serialize_study_program(program, org_units=org_units.get(program.id, []))

    async def create_study_program(
        self,
        tenant_id: uuid.UUID,
        payload: dict[str, Any],
        current_user: CurrentUser,
    ) -> dict[str, Any]:
        code = payload["code"].strip()
        if not code:
            raise BadRequestError("Kode program studi wajib diisi.")
        if await self.repo.get_study_program_by_code(tenant_id, code) is not None:
            raise ConflictError(f"Program studi dengan kode '{code}' sudah ada.")

        program = StudyProgram(
            tenant_id=tenant_id,
            code=code,
            name=payload["name"].strip(),
            scope=payload.get("scope") or "practicum",
            description=payload.get("description") or None,
            is_active=payload.get("is_active", True),
            created_by=self._actor_id(current_user),
        )
        self.db.add(program)
        await self.db.flush()

        org_unit_ids = payload.get("org_unit_ids") or []
        if org_unit_ids:
            await self._assert_org_units(tenant_id, org_unit_ids)
            await self.repo.replace_org_units(tenant_id, program.id, org_unit_ids)

        return await self.get_study_program(tenant_id, program.id)

    async def update_study_program(
        self,
        tenant_id: uuid.UUID,
        program_id: uuid.UUID,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        program = await self.repo.get_study_program(tenant_id, program_id)
        if program is None:
            raise NotFoundError("Program studi tidak ditemukan.")

        if payload.get("code") is not None:
            new_code = payload["code"].strip()
            if not new_code:
                raise BadRequestError("Kode program studi wajib diisi.")
            duplicate = await self.repo.get_study_program_by_code(tenant_id, new_code)
            if duplicate is not None and duplicate.id != program.id:
                raise ConflictError(f"Program studi dengan kode '{new_code}' sudah ada.")
            program.code = new_code

        if payload.get("name") is not None:
            program.name = payload["name"].strip()
        if payload.get("scope") is not None:
            program.scope = payload["scope"]
        if "description" in payload:
            program.description = payload["description"] or None
        if payload.get("is_active") is not None:
            program.is_active = payload["is_active"]

        if payload.get("org_unit_ids") is not None:
            org_unit_ids = payload["org_unit_ids"]
            await self._assert_org_units(tenant_id, org_unit_ids)
            await self.repo.replace_org_units(tenant_id, program.id, org_unit_ids)

        await self.db.flush()
        return await self.get_study_program(tenant_id, program.id)

    async def delete_study_program(
        self, tenant_id: uuid.UUID, program_id: uuid.UUID
    ) -> dict[str, Any]:
        program = await self.repo.get_study_program(tenant_id, program_id)
        if program is None:
            raise NotFoundError("Program studi tidak ditemukan.")

        course_count = await self.repo.count_courses_in_program(tenant_id, program.id)
        if course_count:
            raise ConflictError(
                "Program studi masih memiliki acara praktikum. Hapus acaranya terlebih dahulu."
            )

        program.deleted_at = datetime.now(UTC)
        program.is_active = False
        await self.db.flush()
        return {"id": str(program.id), "deleted": True}

    # ---------------------------------------------------------------- course

    async def list_courses(
        self,
        tenant_id: uuid.UUID,
        *,
        study_program_id: uuid.UUID | None = None,
        scope: str | None = None,
        is_active: bool | None = True,
        search: str | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_courses(
            tenant_id,
            study_program_id=study_program_id,
            scope=scope,
            is_active=is_active,
            search=search,
            limit=per_page,
            offset=(page - 1) * per_page,
        )
        course_ids = [course.id for course, _name, _code in rows]
        supervisors = await self.repo.supervisors_by_course(tenant_id, course_ids)
        module_counts = await self.repo.module_counts_by_course(tenant_id, course_ids)
        modules = await self.repo.module_summaries_by_course(tenant_id, course_ids)
        return (
            [
                serialize_practicum_course(
                    course,
                    study_program_name=name,
                    study_program_code=code,
                    supervisors=supervisors.get(course.id, []),
                    module_count=module_counts.get(course.id, 0),
                    modules=modules.get(course.id, []),
                )
                for course, name, code in rows
            ],
            total,
        )

    async def get_course(
        self, tenant_id: uuid.UUID, course_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_course(tenant_id, course_id)
        if row is None:
            raise NotFoundError("Acara praktikum tidak ditemukan.")
        course, program_name, program_code = row
        supervisors = await self.repo.list_supervisors(tenant_id, course.id)
        module_count = await self.repo.count_modules_in_course(tenant_id, course.id)
        return serialize_practicum_course(
            course,
            study_program_name=program_name,
            study_program_code=program_code,
            supervisors=[
                {"id": str(user_id), "full_name": full_name, "email": email}
                for user_id, full_name, email in supervisors
            ],
            module_count=module_count,
        )

    async def create_course(
        self,
        tenant_id: uuid.UUID,
        payload: dict[str, Any],
        current_user: CurrentUser,
    ) -> dict[str, Any]:
        code = payload["code"].strip()
        if not code:
            raise BadRequestError("Kode acara praktikum wajib diisi.")
        if await self.repo.get_course_by_code(tenant_id, code) is not None:
            raise ConflictError(f"Acara praktikum dengan kode '{code}' sudah ada.")

        program_id = payload["study_program_id"]
        program = await self.repo.get_study_program(tenant_id, program_id)
        if program is None:
            raise NotFoundError("Program studi tidak ditemukan.")

        supervisor_ids = payload.get("supervisor_user_ids") or []
        await self._assert_supervisors(tenant_id, supervisor_ids)

        course = PracticumCourse(
            tenant_id=tenant_id,
            study_program_id=program.id,
            code=code,
            title=payload["title"].strip(),
            description=payload.get("description") or None,
            is_active=payload.get("is_active", True),
            created_by=self._actor_id(current_user),
        )
        self.db.add(course)
        await self.db.flush()

        if supervisor_ids:
            await self.repo.replace_supervisors(tenant_id, course.id, supervisor_ids)

        return await self.get_course(tenant_id, course.id)

    async def update_course(
        self,
        tenant_id: uuid.UUID,
        course_id: uuid.UUID,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        row = await self.repo.get_course(tenant_id, course_id)
        if row is None:
            raise NotFoundError("Acara praktikum tidak ditemukan.")
        course, _program_name, _program_code = row

        if payload.get("code") is not None:
            new_code = payload["code"].strip()
            if not new_code:
                raise BadRequestError("Kode acara praktikum wajib diisi.")
            duplicate = await self.repo.get_course_by_code(tenant_id, new_code)
            if duplicate is not None and duplicate.id != course.id:
                raise ConflictError(f"Acara praktikum dengan kode '{new_code}' sudah ada.")
            course.code = new_code

        if payload.get("study_program_id") is not None:
            program = await self.repo.get_study_program(tenant_id, payload["study_program_id"])
            if program is None:
                raise NotFoundError("Program studi tidak ditemukan.")
            course.study_program_id = program.id

        if payload.get("title") is not None:
            course.title = payload["title"].strip()
        if "description" in payload:
            course.description = payload["description"] or None
        if payload.get("is_active") is not None:
            course.is_active = payload["is_active"]

        if payload.get("supervisor_user_ids") is not None:
            supervisor_ids = payload["supervisor_user_ids"]
            await self._assert_supervisors(tenant_id, supervisor_ids)
            await self.repo.replace_supervisors(tenant_id, course.id, supervisor_ids)

        await self.db.flush()
        return await self.get_course(tenant_id, course.id)

    async def delete_course(
        self, tenant_id: uuid.UUID, course_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_course(tenant_id, course_id)
        if row is None:
            raise NotFoundError("Acara praktikum tidak ditemukan.")
        course, _program_name, _program_code = row

        module_count = await self.repo.count_modules_in_course(tenant_id, course.id)
        if module_count:
            raise ConflictError(
                "Acara praktikum masih memiliki modul. Hapus modulnya terlebih dahulu."
            )

        course.deleted_at = datetime.now(UTC)
        course.is_active = False
        await self.db.flush()
        return {"id": str(course.id), "deleted": True}

    # ---------------------------------------------------------------- module

    async def list_modules(
        self, tenant_id: uuid.UUID, course_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        row = await self.repo.get_course(tenant_id, course_id)
        if row is None:
            raise NotFoundError("Acara praktikum tidak ditemukan.")

        modules = await self.repo.list_modules(tenant_id, course_id)
        module_ids = [m.id for m in modules]
        files = await self.repo.list_module_files(tenant_id, module_ids)
        items = await self.repo.list_module_items(tenant_id, module_ids)
        return [
            serialize_practicum_module(
                module,
                files=files.get(module.id, []),
                items=[
                    serialize_practicum_module_item(item)
                    for item in items.get(module.id, [])
                ],
            )
            for module in modules
        ]

    async def create_module(
        self,
        tenant_id: uuid.UUID,
        course_id: uuid.UUID,
        payload: dict[str, Any],
        current_user: CurrentUser,
    ) -> dict[str, Any]:
        row = await self.repo.get_course(tenant_id, course_id)
        if row is None:
            raise NotFoundError("Acara praktikum tidak ditemukan.")

        module = PracticumModule(
            tenant_id=tenant_id,
            course_id=course_id,
            title=payload["title"].strip(),
            description=payload.get("description") or None,
            is_active=payload.get("is_active", True),
            created_by=self._actor_id(current_user),
        )
        self.db.add(module)
        await self.db.flush()
        return serialize_practicum_module(module)

    async def update_module(
        self,
        tenant_id: uuid.UUID,
        module_id: uuid.UUID,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        module = await self.repo.get_module(tenant_id, module_id)
        if module is None:
            raise NotFoundError("Modul praktikum tidak ditemukan.")

        if payload.get("title") is not None:
            module.title = payload["title"].strip()
        if "description" in payload:
            module.description = payload["description"] or None
        if payload.get("is_active") is not None:
            module.is_active = payload["is_active"]

        await self.db.flush()
        return serialize_practicum_module(module)

    async def delete_module(
        self, tenant_id: uuid.UUID, module_id: uuid.UUID
    ) -> dict[str, Any]:
        module = await self.repo.get_module(tenant_id, module_id)
        if module is None:
            raise NotFoundError("Modul praktikum tidak ditemukan.")

        module.deleted_at = datetime.now(UTC)
        module.is_active = False
        await self.db.flush()
        return {"id": str(module.id), "deleted": True}

    # ------------------------------------------------------------ module file

    async def add_module_file(
        self,
        tenant_id: uuid.UUID,
        module_id: uuid.UUID,
        payload: dict[str, Any],
        current_user: CurrentUser,
    ) -> dict[str, Any]:
        module = await self.repo.get_module(tenant_id, module_id)
        if module is None:
            raise NotFoundError("Modul praktikum tidak ditemukan.")

        storage_object_id = payload["storage_object_id"]
        obj = await self.storage.get_object(tenant_id, storage_object_id)
        if obj is None:
            raise NotFoundError("Berkas tidak ditemukan pada object storage.")

        if await self.repo.module_file_exists(tenant_id, module.id, storage_object_id):
            raise ConflictError("Berkas ini sudah tertaut ke modul.")

        row = PracticumModuleFile(
            tenant_id=tenant_id,
            module_id=module.id,
            storage_object_id=storage_object_id,
            label=(payload.get("label") or None),
            created_by=self._actor_id(current_user),
        )
        self.db.add(row)
        await self.db.flush()
        return {
            "id": str(row.id),
            "module_id": str(row.module_id),
            "storage_object_id": str(row.storage_object_id),
            "label": row.label,
            "filename": obj.filename,
            "content_type": obj.content_type,
            "size_bytes": obj.size_bytes,
        }

    async def remove_module_file(
        self, tenant_id: uuid.UUID, file_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_module_file(tenant_id, file_id)
        if row is None:
            raise NotFoundError("Tautan berkas tidak ditemukan.")
        await self.db.delete(row)
        await self.db.flush()
        return {"id": str(file_id), "deleted": True}

    # ------------------------------------------------------------ module item

    async def add_module_item(
        self,
        tenant_id: uuid.UUID,
        module_id: uuid.UUID,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        module = await self.repo.get_module(tenant_id, module_id)
        if module is None:
            raise NotFoundError("Modul praktikum tidak ditemukan.")

        asset_item_id = payload.get("asset_item_id")
        if asset_item_id is not None:
            asset = await self.assets.get_item(tenant_id, asset_item_id)
            if asset is None:
                raise NotFoundError("Alat katalog tidak ditemukan.")
            if not payload.get("item_name"):
                payload = {**payload, "item_name": asset.name}
            if not payload.get("item_code"):
                payload = {**payload, "item_code": asset.code}
            if not payload.get("pool"):
                payload = {**payload, "pool": asset.pool}

        item = PracticumModuleItem(
            tenant_id=tenant_id,
            module_id=module.id,
            asset_item_id=asset_item_id,
            item_code=payload.get("item_code") or None,
            item_name=payload["item_name"].strip(),
            item_type=payload.get("item_type") or PRACTICUM_ITEM_TYPE_DEFAULT,
            pool=payload.get("pool") or None,
            quantity=payload.get("quantity", 1),
            unit=payload.get("unit") or "unit",
            sort_order=payload.get("sort_order")
            or await self.repo.next_item_sort_order(tenant_id, module.id),
        )
        self.db.add(item)
        await self.db.flush()
        return serialize_practicum_module_item(item)

    async def update_module_item(
        self,
        tenant_id: uuid.UUID,
        item_id: uuid.UUID,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        item = await self.repo.get_module_item(tenant_id, item_id)
        if item is None:
            raise NotFoundError("Baris alat/bahan tidak ditemukan.")

        if payload.get("asset_item_id") is not None:
            asset = await self.assets.get_item(tenant_id, payload["asset_item_id"])
            if asset is None:
                raise NotFoundError("Alat katalog tidak ditemukan.")
            item.asset_item_id = asset.id
            item.item_name = asset.name
            item.item_code = asset.code
            item.pool = asset.pool
        elif payload.get("asset_item_id") is None and "asset_item_id" in payload:
            item.asset_item_id = None

        if payload.get("item_name") is not None:
            item.item_name = payload["item_name"].strip()
        if "item_code" in payload:
            item.item_code = payload["item_code"] or None
        if payload.get("item_type") is not None:
            item.item_type = payload["item_type"]
        if "pool" in payload:
            item.pool = payload["pool"] or None
        if payload.get("quantity") is not None:
            item.quantity = payload["quantity"]
        if payload.get("unit") is not None:
            item.unit = payload["unit"]
        if payload.get("sort_order") is not None:
            item.sort_order = payload["sort_order"]

        await self.db.flush()
        return serialize_practicum_module_item(item)

    async def delete_module_item(
        self, tenant_id: uuid.UUID, item_id: uuid.UUID
    ) -> dict[str, Any]:
        item = await self.repo.get_module_item(tenant_id, item_id)
        if item is None:
            raise NotFoundError("Baris alat/bahan tidak ditemukan.")
        await self.db.delete(item)
        await self.db.flush()
        return {"id": str(item_id), "deleted": True}

    # --------------------------------------------------------------- helpers

    async def _assert_supervisors(
        self, tenant_id: uuid.UUID, supervisor_user_ids: list[uuid.UUID]
    ) -> None:
        """Pastikan setiap dosen pembimbing adalah anggota tenant ini."""
        unique_ids = list(dict.fromkeys(supervisor_user_ids))
        if not unique_ids:
            return
        stmt = select(TenantMember.user_id).where(
            TenantMember.tenant_id == tenant_id,
            TenantMember.user_id.in_(unique_ids),
            TenantMember.deleted_at.is_(None),
        )
        found = set((await self.db.execute(stmt)).scalars().all())
        missing = [str(user_id) for user_id in unique_ids if user_id not in found]
        if missing:
            raise BadRequestError(
                "Dosen pembimbing bukan anggota tenant ini: " + ", ".join(missing)
            )

    async def _assert_org_units(
        self, tenant_id: uuid.UUID, org_unit_ids: list[uuid.UUID]
    ) -> None:
        """Pastikan org unit yang ditautkan milik tenant ini dan bertipe valid."""
        unique_ids = list(dict.fromkeys(org_unit_ids))
        if not unique_ids:
            return
        stmt = select(OrgUnit.id, OrgUnit.type).where(
            OrgUnit.tenant_id == tenant_id,
            OrgUnit.id.in_(unique_ids),
            OrgUnit.deleted_at.is_(None),
        )
        rows = (await self.db.execute(stmt)).all()
        found = {unit_id: unit_type for unit_id, unit_type in rows}
        missing = [str(unit_id) for unit_id in unique_ids if unit_id not in found]
        if missing:
            raise BadRequestError(
                "Laboratorium/departemen tidak ditemukan di tenant ini: "
                + ", ".join(missing)
            )
        invalid = [
            str(unit_id)
            for unit_id, unit_type in found.items()
            if unit_type not in ORG_UNIT_LINKABLE_TYPES
        ]
        if invalid:
            raise BadRequestError(
                "Hanya laboratorium atau departemen yang bisa ditautkan ke program "
                "studi: " + ", ".join(invalid)
            )

    @staticmethod
    def _actor_id(current_user: CurrentUser) -> uuid.UUID | None:
        try:
            return uuid.UUID(current_user.user_id)
        except (ValueError, AttributeError, TypeError):
            return None
