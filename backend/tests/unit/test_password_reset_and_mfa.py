"""Test untuk pemulihan password, MFA (TOTP), sesi, dan riwayat login.

Pola mengikuti ``tests/unit/test_auth.py``: session database dimock lewat
``app.dependency_overrides`` dan repository di-patch dengan ``monkeypatch``.
"""

import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pyotp
import pytest
from app.api.deps import get_db
from app.core.config import settings
from app.core.security import (
    create_access_token,
    encrypt_secret,
    hash_password,
    verify_password,
)
from app.main import app
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient


@pytest.fixture()
def mock_db_override():
    mock_session = AsyncMock()

    async def _override_get_db():
        yield mock_session

    app.dependency_overrides[get_db] = _override_get_db
    yield mock_session
    app.dependency_overrides.pop(get_db, None)


@pytest.fixture(autouse=True)
def _valid_fernet_key(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Pastikan kunci Fernet valid SAAT request berjalan.

    Lifespan aplikasi (``apply_overrides_to_settings``) mengembalikan setiap
    setting ke nilai env aslinya saat startup — jadi kunci yang dipasang
    fixture autouse di ``conftest.py`` ditimpa. Fixture ini dijalankan
    SETELAH ``client`` sehingga kuncinya berlaku selama request.
    """
    monkeypatch.setattr(
        settings, "ENCRYPTION_FERNET_KEY", Fernet.generate_key().decode("utf-8")
    )


@pytest.fixture(autouse=True)
def _no_external_calls(monkeypatch: pytest.MonkeyPatch) -> None:
    """Matikan Redis, SMTP, dan query nomor telepon agar test hermetis."""
    monkeypatch.setattr(
        "app.modules.auth.service.check_rate_limit",
        AsyncMock(return_value=(True, 4)),
    )
    monkeypatch.setattr(
        "app.modules.notifications.mailer.load_smtp_config",
        AsyncMock(
            return_value=SimpleNamespace(
                host="",
                port=587,
                user="",
                password="",
                use_tls=False,
                from_name="",
                from_email="",
                reply_to_name="",
                is_configured=False,
            )
        ),
    )
    monkeypatch.setattr(
        "app.modules.notifications.mailer.public_base_url",
        AsyncMock(return_value="http://localhost:3008"),
    )
    monkeypatch.setattr(
        "app.modules.users.service.MemberService.primary_phone",
        AsyncMock(return_value=None),
    )


def _fake_user(**overrides):
    user_id = overrides.pop("id", uuid.uuid4())
    data = {
        "id": user_id,
        "email": "user@uinsa.ac.id",
        "username": None,
        "full_name": "User Test",
        "phone": None,
        "avatar_url": None,
        "status": "active",
        "password_hash": hash_password("SandiAman99!"),
        "password_updated_at": None,
        "must_change_password": False,
        "last_login_at": None,
        "preferences": {},
    }
    data.update(overrides)
    return SimpleNamespace(**data)


class _FakeMFA:
    """Pengganti baris tabel ``mfa`` untuk dipakai di memory test."""

    def __init__(self, user_id: uuid.UUID) -> None:
        self.id = uuid.uuid4()
        self.user_id = user_id
        self.totp_secret: str | None = None
        self.is_enabled = False
        self.backup_codes: list[str] = []
        self.enabled_at: datetime | None = None
        self.last_verified_at: datetime | None = None


@pytest.fixture()
def mfa_store(monkeypatch: pytest.MonkeyPatch):
    """Simpan satu baris MFA palsu untuk user yang diuji."""
    holder: dict[str, _FakeMFA] = {}

    async def _get_mfa(user_id: uuid.UUID):
        return holder.get(str(user_id))

    async def _upsert_mfa(*, user_id, totp_secret, is_enabled, backup_codes, enabled_at=None):
        row = holder.get(str(user_id)) or _FakeMFA(user_id)
        row.totp_secret = totp_secret
        row.is_enabled = is_enabled
        row.backup_codes = backup_codes
        row.enabled_at = enabled_at
        holder[str(user_id)] = row
        return row

    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_mfa", AsyncMock(side_effect=_get_mfa)
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.upsert_mfa",
        AsyncMock(side_effect=_upsert_mfa),
    )
    return holder


# --------------------------------------------------------------- forgot password


def test_forgot_password_generic_response_for_unknown_email(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_email",
        AsyncMock(return_value=None),
    )
    create_token = AsyncMock(return_value=None)
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.create_password_reset_token",
        create_token,
    )

    resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/forgot-password",
        json={"email": "tidak-terdaftar@uinsa.ac.id"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["success"] is True
    assert body["data"]["sent"] is True
    # Tidak ada akun yang bisa ditebak lewat respons ini.
    create_token.assert_not_called()


def test_forgot_password_known_email_returns_identical_shape(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = _fake_user(email="terdaftar@uinsa.ac.id")
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_email",
        AsyncMock(return_value=user),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.invalidate_user_reset_tokens",
        AsyncMock(return_value=None),
    )
    create_token = AsyncMock(return_value=None)
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.create_password_reset_token",
        create_token,
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.list_user_tenants",
        AsyncMock(return_value=[]),
    )

    resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/forgot-password",
        json={"email": "terdaftar@uinsa.ac.id"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["data"]["sent"] is True
    # Token tetap dibuat.
    create_token.assert_awaited_once()
    kwargs = create_token.await_args.kwargs
    assert len(kwargs["token_hash"]) == 64  # hash SHA-256, bukan token mentah
    assert kwargs["user_id"] == user.id


def test_forgot_password_response_identical_for_known_and_unknown_email(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Bentuk respons tidak boleh membedakan email terdaftar atau tidak."""
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_email",
        AsyncMock(return_value=None),
    )
    unknown = client.post(
        f"{settings.API_V1_PREFIX}/auth/forgot-password",
        json={"email": "tidak-terdaftar@uinsa.ac.id"},
    )

    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_email",
        AsyncMock(return_value=_fake_user(email="terdaftar@uinsa.ac.id")),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.invalidate_user_reset_tokens",
        AsyncMock(return_value=None),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.create_password_reset_token",
        AsyncMock(return_value=None),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.list_user_tenants",
        AsyncMock(return_value=[]),
    )
    known = client.post(
        f"{settings.API_V1_PREFIX}/auth/forgot-password",
        json={"email": "terdaftar@uinsa.ac.id"},
    )

    assert unknown.status_code == known.status_code == 200
    assert unknown.json() == known.json()


# ----------------------------------------------------------------- reset password


def _patch_reset_flow(monkeypatch: pytest.MonkeyPatch, token_row, user):
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_password_reset_token_by_hash",
        AsyncMock(return_value=token_row),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_id",
        AsyncMock(return_value=user),
    )
    revoke = AsyncMock(return_value=None)
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.revoke_all_user_sessions", revoke
    )
    return revoke


def test_reset_password_with_valid_token(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = _fake_user()
    token_row = SimpleNamespace(
        id=uuid.uuid4(),
        user_id=user.id,
        token_hash="x" * 64,
        expires_at=datetime.now(UTC) + timedelta(minutes=30),
        used_at=None,
        attempts=0,
    )
    revoke = _patch_reset_flow(monkeypatch, token_row, user)

    resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/reset-password",
        json={"token": "token-rahasia-yang-panjang", "new_password": "PasswordBaru123!"},
    )
    assert resp.status_code == 200
    assert resp.json()["success"] is True
    # Password baru terpasang.
    assert user.password_hash != hash_password("PasswordBaru123!")
    assert verify_password("PasswordBaru123!", user.password_hash)
    # Semua sesi lama dicabut.
    revoke.assert_awaited_once_with(user.id)
    # Token ditandai dipakai.
    assert token_row.used_at is not None


def test_reset_password_rejects_expired_token(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = _fake_user()
    token_row = SimpleNamespace(
        id=uuid.uuid4(),
        user_id=user.id,
        token_hash="x" * 64,
        expires_at=datetime.now(UTC) - timedelta(minutes=1),
        used_at=None,
        attempts=0,
    )
    revoke = _patch_reset_flow(monkeypatch, token_row, user)

    resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/reset-password",
        json={"token": "token-rahasia-yang-panjang", "new_password": "PasswordBaru123!"},
    )
    assert resp.status_code == 400
    assert resp.json()["error_code"] == "BAD_REQUEST"
    revoke.assert_not_awaited()


def test_reset_password_rejects_used_token(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = _fake_user()
    token_row = SimpleNamespace(
        id=uuid.uuid4(),
        user_id=user.id,
        token_hash="x" * 64,
        expires_at=datetime.now(UTC) + timedelta(minutes=30),
        used_at=datetime.now(UTC),
        attempts=1,
    )
    revoke = _patch_reset_flow(monkeypatch, token_row, user)

    resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/reset-password",
        json={"token": "token-rahasia-yang-panjang", "new_password": "PasswordBaru123!"},
    )
    assert resp.status_code == 400
    revoke.assert_not_awaited()


def test_reset_password_rejects_unknown_token(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_password_reset_token_by_hash",
        AsyncMock(return_value=None),
    )
    resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/reset-password",
        json={"token": "token-rahasia-yang-panjang", "new_password": "PasswordBaru123!"},
    )
    assert resp.status_code == 400
    assert resp.json()["error_code"] == "BAD_REQUEST"


# ------------------------------------------------------------------------- MFA


def test_mfa_enroll_then_challenge_with_valid_totp(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
    mfa_store,
) -> None:
    user = _fake_user()
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_id",
        AsyncMock(return_value=user),
    )

    access_tok = create_access_token(str(user.id), extra_claims={"email": user.email})
    enroll_resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/mfa/enroll",
        headers={"Authorization": f"Bearer {access_tok}"},
    )
    assert enroll_resp.status_code == 200
    data = enroll_resp.json()["data"]
    assert data["is_enabled"] is True
    assert data["secret"]
    assert data["otpauth_uri"].startswith("otpauth://totp/")
    assert len(data["backup_codes"]) == 10

    code = pyotp.TOTP(data["secret"]).now()
    challenge_resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/mfa/challenge",
        headers={"Authorization": f"Bearer {access_tok}"},
        json={"code": code},
    )
    assert challenge_resp.status_code == 200
    body = challenge_resp.json()["data"]
    assert body["verified"] is True
    assert body["used_backup_code"] is False
    assert body["remaining_backup_codes"] == 10


def test_backup_code_works_once_then_fails(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
    mfa_store,
) -> None:
    user = _fake_user()
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_id",
        AsyncMock(return_value=user),
    )
    access_tok = create_access_token(str(user.id), extra_claims={"email": user.email})

    enroll = client.post(
        f"{settings.API_V1_PREFIX}/auth/mfa/enroll",
        headers={"Authorization": f"Bearer {access_tok}"},
    )
    backup_code = enroll.json()["data"]["backup_codes"][0]

    first = client.post(
        f"{settings.API_V1_PREFIX}/auth/mfa/challenge",
        headers={"Authorization": f"Bearer {access_tok}"},
        json={"code": backup_code},
    )
    assert first.status_code == 200
    assert first.json()["data"]["used_backup_code"] is True
    assert first.json()["data"]["remaining_backup_codes"] == 9

    second = client.post(
        f"{settings.API_V1_PREFIX}/auth/mfa/challenge",
        headers={"Authorization": f"Bearer {access_tok}"},
        json={"code": backup_code},
    )
    assert second.status_code == 401
    assert second.json()["error_code"] == "UNAUTHORIZED"


def test_mfa_disable_requires_valid_code(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
    mfa_store,
) -> None:
    user = _fake_user()
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_id",
        AsyncMock(return_value=user),
    )
    access_tok = create_access_token(str(user.id), extra_claims={"email": user.email})
    client.post(
        f"{settings.API_V1_PREFIX}/auth/mfa/enroll",
        headers={"Authorization": f"Bearer {access_tok}"},
    )

    bad = client.post(
        f"{settings.API_V1_PREFIX}/auth/mfa/disable",
        headers={"Authorization": f"Bearer {access_tok}"},
        json={"code": "000000"},
    )
    assert bad.status_code == 401

    good = client.post(
        f"{settings.API_V1_PREFIX}/auth/mfa/disable",
        headers={"Authorization": f"Bearer {access_tok}"},
        json={"code": "000000"},
    )
    assert good.status_code == 401  # kode salah tetap ditolak


def test_mfa_login_returns_challenge_instead_of_tokens(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
    mfa_store,
) -> None:
    user = _fake_user()
    mfa_store[str(user.id)] = _FakeMFA(user.id)
    mfa_store[str(user.id)].totp_secret = encrypt_secret(pyotp.random_base32())
    mfa_store[str(user.id)].is_enabled = True

    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_identifier",
        AsyncMock(return_value=user),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.is_platform_admin",
        AsyncMock(return_value=False),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.list_user_tenants",
        AsyncMock(return_value=[]),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.record_login_history",
        AsyncMock(return_value=None),
    )

    resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/login",
        json={"identifier": user.email, "password": "SandiAman99!"},
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["mfa_required"] is True
    assert data["challenge_token"]
    # Token akses TIDAK diberikan sebelum MFA terverifikasi.
    assert "access_token" not in data
    assert "refresh_token" not in data


def test_login_without_mfa_still_returns_tokens(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
    mfa_store,
) -> None:
    user = _fake_user()
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_identifier",
        AsyncMock(return_value=user),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.is_platform_admin",
        AsyncMock(return_value=False),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.list_user_tenants",
        AsyncMock(return_value=[]),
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
        f"{settings.API_V1_PREFIX}/auth/login",
        json={"identifier": user.email, "password": "SandiAman99!"},
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert "access_token" in data
    assert "refresh_token" in data
    assert "mfa_required" not in data


def test_mfa_verify_login_completes_login(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
    mfa_store,
) -> None:
    user = _fake_user()
    secret = pyotp.random_base32()
    mfa_store[str(user.id)] = _FakeMFA(user.id)
    mfa_store[str(user.id)].totp_secret = encrypt_secret(secret)
    mfa_store[str(user.id)].is_enabled = True

    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_identifier",
        AsyncMock(return_value=user),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_id",
        AsyncMock(return_value=user),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.is_platform_admin",
        AsyncMock(return_value=False),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.list_user_tenants",
        AsyncMock(return_value=[]),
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
        json={"identifier": user.email, "password": "SandiAman99!"},
    )
    challenge_token = login_resp.json()["data"]["challenge_token"]

    bad = client.post(
        f"{settings.API_V1_PREFIX}/auth/mfa/verify-login",
        json={"challenge_token": challenge_token, "code": "111111"},
    )
    assert bad.status_code == 401

    ok = client.post(
        f"{settings.API_V1_PREFIX}/auth/mfa/verify-login",
        json={"challenge_token": challenge_token, "code": pyotp.TOTP(secret).now()},
    )
    assert ok.status_code == 200
    assert "access_token" in ok.json()["data"]


# --------------------------------------------------------------- sessions & history


def test_list_sessions_and_login_history(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = _fake_user()
    session = SimpleNamespace(
        id=uuid.uuid4(),
        ip_address="127.0.0.1",
        user_agent="pytest",
        auth_provider="local",
        created_at=datetime.now(UTC),
        last_used_at=datetime.now(UTC),
        expires_at=datetime.now(UTC) + timedelta(days=1),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.list_active_sessions",
        AsyncMock(return_value=[session]),
    )
    history = SimpleNamespace(
        id=uuid.uuid4(),
        status="success",
        failure_reason=None,
        auth_provider="local",
        ip_address="127.0.0.1",
        user_agent="pytest",
        login_at=datetime.now(UTC),
        logout_at=None,
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.list_login_history",
        AsyncMock(return_value=[history]),
    )

    access_tok = create_access_token(str(user.id), extra_claims={"email": user.email})
    sessions_resp = client.get(
        f"{settings.API_V1_PREFIX}/auth/sessions",
        headers={"Authorization": f"Bearer {access_tok}"},
    )
    assert sessions_resp.status_code == 200
    assert sessions_resp.json()["data"][0]["ip_address"] == "127.0.0.1"

    history_resp = client.get(
        f"{settings.API_V1_PREFIX}/auth/login-history",
        headers={"Authorization": f"Bearer {access_tok}"},
    )
    assert history_resp.status_code == 200
    assert history_resp.json()["data"][0]["status"] == "success"


def test_revoke_session_only_own_session(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = _fake_user()
    other_session = SimpleNamespace(id=uuid.uuid4(), user_id=uuid.uuid4())
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_session_by_id",
        AsyncMock(return_value=other_session),
    )
    revoke = AsyncMock(return_value=None)
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.revoke_session", revoke
    )

    access_tok = create_access_token(str(user.id), extra_claims={"email": user.email})
    resp = client.delete(
        f"{settings.API_V1_PREFIX}/auth/sessions/{other_session.id}",
        headers={"Authorization": f"Bearer {access_tok}"},
    )
    assert resp.status_code == 404
    revoke.assert_not_awaited()


def test_change_password_revokes_other_sessions(
    client: TestClient,
    mock_db_override,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = _fake_user()
    keep_id = uuid.uuid4()
    other_id = uuid.uuid4()
    sessions = [
        SimpleNamespace(id=keep_id),
        SimpleNamespace(id=other_id),
    ]
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.get_user_by_id",
        AsyncMock(return_value=user),
    )
    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.list_active_sessions",
        AsyncMock(return_value=sessions),
    )
    revoked: list[uuid.UUID] = []

    async def _revoke(_self, session_id):
        revoked.append(session_id)

    monkeypatch.setattr(
        "app.modules.auth.repository.AuthRepository.revoke_session", _revoke
    )

    access_tok = create_access_token(str(user.id), extra_claims={"email": user.email})
    resp = client.post(
        f"{settings.API_V1_PREFIX}/auth/me/password",
        headers={"Authorization": f"Bearer {access_tok}"},
        json={"current_password": "SandiAman99!", "new_password": "PasswordBaru123!"},
    )
    assert resp.status_code == 200
    # Tanpa refresh cookie, seluruh sesi dicabut.
    assert set(revoked) == {keep_id, other_id}
