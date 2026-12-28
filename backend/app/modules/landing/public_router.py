"""Endpoint publik untuk konten landing.

Halaman beranda tidak lagi memakai data hardcoded: teks diambil dari
katalog pengaturan, gambar dari folder "Aset Web", dan struktur laboratorium
dari database.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import TenantContext, get_db, resolve_public_tenant
from app.common.responses import success_response
from app.modules.landing.service import LandingService

public_router = APIRouter(prefix="/public", tags=["Public"])


@public_router.get("/landing/content")
async def get_landing_content(
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Konten halaman landing (teks, aset web, struktur laboratorium)."""
    if tenant.tenant_id is None:
        return success_response(
            data={"tenant": {}, "content": {}, "assets": [], "labs": {}},
            message="Landing content retrieved.",
        )
    data = await LandingService(db).content(tenant.tenant_id)
    return success_response(data=data, message="Landing content retrieved.")


@public_router.get("/storage/web-assets")
async def list_web_assets(
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    category: Annotated[str | None, Query(max_length=50)] = None,
) -> dict:
    """Daftar aset dari folder "Aset Web" yang sudah dipublikasikan."""
    if tenant.tenant_id is None:
        return success_response(data={"assets": []}, message="Web assets retrieved.")
    assets = await LandingService(db).web_assets(tenant.tenant_id)
    if category:
        wanted = category.strip().lower()
        assets = [
            asset for asset in assets if (asset.get("asset_category") or "").lower() == wanted
        ]
    return success_response(
        data={"assets": assets, "count": len(assets)},
        message="Web assets retrieved.",
    )
