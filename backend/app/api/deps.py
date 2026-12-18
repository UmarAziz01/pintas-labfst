import time
import uuid
from collections.abc import AsyncGenerator, Callable, Coroutine
from dataclasses import dataclass, field, replace
from typing import Annotated, Any

from fastapi import Depends, Query, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.exceptions import PermissionDenied, TenantNotFound, UnauthorizedError
from app.common.pagination import PaginationParams
from app.core.auth_cookies import read_auth_cookie
from app.core.config import settings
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


_TENANT_SLUG_CACHE_TTL_SECONDS = 60.0
_tenant_slug_cache: dict[str, tuple[float, uuid.UUID | None]] = {}


async def _lookup_tenant_id_by_slug(slug: str) -> uuid.UUID | None:
    """Resolve a tenant slug to its id so slug-only requests get a full context."""
    from sqlalchemy import func, select

    from app.core.database import async_session_maker
    from app.modules.tenants.models import Tenant

    key = slug.strip().lower()
    now = time.monotonic()
    cached = _tenant_slug_cache.get(key)
    if cached and now - cached[0] < _TENANT_SLUG_CACHE_TTL_SECONDS:
        return cached[1]

    stmt = select(Tenant.id).where(
        func.lower(Tenant.slug) == key,
        Tenant.deleted_at.is_(None),
    )
    async with async_session_maker() as session:
        tenant_id = (await session.execute(stmt)).scalar_one_or_none()

    _tenant_slug_cache[key] = (now, tenant_id)
    return tenant_id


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
    elif slug:
        parsed_tid = await _lookup_tenant_id_by_slug(slug)
    return TenantContext(tenant_id=parsed_tid, tenant_slug=slug)


async def resolve_public_tenant(
    tenant: Annotated[TenantContext, Depends(resolve_optional_tenant)],
) -> TenantContext:
    """Tenant untuk endpoint publik, dengan fallback ke tenant portal.

    Pengunjung anonim tidak selalu membawa header tenant — misalnya membuka
    portal dari root domain tanpa subdomain, atau memakai slug lama yang
    tenant-nya sudah dihapus. Tanpa fallback, halaman publik (lacak tiket,
    form pengajuan) gagal dengan TENANT_NOT_FOUND padahal portal-nya jelas
    milik satu tenant.
    """
    if tenant.tenant_id is not None:
        return tenant
    fallback = settings.PUBLIC_PORTAL_TENANT_SLUG.strip()
    if not fallback:
        return tenant
    tenant_id = await _lookup_tenant_id_by_slug(fallback)
    if tenant_id is None:
        return tenant
    return TenantContext(tenant_id=tenant_id, tenant_slug=fallback)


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
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> CurrentUser:
    """Validate the access token from the Bearer header or the auth cookie."""
    token = credentials.credentials if credentials else None
    if not token:
        token = read_auth_cookie(request, settings.AUTH_COOKIE_NAME_ACCESS)
    if not token:
        raise UnauthorizedError("Missing Bearer authentication token.")

    payload = decode_token(token, expected_type="access")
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


async def optional_current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> CurrentUser | None:
    """Pengguna yang sedang login bila ada — dipakai endpoint publik.

    Endpoint publik tetap bisa dipakai tanpa login; bila token valid, pemohon
    dikenali supaya notifikasi dikirim ke alamat email yang dipilihnya.
    """
    token = credentials.credentials if credentials else None
    if not token:
        token = read_auth_cookie(request, settings.AUTH_COOKIE_NAME_ACCESS)
    if not token:
        return None
    try:
        payload = decode_token(token, expected_type="access")
    except UnauthorizedError:
        return None
    subject = payload.get("sub")
    if not subject:
        return None
    return CurrentUser(
        user_id=str(subject),
        tenant_id=payload.get("tenant_id"),
        email=payload.get("email"),
        is_platform_admin=bool(payload.get("is_platform_admin", False)),
        grants=[],
    )


async def _resolve_grants(
    db: AsyncSession,
    current_user: CurrentUser,
    resolved_tenant_id: str,
) -> list[PermissionGrant]:
    """Ambil grant efektif user; fallback ke DB bila token tidak membawanya."""
    grants = current_user.grants
    if not current_user.is_platform_admin and not grants and resolved_tenant_id:
        from app.modules.iam.service import load_user_grants_and_roles

        try:
            t_uuid = uuid.UUID(resolved_tenant_id)
            u_uuid = uuid.UUID(current_user.user_id)
            _, grants, _ = await load_user_grants_and_roles(db, u_uuid, t_uuid)
        except ValueError:
            grants = []
    return grants


def _is_own_record(request: Request, current_user: CurrentUser, path_param: str) -> bool:
    """True bila path parameter menunjuk user yang sedang login."""
    raw = request.path_params.get(path_param)
    if not raw:
        return False
    try:
        return uuid.UUID(str(raw)) == uuid.UUID(current_user.user_id)
    except (ValueError, AttributeError, TypeError):
        return False


async def user_has_permission(
    db: AsyncSession,
    current_user: CurrentUser,
    tenant_id: str,
    permission_code: str,
) -> bool:
    """Cek apakah user punya sebuah permission tanpa melempar error.

    Dipakai untuk penyaringan data: staf lab yang boleh oversee semua tiket,
    sedangkan pemohon biasa hanya melihat tiketnya sendiri.
    """
    grants = await _resolve_grants(db, current_user, tenant_id)
    ctx = PolicyContext(
        user_id=current_user.user_id,
        tenant_id=tenant_id,
        is_platform_admin=current_user.is_platform_admin,
    )
    return PolicyEngine.evaluate(permission_code, grants, ctx)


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

        grants = await _resolve_grants(db, current_user, resolved_tenant_id)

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


def require_any_permission(
    *permission_codes: str,
    self_permission: str | None = None,
    self_path_param: str = "user_id",
    self_record: bool = False,
    org_path_header: str = "X-Org-Unit-Path",
) -> Callable[..., Coroutine[Any, Any, CurrentUser]]:
    """Dependency factory: cukup salah satu permission untuk lolos.

    ``self_permission`` menambah jalur akses ke data milik sendiri: user yang
    memegang permission tersebut boleh mengakses/mengubah record miliknya
    saja — ditandai dengan path parameter ``self_path_param`` yang menunjuk
    user yang sedang login, atau dengan ``self_record=True`` bila request itu
    memang sudah pasti tentang data sendiri (mis. ``/members/me``).

    Jalur "data sendiri" mengabaikan scope unit organisasi: manage identitas
    sendiri bukan-wewenang unit, dan request dari halaman profil tidak selalu
    membawa header ``X-Org-Unit-Path``.
    """

    async def _checker(
        request: Request,
        current_user: Annotated[CurrentUser, Depends(get_current_user)],
        tenant: Annotated[TenantContext, Depends(resolve_optional_tenant)],
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> CurrentUser:
        resolved_tenant_id = str(tenant.tenant_id or current_user.tenant_id or "")
        target_org_path = request.headers.get(org_path_header)

        grants = await _resolve_grants(db, current_user, resolved_tenant_id)

        ctx = PolicyContext(
            user_id=current_user.user_id,
            tenant_id=resolved_tenant_id,
            is_platform_admin=current_user.is_platform_admin,
            target_org_path=target_org_path,
        )
        if any(PolicyEngine.evaluate(code, grants, ctx) for code in permission_codes):
            return current_user
        if self_permission:
            targets_self = self_record or _is_own_record(
                request, current_user, self_path_param
            )
            if targets_self:
                unscoped_grants = [
                    replace(g, scope_path="/") if g.permission_code == self_permission else g
                    for g in grants
                ]
                if PolicyEngine.evaluate(self_permission, unscoped_grants, ctx):
                    return current_user
        raise PermissionDenied(
            f"Missing required permission: {' | '.join(permission_codes)}"
        )

    return _checker


def get_pagination(
    page: Annotated[int, Query(ge=1, description="Page number (1-indexed)")] = 1,
    per_page: Annotated[int, Query(ge=1, le=100, description="Items per page")] = 20,
) -> PaginationParams:
    """FastAPI dependency for standardized pagination query parameters."""
    return PaginationParams(page=page, per_page=per_page)
