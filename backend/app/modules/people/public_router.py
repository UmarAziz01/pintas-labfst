"""Endpoint publik modul people (tanpa login).

Dua hal yang dipakai halaman publik:

* ``GET /public/asprak`` — daftar Asprak yang sudah disetujui Kaprodi untuk
  suatu mata kuliah, supaya form pengajuan memakai multi-select dari database
  (bukan teks bebas).
* ``GET /public/asprak/certificates/{qr_token}`` — verifikasi sertifikat
  lewat QR yang tercetak di sertifikat.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import TenantContext, get_db, resolve_public_tenant
from app.common.exceptions import TenantNotFound
from app.common.responses import success_response
from app.modules.people.service import PeopleService

public_router = APIRouter(tags=["Public People"])

#: Batas jumlah baris untuk daftar publik.
MAX_PUBLIC_ASPRAK = 200


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise TenantNotFound(
            "Tenant tidak dapat dikenali. Buka halaman lab yang benar untuk melanjutkan."
        )
    return tenant_ctx.tenant_id


@public_router.get("/public/asprak")
async def list_public_asprak(
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    subject_code: Annotated[str | None, Query(max_length=30)] = None,
    academic_period: Annotated[str | None, Query(max_length=30)] = None,
) -> dict:
    """Daftar Asprak yang sudah disetujui Kaprodi.

    Dipakai form pengajuan layanan publik: pemohon memilih Asprak dari
    database, bukan mengetik nama bebas. Hanya Asprak aktif dengan penugasan
    mata kuliah aktif yang dikembalikan.
    """
    rows = await PeopleService(db).list_public_asprak(
        _tenant_id(tenant),
        subject_code=subject_code,
        academic_period=academic_period,
    )
    return success_response(
        data=rows[:MAX_PUBLIC_ASPRAK], message="Asprak retrieved."
    )


@public_router.get("/public/asprak/certificates/{qr_token}")
async def verify_public_certificate(
    qr_token: str,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Verifikasi keabsahan sertifikat Asprak dari token QR."""
    data = await PeopleService(db).verify_certificate(qr_token)
    return success_response(data=data, message="Certificate verification retrieved.")
