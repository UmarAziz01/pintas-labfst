"""HTTP endpoints for the inventory module (materials & equipment)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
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
from app.modules.assets.schemas import (
    CategoryCreateRequest,
    CategoryUpdateRequest,
    ItemCreateRequest,
    ItemUpdateRequest,
    LocationCreateRequest,
    LocationUpdateRequest,
    StockAdjustRequest,
    StockCreateRequest,
    UnitCreateRequest,
    UnitUpdateRequest,
)
from app.modules.assets.service import AssetService

router = APIRouter()


def _service(db: AsyncSession) -> AssetService:
    return AssetService(db)


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise NotFoundError("Tenant context is required for asset operations.")
    return tenant_ctx.tenant_id


# --------------------------------------------------------------- categories


@router.get("/categories")
async def list_categories(
    _: Annotated[CurrentUser, Depends(require_permission("asset:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """List the tenant's asset categories with item counts."""
    rows = await _service(db).list_categories(_tenant_id(tenant_ctx))
    return success_response(data=rows, message="Asset categories retrieved.")


@router.post("/categories", status_code=status.HTTP_201_CREATED)
async def create_category(
    payload: CategoryCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create an asset category."""
    data = await _service(db).create_category(_tenant_id(tenant_ctx), payload.model_dump())
    await db.commit()
    return success_response(data=data, message="Asset category created.")


@router.patch("/categories/{category_id}")
async def update_category(
    category_id: uuid.UUID,
    payload: CategoryUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Update an asset category."""
    data = await _service(db).update_category(
        _tenant_id(tenant_ctx), category_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Asset category updated.")


@router.delete("/categories/{category_id}")
async def delete_category(
    category_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Soft-delete an asset category."""
    result = await _service(db).delete_category(_tenant_id(tenant_ctx), category_id)
    await db.commit()
    return success_response(data=result, message="Asset category deleted.")


# ---------------------------------------------------------------- locations


@router.get("/locations")
async def list_locations(
    _: Annotated[CurrentUser, Depends(require_permission("asset:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """List the tenant's storage locations."""
    rows = await _service(db).list_locations(_tenant_id(tenant_ctx))
    return success_response(data=rows, message="Storage locations retrieved.")


@router.post("/locations", status_code=status.HTTP_201_CREATED)
async def create_location(
    payload: LocationCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create a storage location."""
    data = await _service(db).create_location(_tenant_id(tenant_ctx), payload.model_dump())
    await db.commit()
    return success_response(data=data, message="Storage location created.")


@router.patch("/locations/{location_id}")
async def update_location(
    location_id: uuid.UUID,
    payload: LocationUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Update a storage location."""
    data = await _service(db).update_location(
        _tenant_id(tenant_ctx), location_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Storage location updated.")


@router.delete("/locations/{location_id}")
async def delete_location(
    location_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Soft-delete a storage location."""
    result = await _service(db).delete_location(_tenant_id(tenant_ctx), location_id)
    await db.commit()
    return success_response(data=result, message="Storage location deleted.")


# -------------------------------------------------------------------- items


@router.get("/items")
async def list_items(
    _: Annotated[CurrentUser, Depends(require_permission("asset:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    category_id: Annotated[uuid.UUID | None, Query()] = None,
    tracking_mode: Annotated[str | None, Query()] = None,
    is_active: Annotated[bool | None, Query()] = None,
    is_loanable: Annotated[bool | None, Query()] = None,
    pool: Annotated[str | None, Query()] = None,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """List the tenant's catalogue of materials and equipment."""
    rows, total = await _service(db).list_items(
        _tenant_id(tenant_ctx),
        category_id=category_id,
        tracking_mode=tracking_mode,
        is_active=is_active,
        is_loanable=is_loanable,
        pool=pool,
        search=search,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(data=rows, message="Asset items retrieved.", meta=meta.model_dump())


@router.get("/items/next-code")
async def suggest_item_code(
    _: Annotated[CurrentUser, Depends(require_permission("asset:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    prefix: Annotated[str, Query(min_length=1, max_length=40)] = "ALT",
) -> dict:
    """Suggest the next custom item code for a given prefix."""
    data = await _service(db).next_item_code(_tenant_id(tenant_ctx), prefix)
    return success_response(data={"code": data}, message="Item code suggestion generated.")


@router.get("/items/{item_id}")
async def get_item(
    item_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("asset:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Return one catalogue entry."""
    data = await _service(db).get_item(_tenant_id(tenant_ctx), item_id)
    return success_response(data=data, message="Asset item retrieved.")


@router.post("/items", status_code=status.HTTP_201_CREATED)
async def create_item(
    payload: ItemCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create a catalogue entry."""
    data = await _service(db).create_item(_tenant_id(tenant_ctx), payload.model_dump())
    await db.commit()
    return success_response(data=data, message="Asset item created.")


@router.patch("/items/{item_id}")
async def update_item(
    item_id: uuid.UUID,
    payload: ItemUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Update a catalogue entry."""
    data = await _service(db).update_item(
        _tenant_id(tenant_ctx), item_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Asset item updated.")


@router.delete("/items/{item_id}")
async def delete_item(
    item_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Soft-delete a catalogue entry."""
    result = await _service(db).delete_item(_tenant_id(tenant_ctx), item_id)
    await db.commit()
    return success_response(data=result, message="Asset item deleted.")


@router.get("/items/{item_id}/borrowers")
async def list_item_borrowers(
    item_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("asset:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """List units of one item that are currently borrowed."""
    rows = await _service(db).list_item_borrowers(_tenant_id(tenant_ctx), item_id)
    return success_response(data=rows, message="Active borrowers retrieved.")


@router.get("/summary")
async def inventory_summary(
    _: Annotated[CurrentUser, Depends(require_permission("asset:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Return inventory KPI counters for the dashboard."""
    data = await _service(db).inventory_summary(_tenant_id(tenant_ctx))
    return success_response(data=data, message="Inventory summary retrieved.")


# -------------------------------------------------------------------- units


@router.get("/units")
async def list_units(
    _: Annotated[CurrentUser, Depends(require_permission("asset:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    item_id: Annotated[uuid.UUID | None, Query()] = None,
    location_id: Annotated[uuid.UUID | None, Query()] = None,
    lifecycle_status: Annotated[str | None, Query()] = None,
    condition_status: Annotated[str | None, Query()] = None,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """List physically tracked units of equipment."""
    rows, total = await _service(db).list_units(
        _tenant_id(tenant_ctx),
        item_id=item_id,
        location_id=location_id,
        lifecycle_status=lifecycle_status,
        condition_status=condition_status,
        search=search,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(data=rows, message="Asset units retrieved.", meta=meta.model_dump())


@router.post("/units", status_code=status.HTTP_201_CREATED)
async def create_unit(
    payload: UnitCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Register a physical unit of equipment."""
    data = await _service(db).create_unit(_tenant_id(tenant_ctx), payload.model_dump())
    await db.commit()
    return success_response(data=data, message="Asset unit created.")


@router.patch("/units/{unit_id}")
async def update_unit(
    unit_id: uuid.UUID,
    payload: UnitUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Update a physical unit of equipment."""
    data = await _service(db).update_unit(
        _tenant_id(tenant_ctx), unit_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Asset unit updated.")


@router.delete("/units/{unit_id}")
async def delete_unit(
    unit_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Soft-delete a physical unit of equipment."""
    result = await _service(db).delete_unit(_tenant_id(tenant_ctx), unit_id)
    await db.commit()
    return success_response(data=result, message="Asset unit deleted.")


# ------------------------------------------------------------------- stocks


@router.get("/stocks")
async def list_stocks(
    _: Annotated[CurrentUser, Depends(require_permission("asset:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    item_id: Annotated[uuid.UUID | None, Query()] = None,
    location_id: Annotated[uuid.UUID | None, Query()] = None,
    below_threshold_only: Annotated[bool, Query()] = False,
) -> dict:
    """List stock rows per item per location."""
    rows, total = await _service(db).list_stocks(
        _tenant_id(tenant_ctx),
        item_id=item_id,
        location_id=location_id,
        below_threshold_only=below_threshold_only,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(data=rows, message="Asset stocks retrieved.", meta=meta.model_dump())


@router.post("/stocks", status_code=status.HTTP_201_CREATED)
async def create_stock(
    payload: StockCreateRequest,
    user: Annotated[CurrentUser, Depends(require_permission("asset:stock_adjust"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Open a stock row for an item at a location."""
    data = await _service(db).create_stock(_tenant_id(tenant_ctx), payload.model_dump(), user)
    await db.commit()
    return success_response(data=data, message="Asset stock created.")


@router.post("/stocks/{stock_id}/adjust")
async def adjust_stock(
    stock_id: uuid.UUID,
    payload: StockAdjustRequest,
    user: Annotated[CurrentUser, Depends(require_permission("asset:stock_adjust"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Mutate a stock quantity and append the movement to the ledger."""
    data = await _service(db).adjust_stock(
        _tenant_id(tenant_ctx), stock_id, payload.model_dump(), user
    )
    await db.commit()
    return success_response(data=data, message="Asset stock adjusted.")


@router.get("/stocks/{stock_id}/logs")
async def list_stock_logs(
    stock_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("asset:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> dict:
    """List the ledger entries of a stock row."""
    rows = await _service(db).list_stock_logs(_tenant_id(tenant_ctx), stock_id, limit=limit)
    return success_response(data=rows, message="Asset stock logs retrieved.")


@router.delete("/stocks/{stock_id}")
async def delete_stock(
    stock_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("asset:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Delete a stock row that has no mutation history."""
    result = await _service(db).delete_stock(_tenant_id(tenant_ctx), stock_id)
    await db.commit()
    return success_response(data=result, message="Asset stock deleted.")
