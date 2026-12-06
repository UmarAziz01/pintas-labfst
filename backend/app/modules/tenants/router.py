import csv
import io
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response, status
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
    BulkImportDepartmentsRequest,
    BulkImportTenantsRequest,
    DepartmentCreateRequest,
    DepartmentUpdateRequest,
    ManagedUserCreateRequest,
    ManagedUserResetPasswordRequest,
    ManagedUserUpdateRequest,
    PlatformTenantUpdateRequest,
    PlatformUserAccessRequest,
    PlatformUserAccessUpdateRequest,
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


@router.patch("/platform/tenants/{tenant_id}")
async def update_platform_tenant(
    tenant_id: uuid.UUID,
    payload: PlatformTenantUpdateRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Update tenant metadata or active status (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.update_platform_tenant(tenant_id, payload)
    return success_response(data=data, message="Tenant updated successfully.")


@router.delete("/platform/tenants/{tenant_id}")
async def soft_delete_platform_tenant(
    tenant_id: uuid.UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Soft-delete a tenant (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.soft_delete_tenant(tenant_id)
    return success_response(data=data, message="Tenant soft-deleted successfully.")


@router.post("/platform/tenants/import", status_code=status.HTTP_201_CREATED)
async def import_platform_tenants(
    payload: BulkImportTenantsRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Bulk import tenants (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.import_tenants(
        payload.items,
        actor_user_id=uuid.UUID(current_user.user_id),
    )
    return success_response(
        data=data,
        message=f"Import selesai: {data['created']} dibuat, {data['skipped']} dilewati.",
    )


@router.get("/platform/tenants/export")
async def export_platform_tenants(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
    format: Literal["csv", "json"] = Query(default="csv"),
) -> Response:
    """Export all active tenants as CSV or JSON (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    overview = await service.get_platform_overview()
    tenants = overview["tenants"]
    if format == "json":
        import json

        return Response(
            content=json.dumps(tenants, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="tenants-export.json"'},
        )

    buf = io.StringIO()
    writer = csv.DictWriter(
        buf,
        fieldnames=["id", "code", "slug", "name", "institution_type", "email", "is_active"],
    )
    writer.writeheader()
    writer.writerows(tenants)
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="tenants-export.csv"'},
    )


@router.patch("/platform/departments/{org_unit_id}")
async def update_platform_department(
    org_unit_id: uuid.UUID,
    payload: DepartmentUpdateRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Update an organization unit / laboratory (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.update_department(org_unit_id, payload)
    return success_response(data=data, message="Organization unit updated.")


@router.delete("/platform/departments/{org_unit_id}")
async def soft_delete_platform_department(
    org_unit_id: uuid.UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Soft-delete an organization unit / laboratory and its descendants."""
    await service.assert_platform_admin(current_user)
    data = await service.soft_delete_department(org_unit_id)
    return success_response(data=data, message="Organization unit soft-deleted.")


@router.post("/platform/departments/import", status_code=status.HTTP_201_CREATED)
async def import_platform_departments(
    payload: BulkImportDepartmentsRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Bulk import laboratories / organization units (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.import_departments(payload.items)
    return success_response(
        data=data,
        message=f"Import lab selesai: {data['created']} dibuat, {data['skipped']} dilewati.",
    )


@router.get("/platform/departments/export")
async def export_platform_departments(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
    format: Literal["csv", "json"] = Query(default="csv"),
    tenant_id: uuid.UUID | None = Query(default=None),
) -> Response:
    """Export laboratories / organization units as CSV or JSON (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    overview = await service.get_platform_overview()
    depts = overview["departments"]
    if tenant_id is not None:
        depts = [d for d in depts if d["tenant_id"] == str(tenant_id)]
    if format == "json":
        import json

        return Response(
            content=json.dumps(depts, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="departments-export.json"'},
        )

    buf = io.StringIO()
    writer = csv.DictWriter(
        buf,
        fieldnames=[
            "id",
            "tenant_id",
            "tenant_slug",
            "tenant_name",
            "parent_id",
            "type",
            "code",
            "name",
            "color_hex",
            "path",
        ],
    )
    writer.writeheader()
    writer.writerows(depts)
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="departments-export.csv"'},
    )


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
    """Create a laboratory / department under a tenant."""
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


# =========================================================
# 3. USER & ACCOUNT MANAGEMENT (Platform & Tenant/Dept)
# =========================================================


@router.get("/platform/users")
async def list_platform_users(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """List all global users (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.list_platform_users()
    return success_response(data=data, message="Platform users retrieved.")


@router.post("/platform/users", status_code=status.HTTP_201_CREATED)
async def create_platform_user(
    payload: ManagedUserCreateRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Create a user globally (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.create_managed_user(payload)
    return success_response(data=data, message="User created successfully.")


@router.patch("/platform/users/{user_id}")
async def update_platform_user(
    user_id: uuid.UUID,
    payload: ManagedUserUpdateRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Update user profile, email, username, or status (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.update_managed_user(user_id, payload)
    return success_response(data=data, message="User updated successfully.")


@router.post("/platform/users/{user_id}/reset-password")
async def reset_platform_user_password(
    user_id: uuid.UUID,
    payload: ManagedUserResetPasswordRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Reset password for any user (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.reset_managed_user_password(user_id, payload.new_password)
    return success_response(data=data, message="Password reset successfully.")


@router.delete("/platform/users/{user_id}")
async def soft_delete_platform_user(
    user_id: uuid.UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Soft-delete a user globally (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.soft_delete_managed_user(user_id)
    return success_response(data=data, message="User soft-deleted successfully.")


@router.post("/platform/users/{user_id}/access", status_code=status.HTTP_201_CREATED)
async def assign_platform_user_access(
    user_id: uuid.UUID,
    payload: PlatformUserAccessRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Grant or update a user's access to a tenant, org unit, and role (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.assign_platform_user_access(user_id, payload)
    return success_response(data=data, message="User access to tenant & org saved.")


@router.delete("/platform/users/{user_id}/access/{tenant_id}")
async def revoke_platform_user_access(
    user_id: uuid.UUID,
    tenant_id: uuid.UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Revoke a user's access from a specific tenant (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.revoke_platform_user_access(user_id, tenant_id)
    return success_response(data=data, message="User tenant access revoked.")


@router.put("/platform/users/{user_id}/access-grants/{grant_id}")
async def update_platform_user_access(
    user_id: uuid.UUID,
    grant_id: uuid.UUID,
    payload: PlatformUserAccessUpdateRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Update a single access grant — role, org unit scope, member type (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.update_platform_user_access(user_id, grant_id, payload)
    return success_response(data=data, message="User access updated.")


@router.delete("/platform/users/{user_id}/access-grants/{grant_id}")
async def revoke_platform_user_access_grant(
    user_id: uuid.UUID,
    grant_id: uuid.UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Revoke one access grant without touching the user's other grants (Platform Admin only)."""
    await service.assert_platform_admin(current_user)
    data = await service.revoke_platform_user_access_grant(user_id, grant_id)
    return success_response(data=data, message="User access revoked.")


@router.get("/tenant/members")
async def list_tenant_members(
    _: Annotated[CurrentUser, Depends(require_permission("member:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """List members connected to the active tenant."""
    tenant = await service.resolve_active_tenant(tenant_ctx)
    data = await service.list_tenant_members(tenant)
    return success_response(data=data, message="Tenant members retrieved.")


@router.post("/tenant/members", status_code=status.HTTP_201_CREATED)
async def create_tenant_member(
    payload: ManagedUserCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("member:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Create or link a user account to the active tenant."""
    tenant = await service.resolve_active_tenant(tenant_ctx)
    data = await service.create_managed_user(payload, tenant=tenant)
    return success_response(data=data, message="Tenant member created.")


@router.patch("/tenant/members/{user_id}")
async def update_tenant_member(
    user_id: uuid.UUID,
    payload: ManagedUserUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("member:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Update member profile, email, username, or status within the active tenant."""
    tenant = await service.resolve_active_tenant(tenant_ctx)
    data = await service.update_managed_user(user_id, payload, tenant=tenant)
    return success_response(data=data, message="Tenant member updated.")


@router.post("/tenant/members/{user_id}/reset-password")
async def reset_tenant_member_password(
    user_id: uuid.UUID,
    payload: ManagedUserResetPasswordRequest,
    _: Annotated[CurrentUser, Depends(require_permission("member:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Reset password for a member within the active tenant."""
    tenant = await service.resolve_active_tenant(tenant_ctx)
    data = await service.reset_managed_user_password(user_id, payload.new_password, tenant=tenant)
    return success_response(data=data, message="Member password reset successfully.")


@router.delete("/tenant/members/{user_id}")
async def soft_delete_tenant_member(
    user_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("member:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Soft-delete a member from the active tenant."""
    tenant = await service.resolve_active_tenant(tenant_ctx)
    data = await service.soft_delete_managed_user(user_id, tenant=tenant)
    return success_response(data=data, message="Tenant member soft-deleted.")


@router.patch("/tenant/departments/{org_unit_id}")
async def update_tenant_department(
    org_unit_id: uuid.UUID,
    payload: DepartmentUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("org_unit:manage"))],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Update an org unit / department (Tenant / Org Admin)."""
    data = await service.update_department(org_unit_id, payload)
    return success_response(data=data, message="Department updated.")


@router.delete("/tenant/departments/{org_unit_id}")
async def soft_delete_tenant_department(
    org_unit_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("org_unit:manage"))],
    service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Soft-delete an org unit / department (Tenant / Org Admin)."""
    data = await service.soft_delete_department(org_unit_id)
    return success_response(data=data, message="Department soft-deleted.")