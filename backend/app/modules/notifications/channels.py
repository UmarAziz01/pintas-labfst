"""Pengirim multi-kanal untuk outbox notifikasi.

Kanal yang didukung:

``email``
    SMTP (lihat :mod:`app.modules.notifications.mailer`).

``whatsapp``
    Menghasilkan tautan dalam (``wa.me``). Pengiriman nyata membutuhkan
    gateway/proxy WhatsApp Business — tanpa gateway, kode hanya membangun
    tautan dalam yang bisa dibuka pengguna (atau dikirim sebagai tautan di
    email/in-app).

``telegram``
    Panggilan HTTP nyata ke Telegram Bot API.

``in_app``
    Menulis baris notifikasi ke tabel ``notifications``.
"""

import logging
import urllib.parse
from typing import Any

import httpx

from app.core.app_config import runtime_config
from app.core.config import settings
from app.modules.notifications.models import (
    CHANNEL_EMAIL,
    CHANNEL_TELEGRAM,
    CHANNEL_WHATSAPP,
)

logger = logging.getLogger(__name__)

#: Timeout HTTP untuk panggilan ke Telegram (detik).
TELEGRAM_TIMEOUT_SECONDS = 20

#: Prefix tautan dalam WhatsApp.
WHATSAPP_DEEP_LINK_BASE = "https://wa.me/"


class ChannelDeliveryError(RuntimeError):
    """Kanal gagal mengirim pesan."""


def normalize_phone(raw: str | None, *, default_country_code: str = "62") -> str:
    """Normalisasi nomor telepon menjadi format internasional tanpa ``+``.

    Strip semua karakter non-digit. Numbering lokal (``08xx``) diubah dengan
    mengganti nol di depan menjadi kode negara (``62`` untuk Indonesia).
    """
    digits = "".join(ch for ch in (raw or "") if ch.isdigit())
    if not digits:
        return ""
    if digits.startswith("0"):
        digits = f"{default_country_code}{digits[1:]}"
    return digits


def build_whatsapp_deep_link(
    phone: str | None,
    message: str = "",
    *,
    default_country_code: str = "62",
) -> str:
    """Bangun tautan dalam WhatsApp (``https://wa.me/<nomor>?text=...``)."""
    number = normalize_phone(phone, default_country_code=default_country_code)
    if not number:
        return ""
    url = f"{WHATSAPP_DEEP_LINK_BASE}{number}"
    if message:
        url = f"{url}?text={urllib.parse.quote(message)}"
    return url


async def _telegram_token() -> str:
    """Ambil token bot Telegram (override runtime bila tersedia)."""
    try:
        values = await runtime_config.effective_map(["telegram.bot_token"])
        token = str(values.get("telegram.bot_token") or "").strip()
    except Exception:  # noqa: BLE001 - konfigurasi tidak boleh mematikan worker
        token = ""
    return token or (settings.TELEGRAM_BOT_TOKEN or "").strip()


async def _whatsapp_gateway() -> tuple[str, str]:
    """Ambil (url, token) gateway WhatsApp dari konfigurasi runtime."""
    try:
        values = await runtime_config.effective_map(
            ["whatsapp.api_url", "whatsapp.api_token"]
        )
    except Exception:  # noqa: BLE001
        values = {}
    url = str(values.get("whatsapp.api_url") or "").strip() or (
        settings.WHATSAPP_API_URL or ""
    ).strip()
    token = str(values.get("whatsapp.api_token") or "").strip() or (
        settings.WHATSAPP_API_TOKEN or ""
    ).strip()
    return url, token


async def send_email_channel(
    *,
    tenant_id: Any,
    recipient: str,
    payload: dict[str, Any],
) -> None:
    """Kirim email via SMTP sesuai payload hasil render template."""
    from app.modules.notifications.mailer import (
        MailNotConfiguredError,
        load_smtp_config,
        send_email,
    )

    subject = str(payload.get("subject") or "")
    html_body = str(payload.get("html_body") or "")
    text_body = str(payload.get("text_body") or "")
    if not subject:
        raise ChannelDeliveryError("Payload email tidak memiliki subject.")

    config = await load_smtp_config(tenant_id)
    if not config.is_configured:
        raise MailNotConfiguredError("SMTP belum dikonfigurasi.")
    await send_email(
        config,
        to_email=recipient,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        reply_to_email=payload.get("reply_to_email"),
    )


async def send_whatsapp_channel(
    *,
    tenant_id: Any,
    recipient: str,
    payload: dict[str, Any],
) -> str:
    """Kirim lewat WhatsApp; kembalikan tautan dalam yang dibangun.

    Bila gateway WhatsApp Business dikonfigurasi, permintaan dikirim ke
    gateway tersebut. Tanpa gateway, fungsi tetap mengembalikan tautan dalam
    (``wa.me``) sehingga pemanggil dapat menyalinnya ke kanal lain.
    """
    message = str(payload.get("message") or payload.get("text_body") or "")
    deep_link = build_whatsapp_deep_link(recipient, message)
    if not deep_link:
        raise ChannelDeliveryError("Nomor WhatsApp penerima tidak valid.")

    gateway_url, gateway_token = await _whatsapp_gateway()
    if not gateway_url:
        logger.info(
            "WhatsApp tanpa gateway; tautan dalam dibuat: %s", deep_link
        )
        return deep_link

    headers = {"Content-Type": "application/json"}
    if gateway_token:
        headers["Authorization"] = f"Bearer {gateway_token}"
    try:
        async with httpx.AsyncClient(timeout=TELEGRAM_TIMEOUT_SECONDS) as client:
            response = await client.post(
                gateway_url,
                json={"to": recipient, "message": message, "deep_link": deep_link},
                headers=headers,
            )
            response.raise_for_status()
    except Exception as exc:  # noqa: BLE001
        raise ChannelDeliveryError(f"Gagal mengirim WhatsApp: {exc}") from exc
    return deep_link


async def send_telegram_channel(
    *,
    tenant_id: Any,
    recipient: str,
    payload: dict[str, Any],
) -> str:
    """Kirim pesan lewat Telegram Bot API (HTTP nyata)."""
    token = await _telegram_token()
    if not token:
        raise ChannelDeliveryError("Token bot Telegram belum dikonfigurasi.")
    text = str(payload.get("message") or payload.get("text_body") or "")
    if not text:
        raise ChannelDeliveryError("Pesan Telegram kosong.")

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=TELEGRAM_TIMEOUT_SECONDS) as client:
            response = await client.post(
                url,
                json={"chat_id": recipient, "text": text},
            )
            response.raise_for_status()
    except Exception as exc:  # noqa: BLE001
        raise ChannelDeliveryError(f"Gagal mengirim Telegram: {exc}") from exc
    return text


async def send_in_app_channel(
    *,
    db: Any,
    tenant_id: Any,
    recipient: str,
    recipient_user_id: Any,
    payload: dict[str, Any],
) -> str:
    """Tulis notifikasi in-app untuk pengguna."""
    from app.modules.notifications.repository import InAppNotificationRepository

    if recipient_user_id is None:
        raise ChannelDeliveryError("Notifikasi in-app membutuhkan recipient_user_id.")
    row = await InAppNotificationRepository(db).create(
        tenant_id=tenant_id,
        user_id=recipient_user_id,
        title=str(payload.get("title") or "Notifikasi"),
        body=str(payload.get("body") or payload.get("text_body") or ""),
        category=str(payload.get("category") or "general"),
        link=payload.get("link"),
    )
    # Tab yang sedang terbuka menerima notifikasi ini seketika lewat SSE —
    # tanpa perlu menunggu polling.
    from app.modules.notifications.stream import publish_notification_event

    await publish_notification_event(
        tenant_id,
        recipient_user_id,
        {
            "id": str(row.id),
            "title": row.title,
            "body": row.body,
            "category": row.category,
            "link": row.link,
            "is_read": row.is_read,
            "created_at": row.created_at.isoformat() if row.created_at else None,
        },
    )
    return recipient


async def send_push_channel(
    *,
    db: Any,
    tenant_id: Any,
    recipient: str,
    payload: dict[str, Any],
) -> str:
    """Kirim notifikasi Web Push ke subscription browser.

    ``recipient`` adalah id baris ``push_subscriptions``. Bila push service
    menyatakan subscription sudah tidak berlaku (404/410), subscription
    dimatikan agar tidak dikirimi lagi.
    """
    import uuid

    from pywebpush import WebPushException

    from app.modules.notifications.push import (
        is_subscription_gone,
        send_push_notification_async,
    )
    from app.modules.notifications.repository import PushSubscriptionRepository

    raw_id = payload.get("subscription_id") or recipient
    try:
        subscription_id = uuid.UUID(str(raw_id))
    except ValueError as exc:
        raise ChannelDeliveryError("Subscription push tidak valid.") from exc

    repo = PushSubscriptionRepository(db)
    row = await repo.get(subscription_id)
    if row is None or not row.is_active:
        return "Subscription push tidak aktif."

    try:
        await send_push_notification_async(
            endpoint=row.endpoint,
            p256dh=row.p256dh,
            auth_secret=row.auth_secret,
            title=str(payload.get("title") or "Notifikasi"),
            body=str(payload.get("body") or ""),
            link=payload.get("link"),
            category=str(payload.get("category") or "general"),
            notification_id=payload.get("notification_id"),
        )
    except WebPushException as exc:
        if is_subscription_gone(exc):
            await repo.deactivate(subscription_id, reason=str(exc))
            return "Subscription push dicabut browser."
        await repo.mark_failure(subscription_id, reason=str(exc))
        raise ChannelDeliveryError(f"Gagal mengirim push: {exc}") from exc
    return "ok"


#: Dispatcher kanal -> fungsi pengirim.
CHANNEL_SENDERS = {
    CHANNEL_EMAIL: send_email_channel,
    CHANNEL_WHATSAPP: send_whatsapp_channel,
    CHANNEL_TELEGRAM: send_telegram_channel,
}
