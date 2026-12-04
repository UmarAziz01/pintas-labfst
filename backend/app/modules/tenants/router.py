import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_current_user,
    get_db,
    require_permission,
    resolve_tenant,
)
from app.common.exceptions import PermissionDenied, TenantNotFound
from app.common.responses import success_response
from app.modules.tenants.schemas import (
    DepartmentCreateRequest,
    SubscriptionUpdateRequest,
    TenantCreateRequest,
    TenantSSOUpsertRequest,
    TenantUpdateRequest,
)
from app.modules.tenants.service import TenantService

router = APIRouter()


def get_tenant_service(db: Annotated[AsyncSession, Depends(get_db)]) -> TenantService:
    return TenantService(db)


# =========================================================
# 1. LEVEL PLATFORM (Platform Admin Only)
# =========================================================


@router.get("/platform/overview")
async def get_platform_overview(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Platform-level admin overview of all tenants, labs/departments, and users."""
    await service.assert_platform_admin(current_user)
    data = await service.get_platform_overview()
    return success_response(data=data, message="Platform overview retrieved.")


@router.post("/platform/tenants", status_code=status.HTTP_201_CREATED)
async def create_platform_tenant(
    payload: TenantCreateRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Create a new tenant/organization + seed default roles & optional initial TENANT_ADMIN."""
    await service.assert_platform_admin(current_user)
    data = await service.onboard_tenant(payload, actor_user_id=uuid.UUID(current_user.user_id))
    return success_response(data=data, message="Tenant onboarded successfully.")


@router.put("/platform/tenants/{tenant_id}/subscription")
async def update_platform_tenant_subscription(
    tenant_id: uuid.UUID,
    payload: SubscriptionUpdateRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Update SaaS subscription plan & quotas for a tenant (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.update_subscription(tenant_id, payload)
    return success_response(data=data, message="Tenant subscription updated.")


@router.get("/platform/tenants/{tenant_id}/sso")
async def get_platform_tenant_sso(
    tenant_id: uuid.UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Retrieve SSO/OIDC configuration for a specific tenant (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    tenant = await service.repo.get_by_id(tenant_id)
    if tenant is None:
        raise TenantNotFound("Tenant not found.")
    idp = await service.repo.get_idp(tenant.id)
    return success_response(
        data=service.serialize_idp(idp, tenant),
        message="SSO configuration retrieved.",
    )


@router.put("/platform/tenants/{tenant_id}/sso")
async def upsert_platform_tenant_sso(
    tenant_id: uuid.UUID,
    payload: TenantSSOUpsertRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Create or update SSO/OIDC configuration for a specific tenant (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    tenant = await service.repo.get_by_id(tenant_id)
    if tenant is None:
        raise TenantNotFound("Tenant not found.")
    data = await service.upsert_sso(tenant, payload)
    return success_response(data=data, message="SSO configuration saved.")


# =========================================================
# 2. LEVEL ORG / TENANT & DEPARTMENT
# =========================================================


@router.get("/tenant/settings")
async def get_tenant_settings(
    _: Annotated[CurrentUser, Depends(require_permission("tenant:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Retrieve active tenant profile & general settings."""
    tenant = await service.resolve_active_tenant(tenant_ctx)
    return success_response(
        data=service.serialize_tenant(tenant),
        message="Tenant settings retrieved.",
    )


@router.patch("/tenant/settings")
async def update_tenant_settings(
    payload: TenantUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("tenant:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Update active tenant profile & general settings (Tenant Admin)."""
    tenant = await service.resolve_active_tenant(tenant_ctx)
    data = await service.update_tenant_settings(tenant, payload)
    return success_response(data=data, message="Tenant settings updated.")


@router.get("/tenant/subscription")
async def get_tenant_subscription(
    _: Annotated[CurrentUser, Depends(get_current_user)],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Retrieve active tenant SaaS plan, limits, and current usage."""
    tenant = await service.resolve_active_tenant(tenant_ctx)
    data = await service.get_subscription_usage(tenant)
    return success_response(data=data, message="Subscription usage retrieved.")


@router.get("/tenant/sso")
async def get_active_tenant_sso(
    _: Annotated[CurrentUser, Depends(require_permission("tenant:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Retrieve SSO/OIDC configuration for the active tenant (Tenant Admin)."""
    tenant = await service.resolve_active_tenant(tenant_ctx)
    idp = await service.repo.get_idp(tenant.id)
    return success_response(
        data=service.serialize_idp(idp, tenant),
        message="SSO configuration retrieved.",
    )


@router.put("/tenant/sso")
async def upsert_active_tenant_sso(
    payload: TenantSSOUpsertRequest,
    _: Annotated[CurrentUser, Depends(require_permission("tenant:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Create or update SSO/OIDC configuration for the active tenant (Tenant Admin)."""
    tenant = await service.resolve_active_tenant(tenant_ctx)
    data = await service.upsert_sso(tenant, payload)
    return success_response(data=data, message="SSO configuration saved.")


@router.post("/tenant/departments", status_code=status.HTTP_201_CREATED)
async def create_department(
    payload: DepartmentCreateRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Create a laboratory / department under a tenant (Platform Admin or user with org_unit:manage)."""
    is_plat = current_user.is_platform_admin or await service.repo.is_platform_admin(
        uuid.UUID(current_user.user_id)
    )
    if not is_plat and "org_unit:manage" not in current_user.permissions:
        raise PermissionDenied("Missing required permission: org_unit:manage")

    data = await service.create_department(payload)
    return success_response(data=data, message="Department / lab created.")


@router.get("/tenant/overview")
async def get_tenant_overview(
    _: Annotated[CurrentUser, Depends(get_current_user)],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Tenant-level overview of departments and members for the active tenant."""
    tenant = await service.resolve_active_tenant(tenant_ctx)
    data = await service.get_tenant_overview(tenant)
    return success_response(data=data, message="Tenant overview retrieved.")