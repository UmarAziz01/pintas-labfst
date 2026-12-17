"""HTTP endpoint untuk membaca jejak audit (append-only, read-only)."""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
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
from app.modules.audit.models import serialize_audit_log
from app.modules.audit.repository import AuditRepository

router = APIRouter()

def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise NotFoundError("Tenant context is required for audit log operations.")
    return tenant_ctx.tenant_id


@router.get("")
async def list_audit_logs(
    _: Annotated[CurrentUser, Depends(require_permission("audit:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    entity_type: Annotated[str | None, Query(max_length=60)] = None,
    entity_id: Annotated[str | None, Query(max_length=120)] = None,
    action: Annotated[str | None, Query(max_length=120)] = None,
    actor: Annotated[str | None, Query(max_length=150)] = None,
    actor_user_id: Annotated[uuid.UUID | None, Query()] = None,
    date_from: Annotated[datetime | None, Query()] = None,
    date_to: Annotated[datetime | None, Query()] = None,
) -> dict:
    """Daftar jejak audit tenant dengan filter dan paginasi."""
    rows, total = await AuditRepository(db).list_logs(
        _tenant_id(tenant_ctx),
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        actor=actor,
        actor_user_id=actor_user_id,
        date_from=date_from,
        date_to=date_to,
        offset=pagination.offset,
        limit=pagination.limit,
    )
    return success_response(
        data=[serialize_audit_log(row) for row in rows],
        message="Audit logs retrieved.",
        meta=PaginationMeta.from_total(
            page=pagination.page, per_page=pagination.per_page, total=total
        ).model_dump(),
    )


@router.get("/{log_id}")
async def get_audit_log(
    log_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("audit:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ambil satu entri jejak audit."""
    row = await AuditRepository(db).get_by_id(_tenant_id(tenant_ctx), log_id)
    if row is None:
        raise NotFoundError("Audit log entry not found.")
    return success_response(data=serialize_audit_log(row), message="Audit log retrieved.")
