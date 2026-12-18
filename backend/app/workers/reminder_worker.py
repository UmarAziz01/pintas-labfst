"""Worker pengingat H-3 untuk pengajuan layanan laboratorium.

Spesifikasi: pengingat dikirim 3 hari sebelum ``scheduled_date`` (H-3) untuk
pengajuan yang **sudah disetujui** dan belum selesai.

Pencatatan "sudah pernah dikirim" memakai idempotency key turunan dari id
pengajuan + ``"h3-reminder"``. Karena ``notification_outbox`` punya batasan
unik ``(tenant_id, idempotency_key)``, pengingat tidak pernah terkirim dua
kali untuk pengajuan yang sama, bahkan bila worker berjalan di beberapa
instance.

Modul ``service_requests`` hanya **dibaca** — tidak ada perubahan pada
modul tersebut.
"""

import asyncio
import logging
from collections.abc import AsyncGenerator
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select

from app.core.database import async_session_maker
from app.modules.notifications.models import CHANNEL_EMAIL
from app.modules.notifications.service import NotificationService
from app.modules.service_requests.models import (
    APPROVAL_APPROVED,
    STATUS_CANCELLED,
    STATUS_CLOSED,
    STATUS_PICKED_UP,
    STATUS_REJECTED,
    ServiceRequest,
)
from app.modules.users.service import MemberService
from app.workers.base import WorkerConfig, run_worker, tick_generator

logger = logging.getLogger(__name__)

#: Nama worker (dipakai untuk lookup setting).
WORKER_NAME = "reminder_worker"

#: Konfigurasi default worker pengingat.
DEFAULT_CONFIG = WorkerConfig(
    poll_interval_seconds=3600.0, batch_size=100, name=WORKER_NAME
)

#: Berapa hari sebelum jadwal pengingat dikirim.
REMINDER_LEAD_DAYS = 3

#: Sufiks idempotency key pengingat H-3.
REMINDER_KEY_SUFFIX = "h3-reminder"

#: Status pengajuan yang tidak perlu diberi pengingat lagi.
_SKIPPED_STATUSES = (
    STATUS_CANCELLED,
    STATUS_CLOSED,
    STATUS_REJECTED,
    STATUS_PICKED_UP,
)


def reminder_idempotency_key(request_id: object) -> str:
    """Idempotency key pengingat H-3 untuk satu pengajuan."""
    return f"{request_id}:{REMINDER_KEY_SUFFIX}"


async def find_reminder_candidates(
    db,
    *,
    today: date | None = None,
    lead_days: int = REMINDER_LEAD_DAYS,
    limit: int = 100,
) -> list[ServiceRequest]:
    """Pengajuan yang jatuh tempo untuk pengingat H-3.

    Hanya pengajuan yang ``approval_status``-nya ``approved`` dan statusnya
    masih aktif (bukan batal/ditolak/selesai/diambil).
    """
    reference = today or datetime.now(UTC).date()
    target = reference + timedelta(days=lead_days)
    stmt = (
        select(ServiceRequest)
        .where(
            ServiceRequest.scheduled_date == target,
            ServiceRequest.approval_status == APPROVAL_APPROVED,
            ServiceRequest.deleted_at.is_(None),
            ServiceRequest.status.not_in(_SKIPPED_STATUSES),
            ServiceRequest.applicant_email.is_not(None),
        )
        .order_by(ServiceRequest.scheduled_date.asc())
        .limit(limit)
    )
    return list((await db.execute(stmt)).scalars().all())


async def send_reminders(
    db,
    *,
    today: date | None = None,
    lead_days: int = REMINDER_LEAD_DAYS,
) -> int:
    """Kirim pengingat H-3 untuk seluruh pengajuan yang memenuhi syarat.

    Mengembalikan jumlah pengingat yang benar-benar diantrekan.
    """
    from app.modules.notifications import templates
    from app.modules.notifications.mailer import public_base_url

    candidates = await find_reminder_candidates(db, today=today, lead_days=lead_days)
    if not candidates:
        return 0

    service = NotificationService(db)
    sent = 0
    for request in candidates:
        # Pemohon yang login menerima pengingat di semua alamat yang dicentangnya.
        recipients: list[str] = []
        if request.requester_user_id:
            recipients = await MemberService(db).notification_emails(
                request.requester_user_id, request.tenant_id
            )
        if not recipients:
            email = (request.applicant_email or "").strip()
            recipients = [email] if email else []
        if not recipients:
            continue
        try:
            tenant_base = await public_base_url(request.tenant_id)
            subject, html, text = templates.reminder_h3_email(
                {
                    "ticket_code": request.ticket_code,
                    "letter_no": request.letter_no,
                    "service_label": request.service_label,
                    "applicant_name": request.applicant_name,
                    "scheduled_date": request.scheduled_date.isoformat()
                    if request.scheduled_date
                    else None,
                    "scheduled_time": (
                        request.scheduled_start.strftime("%H:%M")
                        if request.scheduled_start
                        else None
                    ),
                },
                track_url=f"{tenant_base}/public/track?kode={request.ticket_code}",
            )
            for recipient in recipients:
                await service.enqueue(
                    tenant_id=request.tenant_id,
                    channel=CHANNEL_EMAIL,
                    recipient=recipient,
                    template="reminder_h3",
                    payload={
                        "subject": subject,
                        "html_body": html,
                        "text_body": text,
                        "ticket_code": request.ticket_code,
                        "request_id": str(request.id),
                    },
                    idempotency_key=(
                        f"{reminder_idempotency_key(request.id)}:{recipient}"
                    ),
                )
                sent += 1
            logger.info(
                "Pengingat H-3 diantrekan untuk tiket %s", request.ticket_code
            )
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 - satu pengingat gagal tidak mematikan worker
            logger.exception("Gagal membuat pengingat H-3 untuk %s", request.ticket_code)
    return sent


async def reminder_once(
    *,
    today: date | None = None,
    lead_days: int = REMINDER_LEAD_DAYS,
) -> int:
    """Jalankan satu siklus pengingat H-3."""
    async with async_session_maker() as db:
        try:
            sent = await send_reminders(db, today=today, lead_days=lead_days)
            await db.commit()
        except asyncio.CancelledError:
            await db.rollback()
            raise
        except Exception:
            await db.rollback()
            raise
    return sent


async def reminder_worker(
    config: WorkerConfig | None = None,
) -> AsyncGenerator[None, None]:
    """Async generator worker pengingat — yield setelah setiap siklus."""
    cfg = config or DEFAULT_CONFIG

    async def _tick() -> None:
        await reminder_once()

    async for _ in tick_generator(_tick, config=cfg):
        yield


def main() -> None:
    """Entrypoint proses mandiri: ``python -m app.workers.reminder_worker``."""
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run_worker(reminder_worker, config=DEFAULT_CONFIG))


if __name__ == "__main__":  # pragma: no cover - entrypoint proses
    main()
