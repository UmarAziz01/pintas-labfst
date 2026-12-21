"""HTTP endpoints untuk notifikasi (in-app, email log, dan uji coba kirim)."""

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_current_user,
    get_db,
    get_pagination,
    require_permission,
    resolve_optional_tenant,
    resolve_tenant,
)
from app.common.exceptions import BadRequestError, NotFoundError
from app.common.pagination import PaginationMeta, PaginationParams
from app.common.responses import success_response
from app.core.config import settings
from app.modules.notifications.models import (
    EmailLog,
    serialize_email_log,
    serialize_in_app_notification,
)
from app.modules.notifications.repository import InAppNotificationRepository
from app.modules.notifications.service import NotificationService

router = APIRouter()


class TestEmailRequest(BaseModel):
    """Permintaan kirim email uji coba."""

    recipient: str = Field(min_length=3, max_length=200)


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise NotFoundError("Tenant context is required for notification operations.")
    return tenant_ctx.tenant_id


def _own_tenant_id(tenant_ctx: TenantContext, current_user: CurrentUser) -> uuid.UUID:
    """Tenant milik pengguna: header tenant bila ada, else tenant dari token."""
    if tenant_ctx.tenant_id is not None:
        return tenant_ctx.tenant_id
    if current_user.tenant_id:
        try:
            return uuid.UUID(current_user.tenant_id)
        except ValueError:
            pass
    raise NotFoundError("Tenant context is required for notification operations.")


def _own_user_id(current_user: CurrentUser) -> uuid.UUID:
    try:
        return uuid.UUID(current_user.user_id)
    except ValueError as exc:
        raise NotFoundError("User identity is invalid.") from exc


@router.get("/emails")
async def list_email_logs(
    _: Annotated[CurrentUser, Depends(require_permission("notification:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    status: Annotated[str | None, Query()] = None,
    template: Annotated[str | None, Query(max_length=60)] = None,
) -> dict:
    """Daftar jejak email yang pernah dikirim (untuk tracing & audit)."""
    tenant_id = _tenant_id(tenant_ctx)
    stmt = select(EmailLog).where(EmailLog.tenant_id == tenant_id)
    count_stmt = select(func.count()).select_from(EmailLog).where(
        EmailLog.tenant_id == tenant_id
    )
    if status:
        stmt = stmt.where(EmailLog.status == status)
        count_stmt = count_stmt.where(EmailLog.status == status)
    if template:
        stmt = stmt.where(EmailLog.template == template)
        count_stmt = count_stmt.where(EmailLog.template == template)

    total = (await db.execute(count_stmt)).scalar_one()
    stmt = (
        stmt.order_by(EmailLog.created_at.desc())
        .offset(pagination.offset)
        .limit(pagination.limit)
    )
    rows = (await db.execute(stmt)).scalars().all()
    return success_response(
        data=[serialize_email_log(row) for row in rows],
        message="Email logs retrieved.",
        meta=PaginationMeta.from_total(
            page=pagination.page, per_page=pagination.per_page, total=total
        ).model_dump(),
    )


@router.post("/emails/test")
async def send_test_email(
    payload: TestEmailRequest,
    _: Annotated[CurrentUser, Depends(require_permission("notification:send"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Kirim email uji coba untuk memverifikasi konfigurasi SMTP tenant."""
    sent = await NotificationService(db).send_test(
        _tenant_id(tenant_ctx), recipient=payload.recipient.strip()
    )
    await db.commit()
    return success_response(
        data={"sent": sent},
        message=(
            "Email uji coba berhasil dikirim."
            if sent
            else "Email uji coba gagal dikirim. Periksa konfigurasi SMTP."
        ),
    )


@router.get("/email-logs")
async def list_email_logs_alias(
    current_user: Annotated[CurrentUser, Depends(require_permission("notification:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    status: Annotated[str | None, Query()] = None,
    template: Annotated[str | None, Query(max_length=60)] = None,
) -> dict:
    """Alias ``/email-logs`` dari ``/emails`` — jejak email terkirim."""
    return await list_email_logs(
        current_user,
        tenant_ctx,
        db,
        pagination,
        status=status,
        template=template,
    )


@router.get("")
async def list_my_notifications(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_optional_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    only_unread: Annotated[bool, Query()] = False,
) -> dict:
    """Daftar notifikasi in-app milik pengguna yang sedang login."""
    tenant_id = _own_tenant_id(tenant_ctx, current_user)
    user_id = _own_user_id(current_user)
    rows, total = await InAppNotificationRepository(db).list_for_user(
        tenant_id,
        user_id,
        only_unread=only_unread,
        offset=pagination.offset,
        limit=pagination.limit,
    )
    return success_response(
        data=[serialize_in_app_notification(row) for row in rows],
        message="Notifications retrieved.",
        meta=PaginationMeta.from_total(
            page=pagination.page, per_page=pagination.per_page, total=total
        ).model_dump(),
    )


@router.get("/unread-count")
async def unread_count(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_optional_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Jumlah notifikasi in-app yang belum dibaca."""
    tenant_id = _own_tenant_id(tenant_ctx, current_user)
    user_id = _own_user_id(current_user)
    count = await InAppNotificationRepository(db).count_unread(tenant_id, user_id)
    return success_response(data={"unread": count}, message="Unread count retrieved.")


@router.post("/read-all")
async def mark_all_read(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_optional_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tandai seluruh notifikasi milik pengguna sebagai sudah dibaca."""
    tenant_id = _own_tenant_id(tenant_ctx, current_user)
    user_id = _own_user_id(current_user)
    updated = await InAppNotificationRepository(db).mark_all_read(
        tenant_id, user_id, now=datetime.now(UTC)
    )
    await db.commit()
    return success_response(
        data={"updated": updated},
        message="All notifications marked as read.",
    )


@router.post("/{notification_id}/read")
async def mark_notification_read(
    notification_id: uuid.UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_optional_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tandai satu notifikasi milik pengguna sebagai sudah dibaca."""
    tenant_id = _own_tenant_id(tenant_ctx, current_user)
    user_id = _own_user_id(current_user)
    repo = InAppNotificationRepository(db)
    row = await repo.get(tenant_id, user_id, notification_id)
    if row is None:
        raise NotFoundError("Notification not found.")
    await repo.mark_read(row, now=datetime.now(UTC))
    await db.commit()
    return success_response(
        data=serialize_in_app_notification(row),
        message="Notification marked as read.",
    )


# ---------------------------------------------------------------- web push


class PushSubscribeRequest(BaseModel):
    """Permintaan pendaftaran subscription Web Push."""

    endpoint: str = Field(min_length=8, max_length=1000)
    keys: dict[str, str]

    @property
    def p256dh(self) -> str:
        return self.keys.get("p256dh") or ""

    @property
    def auth_secret(self) -> str:
        return self.keys.get("auth") or ""


class PushUnsubscribeRequest(BaseModel):
    """Permintaan pencabutan subscription Web Push."""

    endpoint: str = Field(min_length=8, max_length=1000)


@router.get("/push/public-key")
async def push_public_key(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> dict:
    """Kunci publik VAPID + status ketersediaan Web Push.

    Endpoint ini tidak butuh tenant karena hanya mengembalikan konfigurasi
    publik server.
    """
    from app.modules.notifications.push import push_enabled

    return success_response(
        data={
            "enabled": push_enabled(),
            "public_key": settings.VAPID_PUBLIC_KEY,
        },
        message="Push public key retrieved.",
    )


@router.post("/push/subscribe")
async def push_subscribe(
    payload: PushSubscribeRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_optional_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    request: Request,
) -> dict:
    """Daftarkan subscription Web Push milik pengguna yang sedang login."""
    tenant_id = _own_tenant_id(tenant_ctx, current_user)
    user_id = _own_user_id(current_user)
    if not payload.p256dh or not payload.auth_secret:
        raise BadRequestError("Subscription push harus memuat kunci p256dh dan auth.")

    row = await NotificationService(db).subscribe_push(
        tenant_id,
        user_id=user_id,
        endpoint=payload.endpoint,
        p256dh=payload.p256dh,
        auth_secret=payload.auth_secret,
        user_agent=request.headers.get("user-agent"),
    )
    await db.commit()
    return success_response(data=row, message="Push subscription registered.")


@router.post("/push/unsubscribe")
async def push_unsubscribe(
    payload: PushUnsubscribeRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_optional_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Cabut subscription Web Push milik pengguna yang sedang login."""
    tenant_id = _own_tenant_id(tenant_ctx, current_user)
    user_id = _own_user_id(current_user)
    removed = await NotificationService(db).unsubscribe_push(
        tenant_id, user_id=user_id, endpoint=payload.endpoint
    )
    await db.commit()
    return success_response(
        data={"removed": removed},
        message="Push subscription removed.",
    )


@router.get("/push/subscriptions")
async def push_subscriptions(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_optional_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Daftar subscription Web Push milik pengguna yang sedang login."""
    tenant_id = _own_tenant_id(tenant_ctx, current_user)
    user_id = _own_user_id(current_user)
    rows = await NotificationService(db).list_push_subscriptions(tenant_id, user_id=user_id)
    return success_response(data=rows, message="Push subscriptions retrieved.")
