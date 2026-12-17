"""Worker cleanup: menghapus token/sesi/link kedaluwarsa dan data lama.

Yang dibersihkan:

* ``password_reset_tokens`` yang kedaluwarsa (tabel dibaca saja).
* ``service_request_approval_tokens`` yang kedaluwarsa (dibaca saja).
* ``sessions`` yang kedaluwarsa atau dicabut.
* ``storage_shares`` yang kedaluwarsa.
* Data lama berkala: jejak email, baris outbox yang selesai, notifikasi in-app
  yang sudah dibaca.

Modul ``auth``, ``service_requests``, dan ``storage`` **tidak** dimodifikasi —
tabelnya hanya dibaca.
"""

import asyncio
import logging
from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete

from app.core.database import async_session_maker
from app.modules.auth.models import PasswordResetToken, Session
from app.modules.notifications.models import EmailLog, InAppNotification, NotificationOutbox
from app.modules.service_requests.models import ServiceRequestApprovalToken
from app.modules.storage.models import StorageShare
from app.workers.base import WorkerConfig, run_worker, tick_generator

logger = logging.getLogger(__name__)

#: Nama worker (dipakai untuk lookup setting).
WORKER_NAME = "cleanup_worker"

#: Konfigurasi default worker cleanup.
DEFAULT_CONFIG = WorkerConfig(poll_interval_seconds=3600.0, batch_size=500, name=WORKER_NAME)

#: Retensi data lama (hari).
RETENTION_DAYS = 90


async def _delete_expired_password_reset_tokens(db, now: datetime) -> int:
    stmt = delete(PasswordResetToken).where(PasswordResetToken.expires_at < now)
    result = await db.execute(stmt)
    return int(result.rowcount or 0)


async def _delete_expired_approval_tokens(db, now: datetime) -> int:
    stmt = delete(ServiceRequestApprovalToken).where(
        ServiceRequestApprovalToken.expires_at < now
    )
    result = await db.execute(stmt)
    return int(result.rowcount or 0)


async def _delete_expired_sessions(db, now: datetime) -> int:
    """Hapus sesi yang sudah kedaluwarsa (termasuk sesi yang dicabut)."""
    stmt = delete(Session).where(Session.expires_at < now)
    result = await db.execute(stmt)
    return int(result.rowcount or 0)


async def _delete_expired_shares(db, now: datetime) -> int:
    stmt = delete(StorageShare).where(
        StorageShare.expires_at.is_not(None),
        StorageShare.expires_at < now,
    )
    result = await db.execute(stmt)
    return int(result.rowcount or 0)


async def _delete_old_email_logs(db, cutoff: datetime) -> int:
    stmt = delete(EmailLog).where(EmailLog.created_at < cutoff)
    result = await db.execute(stmt)
    return int(result.rowcount or 0)


async def _delete_old_outbox(db, cutoff: datetime) -> int:
    stmt = delete(NotificationOutbox).where(
        NotificationOutbox.status.in_(("sent", "dead")),
        NotificationOutbox.created_at < cutoff,
    )
    result = await db.execute(stmt)
    return int(result.rowcount or 0)


async def _delete_old_notifications(db, cutoff: datetime) -> int:
    stmt = delete(InAppNotification).where(
        InAppNotification.is_read.is_(True),
        InAppNotification.created_at < cutoff,
    )
    result = await db.execute(stmt)
    return int(result.rowcount or 0)


async def cleanup_once(
    *,
    now: datetime | None = None,
    retention_days: int = RETENTION_DAYS,
) -> dict[str, int]:
    """Jalankan satu siklus pembersihan. Mengembalikan jumlah baris per tabel."""
    moment = now or datetime.now(UTC)
    cutoff = moment - timedelta(days=retention_days)
    result: dict[str, int] = {}

    async with async_session_maker() as db:
        for key, handler in (
            ("password_reset_tokens", lambda: _delete_expired_password_reset_tokens(db, moment)),
            ("approval_tokens", lambda: _delete_expired_approval_tokens(db, moment)),
            ("sessions", lambda: _delete_expired_sessions(db, moment)),
            ("storage_shares", lambda: _delete_expired_shares(db, moment)),
            ("email_logs", lambda: _delete_old_email_logs(db, cutoff)),
            ("outbox", lambda: _delete_old_outbox(db, cutoff)),
            ("notifications", lambda: _delete_old_notifications(db, cutoff)),
        ):
            try:
                result[key] = await handler()
            except asyncio.CancelledError:
                await db.rollback()
                raise
            except Exception:  # noqa: BLE001 - satu tabel gagal tidak menghentikan worker
                await db.rollback()
                logger.exception("Gagal membersihkan %s", key)
                result[key] = 0
        await db.commit()

    if any(result.values()):
        logger.info("Cleanup selesai: %s", result)
    return result


async def cleanup_worker(
    config: WorkerConfig | None = None,
) -> AsyncGenerator[None, None]:
    """Async generator worker cleanup — yield setelah setiap siklus."""
    cfg = config or DEFAULT_CONFIG

    async def _tick() -> None:
        await cleanup_once()

    async for _ in tick_generator(_tick, config=cfg):
        yield


def main() -> None:
    """Entrypoint proses mandiri: ``python -m app.workers.cleanup_worker``."""
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run_worker(cleanup_worker, config=DEFAULT_CONFIG))


if __name__ == "__main__":  # pragma: no cover - entrypoint proses
    main()
