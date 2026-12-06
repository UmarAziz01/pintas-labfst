import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_db,
    require_permission,
    resolve_tenant,
)
from app.common.exceptions import BadRequestError, ConflictError
from app.common.responses import success_response
from app.modules.iam.models import Permission, Role, RolePermission, UserPermissionOverride
from app.modules.users.models import User

router = APIRouter()


class RoleCreateRequest(BaseModel):
    """Create a custom role in the active tenant (optionally cloning an existing role)."""

    code: str = Field(min_length=2, max_length=50, pattern=r"^[A-Za-z0-9_]+$")
    name: str = Field(min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=255)
    clone_from_role_id: uuid.UUID | None = None


class RolePermissionsUpdateRequest(BaseModel):
    """Replace the permission codes assigned to a role."""

    permission_codes: list[str] = Field(default_factory=list)


class UserOverrideCreateRequest(BaseModel):
    """Grant or explicitly deny a specific permission for a user."""

    user_id: uuid.UUID
    permission_code: str = Field(min_length=2, max_length=100)
    effect: Literal["allow", "deny"] = "allow"
    org_unit_id: uuid.UUID | None = None
    reason: str | None = Field(default=None, max_length=255)


@router.get("/permissions")
async def list_permissions(
    _: Annotated[CurrentUser, Depends(require_permission("role:read"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """List all global permissions grouped/ordered by module."""
    rows = (
        await db.execute(select(Permission).order_by(Permission.module, Permission.code))
    ).scalars().all()
    return success_response(
        data=[
            {
                "id": str(p.id),
                "code": p.code,
                "module": p.module,
                "name": p.name,
                "description": p.description,
                "level": p.level,
            }
            for p in rows
        ],
        message="Permissions retrieved.",
    )


@router.get("/roles")
async def list_roles(
    _: Annotated[CurrentUser, Depends(require_permission("role:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """List roles and their assigned permission codes for the active tenant."""
    if tenant_ctx.tenant_id is None:
        raise BadRequestError("Tenant context is required.")
    roles = (
        await db.execute(
            select(Role)
            .where(Role.tenant_id == tenant_ctx.tenant_id, Role.deleted_at.is_(None))
            .order_by(Role.is_system.desc(), Role.code)
        )
    ).scalars().all()

    rp_rows = (
        await db.execute(
            select(RolePermission.role_id, Permission.code)
            .join(Permission, Permission.id == RolePermission.permission_id)
            .where(RolePermission.role_id.in_([r.id for r in roles]))
        )
    ).all() if roles else []

    perms_by_role: dict[uuid.UUID, list[str]] = {}
    for rid, pcode in rp_rows:
        perms_by_role.setdefault(rid, []).append(pcode)

    return success_response(
        data=[
            {
                "id": str(r.id),
                "code": r.code,
                "name": r.name,
                "description": r.description,
                "is_system": r.is_system,
                "is_locked": r.is_locked,
                "allowed_scope_types": list(r.allowed_scope_types)
                if r.allowed_scope_types
                else None,
                "permission_codes": sorted(perms_by_role.get(r.id, [])),
            }
            for r in roles
        ],
        message="Roles retrieved.",
    )


@router.post("/roles", status_code=status.HTTP_201_CREATED)
async def create_role(
    payload: RoleCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("role:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create a custom role in the active tenant."""
    if tenant_ctx.tenant_id is None:
        raise BadRequestError("Tenant context is required.")
    code_upper = payload.code.strip().upper()
    existing = (
        await db.execute(
            select(Role.id).where(
                Role.tenant_id == tenant_ctx.tenant_id,
                Role.code == code_upper,
                Role.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"Role '{code_upper}' already exists in this tenant.")

    role = Role(
        tenant_id=tenant_ctx.tenant_id,
        code=code_upper,
        name=payload.name.strip(),
        description=payload.description,
        is_system=False,
        is_locked=False,
        is_active=True,
    )
    db.add(role)
    await db.flush()

    cloned_codes: list[str] = []
    if payload.clone_from_role_id is not None:
        src_perms = (
            await db.execute(
                select(RolePermission.permission_id, Permission.code)
                .join(Permission, Permission.id == RolePermission.permission_id)
                .where(RolePermission.role_id == payload.clone_from_role_id)
            )
        ).all()
        for pid, pcode in src_perms:
            db.add(
                RolePermission(
                    tenant_id=tenant_ctx.tenant_id,
                    role_id=role.id,
                    permission_id=pid,
                    effect="allow",
                )
            )
            cloned_codes.append(pcode)

    await db.commit()
    return success_response(
        data={
            "id": str(role.id),
            "code": role.code,
            "name": role.name,
            "description": role.description,
            "is_system": role.is_system,
            "is_locked": role.is_locked,
            "permission_codes": sorted(cloned_codes),
        },
        message="Custom role created.",
    )


@router.put("/roles/{role_id}/permissions")
async def update_role_permissions(
    role_id: uuid.UUID,
    payload: RolePermissionsUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("role:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Update the permission matrix for a role."""
    if tenant_ctx.tenant_id is None:
        raise BadRequestError("Tenant context is required.")
    role = (
        await db.execute(
            select(Role).where(
                Role.id == role_id,
                Role.tenant_id == tenant_ctx.tenant_id,
                Role.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if role is None:
        raise BadRequestError("Role not found.")
    if role.is_locked:
        raise BadRequestError("Locked system role cannot be modified.")

    perms = (
        await db.execute(
            select(Permission).where(Permission.code.in_(payload.permission_codes))
        )
    ).scalars().all() if payload.permission_codes else []

    await db.execute(delete(RolePermission).where(RolePermission.role_id == role.id))
    for p in perms:
        db.add(
            RolePermission(
                tenant_id=tenant_ctx.tenant_id,
                role_id=role.id,
                permission_id=p.id,
                effect="allow",
            )
        )

    await db.commit()
    return success_response(
        data={"id": str(role.id), "permission_codes": sorted([p.code for p in perms])},
        message="Role permissions updated.",
    )


@router.delete("/roles/{role_id}")
async def delete_role(
    role_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("role:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Soft-delete a custom role."""
    if tenant_ctx.tenant_id is None:
        raise BadRequestError("Tenant context is required.")
    role = (
        await db.execute(
            select(Role).where(
                Role.id == role_id,
                Role.tenant_id == tenant_ctx.tenant_id,
                Role.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if role is None:
        raise BadRequestError("Role not found.")
    if role.is_system or role.is_locked:
        raise BadRequestError("System role cannot be deleted.")
    role.deleted_at = datetime.now(UTC)
    role.is_active = False
    await db.commit()
    return success_response(data={"id": str(role.id), "deleted": True}, message="Role deleted.")


@router.get("/overrides")
async def list_overrides(
    _: Annotated[CurrentUser, Depends(require_permission("role:read"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """List user permission overrides in the active tenant."""
    if tenant_ctx.tenant_id is None:
        raise BadRequestError("Tenant context is required.")
    rows = (
        await db.execute(
            select(UserPermissionOverride, User.full_name, User.email, Permission.code)
            .join(User, User.id == UserPermissionOverride.user_id)
            .join(Permission, Permission.id == UserPermissionOverride.permission_id)
            .where(UserPermissionOverride.tenant_id == tenant_ctx.tenant_id)
            .order_by(UserPermissionOverride.created_at.desc())
        )
    ).all()
    return success_response(
        data=[
            {
                "id": str(ov.id),
                "user_id": str(ov.user_id),
                "user_name": full_name,
                "user_email": email,
                "permission_code": pcode,
                "effect": ov.effect,
                "reason": ov.reason,
            }
            for ov, full_name, email, pcode in rows
        ],
        message="User permission overrides retrieved.",
    )


@router.post("/overrides", status_code=status.HTTP_201_CREATED)
async def create_override(
    payload: UserOverrideCreateRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("role:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create a user-level permission allow/deny override."""
    if tenant_ctx.tenant_id is None:
        raise BadRequestError("Tenant context is required.")
    perm = (
        await db.execute(select(Permission).where(Permission.code == payload.permission_code))
    ).scalar_one_or_none()
    if perm is None:
        raise BadRequestError(f"Permission '{payload.permission_code}' not found.")

    ov = UserPermissionOverride(
        tenant_id=tenant_ctx.tenant_id,
        user_id=payload.user_id,
        permission_id=perm.id,
        org_unit_id=payload.org_unit_id,
        effect=payload.effect,
        reason=payload.reason,
        created_by=uuid.UUID(current_user.user_id),
    )
    db.add(ov)
    await db.commit()
    return success_response(data={"id": str(ov.id)}, message="Permission override saved.")


@router.delete("/overrides/{override_id}")
async def delete_override(
    override_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("role:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Remove a user permission override."""
    if tenant_ctx.tenant_id is None:
        raise BadRequestError("Tenant context is required.")
    await db.execute(
        delete(UserPermissionOverride).where(
            UserPermissionOverride.id == override_id,
            UserPermissionOverride.tenant_id == tenant_ctx.tenant_id,
        )
    )
    await db.commit()
    return success_response(
        data={"id": str(override_id), "deleted": True},
        message="Override removed.",
    )
