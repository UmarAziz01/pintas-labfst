"""HTTP endpoints for the lettering module (letter number sequences)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_db,
    require_any_permission,
    require_permission,
    resolve_tenant,
)
from app.common.exceptions import NotFoundError
from app.common.responses import success_response
from app.modules.lettering.schemas import SequenceUpsertRequest
from app.modules.lettering.service import LetteringService

router = APIRouter()


def _service(db: AsyncSession) -> LetteringService:
    return LetteringService(db)


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise NotFoundError("Tenant context is required for letter sequences.")
    return tenant_ctx.tenant_id


@router.get("/sequences")
async def list_sequences(
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("number_format:manage", "letter:read")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    year: Annotated[int | None, Query()] = None,
) -> dict:
    """List letter sequences per segment and year."""
    rows = await _service(db).list_sequences(_tenant_id(tenant_ctx), year=year)
    return success_response(data=rows, message="Letter sequences retrieved.")


@router.put("/sequences/{segment}")
async def upsert_sequence(
    segment: str,
    payload: SequenceUpsertRequest,
    _: Annotated[CurrentUser, Depends(require_permission("number_format:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    year: Annotated[int, Query(ge=2000, le=9999)] = 2026,
) -> dict:
    """Create or update a sequence, including the starting number."""
    data = await _service(db).upsert_sequence(
        _tenant_id(tenant_ctx), segment, year, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Letter sequence updated.")


@router.post("/sequences/{segment}/reset")
async def reset_sequence(
    segment: str,
    _: Annotated[CurrentUser, Depends(require_permission("number_format:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    year: Annotated[int, Query(ge=2000, le=9999)] = 2026,
) -> dict:
    """Reset the numbering of one segment back to 1."""
    data = await _service(db).reset_sequence(_tenant_id(tenant_ctx), segment, year)
    await db.commit()
    return success_response(data=data, message="Letter sequence reset to 1.")


@router.get("/sequences/{segment}/preview")
async def preview_sequence(
    segment: str,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("number_format:manage", "letter:read")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    year: Annotated[int, Query(ge=2000, le=9999)] = 2026,
) -> dict:
    """Preview the next letter number without allocating it."""
    data = await _service(db).preview_next(_tenant_id(tenant_ctx), segment, year)
    return success_response(data=data, message="Letter number preview generated.")
