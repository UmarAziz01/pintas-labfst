"""Paket worker latar (outbox, cleanup, reminder).

Setiap worker dapat dijalankan dua cara:

* sebagai proses mandiri::

      python -m app.workers.outbox_worker

* sebagai async generator yang disisipkan ke lifespan FastAPI::

      from app.workers.outbox_worker import outbox_worker

      async for _ in outbox_worker():
          ...

Fungsi ``run_worker`` di :mod:`app.workers.base` menyediakan helper yang sama
untuk kedua mode tersebut.
"""

from app.workers.base import WorkerConfig, run_worker, tick_generator

__all__ = ["WorkerConfig", "run_worker", "tick_generator"]
