"""Akses terstruktur atas setting "Layanan Laboratorium".

Semua parameter operasional layanan labor (alur penambahan alat/bahan, batas
jumlah item, batas waktu, peran yang diberi tahu) diambil dari katalog
``app_config`` sehingga dapat diubah admin lewat ``/settings/app-config``
tanpa menyentuh kode. Modul ini hanya pembungkus: membaca nilai effective,
memvalidasi tipenya, dan mengembalikan default yang aman bila katalog berubah.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any

from app.core.app_config import runtime_config

KEY_ENABLED = "lab.additional.enabled"
KEY_MAX_ITEMS = "lab.additional.max_items"
KEY_MAX_REVISIONS = "lab.additional.max_revisions"
KEY_REQUIRE_STOCK = "lab.additional.require_stock"
KEY_NOTIFY_ROLES = "lab.additional.notify_roles"
KEY_DEADLINE_HOURS = "lab.additional.deadline_hours"
KEY_MAX_UPLOAD_MB = "lab.additional.max_upload_mb"

_ALL_KEYS: tuple[str, ...] = (
    KEY_ENABLED,
    KEY_MAX_ITEMS,
    KEY_MAX_REVISIONS,
    KEY_REQUIRE_STOCK,
    KEY_NOTIFY_ROLES,
    KEY_DEADLINE_HOURS,
    KEY_MAX_UPLOAD_MB,
)

#: Nilai cadangan bila katalog tidak tersedia (mis. saat migrasi belum jalan).
_FALLBACK: dict[str, Any] = {
    KEY_ENABLED: True,
    KEY_MAX_ITEMS: 10,
    KEY_MAX_REVISIONS: 5,
    KEY_REQUIRE_STOCK: True,
    KEY_NOTIFY_ROLES: ["staff_lab", "aslab"],
    KEY_DEADLINE_HOURS: 72,
    KEY_MAX_UPLOAD_MB: 10,
}


@dataclass(frozen=True)
class AdditionalItemsPolicy:
    """Kumpulan parameter alur penambahan alat/bahan."""

    enabled: bool
    max_items: int
    max_revisions: int
    require_stock: bool
    notify_roles: tuple[str, ...]
    deadline_hours: int
    max_upload_mb: int

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


def _as_bool(value: Any, fallback: bool) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "on"}
    if isinstance(value, (int, float)):
        return bool(value)
    return fallback


def _as_int(value: Any, fallback: int, *, minimum: int = 0) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return fallback
    return max(minimum, parsed)


def _as_roles(value: Any, fallback: list[str]) -> tuple[str, ...]:
    if not isinstance(value, (list, tuple)):
        return tuple(fallback)
    roles = [str(item).strip() for item in value if str(item).strip()]
    return tuple(roles) if roles else tuple(fallback)


async def get_additional_items_policy(
    tenant_id: uuid.UUID | None = None,
) -> AdditionalItemsPolicy:
    """Baca parameter alur penambahan alat/bahan untuk satu tenant."""
    raw = await runtime_config.effective_map(list(_ALL_KEYS), tenant_id)
    if not raw:
        raw = dict(_FALLBACK)

    fallback = _FALLBACK
    return AdditionalItemsPolicy(
        enabled=_as_bool(raw.get(KEY_ENABLED), bool(fallback[KEY_ENABLED])),
        max_items=_as_int(raw.get(KEY_MAX_ITEMS), int(fallback[KEY_MAX_ITEMS]), minimum=1),
        max_revisions=_as_int(
            raw.get(KEY_MAX_REVISIONS), int(fallback[KEY_MAX_REVISIONS]), minimum=0
        ),
        require_stock=_as_bool(
            raw.get(KEY_REQUIRE_STOCK), bool(fallback[KEY_REQUIRE_STOCK])
        ),
        notify_roles=_as_roles(raw.get(KEY_NOTIFY_ROLES), list(fallback[KEY_NOTIFY_ROLES])),
        deadline_hours=_as_int(
            raw.get(KEY_DEADLINE_HOURS), int(fallback[KEY_DEADLINE_HOURS]), minimum=0
        ),
        max_upload_mb=_as_int(
            raw.get(KEY_MAX_UPLOAD_MB), int(fallback[KEY_MAX_UPLOAD_MB]), minimum=1
        ),
    )
