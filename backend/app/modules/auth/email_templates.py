"""Template email untuk pemulihan password.

Dimuat di modul auth sendiri (bukan di ``app.modules.notifications``) supaya
modul notifikasi tetap bebas diubah agent lain. Format email mengikuti gaya
modul notifications: ``(subject, html, text)``.
"""

from typing import Any

_BASE_STYLE = (
    "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;"
    "background:#f4f5f7;padding:24px;"
)
_CARD_STYLE = (
    "max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;"
    "border:1px solid #e5e7eb;overflow:hidden;"
)
_BUTTON = (
    "display:inline-block;padding:11px 22px;border-radius:8px;font-weight:600;"
    "font-size:14px;text-decoration:none;"
)


def _escape(value: Any) -> str:
    """Loloskan nilai yang berasal dari input pengguna sebelum masuk HTML."""
    text = "" if value is None else str(value)
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def password_reset_email(
    data: dict[str, Any],
    *,
    reset_url: str,
    expires_minutes: int = 60,
) -> tuple[str, str, str]:
    """Email tautan pemulihan password."""
    recipient = _escape(data.get("full_name") or data.get("email"))
    subject = "Pemulihan Password — Lab-FST"

    text_body = (
        f"Hallo {recipient},\n\n"
        "Kami menerima permintaan pemulihan password untuk akun Anda.\n\n"
        "Gunakan tautan berikut untuk membuat password baru:\n"
        f"{reset_url}\n\n"
        f"Tautan berlaku {expires_minutes} menit dan hanya bisa dipakai sekali.\n"
        "Bila Anda tidak meminta pemulihan password, abaikan email ini — "
        "password Anda tidak berubah.\n"
    )

    html_body = f"""
    <div style="{_BASE_STYLE}">
      <div style="{_CARD_STYLE}">
        <div style="background:#1d4ed8;padding:18px 24px;">
          <div style="color:#ffffff;font-size:15px;font-weight:700;">
            Pemulihan Password
          </div>
          <div style="color:#dbeafe;font-size:12px;margin-top:2px;">
            Lab-FST · Sistem Manajemen Laboratorium
          </div>
        </div>
        <div style="padding:22px 24px;color:#111827;font-size:14px;line-height:1.6;">
          <p style="margin:0 0 14px;">
            Halo <strong>{recipient}</strong>,<br />
            kami menerima permintaan pemulihan password untuk akun Anda.
          </p>
          <div style="text-align:center;margin:22px 0 6px;">
            <a href="{_escape(reset_url)}" style="{_BUTTON}background:#1d4ed8;color:#ffffff;">
              Buat Password Baru
            </a>
          </div>
          <p style="margin:16px 0 0;color:#6b7280;font-size:12px;">
            Tautan berlaku {expires_minutes} menit dan hanya bisa dipakai sekali.
            Bila Anda tidak meminta pemulihan password, abaikan email ini —
            password Anda tidak berubah.
          </p>
        </div>
      </div>
    </div>
    """
    return subject, html_body, text_body
