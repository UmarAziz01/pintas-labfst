"""Dispatcher outbox: mengirim satu baris antrean lewat kanalnya.

Modul ini dipakai dua pihak:

* :class:`app.modules.notifications.service.NotificationService` — untuk
  "enqueue-and-flush": pesan langsung dikirim agar nilai balik tetap
  mencerminkan pengiriman nyata (kompatibilitas dengan pemanggil lama).
* :mod:`app.workers.outbox_worker` — untuk pengiriman asinkron dengan retry.

Aturan yang berlaku di kedua jalur:

* ``attempts`` bertambah satu kali setiap percobaan gagal.
* Kegagalan menjadwalkan percobaan ulang dengan exponential backoff.
* Setelah ``attempts`` mencapai ``max_attempts`` baris ditandai ``dead``.
* ``idempotency_key`` dijaga: pesan yang sama tidak pernah dikirim dua kali
  karena baris hanya diproses satu kali per siklus klaim.
"""

import logging
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.channels import (
    ChannelDeliveryError,
    send_email_channel,
    send_in_app_channel,
    send_push_channel,
    send_telegram_channel,
    send_whatsapp_channel,
)
from app.modules.notifications.models import (
    CHANNEL_EMAIL,
    CHANNEL_IN_APP,
    CHANNEL_PUSH,
    CHANNEL_TELEGRAM,
    CHANNEL_WHATSAPP,
    OUTBOX_STATUS_DEAD,
    OUTBOX_STATUS_PENDING,
    STATUS_FAILED,
    STATUS_SENT,
    STATUS_SKIPPED,
    EmailLog,
    NotificationOutbox,
)
from app.modules.notifications.repository import backoff_delay

logger = logging.getLogger(__name__)

#: Basis backoff (detik) dan batas atasnya.
BACKOFF_BASE_SECONDS = 60
BACKOFF_MAX_SECONDS = 3600


async def _record_email_log(
    db: AsyncSession,
    row: NotificationOutbox,
    *,
    status: str,
    error: str | None,
    subject: str,
) -> None:
    """Catat jejak percobaan email agar endpoint email-logs tetap terisi."""
    db.add(
        EmailLog(
            tenant_id=row.tenant_id,
            recipient=row.recipient,
            subject=subject[:250],
            template=row.template[:60],
            status=status,
            error=error,
            payload=row.payload or {},
        )
    )
    await db.flush()


async def dispatch_row(
    db: AsyncSession,
    row: NotificationOutbox,
    *,
    now: datetime | None = None,
    backoff_base_seconds: int = BACKOFF_BASE_SECONDS,
    backoff_max_seconds: int = BACKOFF_MAX_SECONDS,
) -> bool:
    """Kirim satu baris outbox. True bila berhasil terkirim.

    ``attempts`` bertambah setiap percobaan gagal; ``next_attempt_at`` diisi
    dengan exponential backoff; baris ditandai ``dead`` bila percobaan sudah
    melewati ``max_attempts``.
    """
    moment = now or datetime.now(UTC)
    payload: dict[str, Any] = row.payload or {}
    subject = str(payload.get("subject") or row.template)

    try:
        if row.channel == CHANNEL_EMAIL:
            if not (row.recipient or "").strip():
                raise ChannelDeliveryError("Alamat penerima kosong.")
            try:
                await send_email_channel(
                    tenant_id=row.tenant_id,
                    recipient=row.recipient,
                    payload=payload,
                )
            except Exception as exc:  # noqa: BLE001
                from app.modules.notifications.mailer import MailNotConfiguredError

                if isinstance(exc, MailNotConfiguredError):
                    # SMTP belum dikonfigurasi: ini bukan kegagalan pesan,
                    # sehingga percobaan tidak dihitung dan baris tetap
                    # menunggu (diantre ulang) sampai SMTP dikonfigurasi.
                    await _record_email_log(
                        db, row, status=STATUS_SKIPPED, error=str(exc), subject=subject
                    )
                    row.status = OUTBOX_STATUS_PENDING
                    row.last_error = str(exc)[:2000]
                    row.next_attempt_at = moment + backoff_delay(
                        1,
                        base_seconds=backoff_base_seconds,
                        max_seconds=backoff_max_seconds,
                    )
                    await db.flush()
                    return False
                await _record_email_log(
                    db, row, status=STATUS_FAILED, error=str(exc), subject=subject
                )
                raise
            await _record_email_log(db, row, status=STATUS_SENT, error=None, subject=subject)
        elif row.channel == CHANNEL_WHATSAPP:
            await send_whatsapp_channel(
                tenant_id=row.tenant_id,
                recipient=row.recipient,
                payload=payload,
            )
        elif row.channel == CHANNEL_TELEGRAM:
            await send_telegram_channel(
                tenant_id=row.tenant_id,
                recipient=row.recipient,
                payload=payload,
            )
        elif row.channel == CHANNEL_IN_APP:
            await send_in_app_channel(
                db=db,
                tenant_id=row.tenant_id,
                recipient=row.recipient,
                recipient_user_id=row.recipient_user_id,
                payload=payload,
            )
        elif row.channel == CHANNEL_PUSH:
            await send_push_channel(
                db=db,
                tenant_id=row.tenant_id,
                recipient=row.recipient,
                payload=payload,
            )
        else:
            raise ChannelDeliveryError(f"Kanal tidak dikenal: {row.channel}")
    except Exception as exc:  # noqa: BLE001 - kegagalan kanal tidak fatal
        message = str(exc)
        logger.warning("Gagal mengirim notifikasi %s (%s): %s", row.id, row.channel, message)
        row.attempts = (row.attempts or 0) + 1
        dead = row.attempts >= (row.max_attempts or 1)
        delay = backoff_delay(
            row.attempts,
            base_seconds=backoff_base_seconds,
            max_seconds=backoff_max_seconds,
        )
        row.status = OUTBOX_STATUS_DEAD if dead else "failed"
        row.last_error = message[:2000]
        row.next_attempt_at = moment + delay
        await db.flush()
        return False

    row.status = "sent"
    row.sent_at = moment
    row.last_error = None
    await db.flush()
    return True
