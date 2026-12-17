"""Worker outbox: mengirim pesan yang antre di ``notification_outbox``.

Alur satu siklus:

1. Klaim baris yang jatuh tempo dengan ``SELECT ... FOR UPDATE SKIP LOCKED``
   supaya beberapa worker bisa berjalan bersamaan tanpa mengirim pesan yang
   sama dua kali.
2. Kirim tiap baris lewat kanalnya (lihat
   :mod:`app.modules.notifications.dispatcher`).
3. Berhasil -> ``sent``. Gagal -> ``attempts`` bertambah, ``next_attempt_at``
   diisi dengan exponential backoff, dan baris ditandai ``dead`` bila
   ``max_attempts`` terlampaui.

Idempotensi dijaga oleh ``idempotency_key``: satu baris hanya diproses satu
kali per siklus klaim, sehingga retry tidak pernah mengirim ulang pesan yang
sudah terkirim.
"""

import asyncio
import logging
from collections.abc import AsyncGenerator
from datetime import UTC, datetime

from app.core.database import async_session_maker
from app.modules.notifications.dispatcher import dispatch_row
from app.modules.notifications.repository import OutboxRepository
from app.workers.base import WorkerConfig, run_worker, tick_generator

logger = logging.getLogger(__name__)

#: Nama worker (dipakai untuk lookup setting).
WORKER_NAME = "outbox_worker"

#: Konfigurasi default worker outbox.
DEFAULT_CONFIG = WorkerConfig(poll_interval_seconds=5.0, batch_size=20, name=WORKER_NAME)


async def process_once(
    *,
    now: datetime | None = None,
    batch_size: int = DEFAULT_CONFIG.batch_size,
) -> int:
    """Proses satu batch outbox. Mengembalikan jumlah baris yang diproses."""
    moment = now or datetime.now(UTC)
    processed = 0
    async with async_session_maker() as db:
        repo = OutboxRepository(db)
        try:
            rows = await repo.claim_pending(now=moment, limit=batch_size)
        except Exception:  # noqa: BLE001
            await db.rollback()
            raise
        for row in rows:
            try:
                await dispatch_row(db, row, now=moment)
                processed += 1
            except asyncio.CancelledError:
                await db.rollback()
                raise
            except Exception:  # noqa: BLE001 - satu pesan gagal tidak mematikan worker
                await db.rollback()
                logger.exception("Gagal memproses outbox %s", row.id)
        await db.commit()
    return processed


async def outbox_worker(
    config: WorkerConfig | None = None,
) -> AsyncGenerator[None, None]:
    """Async generator worker outbox — yield setelah setiap siklus."""
    cfg = config or DEFAULT_CONFIG

    async def _tick() -> None:
        await process_once(batch_size=cfg.batch_size)

    async for _ in tick_generator(_tick, config=cfg):
        yield


def main() -> None:
    """Entrypoint proses mandiri: ``python -m app.workers.outbox_worker``."""
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run_worker(outbox_worker, config=DEFAULT_CONFIG))


if __name__ == "__main__":  # pragma: no cover - entrypoint proses
    main()
