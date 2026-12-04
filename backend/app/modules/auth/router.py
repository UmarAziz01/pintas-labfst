import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_current_user,
    get_db,
    resolve_optional_tenant,
)
from app.common.responses import success_response
from app.modules.auth.schemas import (
    JoinTenantRequest,
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterRequest,
    UserPreferencesUpdate,
)
from app.modules.auth.service import AuthService

router = APIRouter()


def _client_meta(request: Request) -> tuple[str | None, str | None]:
    ip = request.client.host if request.client else None
    ua = request.headers.get("user-agent")
    return ip, ua


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    tenant: Annotated[TenantContext, Depends(resolve_optional_tenant)],
) -> dict:
    """Register a new user account (and optional tenant membership)."""
    ip, ua = _client_meta(request)
    service = AuthService(db)
    tokens = await service.register(
        payload,
        header_tenant_id=tenant.tenant_id,
        header_tenant_slug=tenant.tenant_slug,
        ip_address=ip,
        user_agent=ua,
    )
    return success_response(
        data=tokens.model_dump(mode="json"),
        message="Registration successful.",
    )


@router.post("/login")
async def login(
    payload: LoginRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    tenant: Annotated[TenantContext, Depends(resolve_optional_tenant)],
) -> dict:
    """Authenticate using local email and password."""
    ip, ua = _client_meta(request)
    service = AuthService(db)
    tokens = await service.login(
        payload,
        header_tenant_id=tenant.tenant_id,
        header_tenant_slug=tenant.tenant_slug,
        ip_address=ip,
        user_agent=ua,
    )
    return success_response(
        data=tokens.model_dump(mode="json"),
        message="Login successful.",
    )


@router.post("/refresh")
async def refresh_token(
    payload: RefreshRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Rotate refresh token and issue a new access/refresh token pair."""
    ip, ua = _client_meta(request)
    service = AuthService(db)
    tokens = await service.refresh(payload, ip_address=ip, user_agent=ua)
    return success_response(
        data=tokens.model_dump(mode="json"),
        message="Token refreshed.",
    )


@router.post("/logout")
async def logout(
    payload: LogoutRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Revoke current refresh session or all active sessions for the user."""
    service = AuthService(db)
    await service.logout(uuid.UUID(current_user.user_id), payload)
    return success_response(data=None, message="Logged out successfully.")


@router.get("/sso/login")
async def sso_login(
    db: Annotated[AsyncSession, Depends(get_db)],
    tenant: Annotated[TenantContext, Depends(resolve_optional_tenant)],
    tenant_slug: str | None = Query(default=None),
) -> dict:
    """Generate OIDC/Keycloak PKCE authorization URL."""
    service = AuthService(db)
    res = await service.get_sso_authorize_url(
        tenant_id=tenant.tenant_id,
        tenant_slug=tenant_slug or tenant.tenant_slug,
    )
    return success_response(
        data=res.model_dump(mode="json"),
        message="SSO authorization URL generated.",
    )


@router.get("/sso/callback")
async def sso_callback(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    code: str = Query(...),
    state: str = Query(...),
) -> dict:
    """Handle OIDC/Keycloak authorization callback and issue internal JWT tokens."""
    ip, ua = _client_meta(request)
    service = AuthService(db)
    tokens = await service.sso_callback(
        code=code,
        state=state,
        ip_address=ip,
        user_agent=ua,
    )
    return success_response(
        data=tokens.model_dump(mode="json"),
        message="SSO login successful.",
    )


@router.get("/me")
async def get_me(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Return authenticated user profile from database."""
    service = AuthService(db)
    tenant_uuid = uuid.UUID(current_user.tenant_id) if current_user.tenant_id else None
    user_info = await service.get_me(uuid.UUID(current_user.user_id), tenant_id=tenant_uuid)
    return success_response(
        data=user_info.model_dump(mode="json"),
        message="User profile retrieved.",
    )


@router.get("/workspaces")
async def get_workspaces(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """List accessible tenants and departments for the authenticated user."""
    service = AuthService(db)
    res = await service.get_workspaces(uuid.UUID(current_user.user_id))
    return success_response(
        data=res.model_dump(mode="json"),
        message="Workspaces retrieved.",
    )


@router.post("/join-tenant")
async def join_tenant(
    payload: JoinTenantRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Join an organization/tenant using its tenant code or slug."""
    service = AuthService(db)
    res = await service.join_tenant(uuid.UUID(current_user.user_id), payload)
    return success_response(
        data=res.model_dump(mode="json"),
        message="Joined tenant successfully.",
    )


@router.patch("/preferences")
async def update_preferences(
    payload: UserPreferencesUpdate,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Persist per-user UI preferences (language, theme, accent color, sidebar state)."""
    service = AuthService(db)
    prefs = await service.update_preferences(uuid.UUID(current_user.user_id), payload)
    return success_response(
        data=prefs.model_dump(mode="json"),
        message="Preferences updated.",
    )
