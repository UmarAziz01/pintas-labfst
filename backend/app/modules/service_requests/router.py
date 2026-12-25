"""HTTP endpoints for the service requests module (protected, staff/admin)."""

import uuid
from datetime import date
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
from app.common.exceptions import NotFoundError
from app.common.pagination import PaginationMeta, PaginationParams
from app.common.responses import success_response
from app.modules.service_requests.schemas import (
    RequestItemInput,
    ServiceRequestCreateRequest,
    ServiceRequestPickupRequest,
    ServiceRequestRejectRequest,
    ServiceRequestReturnRequest,
    ServiceRequestUpdateRequest,
    ServiceTypeCreateRequest,
    ServiceTypeUpdateRequest,
    TimelineNoteRequest,
)
from app.modules.service_requests.service import ServiceRequestService

router = APIRouter()


def _service(db: AsyncSession) -> ServiceRequestService:
    return ServiceRequestService(db)


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise NotFoundError("Tenant context is required for service requests.")
    return tenant_ctx.tenant_id


# ------------------------------------------------------------ service types


@router.get("/service-types")
async def list_service_types(
    _: Annotated[CurrentUser, Depends(require_permission("request:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    category: Annotated[str | None, Query()] = None,
) -> dict:
    """List the service type catalogue used by the request form."""
    rows = await _service(db).list_service_types(_tenant_id(tenant_ctx), category=category)
    await db.commit()
    return success_response(data=rows, message="Service types retrieved.")


@router.post("/service-types", status_code=status.HTTP_201_CREATED)
async def create_service_type(
    payload: ServiceTypeCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("request:admin"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create a service type."""
    data = await _service(db).create_service_type(_tenant_id(tenant_ctx), payload.model_dump())
    await db.commit()
    return success_response(data=data, message="Service type created.")


@router.patch("/service-types/{service_type_id}")
async def update_service_type(
    service_type_id: uuid.UUID,
    payload: ServiceTypeUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("request:admin"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Update a service type."""
    data = await _service(db).update_service_type(
        _tenant_id(tenant_ctx), service_type_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Service type updated.")


@router.delete("/service-types/{service_type_id}")
async def delete_service_type(
    service_type_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("request:admin"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Soft-delete a service type."""
    await _service(db).delete_service_type(_tenant_id(tenant_ctx), service_type_id)
    await db.commit()
    return success_response(data={"id": str(service_type_id)}, message="Service type deleted.")


# -------------------------------------------------------------- requests


@router.get("/service-requests")
async def list_service_requests(
    current_user: Annotated[CurrentUser, Depends(require_permission("request:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    category: Annotated[str | None, Query()] = None,
    status_: Annotated[str | None, Query(alias="status")] = None,
    service_code: Annotated[str | None, Query()] = None,
    search: Annotated[str | None, Query()] = None,
    date_from: Annotated[date | None, Query()] = None,
    date_to: Annotated[date | None, Query()] = None,
    view: Annotated[str | None, Query()] = None,
    tool_status: Annotated[str | None, Query()] = None,
) -> dict:
    """List service request tickets for the tracing dashboard.

    Pemohon biasa (tanpa ``request:review``) hanya melihat tiket yang ia
    buat sendiri; staf lab melihat seluruh tiket tenant.
    """
    tenant_id = _tenant_id(tenant_ctx)
    is_staff = await user_has_permission(db, current_user, str(tenant_id), "request:review")
    requester_user_id = None
    if not is_staff:
        try:
            requester_user_id = uuid.UUID(current_user.user_id)
        except ValueError:
            requester_user_id = None

    rows, total = await _service(db).list_requests(
        tenant_id,
        category=category,
        status=status_,
        service_code=service_code,
        search=search,
        date_from=date_from,
        date_to=date_to,
        requester_user_id=requester_user_id,
        view=view,
        tool_status=tool_status,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(
        data=rows,
        message="Service requests retrieved.",
        meta=meta.model_dump(),
    )


@router.get("/service-requests/stats/summary")
async def service_request_summary(
    current_user: Annotated[CurrentUser, Depends(require_permission("request:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    category: Annotated[str | None, Query()] = None,
) -> dict:
    """Counts per category, status, and tab — drives the sidebar badges."""
    tenant_id = _tenant_id(tenant_ctx)
    is_staff = await user_has_permission(db, current_user, str(tenant_id), "request:review")
    requester_user_id = None
    if not is_staff:
        try:
            requester_user_id = uuid.UUID(current_user.user_id)
        except ValueError:
            requester_user_id = None

    data = await _service(db).summary(
        tenant_id, requester_user_id=requester_user_id, category=category
    )
    return success_response(data=data, message="Service request summary retrieved.")


@router.get("/service-requests/{request_id}")
async def get_service_request(
    request_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("request:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Get one ticket with its items, assignees, members, and timeline."""
    data = await _service(db).get_request(_tenant_id(tenant_ctx), request_id)
    return success_response(data=data, message="Service request retrieved.")


@router.post("/service-requests", status_code=status.HTTP_201_CREATED)
async def create_service_request(
    payload: ServiceRequestCreateRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("request:submit"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create a ticket on behalf of a logged-in user."""
    data = await _service(db).create_request(
        _tenant_id(tenant_ctx), payload.model_dump(), current_user=current_user
    )
    await db.commit()
    return success_response(data=data, message="Service request created.")


@router.patch("/service-requests/{request_id}")
async def update_service_request(
    request_id: uuid.UUID,
    payload: ServiceRequestUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("request:revise"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Revise schedule, room, or contacts on a ticket."""
    data = await _service(db).update_request(
        _tenant_id(tenant_ctx), request_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Service request updated.")


@router.post("/service-requests/{request_id}/items")
async def add_service_request_item(
    request_id: uuid.UUID,
    payload: RequestItemInput,
    _: Annotated[CurrentUser, Depends(require_permission("request:revise"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Add an item (e.g. extra material) to a ticket."""
    data = await _service(db).add_item(
        _tenant_id(tenant_ctx), request_id, payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Service request item added.")


@router.delete("/service-requests/{request_id}/items/{item_id}")
async def delete_service_request_item(
    request_id: uuid.UUID,
    item_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("request:revise"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Remove an item from a ticket before handover."""
    data = await _service(db).delete_item(_tenant_id(tenant_ctx), request_id, item_id)
    await db.commit()
    return success_response(data=data, message="Service request item removed.")


@router.post("/service-requests/{request_id}/verify")
async def approve_service_request(
    request_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("request:review"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Approve a pending ticket."""
    data = await _service(db).approve_request(_tenant_id(tenant_ctx), request_id)
    await db.commit()
    return success_response(data=data, message="Service request approved.")


@router.post("/service-requests/{request_id}/approval-email")
async def resend_approval_email(
    request_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("request:review"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Kirim ulang email verifikasi ke dosen/kalab (tautan baru, token lama gugur)."""
    sent = await _service(db).send_approval_email(_tenant_id(tenant_ctx), request_id)
    await db.commit()
    return success_response(
        data={"sent": sent},
        message=(
            "Email verifikasi telah dikirim ulang."
            if sent
            else "Email verifikasi gagal dikirim. Periksa konfigurasi SMTP dan email verifikator."
        ),
    )


@router.post("/service-requests/{request_id}/letter/regenerate")
async def regenerate_service_request_letter(
    request_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("request:review"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Terbitkan ulang surat pengikut pengajuan dengan data terbaru."""
    data = await _service(db).regenerate_letter(_tenant_id(tenant_ctx), request_id)
    await db.commit()
    return success_response(data=data, message="Surat berhasil diterbitkan ulang.")


@router.post("/service-requests/{request_id}/reject")
async def reject_service_request(
    request_id: uuid.UUID,
    payload: ServiceRequestRejectRequest,
    _: Annotated[CurrentUser, Depends(require_permission("request:review"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Reject a pending ticket with a mandatory reason."""
    data = await _service(db).reject_request(
        _tenant_id(tenant_ctx), request_id, payload.reason
    )
    await db.commit()
    return success_response(data=data, message="Service request rejected.")


@router.post("/service-requests/{request_id}/cancel")
async def cancel_service_request(
    request_id: uuid.UUID,
    payload: TimelineNoteRequest,
    _: Annotated[CurrentUser, Depends(require_permission("request:review"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Cancel a ticket (schedule/room change)."""
    data = await _service(db).cancel_request(
        _tenant_id(tenant_ctx), request_id, payload.description
    )
    await db.commit()
    return success_response(data=data, message="Service request cancelled.")


@router.post("/service-requests/{request_id}/pickup")
async def pickup_service_request(
    request_id: uuid.UUID,
    payload: ServiceRequestPickupRequest,
    _: Annotated[CurrentUser, Depends(require_permission("request:handover"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hand over the requested tools to the applicant."""
    data = await _service(db).pickup_request(
        _tenant_id(tenant_ctx), request_id, payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Service request handed over.")


@router.post("/service-requests/{request_id}/return")
async def return_service_request(
    request_id: uuid.UUID,
    payload: ServiceRequestReturnRequest,
    _: Annotated[CurrentUser, Depends(require_permission("request:handover"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Receive returned tools and settle the applicant's liability."""
    data = await _service(db).return_request(
        _tenant_id(tenant_ctx), request_id, payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Service request return recorded.")


@router.post("/service-requests/{request_id}/practicum-complete")
async def complete_practicum(
    request_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("request:handover"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Confirm a tool-less practicum is finished and close the ticket."""
    data = await _service(db).complete_practicum(_tenant_id(tenant_ctx), request_id)
    await db.commit()
    return success_response(data=data, message="Practicum marked as completed.")


@router.post("/service-requests/{request_id}/timeline")
async def add_timeline_note(
    request_id: uuid.UUID,
    payload: TimelineNoteRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("request:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Append a manual note to the ticket timeline."""
    data = await _service(db).add_timeline_note(
        _tenant_id(tenant_ctx),
        request_id,
        payload.model_dump(),
        actor_name=current_user.email,
    )
    await db.commit()
    return success_response(data=data, message="Timeline note added.")
