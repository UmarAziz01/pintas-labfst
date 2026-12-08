"""Endpoint konfigurasi aplikasi.

Pola endpoint mengikuti modul SSO:

- ``/platform/app-config``                 -> default global (platform admin),
- ``/platform/tenants/{tenant_id}/app-config`` -> override tenant (platform admin),
- ``/tenant/app-config``                   -> override tenant aktif (tenant admin).

Semua endpoint butuh permission ``conf_app:read`` (baca) atau
``conf_app:manage`` (tulis).
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_db,
    require_permission,
    resolve_tenant,
)
from app.common.exceptions import NotFoundError
from app.common.responses import success_response
from app.modules.app_config.schemas import AppConfigUpdateRequest
from app.modules.app_config.service import SCOPE_PLATFORM, SCOPE_TENANT, AppConfigService
from app.modules.tenants.service import TenantService

router = APIRouter()


def get_app_config_service(db: Annotated[AsyncSession, Depends(get_db)]) -> AppConfigService:
    return AppConfigService(db)


def get_tenant_service(db: Annotated[AsyncSession, Depends(get_db)]) -> TenantService:
    return TenantService(db)


# =========================================================
# KATALOG
# =========================================================


@router.get("/app-config/catalog")
async def get_app_config_catalog(
    _: Annotated[CurrentUser, Depends(require_permission("conf_app:read"))],
    service: Annotated[AppConfigService, Depends(get_app_config_service)],
) -> dict:
    """Definisi seluruh setting yang dapat dikelola (metadata form)."""
    return success_response(
        data=await service.catalog(),
        message="App configuration catalog retrieved.",
    )


# =========================================================
# 1. LEVEL PLATFORM (Platform Admin Only)
# =========================================================


@router.get("/platform/app-config")
async def get_platform_app_config(
    current_user: Annotated[CurrentUser, Depends(require_permission("conf_app:read"))],
    service: Annotated[AppConfigService, Depends(get_app_config_service)],
    tenant_service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Default konfigurasi aplikasi tingkat platform."""
    await tenant_service.assert_platform_admin(current_user)
    return success_response(
        data=await service.read_scope(SCOPE_PLATFORM),
        message="Platform app configuration retrieved.",
    )


@router.put("/platform/app-config")
async def update_platform_app_config(
    payload: AppConfigUpdateRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("conf_app:manage"))],
    service: Annotated[AppConfigService, Depends(get_app_config_service)],
    tenant_service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Simpan default konfigurasi aplikasi tingkat platform."""
    await tenant_service.assert_platform_admin(current_user)
    data = await service.update_scope(
        scope=SCOPE_PLATFORM,
        tenant_id=None,
        payload=payload,
        user_id=current_user.user_id,
    )
    return success_response(data=data, message="Platform app configuration updated.")


@router.get("/platform/tenants/{tenant_id}/app-config")
async def get_platform_tenant_app_config(
    tenant_id: uuid.UUID,
    current_user: Annotated[CurrentUser, Depends(require_permission("conf_app:read"))],
    service: Annotated[AppConfigService, Depends(get_app_config_service)],
    tenant_service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Override konfigurasi aplikasi milik satu tenant (dari sisi platform)."""
    await tenant_service.assert_platform_admin(current_user)
    tenant = await tenant_service.repo.get_by_id(tenant_id)
    if tenant is None:
        raise NotFoundError("Tenant not found.")
    return success_response(
        data=await service.read_scope(SCOPE_TENANT, tenant.id),
        message="Tenant app configuration retrieved.",
    )


@router.put("/platform/tenants/{tenant_id}/app-config")
async def update_platform_tenant_app_config(
    tenant_id: uuid.UUID,
    payload: AppConfigUpdateRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("conf_app:manage"))],
    service: Annotated[AppConfigService, Depends(get_app_config_service)],
    tenant_service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Simpan override konfigurasi aplikasi milik satu tenant."""
    await tenant_service.assert_platform_admin(current_user)
    tenant = await tenant_service.repo.get_by_id(tenant_id)
    if tenant is None:
        raise NotFoundError("Tenant not found.")
    data = await service.update_scope(
        scope=SCOPE_TENANT,
        tenant_id=tenant.id,
        payload=payload,
        user_id=current_user.user_id,
    )
    return success_response(data=data, message="Tenant app configuration updated.")


# =========================================================
# 2. LEVEL TENANT (Tenant Admin)
# =========================================================


@router.get("/tenant/app-config")
async def get_tenant_app_config(
    _: Annotated[CurrentUser, Depends(require_permission("conf_app:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[AppConfigService, Depends(get_app_config_service)],
    tenant_service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Override konfigurasi aplikasi milik tenant aktif."""
    tenant = await tenant_service.resolve_active_tenant(tenant_ctx)
    return success_response(
        data=await service.read_scope(SCOPE_TENANT, tenant.id),
        message="Tenant app configuration retrieved.",
    )


@router.put("/tenant/app-config")
async def update_tenant_app_config(
    payload: AppConfigUpdateRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("conf_app:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    service: Annotated[AppConfigService, Depends(get_app_config_service)],
    tenant_service: Annotated[TenantService, Depends(get_tenant_service)],
) -> dict:
    """Simpan override konfigurasi aplikasi milik tenant aktif."""
    tenant = await tenant_service.resolve_active_tenant(tenant_ctx)
    data = await service.update_scope(
        scope=SCOPE_TENANT,
        tenant_id=tenant.id,
        payload=payload,
        user_id=current_user.user_id,
    )
    return success_response(data=data, message="Tenant app configuration updated.")
