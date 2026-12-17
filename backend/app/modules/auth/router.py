import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_current_user,
    get_db,
    resolve_optional_tenant,
)
from app.common.exceptions import UnauthorizedError
from app.common.responses import success_response
from app.core.auth_cookies import (
    clear_auth_cookies,
    read_auth_cookie,
    set_auth_cookies,
)
from app.core.config import settings
from app.modules.auth.schemas import (
    BackupCodesResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    JoinTenantRequest,
    LoginRequest,
    LogoutRequest,
    MfaChallengeResponse,
    MfaCodeRequest,
    MfaEnrollResponse,
    MfaVerifyLoginRequest,
    MfaVerifyResponse,
    ProfileUpdateRequest,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserPreferencesUpdate,
)
from app.modules.auth.service import AuthService

router = APIRouter()


def _client_meta(request: Request) -> tuple[str | None, str | None]:
    ip = request.client.host if request.client else None
    ua = request.headers.get("user-agent")
    return ip, ua


def _issue_cookies(response: Response, tokens) -> None:
    """Store the token pair in HttpOnly cookies so the client never handles it."""
    set_auth_cookies(
        response,
        tokens.access_token,
        tokens.refresh_token,
        tokens.expires_in,
    )


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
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
    _issue_cookies(response, tokens)
    return success_response(
        data=tokens.model_dump(mode="json"),
        message="Registration successful.",
    )


@router.post("/login")
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
    tenant: Annotated[TenantContext, Depends(resolve_optional_tenant)],
) -> dict:
    """Authenticate using local email and password.

    Bila akun memakai MFA, responsnya bukan token melainkan tantangan MFA —
    token baru terbit setelah kode TOTP/kode cadangan dicocokkan lewat
    ``POST /auth/mfa/verify-login``.
    """
    ip, ua = _client_meta(request)
    service = AuthService(db)
    result = await service.login(
        payload,
        header_tenant_id=tenant.tenant_id,
        header_tenant_slug=tenant.tenant_slug,
        ip_address=ip,
        user_agent=ua,
    )
    if isinstance(result, MfaChallengeResponse):
        return success_response(
            data=result.model_dump(mode="json"),
            message="MFA verification required.",
        )
    _issue_cookies(response, result)
    return success_response(
        data=result.model_dump(mode="json"),
        message="Login successful.",
    )


@router.post("/forgot-password")
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Kirim tautan pemulihan password (respons selalu generik)."""
    ip, _ua = _client_meta(request)
    service = AuthService(db)
    result = await service.request_password_reset(payload, ip_address=ip)
    return success_response(
        data=result.model_dump(mode="json"),
        message=result.message,
    )


@router.post("/reset-password")
async def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tukar token pemulihan menjadi password baru."""
    ip, _ua = _client_meta(request)
    service = AuthService(db)
    await service.reset_password(payload, ip_address=ip)
    return success_response(
        data=None,
        message="Password updated. Please sign in with your new password.",
    )


# --------------------------------------------------------------------- MFA


@router.post("/mfa/enroll")
async def mfa_enroll(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Daftarkan MFA (TOTP) dan kembalikan secret + URI + kode cadangan."""
    service = AuthService(db)
    result = await service.mfa_enroll(uuid.UUID(current_user.user_id))
    return success_response(
        data=result.model_dump(mode="json"),
        message="MFA enrollment started.",
    )


@router.post("/mfa/challenge")
async def mfa_challenge(
    payload: MfaCodeRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Verifikasi kode TOTP/kode cadangan milik user yang sedang login."""
    service = AuthService(db)
    result = await service.mfa_challenge(uuid.UUID(current_user.user_id), payload.code)
    return success_response(
        data=result.model_dump(mode="json"),
        message="MFA code verified.",
    )


@router.post("/mfa/verify-login")
async def mfa_verify_login(
    payload: MfaVerifyLoginRequest,
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tahap kedua login MFA: tukar tantangan + kode menjadi token sesi."""
    ip, ua = _client_meta(request)
    service = AuthService(db)
    tokens = await service.mfa_verify_login(
        payload,
        ip_address=ip,
        user_agent=ua,
    )
    _issue_cookies(response, tokens)
    return success_response(
        data=tokens.model_dump(mode="json"),
        message="Login successful.",
    )


@router.post("/mfa/disable")
async def mfa_disable(
    payload: MfaCodeRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Matikan MFA dengan kode TOTP/kode cadangan yang valid."""
    service = AuthService(db)
    await service.mfa_disable(uuid.UUID(current_user.user_id), payload.code)
    return success_response(data=None, message="MFA disabled.")


@router.post("/mfa/backup-codes")
async def mfa_backup_codes(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat ulang kode cadangan MFA (kode lama langsung tidak berlaku)."""
    service = AuthService(db)
    result = await service.mfa_regenerate_backup_codes(uuid.UUID(current_user.user_id))
    return success_response(
        data=result.model_dump(mode="json"),
        message="Backup codes regenerated.",
    )


@router.post("/refresh")
async def refresh_token(
    payload: RefreshRequest,
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Rotate refresh token and issue a new access/refresh token pair."""
    ip, ua = _client_meta(request)
    refresh_token = payload.refresh_token or read_auth_cookie(
        request, settings.AUTH_COOKIE_NAME_REFRESH
    )
    if not refresh_token:
        raise UnauthorizedError("Missing refresh token.")

    service = AuthService(db)
    tokens = await service.refresh(
        RefreshRequest(refresh_token=refresh_token),
        ip_address=ip,
        user_agent=ua,
    )
    _issue_cookies(response, tokens)
    return success_response(
        data=tokens.model_dump(mode="json"),
        message="Token refreshed.",
    )


@router.post("/logout")
async def logout(
    payload: LogoutRequest,
    request: Request,
    response: Response,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Revoke current refresh session or all active sessions for the user."""
    refresh_token = payload.refresh_token or read_auth_cookie(
        request, settings.AUTH_COOKIE_NAME_REFRESH
    )
    service = AuthService(db)
    await service.logout(
        uuid.UUID(current_user.user_id),
        LogoutRequest(refresh_token=refresh_token, all_sessions=payload.all_sessions),
    )
    clear_auth_cookies(response)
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
    response: Response,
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
    _issue_cookies(response, tokens)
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


@router.patch("/me")
async def update_me(
    payload: ProfileUpdateRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Update the authenticated user's own account data (name, email)."""
    service = AuthService(db)
    tenant_uuid = uuid.UUID(current_user.tenant_id) if current_user.tenant_id else None
    user_info = await service.update_profile(
        uuid.UUID(current_user.user_id),
        payload,
        tenant_id=tenant_uuid,
    )
    return success_response(
        data=user_info.model_dump(mode="json"),
        message="User profile updated.",
    )


@router.post("/me/password")
async def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Change the authenticated user's own password.

    Sesi lain milik user dicabut; sesi yang sedang dipakai tetap hidup.
    """
    refresh_token = read_auth_cookie(request, settings.AUTH_COOKIE_NAME_REFRESH)
    service = AuthService(db)
    await service.change_password(
        uuid.UUID(current_user.user_id),
        payload,
        current_refresh_token=refresh_token,
    )
    return success_response(data=None, message="Password changed.")


@router.get("/sessions")
async def list_sessions(
    request: Request,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Daftar sesi aktif milik user yang sedang login."""
    refresh_token = read_auth_cookie(request, settings.AUTH_COOKIE_NAME_REFRESH)
    service = AuthService(db)
    sessions = await service.list_sessions(
        uuid.UUID(current_user.user_id),
        current_refresh_token=refresh_token,
    )
    return success_response(
        data=[item.model_dump(mode="json") for item in sessions],
        message="Sessions retrieved.",
    )


@router.delete("/sessions/{session_id}")
async def revoke_session(
    session_id: uuid.UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Cabut satu sesi milik user yang sedang login."""
    service = AuthService(db)
    await service.revoke_session(uuid.UUID(current_user.user_id), session_id)
    return success_response(data=None, message="Session revoked.")


@router.get("/login-history")
async def login_history(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> dict:
    """Riwayat percobaan login milik user yang sedang login."""
    service = AuthService(db)
    entries = await service.list_login_history(
        uuid.UUID(current_user.user_id), limit=limit
    )
    return success_response(
        data=[item.model_dump(mode="json") for item in entries],
        message="Login history retrieved.",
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
