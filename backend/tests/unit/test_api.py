import pytest
from app.core.config import settings
from app.core.security import create_access_token
from fastapi.testclient import TestClient


def test_health_endpoint_all_healthy(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def _ok() -> dict:
        return {"status": "healthy", "latency_ms": 1.2}

    monkeypatch.setattr("app.core.health._check_db", _ok)
    monkeypatch.setattr("app.core.health._check_redis", _ok)
    monkeypatch.setattr("app.core.health._check_minio", _ok)
    monkeypatch.setattr("app.core.health._check_smtp", _ok)
    monkeypatch.setattr("app.core.health._check_sso", _ok)

    resp = client.get(f"{settings.API_V1_PREFIX}/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["success"] is True
    assert body["data"]["status"] == "healthy"
    assert set(body["data"]["services"].keys()) == {
        "backend",
        "db",
        "redis",
        "minio",
        "smtp",
        "sso",
    }
    assert "X-Request-ID" in resp.headers


def test_health_endpoint_degraded_strict_returns_503(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def _ok() -> dict:
        return {"status": "healthy", "latency_ms": 1.0}

    async def _fail() -> dict:
        return {"status": "unhealthy", "latency_ms": 2.0, "error": "connection refused"}

    monkeypatch.setattr("app.core.health._check_db", _ok)
    monkeypatch.setattr("app.core.health._check_redis", _fail)
    monkeypatch.setattr("app.core.health._check_minio", _ok)
    monkeypatch.setattr("app.core.health._check_smtp", _ok)
    monkeypatch.setattr("app.core.health._check_sso", _ok)

    resp = client.get(f"{settings.API_V1_PREFIX}/health?strict=true")
    assert resp.status_code == 503
    body = resp.json()
    assert body["data"]["status"] == "degraded"
    assert body["data"]["services"]["redis"]["status"] == "unhealthy"


def test_public_calendar_endpoint(client: TestClient) -> None:
    resp = client.get(f"{settings.API_V1_PREFIX}/public/calendar")
    assert resp.status_code == 200
    assert resp.json()["success"] is True


def test_session_info_requires_auth(client: TestClient) -> None:
    resp = client.get(f"{settings.API_V1_PREFIX}/auth/session-info")
    assert resp.status_code == 401
    assert resp.json()["error_code"] == "UNAUTHORIZED"


def test_session_info_with_valid_jwt(client: TestClient) -> None:
    token = create_access_token(
        "user-abc",
        extra_claims={"tenant_id": "tenant-1", "email": "dosen@sinflab.my.id"},
    )
    resp = client.get(
        f"{settings.API_V1_PREFIX}/auth/session-info",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["user_id"] == "user-abc"
    assert data["tenant_id"] == "tenant-1"
    assert data["email"] == "dosen@sinflab.my.id"
