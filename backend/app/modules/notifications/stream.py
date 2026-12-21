"""Aliran notifikasi realtime (Server-Sent Events).

Notifikasi in-app dikirim ke browser melalui satu koneksi SSE per pengguna.
Server hanya perlu mendorong ke arah satu, jadi SSE dipakai — bukan WebSocket:
SSE berjalan di HTTP biasa, otomatis menyambung ulang sendiri, dan memakai
cookie sesi yang sudah dipakai aplikasi.

Publish dilakukan lewat Redis Pub/Sub supaya notifikasi tetap sampai ke
pengguna walau aplikasi dijalankan dengan beberapa worker uvicorn.
"""

import json
import uuid
from typing import Any

from sqlalchemy import func, select

from app.core.database import async_session_maker
from app.core.redis import get_redis

#: Prefix channel Redis untuk aliran notifikasi.
CHANNEL_PREFIX = "notifications"


def channel_for(tenant_id: uuid.UUID, user_id: uuid.UUID) -> str:
    """Nama channel Redis untuk satu pengguna pada satu tenant."""
    return f"{CHANNEL_PREFIX}:{tenant_id}:{user_id}"


async def publish_notification_event(
    tenant_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: dict[str, Any],
) -> None:
    """Siarkan notifikasi ke semua tab milik pengguna tersebut.

    Kegagalan publikasi tidak pernah menggagalkan transaksi bisnis — notifikasi
    in-app tetap tersimpan di database dan akan diambil polling biasa.
    """
    try:
        redis = get_redis()
        await redis.publish(channel_for(tenant_id, user_id), json.dumps(payload))
    except Exception:  # noqa: BLE001 - publish tidak boleh menggagalkan alur
        pass


async def resolve_tenant_id_by_slug(slug: str) -> uuid.UUID | None:
    """Cari id tenant dari slug-nya."""
    from app.modules.tenants.models import Tenant

    stmt = select(Tenant.id).where(
        func.lower(Tenant.slug) == slug.strip().lower(),
        Tenant.deleted_at.is_(None),
    )
    async with async_session_maker() as session:
        return (await session.execute(stmt)).scalar_one_or_none()
