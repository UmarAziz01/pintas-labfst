"""Pengiriman email transaksional lewat SMTP.

Konfigurasi diambil dari override platform/tenant (``app_config``) supaya
admin bisa mengatur SMTP dari UI tanpa restart backend. Bila SMTP belum
dikonfigurasi, pengiriman dilewati (bukan error) — fitur email tidak boleh
menghentikan alur pengajuan.
"""

import asyncio
import logging
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from typing import Any

from app.core.app_config import runtime_config
from app.core.config import settings

logger = logging.getLogger(__name__)

#: Key konfigurasi yang dipakai untuk mengirim email via SMTP.
SMTP_KEYS: list[str] = [
    "smtp.host",
    "smtp.port",
    "smtp.user",
    "smtp.pass",
    "smtp.secure",
    "smtp.from_name",
    "smtp.from_email",
    "smtp.reply_to_name",
]

#: Timeout koneksi SMTP (detik).
SMTP_TIMEOUT_SECONDS = 20


class MailNotConfiguredError(RuntimeError):
    """SMTP belum dikonfigurasi sehingga email tidak bisa dikirim."""


@dataclass(frozen=True)
class SmtpConfig:
    """Konfigurasi SMTP hasil resolusi override."""

    host: str
    port: int
    user: str
    password: str
    use_tls: bool
    from_name: str
    from_email: str
    reply_to_name: str

    @property
    def is_configured(self) -> bool:
        """SMTP siap dipakai bila host dan alamat pengirim tersedia."""
        return bool(self.host and self.from_email)


async def load_smtp_config(tenant_id: Any | None = None) -> SmtpConfig:
    """Baca konfigurasi SMTP efektif untuk satu tenant."""
    values = await runtime_config.effective_map(SMTP_KEYS, tenant_id)
    try:
        port = int(values.get("smtp.port") or 587)
    except (TypeError, ValueError):
        port = 587
    return SmtpConfig(
        host=str(values.get("smtp.host") or "").strip(),
        port=port,
        user=str(values.get("smtp.user") or "").strip(),
        password=str(values.get("smtp.pass") or ""),
        use_tls=bool(values.get("smtp.secure")),
        from_name=str(values.get("smtp.from_name") or "").strip(),
        from_email=str(values.get("smtp.from_email") or "").strip(),
        reply_to_name=str(values.get("smtp.reply_to_name") or "").strip(),
    )


def _msgid_domain(from_email: str) -> str:
    """Domain untuk header Message-ID — diambil dari domain alamat pengirim."""
    _, _, domain = from_email.rpartition("@")
    return domain or None


def build_message(
    config: SmtpConfig,
    *,
    to_email: str,
    subject: str,
    html_body: str,
    text_body: str,
    reply_to_email: str | None = None,
) -> EmailMessage:
    """Susun objek email siap kirim."""
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = (
        f"{config.from_name} <{config.from_email}>"
        if config.from_name
        else config.from_email
    )
    message["To"] = to_email
    # Gmail memasukkan email tanpa header Date dan Message-ID ke spam.
    message["Date"] = formatdate(localtime=True)
    message["Message-ID"] = make_msgid(domain=_msgid_domain(config.from_email))
    reply_to = reply_to_email or config.from_email
    if reply_to:
        message["Reply-To"] = (
            f"{config.reply_to_name} <{reply_to}>" if config.reply_to_name else reply_to
        )
    message.set_content(text_body)
    message.add_alternative(html_body, subtype="html")
    return message


def _send_sync(config: SmtpConfig, message: EmailMessage) -> None:
    """Kirim email secara sinkron (dijalankan di thread pool)."""
    with smtplib.SMTP(config.host, config.port, timeout=SMTP_TIMEOUT_SECONDS) as server:
        if config.use_tls:
            server.starttls()
            server.ehlo()
        if config.user:
            server.login(config.user, config.password)
        server.send_message(message)


async def send_email(
    config: SmtpConfig,
    *,
    to_email: str,
    subject: str,
    html_body: str,
    text_body: str,
    reply_to_email: str | None = None,
) -> None:
    """Kirim email tanpa memblokir event loop."""
    if not config.is_configured:
        raise MailNotConfiguredError("SMTP belum dikonfigurasi.")
    message = build_message(
        config,
        to_email=to_email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        reply_to_email=reply_to_email,
    )
    await asyncio.to_thread(_send_sync, config, message)


async def public_base_url(tenant_id: Any | None = None) -> str:
    """URL frontend publik — dipakai untuk menyusun tautan di dalam email."""
    values = await runtime_config.effective_map(["app.url"], tenant_id)
    base = str(values.get("app.url") or "").strip()
    return base.rstrip("/") or settings.FRONTEND_BASE_URL.rstrip("/")


async def public_api_base_url(tenant_id: Any | None = None) -> str:
    """URL API publik — untuk tautan ke endpoint backend.

    Frontend dan API disajikan pada host yang sama, jadi path API
    (``/api/v1``) ditambahkan ke URL frontend. Tanpa prefiks ini, tautan
    yang dibuat backend jatuh ke routing SPA dan tampil sebagai 404.
    """
    base = await public_base_url(tenant_id)
    prefix = settings.API_V1_PREFIX.strip("/")
    return f"{base}/{prefix}" if prefix else base
