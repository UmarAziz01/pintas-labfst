from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any


@dataclass(slots=True)
class PermissionGrant:
    """Represents a role permission or user override entry evaluated by PolicyEngine."""

    permission_code: str
    effect: str = "allow"  # "allow" | "deny"
    scope_path: str | None = None  # Materialized path e.g. "/root_uuid/prodi_uuid/"
    conditions: dict[str, Any] | None = None  # Optional ABAC conditions
    expires_at: datetime | None = None
    is_override: bool = False


@dataclass(slots=True)
class PolicyContext:
    """Runtime context for evaluating authorization requests."""

    user_id: str
    tenant_id: str
    is_platform_admin: bool = False
    target_org_path: str | None = None
    resource_attributes: dict[str, Any] = field(default_factory=dict)
    now: datetime = field(default_factory=lambda: datetime.now(UTC))


def _matches_permission(granted: str, required: str) -> bool:
    """Support exact match, global wildcard `*`, or module wildcard `module:*`."""
    if granted == "*" or granted == required:
        return True
    if granted.endswith(":*"):
        prefix = granted[:-1]
        return required.startswith(prefix)
    return False


def _matches_scope(grant_path: str | None, target_path: str | None) -> bool:
    """Check if grant_path covers target_path via materialized path prefix."""
    if grant_path is None or grant_path == "/":
        return True
    if target_path is None:
        return False
    normalized_grant = grant_path if grant_path.endswith("/") else f"{grant_path}/"
    normalized_target = target_path if target_path.endswith("/") else f"{target_path}/"
    return normalized_target.startswith(normalized_grant)


def scope_matches(grant_path: str | None, target_path: str | None) -> bool:
    """Public helper — apakah scope sebuah grant mencakup path target.

    Dipakai di luar PolicyEngine, mis. untuk menyaring unit organisasi yang
    boleh diakses user (daftar departemen pada `GET /auth/workspaces`).
    """
    return _matches_scope(grant_path, target_path)


def _matches_conditions(
    conditions: dict[str, Any] | None,
    resource_attributes: dict[str, Any],
) -> bool:
    """Evaluate simple ABAC attribute equality/membership conditions."""
    if not conditions:
        return True
    for key, expected in conditions.items():
        actual = resource_attributes.get(key)
        if isinstance(expected, list):
            if actual not in expected:
                return False
        elif actual != expected:
            return False
    return True


class PolicyEngine:
    """Scoped RBAC + Materialized Path + User Override + ABAC evaluator."""

    @staticmethod
    def evaluate(
        required_permission: str,
        grants: list[PermissionGrant],
        context: PolicyContext,
    ) -> bool:
        """Return True if the user is authorized to perform `required_permission`."""
        if context.is_platform_admin:
            return True

        applicable: list[PermissionGrant] = []
        for grant in grants:
            if grant.expires_at is not None and grant.expires_at <= context.now:
                continue
            if not _matches_permission(grant.permission_code, required_permission):
                continue
            if not _matches_scope(grant.scope_path, context.target_org_path):
                continue
            if not _matches_conditions(grant.conditions, context.resource_attributes):
                continue
            applicable.append(grant)

        if not applicable:
            return False

        # Explicit user override deny takes highest precedence, then override allow,
        # then role deny, then role allow.
        override_denies = [g for g in applicable if g.is_override and g.effect == "deny"]
        if override_denies:
            return False

        override_allows = [g for g in applicable if g.is_override and g.effect == "allow"]
        if override_allows:
            return True

        role_denies = [g for g in applicable if not g.is_override and g.effect == "deny"]
        if role_denies:
            return False

        return any(g.effect == "allow" for g in applicable)
