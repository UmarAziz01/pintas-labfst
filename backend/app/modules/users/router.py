"""Router untuk member identity data (NIP/NIM/KTP, phones, address, email)."""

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
from app.common.responses import success_response
from app.modules.tenants.service import TenantService
from app.modules.users.schemas import MemberProfileUpsertRequest
from app.modules.users.service import MemberService

router = APIRouter()


@router.get("/members")
async def list_members(
    _: Annotated[CurrentUser, Depends(require_permission("member:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    member_group: Annotated[
        str | None, Query(description="Filter golongan: external/internal_staff/internal_student")
    ] = None,
) -> dict:
    """Daftar anggota tenant beserta data pengenalnya."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.list_members(tenant.id, member_group=member_group)
    return success_response(data=data, message="Member identities retrieved.")


@router.get("/members/me")
async def get_my_member(
    current_user: Annotated[
        CurrentUser,
        Depends(
            require_any_permission(
                "member:read",
                "member:manage",
                self_permission="member:self",
                self_record=True,
            )
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail data pengenal milik user yang sedang login."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.get_member(tenant.id, uuid.UUID(current_user.user_id))
    return success_response(data=data, message="Member identity retrieved.")


@router.put("/members/me/profile")
async def upsert_my_member_profile(
    payload: MemberProfileUpsertRequest,
    current_user: Annotated[
        CurrentUser,
        Depends(
            require_any_permission(self_permission="member:self", self_record=True)
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat atau perbarui data pengenal milik user yang sedang login."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.upsert_profile(
        tenant.id,
        uuid.UUID(current_user.user_id),
        payload,
        own_record=True,
    )
    return success_response(data=data, message="Member identity saved.")


@router.get("/members/{user_id}")
async def get_member(
    user_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission(
                "member:read", "member:manage", self_permission="member:self"
            )
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail data pengenal seorang anggota."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.get_member(tenant.id, user_id)
    return success_response(data=data, message="Member identity retrieved.")


@router.put("/members/{user_id}/profile")
async def upsert_member_profile(
    user_id: uuid.UUID,
    payload: MemberProfileUpsertRequest,
    _: Annotated[CurrentUser, Depends(require_permission("member:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat atau perbarui data pengenal seorang anggota (khusus admin tenant)."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.upsert_profile(tenant.id, user_id, payload)
    return success_response(data=data, message="Member identity saved.")


@router.delete("/members/{user_id}/profile")
async def delete_member_profile(
    user_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("member:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus data pengenal seorang anggota (khusus admin tenant)."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.delete_profile(tenant.id, user_id)
    return success_response(data=data, message="Member identity deleted.")
