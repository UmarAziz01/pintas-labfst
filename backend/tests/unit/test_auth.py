import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from app.api.deps import get_db
from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.main import app
from app.modules.auth.service import AuthService, _hash_refresh_token
from fastapi.testclient import TestClient


@pytest.fixture()
def mock_db_override():
    mock_session = AsyncMock()

    async def _override_get_db():
        yield mock_session

    app.dependency_overrides[get_db] = _override_get_db
    yield mock_session
    app.dependency_overrides.pop(get_db, None)


def test_register_success(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user_id = uuid.uuid4()
    tenant_id = uuid.uuid4()
    fake_tenant = SimpleNamespace(id=tenant_id, code="UINSA", slug="uinsa", name="UINSA Lab")
    fake_user = SimpleNamespace(
        id=user_id,
        email="mhs@uinsa.ac.id",
        full_name="Budi Santoso",
        phone="08123456789",
        avatar_url=None,
        status="active",
        password_hash=hash_password("Rahasia123!"),
        last_login_at=None,
    )
    fake_member = SimpleNamespace(member_type="external", status="active")

    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_email",
        AsyncMock(return_value=None),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_tenant_by_slug",
        AsyncMock(return_value=fake_tenant),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.create_user",
        AsyncMock(return_value=fake_user),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.create_tenant_member",
        AsyncMock(return_value=fake_member),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.record_login_history",
        AsyncMock(return_value=None),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.create_session",
        AsyncMock(return_value=None),
    )

    resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/register",
        json={
            "email": "mhs@uinsa.ac.id",
            "password": "Rahasia123!",
            "full_name": "Budi Santoso",
            "phone": "08123456789",
            "tenant_slug": "uinsa",
        },
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["success"] is True
    assert body["data"]["token_type"] == "bearer"
    assert body["data"]["user"]["email"] == "mhs@uinsa.ac.id"
    assert body["data"]["tenant"]["slug"] == "uinsa"


def test_register_duplicate_email_returns_409(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_email",
        AsyncMock(return_value=SimpleNamespace(id=uuid.uuid4())),
    )

    resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/register",
        json={
            "email": "dup@uinsa.ac.id",
            "password": "Rahasia123!",
            "full_name": "Dup User",
        },
    )
    assert resp.status_code == 409
    assert resp.json()["error_code"] == "CONFLICT"


def test_login_success_and_invalid_password(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user_id = uuid.uuid4()
    fake_user = SimpleNamespace(
        id=user_id,
        email="dosen@uinsa.ac.id",
        full_name="Dr. Siti",
        phone=None,
        avatar_url=None,
        status="active",
        password_hash=hash_password("SandiAman99!"),
        last_login_at=None,
    )

    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_identifier",
        AsyncMock(return_value=fake_user),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.is_platform_admin",
        AsyncMock(return_value=False),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.record_login_history",
        AsyncMock(return_value=None),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.create_session",
        AsyncMock(return_value=None),
    )

    ok_resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/login",
        json={"identifier": "dosen@uinsa.ac.id", "password": "SandiAman99!"},
    )
    assert ok_resp.status_code == 200
    assert "access_token" in ok_resp.json()["data"]
    assert "refresh_token" in ok_resp.json()["data"]

    username_resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/login",
        json={"username": "dosen_siti", "password": "SandiAman99!"},
    )
    assert username_resp.status_code == 200
    assert "access_token" in username_resp.json()["data"]

    bad_resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/login",
        json={"email": "dosen@uinsa.ac.id", "password": "wrong-password"},
    )
    assert bad_resp.status_code == 401
    assert bad_resp.json()["error_code"] == "UNAUTHORIZED"


def test_refresh_and_logout(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user_id = uuid.uuid4()
    fake_user = SimpleNamespace(
        id=user_id,
        email="user@uinsa.ac.id",
        full_name="User Test",
        phone=None,
        avatar_url=None,
        status="active",
        password_hash=hash_password("SandiAman99!"),
        last_login_at=None,
    )

    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_identifier",
        AsyncMock(return_value=fake_user),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.is_platform_admin",
        AsyncMock(return_value=False),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.record_login_history",
        AsyncMock(return_value=None),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.create_session",
        AsyncMock(return_value=None),
    )

    login_resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/login",
        json={"email": "user@uinsa.ac.id", "password": "SandiAman99!"},
    )
    refresh_tok = login_resp.json()["data"]["refresh_token"]

    fake_session = SimpleNamespace(
        id=uuid.uuid4(),
        user_id=user_id,
        tenant_id=None,
        auth_provider="local",
        refresh_token_hash=_hash_refresh_token(refresh_tok),
        idp_session_id=None,
        expires_at=datetime.now(UTC) + timedelta(days=1),
        revoked_at=None,
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_active_session_by_hash",
        AsyncMock(return_value=fake_session),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_id",
        AsyncMock(return_value=fake_user),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.revoke_session",
        AsyncMock(return_value=None),
    )

    ref_resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/refresh",
        json={"refresh_token": refresh_tok},
    )
    assert ref_resp.status_code == 200
    assert "access_token" in ref_resp.json()["data"]

    access_tok = create_access_token(str(user_id), extra_claims={"email": fake_user.email})
    logout_resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/logout",
        headers={"Authorization": f"Bearer {access_tok}"},
        json={"refresh_token": refresh_tok},
    )
    assert logout_resp.status_code == 200
    assert logout_resp.json()["success"] is True
    assert AuthService is not None


def test_update_user_preferences(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user_id = uuid.uuid4()
    fake_user = SimpleNamespace(
        id=user_id,
        email="pref@uinsa.ac.id",
        full_name="Pref User",
        phone=None,
        avatar_url=None,
        status="active",
        preferences={},
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_id",
        AsyncMock(return_value=fake_user),
    )

    access_tok = create_access_token(str(user_id), extra_claims={"email": fake_user.email})
    resp = client.patch(
        f"{settings.API_V1_PREFIX}/auth/preferences",
        headers={"Authorization": f"Bearer {access_tok}"},
        json={
            "language": "en",
            "theme": "dark",
            "theme_preset": "emerald",
            "theme_color": "#16a34a",
            "sidebar_collapsed": True,
        },
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["language"] == "en"
    assert data["theme"] == "dark"
    assert data["theme_preset"] == "emerald"
    assert data["theme_color"] == "#16a34a"
    assert data["sidebar_collapsed"] is True
