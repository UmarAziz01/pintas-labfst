from datetime import UTC, datetime, timedelta

import pytest
from app.common.exceptions import UnauthorizedError
from app.core.middleware import extract_tenant_slug_from_host
from app.core.policy_engine import PermissionGrant, PolicyContext, PolicyEngine
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    decrypt_secret,
    encrypt_secret,
    generate_totp_secret,
    hash_password,
    verify_password,
)


def test_password_hashing_argon2() -> None:
    hashed = hash_password("SinfLab#2026")
    assert hashed != "SinfLab#2026"
    assert verify_password("SinfLab#2026", hashed) is True
    assert verify_password("wrong", hashed) is False


def test_jwt_access_and_refresh_tokens() -> None:
    access = create_access_token("user-123", extra_claims={"tenant_id": "t-1"})
    payload = decode_token(access, expected_type="access")
    assert payload["sub"] == "user-123"
    assert payload["tenant_id"] == "t-1"

    refresh = create_refresh_token("user-123")
    with pytest.raises(UnauthorizedError):
        decode_token(refresh, expected_type="access")


def test_fernet_encryption_roundtrip() -> None:
    secret = "keycloak-client-secret-xyz"
    encrypted = encrypt_secret(secret)
    assert encrypted != secret
    assert decrypt_secret(encrypted) == secret


def test_totp_secret_generation() -> None:
    secret = generate_totp_secret()
    assert len(secret) >= 16


def test_extract_tenant_slug_from_host() -> None:
    assert extract_tenant_slug_from_host("fst.sinflab.my.id", "sinflab.my.id") == "fst"
    assert extract_tenant_slug_from_host("fst.sinflab.my.id:3008", "sinflab.my.id") == "fst"
    assert extract_tenant_slug_from_host("api.sinflab.my.id", "sinflab.my.id") is None
    assert extract_tenant_slug_from_host("sinflab.my.id", "sinflab.my.id") is None
    assert extract_tenant_slug_from_host("localhost:8001", "sinflab.my.id") is None


def test_policy_engine_scoped_rbac_and_overrides() -> None:
    grants = [
        PermissionGrant(
            permission_code="letter:*",
            effect="allow",
            scope_path="/fakultas/prodi-si/",
        ),
        PermissionGrant(
            permission_code="letter:approve",
            effect="deny",
            scope_path="/fakultas/prodi-si/",
            is_override=True,
        ),
        PermissionGrant(
            permission_code="booking:read",
            effect="allow",
            scope_path="/fakultas/",
            expires_at=datetime.now(UTC) - timedelta(minutes=5),
        ),
    ]
    ctx_si = PolicyContext(
        user_id="u-1",
        tenant_id="t-1",
        target_org_path="/fakultas/prodi-si/lab-rpl/",
    )
    ctx_ti = PolicyContext(
        user_id="u-1",
        tenant_id="t-1",
        target_org_path="/fakultas/prodi-ti/",
    )

    # Wildcard allow in prodi-si
    assert PolicyEngine.evaluate("letter:create", grants, ctx_si) is True
    # Override deny takes precedence over wildcard allow
    assert PolicyEngine.evaluate("letter:approve", grants, ctx_si) is False
    # Out of scope for prodi-ti
    assert PolicyEngine.evaluate("letter:create", grants, ctx_ti) is False
    # Expired grant is ignored
    assert PolicyEngine.evaluate("booking:read", grants, ctx_si) is False

    # Platform admin bypasses checks
    admin_ctx = PolicyContext(user_id="admin", tenant_id="t-1", is_platform_admin=True)
    assert PolicyEngine.evaluate("letter:approve", grants, admin_ctx) is True
