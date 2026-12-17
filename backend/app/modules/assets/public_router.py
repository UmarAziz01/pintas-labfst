"""Endpoint publik katalog alat & bahan untuk form pengajuan.

Hanya data yang dibutuhkan pemohon yang dikembalikan: nama, kode, satuan,
alokasi stok, dan sisa yang tersedia. Item yang tidak bisa dipinjam atau
sudah tidak aktif tidak ikut dikembalikan.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import TenantContext, get_db, resolve_public_tenant
from app.common.exceptions import TenantNotFound
from app.common.responses import success_response
from app.modules.assets.service import AssetService

public_router = APIRouter(tags=["Public Assets"])

#: Batas jumlah item yang dikembalikan ke halaman publik.
MAX_ITEMS = 200


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise TenantNotFound(
            "Tenant tidak dapat dikenali. Buka halaman lab yang benar untuk melanjutkan."
        )
    return tenant_ctx.tenant_id


@public_router.get("/public/assets/items")
async def list_public_asset_items(
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pool: Annotated[str | None, Query(max_length=20)] = None,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Daftar alat/bahan yang bisa dipinjam, opsional difilter per alokasi stok."""
    tenant_id = _tenant_id(tenant)
    rows, _total = await AssetService(db).list_items(
        tenant_id,
        is_active=True,
        is_loanable=True,
        pool=pool,
        search=search,
        page=1,
        per_page=MAX_ITEMS,
    )
    return success_response(
        data=[
            {
                "id": row["id"],
                "code": row["code"],
                "name": row["name"],
                "pool": row["pool"],
                "unit_name": row["unit_name"],
                "available_qty": row["available_qty"],
                "tracking_mode": row["tracking_mode"],
            }
            for row in rows
        ],
        message="Public asset items retrieved.",
    )
