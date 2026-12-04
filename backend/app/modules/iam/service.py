import uuid
from datetime import UTC, datetime

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.policy_engine import PermissionGrant
from app.modules.iam.models import (
    Permission,
    Role,
    RolePermission,
    UserPermissionOverride,
    UserRole,
)
from app.modules.org_units.models import OrgUnit


async def load_user_grants_and_roles(
    db: AsyncSession,
    user_id: uuid.UUID,
    tenant_id: uuid.UUID,
) -> tuple[list[str], list[PermissionGrant], list[str]]:
    """Load active scoped RBAC grants, role codes, and allowed permission codes."""
    now = datetime.now(UTC)

    ur_stmt = (
        select(
            Role.code.label("role_code"),
            Permission.code.label("perm_code"),
            RolePermission.effect,
            RolePermission.conditions,
            UserRole.include_descendants,
            UserRole.valid_until,
            OrgUnit.path.label("org_path"),
        )
        .join(Role, Role.id == UserRole.role_id)
        .join(RolePermission, RolePermission.role_id == Role.id)
        .join(Permission, Permission.id == RolePermission.permission_id)
        .outerjoin(OrgUnit, OrgUnit.id == UserRole.org_unit_id)
        .where(
            UserRole.tenant_id == tenant_id,
            UserRole.user_id == user_id,
            UserRole.revoked_at.is_(None),
            UserRole.valid_from <= now,
            or_(UserRole.valid_until.is_(None), UserRole.valid_until > now),
            Role.deleted_at.is_(None),
            Role.is_active.is_(True),
            Permission.is_active.is_(True),
        )
    )
    rows = (await db.execute(ur_stmt)).all()

    role_codes_set: set[str] = set()
    grants: list[PermissionGrant] = []
    allowed_codes: set[str] = set()

    for row in rows:
        role_codes_set.add(row.role_code)
        scope_path = row.org_path if row.org_path else "/"
        grants.append(
            PermissionGrant(
                permission_code=row.perm_code,
                effect=row.effect,
                scope_path=scope_path,
                conditions=row.conditions,
                expires_at=row.valid_until,
                is_override=False,
            )
        )
        if row.effect == "allow":
            allowed_codes.add(row.perm_code)

    ov_stmt = (
        select(
            Permission.code.label("perm_code"),
            UserPermissionOverride.effect,
            UserPermissionOverride.valid_until,
            OrgUnit.path.label("org_path"),
        )
        .join(Permission, Permission.id == UserPermissionOverride.permission_id)
        .outerjoin(OrgUnit, OrgUnit.id == UserPermissionOverride.org_unit_id)
        .where(
            UserPermissionOverride.tenant_id == tenant_id,
            UserPermissionOverride.user_id == user_id,
            UserPermissionOverride.revoked_at.is_(None),
            or_(
                UserPermissionOverride.valid_until.is_(None),
                UserPermissionOverride.valid_until > now,
            ),
            Permission.is_active.is_(True),
        )
    )
    ov_rows = (await db.execute(ov_stmt)).all()
    for ov in ov_rows:
        grants.append(
            PermissionGrant(
                permission_code=ov.perm_code,
                effect=ov.effect,
                scope_path=ov.org_path if ov.org_path else "/",
                expires_at=ov.valid_until,
                is_override=True,
            )
        )
        if ov.effect == "allow":
            allowed_codes.add(ov.perm_code)
        elif ov.effect == "deny":
            allowed_codes.discard(ov.perm_code)

    return sorted(role_codes_set), grants, sorted(allowed_codes)
