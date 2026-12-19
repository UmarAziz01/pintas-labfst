"""Endpoint publik data anggota yang dipakai form pengajuan.

* ``GET /public/verifiers`` — daftar dosen/kalab yang dipilih pemohon sebagai
  pembimbing/verifikator. Tidak ada ketikan bebas.
* ``GET /public/identity/lookup`` — isi otomatis blok identitas pemohon
  ketika NIM/NIP-nya sudah terdaftar di aplikasi.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import TenantContext, get_db, resolve_public_tenant
from app.common.exceptions import RateLimitExceeded, TenantNotFound
from app.common.responses import success_response
from app.core.redis import check_rate_limit
from app.modules.users.identity import lookup_identity
from app.modules.users.verifiers import list_verifiers

public_router = APIRouter(tags=["Public Members"])

#: Batas pencarian identitas per jendela waktu.
LOOKUP_LIMIT = 20
LOOKUP_WINDOW_SECONDS = 60


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise TenantNotFound(
            "Tenant tidak dapat dikenali. Buka halaman lab yang benar untuk melanjutkan."
        )
    return tenant_ctx.tenant_id


def _lookup_key(request: Request) -> str:
    """Kunci rate limit: IP + tenant + endpoint."""
    client = request.client.host if request.client else "unknown"
    tenant = request.headers.get("X-Tenant-Slug") or request.headers.get("X-Tenant-ID") or "-"
    return f"identity-lookup:{tenant}:{client}"


@public_router.get("/public/verifiers")
async def list_public_verifiers(
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Daftar dosen/kalab yang dapat dipilih sebagai verifikator."""
    data = await list_verifiers(db, _tenant_id(tenant), search=search)
    return success_response(data=data, message="Public verifiers retrieved.")


@public_router.get("/public/identity/lookup")
async def lookup_public_identity(
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    nim_or_nip: Annotated[str, Query(min_length=1, max_length=50)],
) -> dict:
    """Isi otomatis identitas pemohon dari NIM/NIP yang sudah terdaftar.

    Berhasil bila ada data: nama, email, dan telepon dikembalikan apa adanya
    supaya pemohon tidak salah ketik. Tidak ditemukan berarti pemohon mengisi
    blok identitas sendiri secara manual.
    """
    allowed, _remaining = await check_rate_limit(
        _lookup_key(request), limit=LOOKUP_LIMIT, window_seconds=LOOKUP_WINDOW_SECONDS
    )
    if not allowed:
        raise RateLimitExceeded("Terlalu banyak permintaan. Silakan coba beberapa saat lagi.")

    data = await lookup_identity(db, _tenant_id(tenant), nim_or_nip)
    await db.commit()
    return success_response(data=data, message="Public identity retrieved.")
