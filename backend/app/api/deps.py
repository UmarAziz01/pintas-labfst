import uuid
from collections.abc import AsyncGenerator, Callable, Coroutine
from dataclasses import dataclass, field
from typing import Annotated, Any

from fastapi import Depends, Query, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.exceptions import PermissionDenied, TenantNotFound, UnauthorizedError
from app.common.pagination import PaginationParams
from app.core.database import get_db_session
from app.core.policy_engine import PermissionGrant, PolicyContext, PolicyEngine
from app.core.security import decode_token

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(slots=True)
class TenantContext:
    """Resolved tenant context for the current HTTP request."""

    tenant_id: uuid.UUID | None = None
    tenant_slug: str | None = None


@dataclass(slots=True)
class CurrentUser:
    """Authenticated user principal extracted from JWT access token."""

    user_id: str
    tenant_id: str | None = None
    email: str | None = None
    is_platform_admin: bool = False
    grants: list[PermissionGrant] = field(default_factory=list)


async def resolve_optional_tenant(request: Request) -> TenantContext:
    """Resolve optional tenant hints set by RequestContextMiddleware."""
    raw_tid = getattr(request.state, "tenant_id_hint", None)
    slug = getattr(request.state, "tenant_slug_hint", None)
    parsed_tid: uuid.UUID | None = None
    if raw_tid:
        try:
            parsed_tid = uuid.UUID(raw_tid)
        except ValueError as exc:
            raise TenantNotFound("Invalid X-Tenant-ID UUID format.") from exc
    return TenantContext(tenant_id=parsed_tid, tenant_slug=slug)


async def resolve_tenant(
    tenant: Annotated[TenantContext, Depends(resolve_optional_tenant)],
) -> TenantContext:
    """Require a valid tenant context on tenant-scoped endpoints."""
    if tenant.tenant_id is None and tenant.tenant_slug is None:
        raise TenantNotFound(
            "Tenant header (X-Tenant-ID / X-Tenant-Slug) or subdomain is required."
        )
    return tenant


async def get_db(
    tenant: Annotated[TenantContext, Depends(resolve_optional_tenant)],
) -> AsyncGenerator[AsyncSession, None]:
    """Provide an async SQLAlchemy session with RLS tenant_id injected when present."""
    async for session in get_db_session(tenant_id=tenant.tenant_id):
        yield session


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> CurrentUser:
    """Validate Bearer JWT access token and return the CurrentUser principal."""
    if credentials is None or not credentials.credentials:
        raise UnauthorizedError("Missing Bearer authentication token.")

    payload = decode_token(credentials.credentials, expected_type="access")
    subject = payload.get("sub")
    if not subject:
        raise UnauthorizedError("Token subject is missing.")

    raw_grants = payload.get("grants", [])
    grants = [
        PermissionGrant(
            permission_code=g["permission_code"],
            effect=g.get("effect", "allow"),
            scope_path=g.get("scope_path"),
            conditions=g.get("conditions"),
            is_override=g.get("is_override", False),
        )
        for g in raw_grants
        if isinstance(g, dict) and "permission_code" in g
    ]

    return CurrentUser(
        user_id=str(subject),
        tenant_id=payload.get("tenant_id"),
        email=payload.get("email"),
        is_platform_admin=bool(payload.get("is_platform_admin", False)),
        grants=grants,
    )


def require_permission(
    permission_code: str,
    *,
    org_path_header: str = "X-Org-Unit-Path",
) -> Callable[..., Coroutine[Any, Any, CurrentUser]]:
    """Dependency factory enforcing Scoped RBAC + Override + ABAC via PolicyEngine."""

    async def _checker(
        request: Request,
        current_user: Annotated[CurrentUser, Depends(get_current_user)],
        tenant: Annotated[TenantContext, Depends(resolve_optional_tenant)],
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> CurrentUser:
        resolved_tenant_id = str(tenant.tenant_id or current_user.tenant_id or "")
        target_org_path = request.headers.get(org_path_header)

        grants = current_user.grants
        if not current_user.is_platform_admin and not grants and resolved_tenant_id:
            from app.modules.iam.service import load_user_grants_and_roles

            try:
                t_uuid = uuid.UUID(resolved_tenant_id)
                u_uuid = uuid.UUID(current_user.user_id)
                _, grants, _ = await load_user_grants_and_roles(db, u_uuid, t_uuid)
            except ValueError:
                grants = []

        ctx = PolicyContext(
            user_id=current_user.user_id,
            tenant_id=resolved_tenant_id,
            is_platform_admin=current_user.is_platform_admin,
            target_org_path=target_org_path,
        )
        if not PolicyEngine.evaluate(permission_code, grants, ctx):
            raise PermissionDenied(f"Missing required permission: {permission_code}")
        return current_user

    return _checker


def get_pagination(
    page: Annotated[int, Query(ge=1, description="Page number (1-indexed)")] = 1,
    per_page: Annotated[int, Query(ge=1, le=100, description="Items per page")] = 20,
) -> PaginationParams:
    """FastAPI dependency for standardized pagination query parameters."""
    return PaginationParams(page=page, per_page=per_page)
