import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_current_user,
    get_db,
    require_permission,
    resolve_tenant,
)
from app.common.exceptions import BadRequestError, ConflictError, PermissionDenied, TenantNotFound
from app.common.responses import success_response
from app.core.security import encrypt_secret
from app.modules.org_units.models import OrgUnit
from app.modules.tenants.models import Tenant, TenantIdentityProvider
from app.modules.tenants.schemas import (
    DepartmentCreateRequest,
    TenantCreateRequest,
    TenantSSOUpsertRequest,
)
from app.modules.users.models import PlatformAdmin, TenantMember, User

router = APIRouter()


async def _require_platform_admin(db: AsyncSession, current_user: CurrentUser) -> None:
    if current_user.is_platform_admin:
        return
    user_uuid = uuid.UUID(current_user.user_id)
    is_admin = (
        await db.execute(select(PlatformAdmin.id).where(PlatformAdmin.user_id == user_uuid))
    ).scalar_one_or_none() is not None
    if not is_admin:
        raise PermissionDenied("Only Platform Admin can perform this action.")


def _serialize_idp(idp: TenantIdentityProvider | None, tenant: Tenant) -> dict:
    if idp is None:
        return {
            "configured": False,
            "tenant_id": str(tenant.id),
            "tenant_slug": tenant.slug,
            "tenant_name": tenant.name,
            "provider": "keycloak",
            "display_name": f"SSO {tenant.name}",
            "issuer_url": "",
            "client_id": "",
            "has_client_secret": False,
            "scopes": "openid profile email",
            "claim_mapping": {
                "role_claim": "realm_access.roles",
                "username_claim": "preferred_username",
            },
            "auto_provision_user": True,
            "is_active": False,
        }
    return {
        "configured": True,
        "id": str(idp.id),
        "tenant_id": str(tenant.id),
        "tenant_slug": tenant.slug,
        "tenant_name": tenant.name,
        "provider": idp.provider,
        "display_name": idp.display_name,
        "issuer_url": idp.issuer_url,
        "client_id": idp.client_id,
        "has_client_secret": bool(idp.client_secret_enc),
        "scopes": idp.scopes,
        "claim_mapping": idp.claim_mapping,
        "auto_provision_user": idp.auto_provision_user,
        "is_active": idp.is_active,
    }


async def _upsert_tenant_sso(
    db: AsyncSession,
    tenant: Tenant,
    payload: TenantSSOUpsertRequest,
) -> dict:
    idp = (
        await db.execute(
            select(TenantIdentityProvider)
            .where(TenantIdentityProvider.tenant_id == tenant.id)
            .limit(1)
        )
    ).scalar_one_or_none()

    secret_enc: str | None = None
    if payload.client_secret:
        try:
            secret_enc = encrypt_secret(payload.client_secret)
        except ValueError as exc:
            raise BadRequestError(
                "ENCRYPTION_FERNET_KEY on server is not a valid 32-byte Fernet key."
            ) from exc

    if idp is None:
        idp = TenantIdentityProvider(
            tenant_id=tenant.id,
            provider=payload.provider,
            display_name=payload.display_name,
            issuer_url=payload.issuer_url.rstrip("/"),
            client_id=payload.client_id,
            client_secret_enc=secret_enc,
            scopes=payload.scopes,
            claim_mapping=payload.claim_mapping,
            auto_provision_user=payload.auto_provision_user,
            is_active=payload.is_active,
        )
        db.add(idp)
    else:
        idp.provider = payload.provider
        idp.display_name = payload.display_name
        idp.issuer_url = payload.issuer_url.rstrip("/")
        idp.client_id = payload.client_id
        if secret_enc is not None:
            idp.client_secret_enc = secret_enc
        idp.scopes = payload.scopes
        idp.claim_mapping = payload.claim_mapping
        idp.auto_provision_user = payload.auto_provision_user
        idp.is_active = payload.is_active

    await db.commit()
    await db.refresh(idp)
    return _serialize_idp(idp, tenant)


@router.get("/platform/overview")
async def get_platform_overview(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Platform-level admin overview of all tenants, labs/departments, and users."""
    await _require_platform_admin(db, current_user)

    tenants = (
        await db.execute(select(Tenant).where(Tenant.deleted_at.is_(None)).order_by(Tenant.name))
    ).scalars().all()
    tenant_lookup = {t.id: t for t in tenants}

    org_units = (
        await db.execute(select(OrgUnit).where(OrgUnit.deleted_at.is_(None)).order_by(OrgUnit.path))
    ).scalars().all()
    users = (
        await db.execute(
            select(User).where(User.deleted_at.is_(None)).order_by(User.created_at.desc())
        )
    ).scalars().all()

    return success_response(
        data={
            "tenants": [
                {
                    "id": str(t.id),
                    "code": t.code,
                    "slug": t.slug,
                    "name": t.name,
                    "email": t.email,
                    "institution_type": t.institution_type,
                    "is_active": t.is_active,
                }
                for t in tenants
            ],
            "departments": [
                {
                    "id": str(ou.id),
                    "tenant_id": str(ou.tenant_id),
                    "tenant_slug": tenant_lookup[ou.tenant_id].slug
                    if ou.tenant_id in tenant_lookup
                    else None,
                    "tenant_name": tenant_lookup[ou.tenant_id].name
                    if ou.tenant_id in tenant_lookup
                    else None,
                    "parent_id": str(ou.parent_id) if ou.parent_id else None,
                    "type": ou.type,
                    "code": ou.code,
                    "name": ou.name,
                    "color_hex": ou.color_hex,
                    "path": ou.path,
                }
                for ou in org_units
            ],
            "users": [
                {
                    "id": str(u.id),
                    "email": u.email,
                    "username": u.username,
                    "full_name": u.full_name,
                    "status": u.status,
                }
                for u in users
            ],
        },
        message="Platform overview retrieved.",
    )


@router.post("/platform/tenants", status_code=status.HTTP_201_CREATED)
async def create_platform_tenant(
    payload: TenantCreateRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create a new tenant/organization (Platform Admin only)."""
    await _require_platform_admin(db, current_user)

    existing = (
        await db.execute(
            select(Tenant).where(
                or_(
                    func.lower(Tenant.slug) == payload.slug.lower(),
                    func.lower(Tenant.code) == payload.code.lower(),
                )
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError("Tenant code or slug already exists.")

    tenant = Tenant(
        code=payload.code.upper(),
        slug=payload.slug.lower(),
        name=payload.name,
        institution_type=payload.institution_type,
        email=payload.email,
        phone=payload.phone,
        address=payload.address,
        settings={"timezone": "Asia/Jakarta", "theme": "light"},
        is_active=True,
    )
    db.add(tenant)
    await db.commit()
    await db.refresh(tenant)

    return success_response(
        data={
            "id": str(tenant.id),
            "code": tenant.code,
            "slug": tenant.slug,
            "name": tenant.name,
            "institution_type": tenant.institution_type,
            "email": tenant.email,
            "is_active": tenant.is_active,
        },
        message="Tenant created successfully.",
    )


@router.get("/platform/tenants/{tenant_id}/sso")
async def get_platform_tenant_sso(
    tenant_id: uuid.UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Retrieve SSO/OIDC configuration for a specific tenant (Platform Admin only)."""
    await _require_platform_admin(db, current_user)
    tenant = (
        await db.execute(select(Tenant).where(Tenant.id == tenant_id, Tenant.deleted_at.is_(None)))
    ).scalar_one_or_none()
    if tenant is None:
        raise TenantNotFound("Tenant not found.")

    idp = (
        await db.execute(
            select(TenantIdentityProvider)
            .where(TenantIdentityProvider.tenant_id == tenant.id)
            .limit(1)
        )
    ).scalar_one_or_none()
    return success_response(
        data=_serialize_idp(idp, tenant),
        message="SSO configuration retrieved.",
    )


@router.put("/platform/tenants/{tenant_id}/sso")
async def upsert_platform_tenant_sso(
    tenant_id: uuid.UUID,
    payload: TenantSSOUpsertRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create or update SSO/OIDC configuration for a specific tenant (Platform Admin only)."""
    await _require_platform_admin(db, current_user)
    tenant = (
        await db.execute(select(Tenant).where(Tenant.id == tenant_id, Tenant.deleted_at.is_(None)))
    ).scalar_one_or_none()
    if tenant is None:
        raise TenantNotFound("Tenant not found.")

    data = await _upsert_tenant_sso(db, tenant, payload)
    return success_response(data=data, message="SSO configuration saved.")


async def _get_active_tenant_from_ctx(db: AsyncSession, tenant_ctx: TenantContext) -> Tenant:
    if tenant_ctx.tenant_id:
        tenant = (
            await db.execute(
                select(Tenant).where(
                    Tenant.id == tenant_ctx.tenant_id,
                    Tenant.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
    else:
        tenant = (
            await db.execute(
                select(Tenant).where(
                    Tenant.slug == tenant_ctx.tenant_slug,
                    Tenant.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
    if tenant is None:
        raise TenantNotFound("Active tenant not found.")
    return tenant


@router.get("/tenant/sso")
async def get_active_tenant_sso(
    _: Annotated[CurrentUser, Depends(require_permission("tenant:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Retrieve SSO/OIDC configuration for the active tenant (Tenant Admin)."""
    tenant = await _get_active_tenant_from_ctx(db, tenant_ctx)
    idp = (
        await db.execute(
            select(TenantIdentityProvider)
            .where(TenantIdentityProvider.tenant_id == tenant.id)
            .limit(1)
        )
    ).scalar_one_or_none()
    return success_response(
        data=_serialize_idp(idp, tenant),
        message="SSO configuration retrieved.",
    )


@router.put("/tenant/sso")
async def upsert_active_tenant_sso(
    payload: TenantSSOUpsertRequest,
    _: Annotated[CurrentUser, Depends(require_permission("tenant:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create or update SSO/OIDC configuration for the active tenant (Tenant Admin)."""
    tenant = await _get_active_tenant_from_ctx(db, tenant_ctx)
    data = await _upsert_tenant_sso(db, tenant, payload)
    return success_response(data=data, message="SSO configuration saved.")


@router.post("/tenant/departments", status_code=status.HTTP_201_CREATED)
async def create_department(
    payload: DepartmentCreateRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create a laboratory / department under a tenant."""
    if payload.tenant_id is None:
        raise BadRequestError("tenant_id is required.")

    tenant = (
        await db.execute(
            select(Tenant).where(Tenant.id == payload.tenant_id, Tenant.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if tenant is None:
        raise TenantNotFound("Tenant not found.")

    parent_path = "/"
    if payload.parent_id is not None:
        parent = (
            await db.execute(
                select(OrgUnit).where(
                    OrgUnit.id == payload.parent_id,
                    OrgUnit.tenant_id == tenant.id,
                    OrgUnit.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if parent is None:
            raise BadRequestError("Parent unit not found in this tenant.")
        parent_path = parent.path

    ou = OrgUnit(
        tenant_id=tenant.id,
        parent_id=payload.parent_id,
        type=payload.type,
        code=payload.code.upper(),
        name=payload.name,
        color_hex=payload.color_hex,
        path=parent_path,
        is_active=True,
    )
    db.add(ou)
    await db.flush()
    ou.path = f"{parent_path}{ou.id}/"
    await db.commit()
    await db.refresh(ou)

    return success_response(
        data={
            "id": str(ou.id),
            "tenant_id": str(ou.tenant_id),
            "parent_id": str(ou.parent_id) if ou.parent_id else None,
            "type": ou.type,
            "code": ou.code,
            "name": ou.name,
            "color_hex": ou.color_hex,
            "path": ou.path,
        },
        message="Department / lab created.",
    )


@router.get("/tenant/overview")
async def get_tenant_overview(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tenant-level overview of departments and members for the active tenant."""
    if tenant_ctx.tenant_id:
        tenant = (
            await db.execute(
                select(Tenant).where(
                    Tenant.id == tenant_ctx.tenant_id,
                    Tenant.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
    else:
        tenant = (
            await db.execute(
                select(Tenant).where(
                    Tenant.slug == tenant_ctx.tenant_slug,
                    Tenant.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()

    if tenant is None:
        raise TenantNotFound("Active tenant not found.")

    org_units = (
        await db.execute(
            select(OrgUnit)
            .where(OrgUnit.tenant_id == tenant.id, OrgUnit.deleted_at.is_(None))
            .order_by(OrgUnit.path)
        )
    ).scalars().all()

    member_rows = (
        await db.execute(
            select(TenantMember, User)
            .join(User, User.id == TenantMember.user_id)
            .where(
                TenantMember.tenant_id == tenant.id,
                TenantMember.deleted_at.is_(None),
                User.deleted_at.is_(None),
            )
            .order_by(User.full_name)
        )
    ).all()

    return success_response(
        data={
            "tenant": {
                "id": str(tenant.id),
                "code": tenant.code,
                "slug": tenant.slug,
                "name": tenant.name,
            },
            "departments": [
                {
                    "id": str(ou.id),
                    "parent_id": str(ou.parent_id) if ou.parent_id else None,
                    "type": ou.type,
                    "code": ou.code,
                    "name": ou.name,
                    "color_hex": ou.color_hex,
                    "path": ou.path,
                }
                for ou in org_units
            ],
            "members": [
                {
                    "id": str(u.id),
                    "email": u.email,
                    "username": u.username,
                    "full_name": u.full_name,
                    "member_type": m.member_type,
                    "status": m.status,
                }
                for m, u in member_rows
            ],
        },
        message="Tenant overview retrieved.",
    )
