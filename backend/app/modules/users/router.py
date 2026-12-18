"""Router untuk member identity data (NIP/NIM/KTP, phones, emails, address)."""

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
from app.modules.users.schemas import (
    MemberEmailCreateRequest,
    MemberEmailUpdateRequest,
    MemberNotificationRequest,
    MemberProfileUpsertRequest,
)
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


# ------------------------------------------------------------------ email


@router.get("/members/me/emails")
async def list_my_emails(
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
    """Daftar alamat email tambahan milik user yang sedang login."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.list_emails(tenant.id, uuid.UUID(current_user.user_id))
    return success_response(data=data, message="Member emails retrieved.")


@router.post("/members/me/emails")
async def create_my_email(
    payload: MemberEmailCreateRequest,
    current_user: Annotated[
        CurrentUser,
        Depends(
            require_any_permission(self_permission="member:self", self_record=True)
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tambah satu alamat email tambahan milik user yang sedang login."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.create_email(
        tenant.id, uuid.UUID(current_user.user_id), payload
    )
    return success_response(data=data, message="Member email saved.")


@router.put("/members/me/emails/notification")
async def set_my_notification_emails(
    payload: MemberNotificationRequest,
    current_user: Annotated[
        CurrentUser,
        Depends(require_any_permission(self_permission="member:self", self_record=True))
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Pilih alamat email tujuan notifikasi milik user yang sedang login."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.set_notification_targets(
        tenant.id, uuid.UUID(current_user.user_id), payload
    )
    return success_response(data=data, message="Member email notifications saved.")


@router.patch("/members/me/emails/{email_id}")
async def update_my_email(
    email_id: uuid.UUID,
    payload: MemberEmailUpdateRequest,
    current_user: Annotated[
        CurrentUser,
        Depends(
            require_any_permission(self_permission="member:self", self_record=True)
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah satu alamat email tambahan milik user yang sedang login."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.update_email(
        tenant.id, uuid.UUID(current_user.user_id), email_id, payload
    )
    return success_response(data=data, message="Member email saved.")


@router.delete("/members/me/emails/{email_id}")
async def delete_my_email(
    email_id: uuid.UUID,
    current_user: Annotated[
        CurrentUser,
        Depends(
            require_any_permission(self_permission="member:self", self_record=True)
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus satu alamat email tambahan milik user yang sedang login."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.delete_email(
        tenant.id, uuid.UUID(current_user.user_id), email_id
    )
    return success_response(data=data, message="Member email deleted.")


@router.get("/members/me/email-options")
async def list_my_email_options(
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
    """Daftar alamat email yang bisa dipilih sebagai tujuan pengiriman."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.email_options(tenant.id, uuid.UUID(current_user.user_id))
    return success_response(data=data, message="Member email options retrieved.")


@router.get("/members/{user_id}/email-options")
async def list_member_email_options(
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
    """Daftar alamat email yang bisa dipilih sebagai tujuan pengiriman."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.email_options(tenant.id, user_id)
    return success_response(data=data, message="Member email options retrieved.")


@router.get("/members/{user_id}/emails")
async def list_member_emails(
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
    """Daftar alamat email tambahan seorang anggota."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.list_emails(tenant.id, user_id)
    return success_response(data=data, message="Member emails retrieved.")


@router.post("/members/{user_id}/emails")
async def create_member_email(
    user_id: uuid.UUID,
    payload: MemberEmailCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("member:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tambah satu alamat email tambahan seorang anggota (khusus admin tenant)."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.create_email(tenant.id, user_id, payload)
    return success_response(data=data, message="Member email saved.")


@router.put("/members/{user_id}/emails/notification")
async def set_member_notification_emails(
    user_id: uuid.UUID,
    payload: MemberNotificationRequest,
    _: Annotated[CurrentUser, Depends(require_permission("member:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Pilih alamat email tujuan notifikasi seorang anggota (khusus admin tenant)."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.set_notification_targets(tenant.id, user_id, payload)
    return success_response(data=data, message="Member email notifications saved.")


@router.patch("/members/{user_id}/emails/{email_id}")
async def update_member_email(
    user_id: uuid.UUID,
    email_id: uuid.UUID,
    payload: MemberEmailUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("member:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah satu alamat email tambahan seorang anggota (khusus admin tenant)."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.update_email(tenant.id, user_id, email_id, payload)
    return success_response(data=data, message="Member email saved.")


@router.delete("/members/{user_id}/emails/{email_id}")
async def delete_member_email(
    user_id: uuid.UUID,
    email_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("member:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus satu alamat email tambahan seorang anggota (khusus admin tenant)."""
    service = MemberService(db)
    tenant = await TenantService(db).resolve_active_tenant(tenant_ctx)
    data = await service.delete_email(tenant.id, user_id, email_id)
    return success_response(data=data, message="Member email deleted.")
