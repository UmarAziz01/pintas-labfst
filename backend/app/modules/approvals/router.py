"""HTTP endpoints for the approvals module (protected, staff/admin)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_db,
    get_pagination,
    require_any_permission,
    require_permission,
    resolve_tenant,
)
from app.common.exceptions import NotFoundError
from app.common.pagination import PaginationMeta, PaginationParams
from app.common.responses import success_response
from app.modules.approvals.models import APPROVER_TYPE_META, APPROVER_TYPES
from app.modules.approvals.schemas import (
    ApprovalDecisionRequest,
    ApprovalFlowCreateRequest,
    ApprovalFlowStepCreateRequest,
    ApprovalFlowStepUpdateRequest,
    ApprovalFlowUpdateRequest,
    ApprovalRequestCreateRequest,
    ApprovalStepReorderRequest,
)
from app.modules.approvals.service import ApprovalService

router = APIRouter()


def _service(db: AsyncSession) -> ApprovalService:
    return ApprovalService(db)


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise NotFoundError("Tenant context is required for approvals.")
    return tenant_ctx.tenant_id


def _actor_id(current_user: CurrentUser) -> uuid.UUID:
    try:
        return uuid.UUID(current_user.user_id)
    except (ValueError, AttributeError, TypeError) as exc:
        raise NotFoundError("Pengguna saat ini tidak valid.") from exc


# ------------------------------------------------------------------- flows


@router.get("/flows")
async def list_approval_flows(
    _: Annotated[CurrentUser, Depends(require_permission("approval:flow:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    entity_type: Annotated[str | None, Query()] = None,
    include_inactive: Annotated[bool, Query()] = False,
) -> dict:
    """List reusable approval flow templates."""
    rows = await _service(db).list_flows(
        _tenant_id(tenant_ctx), entity_type=entity_type, include_inactive=include_inactive
    )
    return success_response(data=rows, message="Approval flows retrieved.")


@router.get("/flows/{flow_id}")
async def get_approval_flow(
    flow_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("approval:flow:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Get one flow template with its steps."""
    data = await _service(db).get_flow(_tenant_id(tenant_ctx), flow_id)
    return success_response(data=data, message="Approval flow retrieved.")


@router.post("/flows", status_code=status.HTTP_201_CREATED)
async def create_approval_flow(
    payload: ApprovalFlowCreateRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("approval:flow:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create an approval flow template (optionally with its steps)."""
    data = await _service(db).create_flow(
        _tenant_id(tenant_ctx), payload.model_dump(), current_user
    )
    await db.commit()
    return success_response(data=data, message="Approval flow created.")


@router.put("/flows/{flow_id}")
async def update_approval_flow(
    flow_id: uuid.UUID,
    payload: ApprovalFlowUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("approval:flow:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Update an approval flow template."""
    data = await _service(db).update_flow(
        _tenant_id(tenant_ctx), flow_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Approval flow updated.")


@router.delete("/flows/{flow_id}")
async def delete_approval_flow(
    flow_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("approval:flow:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Soft-delete an approval flow template.

    Request yang sedang berjalan tetap memakai ``flow_snapshot`` sehingga
    transaksi berjalan tidak rusak.
    """
    await _service(db).delete_flow(_tenant_id(tenant_ctx), flow_id)
    await db.commit()
    return success_response(data={"id": str(flow_id)}, message="Approval flow deleted.")


@router.post("/flows/{flow_id}/steps", status_code=status.HTTP_201_CREATED)
async def create_approval_flow_step(
    flow_id: uuid.UUID,
    payload: ApprovalFlowStepCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("approval:flow:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Add a step to an approval flow."""
    data = await _service(db).add_step(
        _tenant_id(tenant_ctx), flow_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Approval flow step created.")


@router.put("/steps/{step_id}")
async def update_approval_flow_step(
    step_id: uuid.UUID,
    payload: ApprovalFlowStepUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("approval:flow:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Update one step of an approval flow."""
    data = await _service(db).update_step(
        _tenant_id(tenant_ctx), step_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Approval flow step updated.")


@router.delete("/steps/{step_id}")
async def delete_approval_flow_step(
    step_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("approval:flow:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Remove one step from an approval flow."""
    await _service(db).delete_step(_tenant_id(tenant_ctx), step_id)
    await db.commit()
    return success_response(data={"id": str(step_id)}, message="Approval flow step deleted.")


# ---------------------------------------------------------------- requests


@router.get("/requests")
async def list_approval_requests(
    current_user: Annotated[CurrentUser, Depends(require_permission("approval:request:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    status_: Annotated[str | None, Query(alias="status")] = None,
    entity_type: Annotated[str | None, Query()] = None,
    entity_id: Annotated[str | None, Query()] = None,
    flow_id: Annotated[uuid.UUID | None, Query()] = None,
    mine: Annotated[bool, Query()] = False,
) -> dict:
    """List approval requests."""
    requester_user_id = _actor_id(current_user) if mine else None
    rows, total = await _service(db).list_requests(
        _tenant_id(tenant_ctx),
        status=status_,
        entity_type=entity_type,
        entity_id=entity_id,
        requester_user_id=requester_user_id,
        flow_id=flow_id,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(
        data=rows, message="Approval requests retrieved.", meta=meta.model_dump()
    )


@router.post("/requests", status_code=status.HTTP_201_CREATED)
async def create_approval_request(
    payload: ApprovalRequestCreateRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("approval:request:create"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Start an approval for a subject (snapshots the flow and creates tasks)."""
    data = await _service(db).start_request(
        _tenant_id(tenant_ctx), payload.model_dump(), current_user
    )
    await db.commit()
    return success_response(data=data, message="Approval request created.")


@router.get("/requests/{request_id}")
async def get_approval_request(
    request_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("approval:request:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Get one approval request with its snapshot, steps, tasks, and timeline."""
    data = await _service(db).get_request(_tenant_id(tenant_ctx), request_id)
    return success_response(data=data, message="Approval request retrieved.")


@router.post("/requests/{request_id}/reorder-steps")
async def reorder_approval_request_steps(
    request_id: uuid.UUID,
    payload: ApprovalStepReorderRequest,
    _: Annotated[CurrentUser, Depends(require_permission("approval:flow:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Reorder the steps of the flow behind a request.

    Request yang sedang berjalan tidak berubah — ia memakai snapshot yang
    dibekukan saat request dibuat.
    """
    request = await _service(db).get_request(_tenant_id(tenant_ctx), request_id)
    flow_id = request.get("flow_id")
    if not flow_id:
        raise NotFoundError("Permintaan ini tidak lagi terikat pada sebuah alur.")
    data = await _service(db).reorder_steps(
        _tenant_id(tenant_ctx), uuid.UUID(flow_id), payload.steps
    )
    await db.commit()
    return success_response(data=data, message="Approval flow steps reordered.")


@router.post("/requests/{request_id}/check-sla")
async def check_approval_request_sla(
    _: Annotated[CurrentUser, Depends(require_permission("approval:request:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Mark overdue approval requests and return the overdue count."""
    data = await _service(db).check_sla(_tenant_id(tenant_ctx))
    await db.commit()
    return success_response(data=data, message="SLA checked.")


@router.post("/tasks/{task_id}/decide")
async def decide_approval_task(
    task_id: uuid.UUID,
    payload: ApprovalDecisionRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("approval:task:decide"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Decide one approval task and advance the flow."""
    data = await _service(db).decide_task(
        _tenant_id(tenant_ctx),
        task_id,
        decision=payload.decision,
        note=payload.note,
        actor_user_id=_actor_id(current_user),
        actor_name=current_user.email,
    )
    await db.commit()
    return success_response(data=data, message="Approval task decided.")


# ------------------------------------------------------------------- inbox


@router.get("/inbox")
async def list_approval_inbox(
    current_user: Annotated[CurrentUser, Depends(require_permission("approval:inbox:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tasks awaiting my decision."""
    rows = await _service(db).list_inbox(_tenant_id(tenant_ctx), _actor_id(current_user))
    return success_response(data=rows, message="Approval inbox retrieved.")


# ----------------------------------------------------------------- metadata


@router.get("/approver-types")
async def list_approver_types(
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission(
                "approval:flow:list",
                "approval:flow:manage",
                "approval:inbox:list",
            )
        ),
    ],
) -> dict:
    """Metadata jenis approver beserta kolom yang wajib diisi per jenis."""
    return success_response(
        data=[
            {"value": value, **APPROVER_TYPE_META[value]} for value in APPROVER_TYPES
        ],
        message="Approver types retrieved.",
    )


@router.get("/approver-candidates")
async def list_approver_candidates(
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission(
                "approval:flow:list",
                "approval:flow:manage",
                "approval:inbox:list",
            )
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Orang-orang yang bisa dipilih sebagai approver pada tenant aktif."""
    rows = await _service(db).list_approver_candidates(_tenant_id(tenant_ctx))
    return success_response(data=rows, message="Approver candidates retrieved.")


@router.get("/approver-roles")
async def list_approver_roles(
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission(
                "approval:flow:list",
                "approval:flow:manage",
            )
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Peran yang bisa dipilih sebagai kode peran approver pada tenant aktif."""
    rows = await _service(db).list_approver_roles(_tenant_id(tenant_ctx))
    return success_response(data=rows, message="Approver roles retrieved.")
