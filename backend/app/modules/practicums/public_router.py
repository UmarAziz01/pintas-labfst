"""Public HTTP endpoints for the practicum catalog (no login required).

Halaman pengajuan publik butuh dua hal dari katalog praktikum:

* daftar program studi praktikum & judul acara, supaya pemohon bisa memilih
  acara yang diikuti; dan
* preset alat/bahan dari modul acara tersebut, supaya form pengajuan terisi
  otomatis — nilainya tetap dapat diubah pemohon.

Mahasiswa boleh praktikum lintas prodi, jadi yang difilter di sini adalah
program studi pemilik acara (``scope='practicum'``), bukan prodi asal pemohon.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import TenantContext, get_db, resolve_public_tenant
from app.common.exceptions import TenantNotFound
from app.common.responses import success_response
from app.modules.practicums.service import PracticumService

public_router = APIRouter(tags=["Public Practicums"])

#: Batas jumlah baris yang dikembalikan ke form publik.
MAX_COURSES = 200
MAX_MODULES = 50


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise TenantNotFound(
            "Tenant tidak dapat dikenali. Buka halaman lab yang benar untuk melanjutkan."
        )
    return tenant_ctx.tenant_id


@public_router.get("/public/study-programs")
async def list_public_study_programs(
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    scope: Annotated[str, Query(pattern="^(student|practicum)$")] = "student",
) -> dict:
    """Daftar program studi untuk dropdown form pengajuan.

    ``scope="student"`` dipakai isian "Program Studi" asal pemohon; kode prodi
    pada NIM-nya ikut dikembalikan supaya form bisa mengisi isian itu otomatis.
    """
    rows = await PracticumService(db).list_study_programs(
        _tenant_id(tenant), scope=scope, is_active=True
    )
    return success_response(
        data=[
            {
                "id": row["id"],
                "code": row["code"],
                "name": row["name"],
                "nim_code": row.get("nim_code"),
            }
            for row in rows
        ],
        message="Public study programs retrieved.",
    )


@public_router.get("/public/practicums/programs")
async def list_public_practicum_programs(
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Daftar program studi yang punya acara praktikum."""
    rows = await PracticumService(db).list_study_programs(
        _tenant_id(tenant), scope="practicum", is_active=True
    )
    return success_response(
        data=[
            {"id": row["id"], "code": row["code"], "name": row["name"]}
            for row in rows
        ],
        message="Public practicum programs retrieved.",
    )


@public_router.get("/public/practicums/subjects")
async def list_public_practicum_subjects(
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    study_program_id: Annotated[uuid.UUID | None, Query()] = None,
) -> dict:
    """Daftar mata kuliah praktikum, mengikuti program studi terpilih."""
    rows = await PracticumService(db).list_subjects(
        _tenant_id(tenant), study_program_id=study_program_id, is_active=True
    )
    return success_response(
        data=[
            {"id": row["id"], "code": row["code"], "name": row["name"]}
            for row in rows
        ],
        message="Public practicum subjects retrieved.",
    )


@public_router.get("/public/practicums/courses")
async def list_public_practicum_courses(
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    study_program_id: Annotated[uuid.UUID | None, Query()] = None,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Daftar acara praktikum yang aktif, mengikuti program studi terpilih."""
    rows, _total = await PracticumService(db).list_courses(
        _tenant_id(tenant),
        study_program_id=study_program_id,
        scope="practicum",
        is_active=True,
        search=search,
        page=1,
        per_page=MAX_COURSES,
    )
    return success_response(
        data=[
            {
                "id": row["id"],
                "code": row["code"],
                "title": row["title"],
                "study_program_id": row["study_program_id"],
                "study_program_name": row["study_program_name"],
                "subject_id": row["subject_id"],
                "subject_name": row["subject_name"],
                "class_name": row["class_name"],
                "class_names": row["class_names"],
                "start_time": row["start_time"],
                "org_unit_id": row["org_unit_id"],
                "org_unit_name": row["org_unit_name"],
                "rooms": row["rooms"],
                "supervisors": row["supervisors"],
                "asprak": [
                    {"id": item["id"], "full_name": item["full_name"]}
                    for item in row.get("asprak") or []
                ],
            }
            for row in rows
        ],
        message="Public practicum courses retrieved.",
    )


@public_router.get("/public/practicums/courses/{course_id}/modules")
async def list_public_practicum_modules(
    course_id: uuid.UUID,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Modul acara beserta preset alat/bahan untuk mengisi form pengajuan."""
    modules = await PracticumService(db).list_modules(_tenant_id(tenant), course_id)
    return success_response(
        data=[
            {
                "id": module["id"],
                "title": module["title"],
                "items": [
                    {
                        "asset_item_id": item["asset_item_id"],
                        "item_code": item["item_code"],
                        "item_name": item["item_name"],
                        "item_type": item["item_type"],
                        "pool": item["pool"],
                        "quantity": item["quantity"],
                        "unit": item["unit"],
                    }
                    for item in module["items"]
                ],
            }
            for module in modules[:MAX_MODULES]
        ],
        message="Public practicum modules retrieved.",
    )
