from collections.abc import Generator

import pytest
from app.core.config import settings
from app.main import app
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient


@pytest.fixture(autouse=True)
def _override_fernet_key(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ensure a valid Fernet key is available during unit tests."""
    test_key = Fernet.generate_key().decode("utf-8")
    monkeypatch.setattr(settings, "ENCRYPTION_FERNET_KEY", test_key)


@pytest.fixture()
def client() -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient for API smoke tests."""
    with TestClient(app) as test_client:
        yield test_client
