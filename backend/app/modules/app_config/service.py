"""Logika bisnis konfigurasi aplikasi.

Tiga scope yang ditangani:

- ``platform`` — default global, hanya boleh diubah platform admin,
- ``tenant``   — override milik satu tenant, hanya boleh diubah tenant admin
  (atau platform admin yang oversee tenant tersebut).

Nilai secret disimpan terenkripsi dan tidak pernah dikembalikan ke browser.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.common.exceptions import BadRequestError
from app.core.app_config import decode_secret, encode_secret, runtime_config
from app.modules.app_config.registry import (
    GROUP_LABELS,
    REGISTRY,
    SettingSpec,
    default_value,
    get_spec,
    groups,
)
from app.modules.app_config.repository import AppConfigRepository
from app.modules.app_config.schemas import AppConfigUpdateRequest

SCOPE_PLATFORM = "platform"
SCOPE_TENANT = "tenant"


class AppConfigService:
    """Baca & tulis override setting aplikasi."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = AppConfigRepository(db)

    # ------------------------------------------------------------ helpers
    async def _platform_overrides(self) -> dict[str, Any]:
        overrides: dict[str, Any] = {}
        for row in await self.repo.list_platform():
            spec = get_spec(row.key)
            if spec is None:
                continue
            overrides[row.key] = decode_secret(row.value) if spec.secret else row.value
        return overrides

    async def _tenant_overrides(self, tenant_id: uuid.UUID) -> dict[str, Any]:
        overrides: dict[str, Any] = {}
        for row in await self.repo.list_tenant(tenant_id):
            spec = get_spec(row.key)
            if spec is None:
                continue
            overrides[row.key] = decode_secret(row.value) if spec.secret else row.value
        return overrides

    @staticmethod
    def _effective(
        key: str,
        platform: dict[str, Any],
        tenant: dict[str, Any] | None,
    ) -> Any:
        spec = get_spec(key)
        if spec is None:
            return None
        if tenant is not None and spec.tenant_overridable and key in tenant:
            return tenant[key]
        if key in platform:
            return platform[key]
        return default_value(spec)

    @staticmethod
    def _validate(spec: SettingSpec, raw: Any) -> Any:
        """Normalisasi & validasi nilai sesuai tipe setting."""
        if spec.type == "bool":
            if isinstance(raw, bool):
                return raw
            if isinstance(raw, str) and raw.lower() in {"true", "false", "1", "0"}:
                return raw.lower() in {"true", "1"}
            raise BadRequestError(f"Nilai '{spec.key}' harus berupa true/false.")

        if spec.type == "int":
            try:
                return int(raw)
            except (TypeError, ValueError) as exc:
                raise BadRequestError(f"Nilai '{spec.key}' harus berupa angka.") from exc

        if spec.type == "string_list":
            if not isinstance(raw, list):
                raise BadRequestError(f"Nilai '{spec.key}' harus berupa daftar.")
            return [str(item).strip() for item in raw if str(item).strip()]

        if spec.type == "list":
            if not isinstance(raw, list):
                raise BadRequestError(f"Nilai '{spec.key}' harus berupa daftar.")
            items: list[dict[str, Any]] = []
            for entry in raw:
                if not isinstance(entry, dict):
                    raise BadRequestError(f"Item '{spec.key}' harus berupa objek.")
                item: dict[str, Any] = {}
                for field in spec.item_fields:
                    value = entry.get(field.key, "")
                    if field.required and not str(value or "").strip():
                        raise BadRequestError(
                            f"Field '{field.label}' pada '{spec.label}' wajib diisi."
                        )
                    item[field.key] = (
                        bool(value) if field.type == "bool" else str(value or "").strip()
                    )
                items.append(item)
            return items

        value = str(raw if raw is not None else "").strip()
        if spec.type == "select" and spec.options and value not in spec.options:
            raise BadRequestError(
                f"Nilai '{spec.key}' harus salah satu dari: {', '.join(spec.options)}."
            )
        return value

    # --------------------------------------------------------------- read
    async def catalog(self) -> dict[str, Any]:
        """Katalog setting (definisi + tipe) untuk dirender form frontend."""
        return {
            "groups": groups(),
            "group_labels": GROUP_LABELS,
            "settings": [
                {
                    "key": spec.key,
                    "label": spec.label,
                    "group": spec.group,
                    "type": spec.type,
                    "description": spec.description,
                    "options": list(spec.options),
                    "item_fields": [
                        {
                            "key": field.key,
                            "label": field.label,
                            "type": field.type,
                            "required": field.required,
                            "placeholder": field.placeholder,
                        }
                        for field in spec.item_fields
                    ],
                    "tenant_overridable": spec.tenant_overridable,
                    "live": spec.live,
                    "secret": spec.secret,
                }
                for spec in REGISTRY.values()
            ],
        }

    async def read_scope(
        self, scope: str, tenant_id: uuid.UUID | None = None
    ) -> dict[str, Any]:
        """Nilai effective + status override untuk satu scope."""
        platform = await self._platform_overrides()
        tenant: dict[str, Any] | None = None
        if scope == SCOPE_TENANT:
            if tenant_id is None:
                raise BadRequestError("Tenant wajib diisi untuk scope tenant.")
            tenant = await self._tenant_overrides(tenant_id)

        entries: list[dict[str, Any]] = []
        for spec in REGISTRY.values():
            platform_value = self._effective(spec.key, platform, None)
            if tenant is None:
                value = platform_value
                is_overridden = spec.key in platform
            else:
                value = self._effective(spec.key, platform, tenant)
                is_overridden = spec.key in tenant
            entries.append(
                {
                    "key": spec.key,
                    "group": spec.group,
                    "value": None if spec.secret else value,
                    "default": None if spec.secret else platform_value,
                    "is_overridden": is_overridden,
                    "is_set": spec.key in (platform if tenant is None else tenant),
                    "tenant_overridable": spec.tenant_overridable,
                    "live": spec.live,
                    "secret": spec.secret,
                }
            )

        return {
            "scope": scope,
            "tenant_id": str(tenant_id) if tenant_id else None,
            "groups": groups(),
            "settings": entries,
        }

    # ------------------------------------------------------------- write
    async def update_scope(
        self,
        *,
        scope: str,
        tenant_id: uuid.UUID | None,
        payload: AppConfigUpdateRequest,
        user_id: str | None,
    ) -> dict[str, Any]:
        """Simpan override baru untuk satu scope."""
        actor = uuid.UUID(user_id) if user_id else None
        touched: list[str] = []

        for key in payload.reset:
            spec = get_spec(key)
            if spec is None:
                raise BadRequestError(f"Setting '{key}' tidak dikenal.")
            if scope == SCOPE_TENANT and not spec.tenant_overridable:
                raise BadRequestError(
                    f"Setting '{key}' tidak dapat di-override oleh tenant."
                )
            if scope == SCOPE_PLATFORM:
                await self.repo.delete_platform(key)
            else:
                assert tenant_id is not None
                await self.repo.delete_tenant(tenant_id, key)
            touched.append(key)

        for key, raw in payload.values.items():
            spec = get_spec(key)
            if spec is None:
                raise BadRequestError(f"Setting '{key}' tidak dikenal.")
            if scope == SCOPE_TENANT and not spec.tenant_overridable:
                raise BadRequestError(
                    f"Setting '{key}' tidak dapat di-override oleh tenant."
                )
            value = self._validate(spec, raw)
            if spec.secret:
                stored: Any = encode_secret(value)
            else:
                stored = value
            if scope == SCOPE_PLATFORM:
                await self.repo.upsert_platform(
                    key=key,
                    value=stored,
                    is_secret=spec.secret,
                    updated_by=actor,
                )
            else:
                assert tenant_id is not None
                await self.repo.upsert_tenant(
                    tenant_id=tenant_id,
                    key=key,
                    value=stored,
                    updated_by=actor,
                )
            touched.append(key)

        await self.db.commit()
        runtime_config.invalidate(tenant_id if scope == SCOPE_TENANT else None)
        return {
            "scope": scope,
            "tenant_id": str(tenant_id) if tenant_id else None,
            "updated": touched,
        }
