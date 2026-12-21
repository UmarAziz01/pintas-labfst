"""Notifikasi Web Push (VAPID) ke browser pengguna.

Pengguna mengaktifkan notifikasi browser dari sisi klien: browser mendaftarkan
sebuah *push subscription* ke backend, lalu backend meneruskan notifikasi ke
subscription itu lewat endpoint push milik browser (push service seperti FCM,
Mozilla, atau push service Apple).

Kunci VAPID dibaca dari konfigurasi:

``VAPID_PUBLIC_KEY``
    Kunci publik base64url — dikirim ke browser saat subscription dibuat.

``VAPID_PRIVATE_KEY``
    Kunci privat base64url — hanya dipakai server untuk menandatangani
    permintaan push.

``VAPID_SUBJECT``
    Kontak pemilik kunci, format ``mailto:...`` (wajib oleh spesifikasi).
"""

import asyncio
import base64
import json
import logging
from typing import Any

from py_vapid import Vapid
from pywebpush import WebPushException, webpush

from app.core.config import settings

logger = logging.getLogger(__name__)

#: Umur pesan push yang diizinkan push service (detik). 24 jam supaya pesan
#: tetap sampai walau perangkat sedang offline sebentar.
PUSH_TTL_SECONDS = 86400

#: Batas waktu satu percobaan kirim push (detik).
PUSH_TIMEOUT_SECONDS = 20


class PushNotConfiguredError(RuntimeError):
    """Kunci VAPID belum dikonfigurasi di server."""


def _b64url_decode(raw: str) -> bytes:
    padding = "=" * (-len(raw) % 4)
    return base64.urlsafe_b64decode(raw + padding)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def generate_vapid_keys() -> tuple[str, str]:
    """Buat pasangan kunci VAPID baru.

    Mengembalikan ``(private_key, public_key)`` dalam format base64url tanpa
    padding — format yang sama dengan yang dipakai browser
    (``applicationServerKey``).
    """
    vapid = Vapid()
    vapid.generate_keys()
    private_raw = vapid.private_key.private_numbers().private_value.to_bytes(32, "big")
    private_b64 = _b64url_encode(private_raw)
    return private_b64, public_key_from_private(private_b64)


def public_key_from_private(private_key: str) -> str:
    """Turunkan kunci publik VAPID dari kunci privat base64url."""
    vapid = Vapid.from_raw(private_key.encode("utf-8"))
    numbers = vapid.private_key.public_key().public_numbers()
    # Titik kurva tidak tertekan dalam format uncompressed (0x04 || X || Y).
    point = b"\x04" + numbers.x.to_bytes(32, "big") + numbers.y.to_bytes(32, "big")
    return _b64url_encode(point)


def push_enabled() -> bool:
    """Apakah Web Push siap dipakai di server ini."""
    return bool(settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY)


def require_vapid() -> Vapid:
    """Bangun objek VAPID dari konfigurasi, atau lempar error bila belum ada."""
    if not push_enabled():
        raise PushNotConfiguredError("Kunci VAPID belum dikonfigurasi di server.")
    return Vapid.from_raw(settings.VAPID_PRIVATE_KEY.encode("utf-8"))


def send_push_notification(
    *,
    endpoint: str,
    p256dh: str,
    auth_secret: str,
    title: str,
    body: str,
    link: str | None = None,
    category: str = "general",
    notification_id: str | None = None,
) -> None:
    """Kirim satu pesan push terenkripsi ke push service.

    Fungsi sinkron (memakai ``requests``) — pemanggil async wajib memanggilnya
    lewat ``asyncio.to_thread``.
    """
    vapid = require_vapid()
    payload = json.dumps(
        {
            "title": title,
            "body": body,
            "link": link,
            "category": category,
            "notification_id": notification_id,
        }
    )
    webpush(
        subscription_info={
            "endpoint": endpoint,
            "keys": {"p256dh": p256dh, "auth": auth_secret},
        },
        data=payload,
        vapid_private_key=vapid,
        vapid_claims={"sub": settings.VAPID_SUBJECT},
        ttl=PUSH_TTL_SECONDS,
        timeout=PUSH_TIMEOUT_SECONDS,
    )


async def send_push_notification_async(**kwargs: Any) -> None:
    """Pembungkus async untuk :func:`send_push_notification`."""
    await asyncio.to_thread(send_push_notification, **kwargs)


def is_subscription_gone(exc: WebPushException) -> bool:
    """Apakah error push berarti subscription sudah tidak berlaku.

    Push service mengembalikan 404/410 bila browser membatalkan subscription
    atau device sudah tidak dikenal — subscription seperti ini harus dibuang.
    """
    status = exc.status_code
    return status in (404, 410)
