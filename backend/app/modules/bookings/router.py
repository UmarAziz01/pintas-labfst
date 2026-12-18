"""HTTP endpoints untuk modul bookings (peminjaman ruang & alat)."""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_db,
    get_pagination,
    require_permission,
    resolve_tenant,
    user_has_permission,
)
from app.common.exceptions import NotFoundError, PermissionDenied
from app.common.pagination import PaginationMeta, PaginationParams
from app.common.responses import success_response
from app.modules.bookings.schemas import (
    BookingCancelRequest,
    BookingCreateRequest,
    BookingHandoverRequest,
    BookingReturnRequest,
    BookingRevisionRequest,
)
from app.modules.bookings.service import BookingService

router = APIRouter()


def _service(db: AsyncSession) -> BookingService:
    return BookingService(db)


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise NotFoundError("Tenant context is required for bookings.")
    return tenant_ctx.tenant_id


def _actor_id(current_user: CurrentUser) -> uuid.UUID | None:
    try:
        return uuid.UUID(current_user.user_id)
    except (ValueError, AttributeError, TypeError):
        return None


async def _scope(
    db: AsyncSession,
    current_user: CurrentUser,
    tenant_id: uuid.UUID,
) -> uuid.UUID | None:
    """Pemohon biasa hanya melihat tiket miliknya; staf melihat seluruh tenant."""
    is_staff = await user_has_permission(
        db, current_user, str(tenant_id), "booking:handover_return"
    )
    if is_staff:
        return None
    return _actor_id(current_user)


@router.get("/bookings")
async def list_bookings(
    current_user: Annotated[CurrentUser, Depends(require_permission("booking:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    status_: Annotated[str | None, Query(alias="status")] = None,
    handover_status: Annotated[str | None, Query()] = None,
    return_status: Annotated[str | None, Query()] = None,
    liability_status: Annotated[str | None, Query()] = None,
    room_id: Annotated[uuid.UUID | None, Query()] = None,
    org_unit_id: Annotated[uuid.UUID | None, Query()] = None,
    search: Annotated[str | None, Query()] = None,
    date_from: Annotated[datetime | None, Query()] = None,
    date_to: Annotated[datetime | None, Query()] = None,
) -> dict:
    """Daftar tiket peminjaman ruang & alat."""
    tenant_id = _tenant_id(tenant_ctx)
    requester_user_id = await _scope(db, current_user, tenant_id)

    items, total = await _service(db).list_bookings(
        tenant_id,
        page=pagination.page,
        per_page=pagination.per_page,
        requester_user_id=requester_user_id,
        status=status_,
        handover_status=handover_status,
        return_status=return_status,
        liability_status=liability_status,
        room_id=room_id,
        org_unit_id=org_unit_id,
        search=search,
        date_from=date_from,
        date_to=date_to,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(data=items, message="Bookings retrieved.", meta=meta.model_dump())


@router.get("/bookings/summary")
async def booking_summary(
    current_user: Annotated[CurrentUser, Depends(require_permission("booking:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ringkasan jumlah tiket per status dan per tanggungan."""
    tenant_id = _tenant_id(tenant_ctx)
    requester_user_id = await _scope(db, current_user, tenant_id)
    data = await _service(db).summary(tenant_id, requester_user_id)
    return success_response(data=data, message="Booking summary retrieved.")


@router.get("/bookings/{booking_id}")
async def get_booking(
    booking_id: uuid.UUID,
    current_user: Annotated[CurrentUser, Depends(require_permission("booking:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail tiket peminjaman beserta sumber daya yang dipegangnya."""
    tenant_id = _tenant_id(tenant_ctx)
    requester_user_id = await _scope(db, current_user, tenant_id)
    data = await _service(db).get_booking(tenant_id, booking_id)
    if requester_user_id is not None and data.get("requester_user_id") != str(requester_user_id):
        raise PermissionDenied("Tiket peminjaman ini bukan milik Anda.")
    return success_response(data=data, message="Booking retrieved.")


@router.post("/bookings", status_code=status.HTTP_201_CREATED)
async def create_booking(
    payload: BookingCreateRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("booking:create"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat tiket peminjaman baru."""
    tenant_id = _tenant_id(tenant_ctx)
    actor_id = _actor_id(current_user)
    data = payload.model_dump()
    is_staff = await user_has_permission(
        db, current_user, str(tenant_id), "booking:handover_return"
    )
    requester = data.get("requester_user_id")
    if not is_staff or requester is None:
        requester = actor_id
    data["requester_user_id"] = requester

    result = await _service(db).create_booking(tenant_id, data, actor_id=actor_id)
    await db.commit()
    return success_response(data=result, message="Booking created.")


@router.post("/bookings/{booking_id}/handover")
async def handover_booking(
    booking_id: uuid.UUID,
    payload: BookingHandoverRequest,
    _: Annotated[CurrentUser, Depends(require_permission("booking:handover_return"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Catat serah terima alat/ruang ke peminjam."""
    tenant_id = _tenant_id(tenant_ctx)
    data = await _service(db).handover(
        tenant_id,
        booking_id,
        payload.model_dump(),
        actor_id=_actor_id(_),
    )
    await db.commit()
    return success_response(data=data, message="Handover recorded.")


@router.post("/bookings/{booking_id}/return")
async def return_booking(
    booking_id: uuid.UUID,
    payload: BookingReturnRequest,
    _: Annotated[CurrentUser, Depends(require_permission("booking:handover_return"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Catat pengembalian alat/ruang."""
    tenant_id = _tenant_id(tenant_ctx)
    data = await _service(db).return_booking(
        tenant_id,
        booking_id,
        payload.model_dump(),
        actor_id=_actor_id(_),
    )
    await db.commit()
    return success_response(data=data, message="Return recorded.")


@router.post("/bookings/{booking_id}/cancel")
async def cancel_booking(
    booking_id: uuid.UUID,
    payload: BookingCancelRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("booking:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Batalkan tiket peminjaman.

    Staf (``booking:cancel_any``) dapat membatalkan tiket siapa pun; selain itu
    hanya pemilik tiket yang boleh membatalkan miliknya sendiri.
    """
    tenant_id = _tenant_id(tenant_ctx)
    actor_id = _actor_id(current_user)
    can_cancel_any = await user_has_permission(
        db, current_user, str(tenant_id), "booking:cancel_any"
    )
    data = await _service(db).cancel_booking(
        tenant_id,
        booking_id,
        payload.model_dump(),
        actor_id=actor_id,
        can_cancel_any=can_cancel_any,
    )
    await db.commit()
    return success_response(data=data, message="Booking cancelled.")


@router.post("/bookings/{booking_id}/revisions")
async def revise_booking_resources(
    booking_id: uuid.UUID,
    payload: BookingRevisionRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("booking:revise_resources"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Revisi sumber daya yang dipakai pada tiket (mis. saat praktikum berjalan)."""
    tenant_id = _tenant_id(tenant_ctx)
    data = await _service(db).revise_resources(
        tenant_id,
        booking_id,
        payload.model_dump(),
        actor_id=_actor_id(current_user),
    )
    await db.commit()
    return success_response(data=data, message="Booking resources revised.")
