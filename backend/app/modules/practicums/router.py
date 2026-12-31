"""HTTP endpoints for the practicum catalog (protected, staff/admin).

Cakupan endpoint:

* ``/study-programs`` — master program studi (scope ``student`` atau ``practicum``).
* ``/subjects`` — master mata kuliah praktikum per program studi.
* ``/courses`` — acara praktikum: judul acara, program studi, dosen pembimbing.
* ``/modules`` — modul praktikum beserta berkas pendukung & preset alat/bahan.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_db,
    get_pagination,
    require_permission,
    resolve_tenant,
)
from app.common.exceptions import NotFoundError
from app.common.pagination import PaginationMeta, PaginationParams
from app.common.responses import success_response
from app.modules.practicums.schemas import (
    PracticumCourseCreateRequest,
    PracticumCourseUpdateRequest,
    PracticumModuleCreateRequest,
    PracticumModuleFileCreateRequest,
    PracticumModuleItemCreateRequest,
    PracticumModuleItemUpdateRequest,
    PracticumModuleUpdateRequest,
    PracticumSubjectCreateRequest,
    PracticumSubjectUpdateRequest,
    StudyProgramCreateRequest,
    StudyProgramUpdateRequest,
)
from app.modules.practicums.service import PracticumService
from app.modules.users.models import TenantMember, User

router = APIRouter()


def _service(db: AsyncSession) -> PracticumService:
    return PracticumService(db)


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise NotFoundError("Tenant context is required for practicum operations.")
    return tenant_ctx.tenant_id


@router.get("/supervisor-candidates")
async def list_supervisor_candidates(
    _: Annotated[CurrentUser, Depends(require_permission("practicum:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Daftar anggota tenant yang bisa dipilih sebagai dosen pembimbing."""
    filters = [
        TenantMember.tenant_id == _tenant_id(tenant_ctx),
        TenantMember.deleted_at.is_(None),
        TenantMember.status == "active",
        User.deleted_at.is_(None),
    ]
    if search:
        pattern = f"%{search.strip().lower()}%"
        filters.append(
            User.full_name.ilike(pattern) | User.email.ilike(pattern)
        )
    stmt = (
        select(User.id, User.full_name, User.email)
        .join(TenantMember, TenantMember.user_id == User.id)
        .where(*filters)
        .distinct()
        .order_by(User.full_name)
        .limit(200)
    )
    rows = (await db.execute(stmt)).all()
    return success_response(
        data=[
            {"id": str(row[0]), "full_name": row[1], "email": row[2]}
            for row in rows
        ],
        message="Supervisor candidates retrieved.",
    )


# ----------------------------------------------------------- study program


@router.get("/study-programs")
async def list_study_programs(
    _: Annotated[CurrentUser, Depends(require_permission("practicum:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    scope: Annotated[str | None, Query()] = None,
    is_active: Annotated[bool | None, Query()] = True,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Daftar program studi. Scope ``student`` untuk prodi asal mahasiswa."""
    rows = await _service(db).list_study_programs(
        _tenant_id(tenant_ctx), scope=scope, is_active=is_active, search=search
    )
    return success_response(data=rows, message="Study programs retrieved.")


@router.get("/org-unit-candidates")
async def list_org_unit_candidates(
    _: Annotated[CurrentUser, Depends(require_permission("practicum:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Laboratorium/departemen yang bisa ditautkan ke program studi."""
    rows = await _service(db).list_linkable_org_units(
        _tenant_id(tenant_ctx), search=search
    )
    return success_response(data=rows, message="Linkable org units retrieved.")


@router.get("/class-options")
async def list_class_options(
    _: Annotated[CurrentUser, Depends(require_permission("practicum:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    study_program_id: Annotated[uuid.UUID | None, Query()] = None,
) -> dict:
    """Pilihan kelas praktikum, mengikuti kelas yang sudah terpakai."""
    rows = await _service(db).list_class_options(
        _tenant_id(tenant_ctx), study_program_id=study_program_id
    )
    return success_response(data=rows, message="Practicum class options retrieved.")


@router.get("/room-candidates")
async def list_room_candidates(
    _: Annotated[CurrentUser, Depends(require_permission("practicum:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    org_unit_id: Annotated[uuid.UUID | None, Query()] = None,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Ruang lab yang bisa dipilih, dibatasi unit lab bila diberikan."""
    rows = await _service(db).list_room_candidates(
        _tenant_id(tenant_ctx), org_unit_id=org_unit_id, search=search
    )
    return success_response(data=rows, message="Room candidates retrieved.")


@router.post("/study-programs", status_code=status.HTTP_201_CREATED)
async def create_study_program(
    payload: StudyProgramCreateRequest,
    user: Annotated[CurrentUser, Depends(require_permission("study_program:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat program studi baru."""
    program = await _service(db).create_study_program(
        _tenant_id(tenant_ctx), payload.model_dump(), user
    )
    await db.commit()
    return success_response(data=program, message="Study program created.")


@router.patch("/study-programs/{program_id}")
async def update_study_program(
    program_id: uuid.UUID,
    payload: StudyProgramUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("study_program:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah program studi."""
    program = await _service(db).update_study_program(
        _tenant_id(tenant_ctx), program_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=program, message="Study program updated.")


@router.delete("/study-programs/{program_id}")
async def delete_study_program(
    program_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("study_program:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Soft-delete program studi."""
    result = await _service(db).delete_study_program(_tenant_id(tenant_ctx), program_id)
    await db.commit()
    return success_response(data=result, message="Study program deleted.")


# ----------------------------------------------------------------- subject


@router.get("/subjects")
async def list_subjects(
    _: Annotated[CurrentUser, Depends(require_permission("practicum:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    study_program_id: Annotated[uuid.UUID | None, Query()] = None,
    is_active: Annotated[bool | None, Query()] = True,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Daftar mata kuliah praktikum."""
    rows = await _service(db).list_subjects(
        _tenant_id(tenant_ctx),
        study_program_id=study_program_id,
        is_active=is_active,
        search=search,
    )
    return success_response(data=rows, message="Practicum subjects retrieved.")


@router.post("/subjects", status_code=status.HTTP_201_CREATED)
async def create_subject(
    payload: PracticumSubjectCreateRequest,
    user: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat mata kuliah baru."""
    subject = await _service(db).create_subject(
        _tenant_id(tenant_ctx), payload.model_dump(), user
    )
    await db.commit()
    return success_response(data=subject, message="Practicum subject created.")


@router.get("/subjects/{subject_id}")
async def get_subject(
    subject_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail satu mata kuliah."""
    subject = await _service(db).get_subject(_tenant_id(tenant_ctx), subject_id)
    return success_response(data=subject, message="Practicum subject retrieved.")


@router.patch("/subjects/{subject_id}")
async def update_subject(
    subject_id: uuid.UUID,
    payload: PracticumSubjectUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah mata kuliah."""
    subject = await _service(db).update_subject(
        _tenant_id(tenant_ctx), subject_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=subject, message="Practicum subject updated.")


@router.delete("/subjects/{subject_id}")
async def delete_subject(
    subject_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Soft-delete mata kuliah."""
    result = await _service(db).delete_subject(_tenant_id(tenant_ctx), subject_id)
    await db.commit()
    return success_response(data=result, message="Practicum subject deleted.")


# ----------------------------------------------------------------- course


@router.get("/courses/next-code")
async def preview_next_code(
    study_program_id: Annotated[uuid.UUID, Query()],
    _: Annotated[CurrentUser, Depends(require_permission("practicum:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Pratinjau kode acara berikutnya, mis. ``PRAK-SI-01``."""
    preview = await _service(db).preview_course_code(
        _tenant_id(tenant_ctx), study_program_id
    )
    return success_response(data=preview, message="Next course code previewed.")


@router.get("/courses")
async def list_courses(
    _: Annotated[CurrentUser, Depends(require_permission("practicum:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    study_program_id: Annotated[uuid.UUID | None, Query()] = None,
    subject_id: Annotated[uuid.UUID | None, Query()] = None,
    scope: Annotated[str | None, Query()] = None,
    is_active: Annotated[bool | None, Query()] = True,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Daftar acara praktikum, opsional difilter per program studi."""
    rows, total = await _service(db).list_courses(
        _tenant_id(tenant_ctx),
        study_program_id=study_program_id,
        subject_id=subject_id,
        scope=scope,
        is_active=is_active,
        search=search,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(
        data=rows, message="Practicum courses retrieved.", meta=meta.model_dump()
    )


@router.post("/courses", status_code=status.HTTP_201_CREATED)
async def create_course(
    payload: PracticumCourseCreateRequest,
    user: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat acara praktikum beserta dosen pembimbing."""
    course = await _service(db).create_course(
        _tenant_id(tenant_ctx), payload.model_dump(), user
    )
    await db.commit()
    return success_response(data=course, message="Practicum course created.")


@router.get("/courses/{course_id}")
async def get_course(
    course_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail satu acara praktikum."""
    course = await _service(db).get_course(_tenant_id(tenant_ctx), course_id)
    return success_response(data=course, message="Practicum course retrieved.")


@router.patch("/courses/{course_id}")
async def update_course(
    course_id: uuid.UUID,
    payload: PracticumCourseUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah acara praktikum."""
    course = await _service(db).update_course(
        _tenant_id(tenant_ctx), course_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=course, message="Practicum course updated.")


@router.delete("/courses/{course_id}")
async def delete_course(
    course_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Soft-delete acara praktikum."""
    result = await _service(db).delete_course(_tenant_id(tenant_ctx), course_id)
    await db.commit()
    return success_response(data=result, message="Practicum course deleted.")


# ----------------------------------------------------------------- module


@router.get("/courses/{course_id}/modules")
async def list_modules(
    course_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Daftar modul praktikum milik sebuah acara."""
    modules = await _service(db).list_modules(_tenant_id(tenant_ctx), course_id)
    return success_response(data=modules, message="Practicum modules retrieved.")


@router.post("/courses/{course_id}/modules", status_code=status.HTTP_201_CREATED)
async def create_module(
    course_id: uuid.UUID,
    payload: PracticumModuleCreateRequest,
    user: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat modul praktikum baru."""
    module = await _service(db).create_module(
        _tenant_id(tenant_ctx), course_id, payload.model_dump(), user
    )
    await db.commit()
    return success_response(data=module, message="Practicum module created.")


@router.patch("/modules/{module_id}")
async def update_module(
    module_id: uuid.UUID,
    payload: PracticumModuleUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah modul praktikum."""
    module = await _service(db).update_module(
        _tenant_id(tenant_ctx), module_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=module, message="Practicum module updated.")


@router.delete("/modules/{module_id}")
async def delete_module(
    module_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Soft-delete modul praktikum."""
    result = await _service(db).delete_module(_tenant_id(tenant_ctx), module_id)
    await db.commit()
    return success_response(data=result, message="Practicum module deleted.")


# ------------------------------------------------------------ module file


@router.post("/modules/{module_id}/files", status_code=status.HTTP_201_CREATED)
async def add_module_file(
    module_id: uuid.UUID,
    payload: PracticumModuleFileCreateRequest,
    user: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tautkan berkas object storage (PDF, gambar, video) ke sebuah modul."""
    row = await _service(db).add_module_file(
        _tenant_id(tenant_ctx), module_id, payload.model_dump(), user
    )
    await db.commit()
    return success_response(data=row, message="Practicum module file attached.")


@router.delete("/module-files/{file_id}")
async def remove_module_file(
    file_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Lepas tautan berkas dari modul (berkasnya sendiri tetap ada di storage)."""
    result = await _service(db).remove_module_file(_tenant_id(tenant_ctx), file_id)
    await db.commit()
    return success_response(data=result, message="Practicum module file detached.")


# ------------------------------------------------------------ module item


@router.post("/modules/{module_id}/items", status_code=status.HTTP_201_CREATED)
async def add_module_item(
    module_id: uuid.UUID,
    payload: PracticumModuleItemCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tambah preset alat/bahan pada modul."""
    item = await _service(db).add_module_item(
        _tenant_id(tenant_ctx), module_id, payload.model_dump()
    )
    await db.commit()
    return success_response(data=item, message="Practicum module item added.")


@router.patch("/module-items/{item_id}")
async def update_module_item(
    item_id: uuid.UUID,
    payload: PracticumModuleItemUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah preset alat/bahan pada modul."""
    item = await _service(db).update_module_item(
        _tenant_id(tenant_ctx), item_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=item, message="Practicum module item updated.")


@router.delete("/module-items/{item_id}")
async def delete_module_item(
    item_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("practicum:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus preset alat/bahan dari modul."""
    result = await _service(db).delete_module_item(_tenant_id(tenant_ctx), item_id)
    await db.commit()
    return success_response(data=result, message="Practicum module item deleted.")
