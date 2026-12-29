"""Orkestrasi notifikasi.

Semua pengiriman melewati modul ini supaya jejaknya tercatat di
``email_logs`` dan di ``notification_outbox``. Kegagalan pengiriman tidak
pernah menggagalkan transaksi bisnis (mis. pembuatan tiket) — statusnya hanya
``failed``/``skipped``/``dead``.

PERILAKU SENDING (penting): modul ini memakai pola **enqueue-and-flush**.

1. Pesan ditulis ke ``notification_outbox`` di dalam transaksi yang sama
   dengan transaksi bisnis, memakai ``idempotency_key`` sehingga pesan yang
   sama tidak pernah/dobel.
2. Baris itu langsung dicoba dikirim pada request yang sama.

Konsekuensinya: pemanggil lama (``service_requests``) tetap mendapat nilai
balik ``True`` bila email benar-benar terkirim, dan request tidak lagi
menunggu antrean worker. Bila pengiriman gagal, baris outbox tetap ada dan
worker ``app.workers.outbox_worker`` akan mencoba lagi dengan exponential
backoff sampai ``max_attempts`` lalu ditandai ``dead``. Yang berubah dibanding
versi lama: email **tidak lagi hilang** ketika SMTP gagal — ia antre dan
dikirim ulang.

Metode lama (``send_approval_request``, ``send_ticket_issued``,
``send_status_update``, ``send_test``) tetap tersedia dengan signature yang
sama. Semuanya kini memakai idempotency key **unik per pemanggilan** sebagai
default, sehingga tombol "kirim ulang" tetap benar-benar mengirim ulang.
Pemanggil yang butuh deduplikasi (mis. worker pengingat H-3) dapat
mengoper ``idempotency_key`` secara eksplisit.
"""

import logging
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.notifications.dispatcher import dispatch_row
from app.modules.notifications.mailer import public_base_url
from app.modules.notifications.models import (
    CHANNEL_EMAIL,
    CHANNEL_IN_APP,
    CHANNEL_PUSH,
    CHANNEL_WHATSAPP,
    DEFAULT_MAX_ATTEMPTS,
    NotificationOutbox,
    serialize_push_subscription,
)
from app.modules.notifications.repository import OutboxRepository

logger = logging.getLogger(__name__)


class NotificationService:
    """Kirim notifikasi transaksional dan catat jejaknya."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # ------------------------------------------------------------- outbox

    async def enqueue(
        self,
        *,
        tenant_id: uuid.UUID,
        channel: str,
        recipient: str,
        template: str,
        payload: dict[str, Any] | None = None,
        idempotency_key: str,
        recipient_user_id: uuid.UUID | None = None,
        max_attempts: int = DEFAULT_MAX_ATTEMPTS,
    ) -> tuple[NotificationOutbox, bool]:
        """Tulis satu pesan ke outbox secara idempoten.

        Mengembalikan ``(baris, dibuat)``. ``dibuat`` False bila baris dengan
        ``idempotency_key`` yang sama sudah ada — kasus itu tidak membuat baris
        kedua dan tidak mengirim ulang pesan.
        """
        return await OutboxRepository(self.db).enqueue(
            tenant_id=tenant_id,
            channel=channel,
            recipient=recipient,
            template=template,
            payload=payload or {},
            idempotency_key=idempotency_key,
            recipient_user_id=recipient_user_id,
            max_attempts=max_attempts,
        )

    async def _enqueue_and_flush(
        self,
        tenant_id: uuid.UUID,
        *,
        channel: str,
        recipient: str,
        template: str,
        payload: dict[str, Any] | None = None,
        idempotency_key: str,
        recipient_user_id: uuid.UUID | None = None,
        max_attempts: int = DEFAULT_MAX_ATTEMPTS,
    ) -> bool:
        """Enqueue lalu langsung coba kirim (pola enqueue-and-flush).

        Mengembalikan True bila pesan benar-benar terkirim pada percobaan ini.
        Bila baris sudah ada (duplikat idempotency key), pesan tidak dikirim
        ulang dan fungsi mengembalikan status baris tersebut.
        """
        row, created = await self.enqueue(
            tenant_id=tenant_id,
            channel=channel,
            recipient=recipient,
            template=template,
            payload=payload,
            idempotency_key=idempotency_key,
            recipient_user_id=recipient_user_id,
            max_attempts=max_attempts,
        )
        if not created:
            return row.status == "sent"

        ok = await dispatch_row(self.db, row, now=datetime.now(UTC))
        return ok

    # -------------------------------------------------------------- email

    async def _send(
        self,
        tenant_id: uuid.UUID,
        *,
        to_email: str,
        subject: str,
        html_body: str,
        text_body: str,
        template: str,
        payload: dict[str, Any] | None = None,
        reply_to_email: str | None = None,
        idempotency_key: str | None = None,
    ) -> bool:
        """Enqueue + kirim satu email. True bila terkirim."""
        recipient = (to_email or "").strip()
        if not recipient:
            logger.warning("Email dilewati karena alamat penerima kosong.")
            return False

        body: dict[str, Any] = {
            "subject": subject,
            "html_body": html_body,
            "text_body": text_body,
            "reply_to_email": reply_to_email,
        }
        body.update(payload or {})
        key = idempotency_key or _unique_email_key(template, recipient)
        return await self._enqueue_and_flush(
            tenant_id,
            channel=CHANNEL_EMAIL,
            recipient=recipient,
            template=template,
            payload=body,
            idempotency_key=key,
        )

    async def send_approval_request(
        self,
        tenant_id: uuid.UUID,
        *,
        recipient: str,
        request_data: dict[str, Any],
        approve_url: str,
        reject_url: str,
        idempotency_key: str | None = None,
    ) -> bool:
        """Kirim permintaan verifikasi ke dosen/kalab."""
        from app.modules.notifications import templates

        subject, html, text = templates.approval_request_email(
            request_data, approve_url=approve_url, reject_url=reject_url
        )
        return await self._send(
            tenant_id,
            to_email=recipient,
            subject=subject,
            html_body=html,
            text_body=text,
            template="approval_request",
            payload={"ticket_code": request_data.get("ticket_code")},
            idempotency_key=idempotency_key,
        )

    async def send_ticket_issued(
        self,
        tenant_id: uuid.UUID,
        *,
        recipient: str,
        request_data: dict[str, Any],
        track_url: str,
        idempotency_key: str | None = None,
    ) -> bool:
        """Kirim bukti pengajuan kepada pemohon."""
        from app.modules.notifications import templates

        subject, html, text = templates.ticket_issued_email(request_data, track_url=track_url)
        return await self._send(
            tenant_id,
            to_email=recipient,
            subject=subject,
            html_body=html,
            text_body=text,
            template="ticket_issued",
            payload={"ticket_code": request_data.get("ticket_code")},
            idempotency_key=idempotency_key,
        )

    async def send_status_update(
        self,
        tenant_id: uuid.UUID,
        *,
        recipient: str,
        request_data: dict[str, Any],
        track_url: str,
        idempotency_key: str | None = None,
    ) -> bool:
        """Kirim pembaruan status pengajuan kepada pemohon."""
        from app.modules.notifications import templates

        subject, html, text = templates.request_status_email(request_data, track_url=track_url)
        return await self._send(
            tenant_id,
            to_email=recipient,
            subject=subject,
            html_body=html,
            text_body=text,
            template="request_status",
            payload={
                "ticket_code": request_data.get("ticket_code"),
                "status_label": request_data.get("status_label"),
            },
            idempotency_key=idempotency_key,
        )

    async def send_signature_request(
        self,
        tenant_id: uuid.UUID,
        *,
        recipient: str,
        request_data: dict[str, Any],
        sign_url: str,
        idempotency_key: str | None = None,
    ) -> bool:
        """Kirim undangan mengisi tanda tangan digital.

        Email ini dikirim lebih dulu, sebelum email persetujuan — approver
        belum bisa menyetujui sebelum tanda tangannya ada.
        """
        from app.modules.notifications import templates

        subject, html, text = templates.signature_request_email(
            request_data, sign_url=sign_url
        )
        return await self._send(
            tenant_id,
            to_email=recipient,
            subject=subject,
            html_body=html,
            text_body=text,
            template="signature_request",
            payload={"ticket_code": request_data.get("ticket_code")},
            idempotency_key=idempotency_key,
        )

    async def send_approval_success(
        self,
        tenant_id: uuid.UUID,
        *,
        recipient: str,
        request_data: dict[str, Any],
        track_url: str,
        download_url: str | None = None,
        additional_url: str | None = None,
        idempotency_key: str | None = None,
    ) -> bool:
        """Kirim pemberitahuan keberhasilan + tautan unduh surat ke pemohon."""
        from app.modules.notifications import templates

        subject, html, text = templates.approval_success_email(
            request_data,
            track_url=track_url,
            download_url=download_url,
            additional_url=additional_url,
        )
        return await self._send(
            tenant_id,
            to_email=recipient,
            subject=subject,
            html_body=html,
            text_body=text,
            template="approval_success",
            payload={"ticket_code": request_data.get("ticket_code")},
            idempotency_key=idempotency_key,
        )

    async def send_additional_items(
        self,
        tenant_id: uuid.UUID,
        *,
        recipient: str,
        request_data: dict[str, Any],
        track_url: str,
        reason: str | None = None,
        approved: list[dict[str, Any]] | None = None,
        rejected: list[dict[str, Any]] | None = None,
    ) -> bool:
        """Kirim hasil penambahan alat/bahan ke pemohon."""
        from app.modules.notifications import templates

        subject, html, text = templates.additional_items_email(
            request_data,
            track_url=track_url,
            reason=reason,
            approved=approved,
            rejected=rejected,
        )
        return await self._send(
            tenant_id,
            to_email=recipient,
            subject=subject,
            html_body=html,
            text_body=text,
            template="additional_items",
            payload={"ticket_code": request_data.get("ticket_code")},
            idempotency_key=(
                f"additional_items:{request_data.get('ticket_code')}:"
                f"{request_data.get('revision_no')}:{recipient}"
            ),
        )

    async def send_test(
        self,
        tenant_id: uuid.UUID,
        *,
        recipient: str,
    ) -> bool:
        """Kirim email uji coba untuk memverifikasi konfigurasi SMTP."""
        from app.modules.notifications import templates

        base_url = await public_base_url(tenant_id)
        subject, html, text = templates.test_email(base_url)
        return await self._send(
            tenant_id,
            to_email=recipient,
            subject=subject,
            html_body=html,
            text_body=text,
            template="test",
        )

    # ------------------------------------------------------------ in-app

    async def notify_in_app(
        self,
        tenant_id: uuid.UUID,
        *,
        user_id: uuid.UUID,
        title: str,
        body: str,
        category: str = "general",
        link: str | None = None,
        idempotency_key: str | None = None,
    ) -> bool:
        """Buat notifikasi in-app untuk seorang pengguna.

        Notifikasi yang sama sekaligus diteruskan ke browser pengguna lewat
        Web Push — selama ia mengaktifkan notifikasi browser.
        """
        key = idempotency_key or f"in_app:{user_id}:{category}:{uuid.uuid4().hex}"
        sent = await self._enqueue_and_flush(
            tenant_id,
            channel=CHANNEL_IN_APP,
            recipient=str(user_id),
            template=category[:60],
            payload={
                "title": title,
                "body": body,
                "category": category,
                "link": link,
            },
            idempotency_key=key,
            recipient_user_id=user_id,
        )
        if sent:
            await self._enqueue_push(
                tenant_id,
                user_id=user_id,
                title=title,
                body=body,
                category=category,
                link=link,
            )
        return sent

    async def _enqueue_push(
        self,
        tenant_id: uuid.UUID,
        *,
        user_id: uuid.UUID,
        title: str,
        body: str,
        category: str,
        link: str | None,
    ) -> None:
        """Teruskan notifikasi ke seluruh subscription Web Push milik pengguna."""
        from app.modules.notifications.push import push_enabled
        from app.modules.notifications.repository import (
            InAppNotificationRepository,
            PushSubscriptionRepository,
        )

        if not push_enabled():
            return

        subscriptions = await PushSubscriptionRepository(self.db).list_for_user(
            tenant_id, user_id
        )
        if not subscriptions:
            return

        # Id notifikasi in-app dipakai sebagai bagian idempotency key push
        # supaya pesan yang sama tidak terkirim dua kali ke subscription sama.
        rows, _ = await InAppNotificationRepository(self.db).list_for_user(
            tenant_id, user_id, limit=1
        )
        if not rows:
            return
        notification_id = rows[0].id

        for subscription in subscriptions:
            try:
                await self._enqueue_and_flush(
                    tenant_id,
                    channel=CHANNEL_PUSH,
                    recipient=str(subscription.id),
                    template=category[:60],
                    payload={
                        "subscription_id": str(subscription.id),
                        "notification_id": str(notification_id),
                        "title": title,
                        "body": body,
                        "category": category,
                        "link": link,
                    },
                    idempotency_key=f"push:{notification_id}:{subscription.id}",
                    recipient_user_id=user_id,
                )
            except Exception:  # noqa: BLE001 - push tidak boleh menggagalkan alur
                logger.warning(
                    "Gagal mengirim push ke subscription %s", subscription.id
                )

    # ------------------------------------------------------------ web push

    async def subscribe_push(
        self,
        tenant_id: uuid.UUID,
        *,
        user_id: uuid.UUID,
        endpoint: str,
        p256dh: str,
        auth_secret: str,
        user_agent: str | None = None,
    ) -> dict[str, Any]:
        """Daftarkan subscription Web Push milik seorang pengguna."""
        from app.modules.notifications.repository import PushSubscriptionRepository

        row = await PushSubscriptionRepository(self.db).upsert(
            tenant_id=tenant_id,
            user_id=user_id,
            endpoint=endpoint,
            p256dh=p256dh,
            auth_secret=auth_secret,
            user_agent=user_agent,
        )
        await self.db.flush()
        return serialize_push_subscription(row)

    async def unsubscribe_push(
        self,
        tenant_id: uuid.UUID,
        *,
        user_id: uuid.UUID,
        endpoint: str,
    ) -> bool:
        """Cabut subscription Web Push milik seorang pengguna."""
        from app.modules.notifications.repository import PushSubscriptionRepository

        repo = PushSubscriptionRepository(self.db)
        row = await repo.find_by_endpoint(tenant_id, user_id, endpoint)
        if row is None:
            return False
        await repo.deactivate(row.id, reason="Dicabut oleh pengguna.")
        return True

    async def list_push_subscriptions(
        self, tenant_id: uuid.UUID, *, user_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        """Daftar subscription Web Push milik seorang pengguna."""
        from app.modules.notifications.repository import PushSubscriptionRepository

        rows = await PushSubscriptionRepository(self.db).list_for_user(
            tenant_id, user_id, only_active=False
        )
        return [serialize_push_subscription(row) for row in rows]

    async def notify_whatsapp(
        self,
        tenant_id: uuid.UUID,
        *,
        recipient: str,
        message: str,
        template: str = "whatsapp",
        idempotency_key: str | None = None,
    ) -> bool:
        """Kirim (atau antre) pesan WhatsApp."""
        key = idempotency_key or f"wa:{recipient}:{template}:{uuid.uuid4().hex}"
        return await self._enqueue_and_flush(
            tenant_id,
            channel=CHANNEL_WHATSAPP,
            recipient=recipient,
            template=template,
            payload={"message": message},
            idempotency_key=key,
        )


def _unique_email_key(template: str, recipient: str) -> str:
    """Idempotency key unik per pemanggilan email.

    Unik disengaja: tombol "kirim ulang" pada modul pengajuan harus tetap
    mengirim ulang pesan. Dedup berbasis konten dilakukan pemanggil dengan
    ``idempotency_key`` eksplisit.
    """
    return f"{template}:{recipient}:{uuid.uuid4().hex}"[:180]
