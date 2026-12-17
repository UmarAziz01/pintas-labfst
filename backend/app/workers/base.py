"""Kerangka umum untuk worker latar.

Pola yang dipakai setiap worker:

1. Async generator yang melakukan satu siklus pekerjaan lalu ``yield`` —
   ini memungkinkan worker disisipkan langsung ke lifespan FastAPI.
2. Exception per-item ditangkap agar satu pesan gagal tidak mematikan loop.
3. Sinyal shutdown (SIGINT/SIGTERM) menghentikan loop dengan rapi.
4. Mode proses mandiri: ``python -m app.workers.<nama>``.
"""

import asyncio
import contextlib
import logging
import signal
from collections.abc import AsyncGenerator, Awaitable, Callable
from dataclasses import dataclass
from typing import Any

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class WorkerConfig:
    """Parameter loop worker."""

    poll_interval_seconds: float = 5.0
    batch_size: int = 20
    name: str = "worker"

    @classmethod
    def from_settings(cls, *, name: str, batch_size: int = 20) -> "WorkerConfig":
        """Baca interval poll dari ``settings`` bila atributnya tersedia."""
        from app.core.config import settings

        interval = float(
            getattr(settings, f"{name.upper()}_POLL_INTERVAL_SECONDS", 5.0) or 5.0
        )
        return cls(
            poll_interval_seconds=interval,
            batch_size=batch_size,
            name=name,
        )


async def tick_generator(
    tick: Callable[[], Awaitable[Any]],
    *,
    config: WorkerConfig,
) -> AsyncGenerator[None, None]:
    """Async generator yang menjalankan ``tick`` lalu yield.

    Exception dari ``tick`` ditangkap dan di-log agar worker tetap hidup.
    """
    while True:
        try:
            await tick()
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 - worker harus tetap hidup
            logger.exception("Siklus worker %s gagal.", config.name)
        yield


async def run_worker(
    factory: Callable[[], AsyncGenerator[None, None]],
    *,
    config: WorkerConfig | None = None,
) -> None:
    """Jalankan worker sebagai proses mandiri dengan penanganan sinyal.

    ``factory`` mengembalikan async generator yang melakukanpekerjaan.
    """
    cfg = config or WorkerConfig(name="worker")
    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        with contextlib.suppress(NotImplementedError, RuntimeError):  # pragma: no cover
            loop.add_signal_handler(sig, stop_event.set)

    generator = factory()
    try:
        while not stop_event.is_set():
            try:
                await generator.__anext__()
            except StopAsyncIteration:
                break
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001
                logger.exception("Siklus worker %s gagal.", cfg.name)
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=cfg.poll_interval_seconds)
            except TimeoutError:
                continue
    finally:
        aclose = getattr(generator, "aclose", None)
        if aclose is not None:
            await aclose()
