"""Runtime resolver untuk override setting aplikasi.

Override disimpan di database (lihat `app.modules.app_config`), lalu dibaca
oleh modul ini dengan cache singkat supaya request tidak terlalu sering
menyentuh database.

Precedence nilai effective::

    default (env / konstanta)  <  override platform  <  override tenant

Modul ini juga yang menerapkan override ke objek ``settings`` sehingga
perubahan branding/logging/SMTP bisa berlaku tanpa restart backend.
"""

from __future__ import annotations

import asyncio
import copy
import logging
import time
import uuid
from typing import Any

from app.common.exceptions import BadRequestError
from app.core.config import settings
from app.core.security import decrypt_secret, encrypt_secret
from app.modules.app_config.registry import (
    ENV_DEFAULTS,
    REGISTRY,
    default_value,
    get_spec,
)

logger = logging.getLogger(__name__)

#: Prefix penanda nilai yang disimpan terenkripsi di database.
SECRET_PREFIX = "enc::"


def encode_secret(value: Any) -> str:
    """Enkripsi nilai secret sebelum disimpan di database."""
    plaintext = "" if value is None else str(value)
    try:
        return SECRET_PREFIX + encrypt_secret(plaintext)
    except ValueError as exc:
        raise BadRequestError(
            "ENCRYPTION_FERNET_KEY belum dikonfigurasi dengan benar, sehingga "
            "nilai secret tidak dapat disimpan. Hubungi administrator platform."
        ) from exc


def decode_secret(stored: Any) -> str:
    """Dekripsi nilai secret yang tersimpan di database."""
    if not isinstance(stored, str) or not stored.startswith(SECRET_PREFIX):
        return "" if stored is None else str(stored)
    try:
        return decrypt_secret(stored[len(SECRET_PREFIX) :])
    except Exception:  # noqa: BLE001 - key Fernet berubah / data rusak
        logger.warning("Gagal mendekripsi setting secret; nilai diabaikan.")
        return ""


def apply_overrides_to_settings(overrides: dict[str, Any]) -> None:
    """Terapkan override platform ke objek ``settings`` global.

    Nilai yang tidak di-override dikembalikan ke snapshot env awal, sehingga
    override yang dihapus tidak meninggalkan efek tertinggal.
    """
    for spec in REGISTRY.values():
        if not spec.env:
            continue
        base = ENV_DEFAULTS.get(spec.env)
        if base is not None:
            setattr(settings, spec.env, copy.deepcopy(base))
    for key, value in overrides.items():
        spec = get_spec(key)
        if spec and spec.env:
            setattr(settings, spec.env, copy.deepcopy(value))


def configure_logging() -> None:
    """Terapkan level/format logging sesuai override terbaru."""
    level = str(settings.LOG_LEVEL or "INFO").upper()
    root = logging.getLogger()
    root.setLevel(getattr(logging, level, logging.INFO))


_cors_origins: list[str] = []


def refresh_cors_origins() -> list[str]:
    """Hitung ulang daftar origin CORS yang diizinkan (dibaca middleware)."""
    global _cors_origins
    configured = settings.CORS_ORIGINS
    if isinstance(configured, str):
        configured = [configured]
    _cors_origins = [str(origin).strip() for origin in configured if str(origin).strip()]
    return _cors_origins


def allowed_cors_origins() -> list[str]:
    """Daftar origin CORS yang sedang aktif."""
    if not _cors_origins:
        refresh_cors_origins()
    return list(_cors_origins)


class RuntimeAppConfig:
    """Cache override platform & tenant dengan TTL pendek."""

    def __init__(self, ttl_seconds: float = 30.0) -> None:
        self._ttl = ttl_seconds
        self._platform: dict[str, Any] = {}
        self._platform_loaded_at: float = 0.0
        self._tenants: dict[str, tuple[float, dict[str, Any]]] = {}
        self._lock = asyncio.Lock()

    # ------------------------------------------------------------ loading
    async def _load_platform(self) -> dict[str, Any]:
        from sqlalchemy import select

        from app.core.database import async_session_maker
        from app.modules.app_config.models import AppSetting

        try:
            async with async_session_maker() as session:
                stmt = select(AppSetting)
                rows = (await session.execute(stmt)).scalars().all()
        except Exception as exc:  # noqa: BLE001 - tabel belum ada / DB mati
            logger.warning("Gagal memuat override setting platform: %s", exc)
            return {}

        overrides: dict[str, Any] = {}
        for row in rows:
            spec = get_spec(row.key)
            if spec is None:
                continue
            overrides[row.key] = (
                decode_secret(row.value) if row.is_secret else row.value
            )
        return overrides

    async def _load_tenant(self, tenant_id: uuid.UUID) -> dict[str, Any]:
        from sqlalchemy import select

        from app.core.database import async_session_maker
        from app.modules.app_config.models import TenantAppSetting

        try:
            async with async_session_maker() as session:
                stmt = select(TenantAppSetting).where(
                    TenantAppSetting.tenant_id == tenant_id
                )
                rows = (await session.execute(stmt)).scalars().all()
        except Exception as exc:  # noqa: BLE001 - tabel belum ada / DB mati
            logger.warning("Gagal memuat override setting tenant %s: %s", tenant_id, exc)
            return {}

        overrides: dict[str, Any] = {}
        for row in rows:
            spec = get_spec(row.key)
            if spec is None:
                continue
            overrides[row.key] = (
                decode_secret(row.value) if spec.secret else row.value
            )
        return overrides

    # ------------------------------------------------------------- public
    async def platform_overrides(self, *, refresh: bool = False) -> dict[str, Any]:
        """Override level platform (global)."""
        now = time.monotonic()
        if not refresh and self._platform and now - self._platform_loaded_at < self._ttl:
            return self._platform
        async with self._lock:
            now = time.monotonic()
            if (
                not refresh
                and self._platform
                and now - self._platform_loaded_at < self._ttl
            ):
                return self._platform
            self._platform = await self._load_platform()
            self._platform_loaded_at = time.monotonic()
        apply_overrides_to_settings(self._platform)
        refresh_cors_origins()
        configure_logging()
        return self._platform

    async def tenant_overrides(
        self, tenant_id: uuid.UUID, *, refresh: bool = False
    ) -> dict[str, Any]:
        """Override level tenant."""
        now = time.monotonic()
        cached = self._tenants.get(str(tenant_id))
        if not refresh and cached and now - cached[0] < self._ttl:
            return cached[1]
        overrides = await self._load_tenant(tenant_id)
        self._tenants[str(tenant_id)] = (time.monotonic(), overrides)
        return overrides

    async def effective(self, key: str, tenant_id: uuid.UUID | None = None) -> Any:
        """Nilai effective untuk satu key pada tenant tertentu."""
        spec = get_spec(key)
        if spec is None:
            return None
        if tenant_id is not None and spec.tenant_overridable:
            tenant = await self.tenant_overrides(tenant_id)
            if key in tenant:
                return copy.deepcopy(tenant[key])
        platform = await self.platform_overrides()
        if key in platform:
            return copy.deepcopy(platform[key])
        return default_value(spec)

    async def effective_map(
        self, keys: list[str], tenant_id: uuid.UUID | None = None
    ) -> dict[str, Any]:
        """Nilai effective untuk banyak key sekaligus."""
        platform = await self.platform_overrides()
        tenant: dict[str, Any] = {}
        if tenant_id is not None:
            tenant = await self.tenant_overrides(tenant_id)
        out: dict[str, Any] = {}
        for key in keys:
            spec = get_spec(key)
            if spec is None:
                continue
            if tenant_id is not None and spec.tenant_overridable and key in tenant:
                out[key] = copy.deepcopy(tenant[key])
            elif key in platform:
                out[key] = copy.deepcopy(platform[key])
            else:
                out[key] = default_value(spec)
        return out

    def invalidate(self, tenant_id: uuid.UUID | None = None) -> None:
        """Buang cache setelah override disimpan."""
        if tenant_id is None:
            self._platform = {}
            self._platform_loaded_at = 0.0
            self._tenants.clear()
        else:
            self._tenants.pop(str(tenant_id), None)


#: Resolver global yang dipakai seluruh modul.
runtime_config = RuntimeAppConfig()
