"""Endpoint publik daftar verifikator (dosen pengampu / pembimbing / kalab).

Pemohon memilih verifikator dari daftar, bukan mengetik bebas, supaya
alamat email tujuan notifikasi satu-klik benar-benar ada dan bisa dipakai.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import TenantContext, get_db, resolve_public_tenant
from app.common.exceptions import TenantNotFound
from app.common.responses import success_response
from app.modules.users.verifiers import list_verifiers

public_router = APIRouter(tags=["Public Members"])


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise TenantNotFound(
            "Tenant tidak dapat dikenali. Buka halaman lab yang benar untuk melanjutkan."
        )
    return tenant_ctx.tenant_id


@public_router.get("/public/verifiers")
async def list_public_verifiers(
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Daftar dosen/kalab yang dapat dipilih sebagai verifikator."""
    data = await list_verifiers(db, _tenant_id(tenant), search=search)
    return success_response(data=data, message="Public verifiers retrieved.")
