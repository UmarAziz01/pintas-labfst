"""HTTP endpoints for laboratory rooms and their blocking calendar."""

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
from app.modules.rooms.schemas import (
    RoomBlockCreateRequest,
    RoomCreateRequest,
    RoomUpdateRequest,
)
from app.modules.rooms.service import RoomService

router = APIRouter()


def _service(db: AsyncSession) -> RoomService:
    return RoomService(db)


def _require_tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise NotFoundError("Tenant context is required for room operations.")
    return tenant_ctx.tenant_id


@router.get("/rooms")
async def list_rooms(
    _: Annotated[CurrentUser, Depends(require_permission("room:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    org_unit_id: Annotated[uuid.UUID | None, Query()] = None,
    room_type: Annotated[str | None, Query()] = None,
    is_bookable: Annotated[bool | None, Query()] = None,
    is_active: Annotated[bool | None, Query()] = True,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """List the tenant's rooms with filters and pagination."""
    rows, total = await _service(db).list_rooms(
        _require_tenant_id(tenant_ctx),
        org_unit_id=org_unit_id,
        room_type=room_type,
        is_bookable=is_bookable,
        is_active=is_active,
        search=search,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(data=rows, message="Rooms retrieved.", meta=meta.model_dump())


@router.get("/rooms/{room_id}")
async def get_room(
    room_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("room:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Return one room's metadata."""
    detail = await _service(db).get_room(_require_tenant_id(tenant_ctx), room_id)
    return success_response(data=detail, message="Room retrieved.")


@router.post("/rooms", status_code=status.HTTP_201_CREATED)
async def create_room(
    payload: RoomCreateRequest,
    user: Annotated[CurrentUser, Depends(require_permission("room:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create a bookable room under an organizational unit."""
    room = await _service(db).create_room(
        _require_tenant_id(tenant_ctx), payload.model_dump(), user
    )
    await db.commit()
    return success_response(data=room, message="Room created.")


@router.patch("/rooms/{room_id}")
async def update_room(
    room_id: uuid.UUID,
    payload: RoomUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("room:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Update a room's metadata, capacity, facilities, or booking rules."""
    room = await _service(db).update_room(
        _require_tenant_id(tenant_ctx), room_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=room, message="Room updated.")


@router.delete("/rooms/{room_id}")
async def delete_room(
    room_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("room:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Soft-delete a room so historical bookings keep a valid reference."""
    result = await _service(db).delete_room(_require_tenant_id(tenant_ctx), room_id)
    await db.commit()
    return success_response(data=result, message="Room deleted.")


# --------------------------------------------------------------- blocks

@router.get("/rooms/{room_id}/blocks")
async def list_room_blocks(
    room_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("room:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """List every blocking window attached to a room."""
    blocks = await _service(db).list_blocks(_require_tenant_id(tenant_ctx), room_id)
    return success_response(data=blocks, message="Room blocks retrieved.")


@router.post("/rooms/{room_id}/blocks", status_code=status.HTTP_201_CREATED)
async def create_room_block(
    room_id: uuid.UUID,
    payload: RoomBlockCreateRequest,
    user: Annotated[CurrentUser, Depends(require_permission("room:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Block a room for a window (holiday, maintenance, exam)."""
    block = await _service(db).create_block(
        _require_tenant_id(tenant_ctx), room_id, payload.model_dump(), user
    )
    await db.commit()
    return success_response(data=block, message="Room block created.")


@router.delete("/room-blocks/{block_id}")
async def delete_room_block(
    block_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("room:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Remove a blocking window."""
    result = await _service(db).delete_block(_require_tenant_id(tenant_ctx), block_id)
    await db.commit()
    return success_response(data=result, message="Room block deleted.")
