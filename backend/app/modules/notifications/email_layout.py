"""Satu sumber layout untuk seluruh email transaksional.

Semua email memakai kerangka yang sama: latar luar, kartu putih, header logo
berlatar terang, pita judul berwarna, isi, tombol aksi, penutup instansi,
dan kaki. Template per email hanya mengisi bagian-bagian itu — tidak ada
HTML yang ditulis ulang per template, sehingga perubahan tampilan cukup
dilakukan di satu tempat.
"""

from __future__ import annotations

from typing import Any

#: Palet warna yang dipakai semua email.
BRAND: dict[str, str] = {
    "primary": "#0f766e",
    "primary_soft": "#ccfbf1",
    "primary_border": "#99f6e4",
    "info": "#1d4ed8",
    "info_soft": "#dbeafe",
    "warning": "#b45309",
    "warning_soft": "#fde68a",
    "danger": "#b91c1c",
    "danger_soft": "#fee2e2",
    "text": "#111827",
    "text_secondary": "#374151",
    "muted": "#6b7280",
    "border": "#e5e7eb",
    "surface": "#f3f4f6",
    "surface_tint": "#f0fdfa",
    "card": "#ffffff",
}

#: Warna header sesuai jenis email: (warna pita, warna teks aksen/subjudul).
ACCENTS: dict[str, tuple[str, str]] = {
    "primary": (BRAND["primary"], BRAND["primary_soft"]),
    "info": (BRAND["info"], BRAND["info_soft"]),
    "warning": (BRAND["warning"], BRAND["warning_soft"]),
    "danger": (BRAND["danger"], BRAND["danger_soft"]),
}

#: Nama produk yang tampil di bawah logo.
PRODUCT_NAME = "Lab-FST · Sistem Manajemen Laboratorium"

#: Penutup resmi instansi yang tampil di setiap email.
SIGN_OFF_TITLE = "Hormat kami,"
SIGN_OFF_ORG = "Laboratorium Fakultas Sains dan Teknologi"
SIGN_OFF_ADDRESS = "Gedung Terpadu Lantai 5, Fakultas Sains dan Teknologi"

_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif"


def escape(value: Any) -> str:
    """Loloskan nilai yang berasal dari input pengguna sebelum masuk HTML."""
    text = "" if value is None else str(value)
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def detail_rows(pairs: list[tuple[str, Any]]) -> str:
    """Baris label/nilai pada tabel detail pengajuan (ramah mobile)."""
    cells: list[str] = []
    for label, value in pairs:
        if value in (None, ""):
            continue
        cells.append(
            "<tr>"
            '<td class="detail-label" valign="top" '
            f'style="padding:8px 12px 8px 0;color:{BRAND["muted"]};font-size:13px;'
            'width:36%;vertical-align:top;border-bottom:1px solid #e5e7eb;'
            'word-break:break-word;">'
            f"{escape(label)}</td>"
            '<td class="detail-value" valign="top" '
            f'style="padding:8px 0 8px 8px;color:{BRAND["text"]};font-size:13px;'
            'font-weight:600;vertical-align:top;border-bottom:1px solid #e5e7eb;'
            'word-break:break-word;overflow-wrap:anywhere;">'
            f"{escape(value)}</td>"
            "</tr>"
        )
    return "".join(cells)


def detail_table(pairs: list[tuple[str, Any]]) -> str:
    """Tabel detail pengajuan dalam kotak bernuansa lembut."""
    rows = detail_rows(pairs)
    if not rows:
        return ""
    return (
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
        f'style="width:100%;border-collapse:separate;border-spacing:0;margin:0 0 20px;'
        f'background:{BRAND["surface_tint"]};border:1px solid {BRAND["primary_border"]};'
        'border-radius:10px;table-layout:fixed;">'
        '<tr><td style="padding:10px 16px;">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
        'style="width:100%;border-collapse:collapse;table-layout:fixed;">'
        f"{rows}</table>"
        "</td></tr></table>"
    )


def button(label: str, url: str, *, variant: str = "primary") -> str:
    """Tombol aksi yang melebar rapi di layar kecil."""
    styles = {
        "primary": f"background:{BRAND['primary']};color:#ffffff;border:1px solid {BRAND['primary']};",
        "info": f"background:{BRAND['info']};color:#ffffff;border:1px solid {BRAND['info']};",
        "warning": f"background:{BRAND['warning']};color:#ffffff;border:1px solid {BRAND['warning']};",
        "danger": (
            f"background:#ffffff;color:{BRAND['danger']};"
            "border:1px solid #fca5a5;"
        ),
        "outline": (
            f"background:#ffffff;color:{BRAND['primary']};"
            f"border:1px solid {BRAND['primary_border']};"
        ),
    }
    style = (
        "display:inline-block;padding:12px 22px;border-radius:8px;font-weight:600;"
        "font-size:14px;line-height:1.2;text-decoration:none;text-align:center;"
        "box-sizing:border-box;margin:4px 6px;"
        + styles.get(variant, styles["primary"])
    )
    return f'<a href="{escape(url)}" class="btn-action" style="{style}">{escape(label)}</a>'


def actions(buttons: list[tuple[str, str, str]]) -> str:
    """Blok tombol aksi responsif."""
    if not buttons:
        return ""
    rendered = "".join(
        button(label, url, variant=variant) for label, url, variant in buttons
    )
    return (
        '<div style="text-align:center;margin:22px 0 8px;">'
        f"{rendered}</div>"
    )


def note_block(text: str) -> str:
    """Catatan kecil di bawah blok tombol."""
    return (
        f'<p style="margin:18px 0 0;color:{BRAND["muted"]};font-size:12px;'
        f'line-height:1.5;word-break:break-word;">{escape(text)}</p>'
    )


def paragraph(text: str) -> str:
    """Paragraf isi email."""
    return (
        f'<p style="margin:0 0 14px;color:{BRAND["text"]};font-size:14px;'
        f'line-height:1.6;word-break:break-word;overflow-wrap:anywhere;">{text}</p>'
    )


def _logo(url: str, height: int) -> str:
    """Elemen gambar logo di atas latar terang agar selalu kontras."""
    if not url:
        return ""
    return (
        f'<img src="{escape(url)}" alt="" '
        f'style="display:inline-block;border:0;outline:none;text-decoration:none;'
        f'height:{height}px;width:auto;max-width:140px;vertical-align:middle;'
        'margin:0 10px;">'
    )


def header_logos() -> str:
    """Baris logo pada header atas berlatar putih/terang."""
    from app.core.config import settings

    left = settings.EMAIL_HEADER_LOGO_LEFT_URL.strip()
    right = settings.EMAIL_HEADER_LOGO_RIGHT_URL.strip()
    if not left and not right:
        return ""
    height = max(28, min(settings.EMAIL_HEADER_LOGO_HEIGHT, 64))
    imgs = f"{_logo(left, height)}{_logo(right, height)}"
    return (
        '<div style="text-align:center;line-height:0;">'
        f"{imgs}</div>"
    )


def _sign_off_block() -> str:
    """Blok penutup resmi instansi."""
    return (
        '<div style="margin:24px 0 0;padding-top:16px;'
        f'border-top:1px solid {BRAND["border"]};font-size:13px;line-height:1.55;">'
        f'<p style="margin:0 0 4px;color:{BRAND["muted"]};">{escape(SIGN_OFF_TITLE)}</p>'
        f'<p style="margin:0;color:{BRAND["text"]};font-weight:700;">'
        f"{escape(SIGN_OFF_ORG)}</p>"
        f'<p style="margin:2px 0 0;color:{BRAND["text_secondary"]};">'
        f"{escape(SIGN_OFF_ADDRESS)}</p>"
        "</div>"
    )


def render_email(
    *,
    heading: str,
    subtitle: str | None = None,
    body: str,
    action_html: str = "",
    accent: str = "primary",
    note: str | None = None,
    footer: str | None = None,
) -> str:
    """Kerangka email responsif yang dipakai semua template."""
    color, soft = ACCENTS.get(accent, ACCENTS["primary"])
    logos_html = header_logos()
    top_brand_html = (
        '<td class="header-brand" style="background:#f8fafc;padding:20px 24px 16px;'
        f'border-bottom:1px solid {BRAND["border"]};text-align:center;">'
        f"{logos_html}"
        f'<div style="margin-top:10px;color:{BRAND["primary"]};font-size:12px;'
        'font-weight:600;letter-spacing:0.2px;line-height:1.4;">'
        f"{escape(PRODUCT_NAME)}</div>"
        "</td>"
    )
    subtitle_html = (
        f'<div style="color:{soft};font-size:12px;margin-top:4px;line-height:1.4;">'
        f"{escape(subtitle)}</div>"
        if subtitle
        else ""
    )
    note_html = note_block(note) if note else ""
    extra_footer = (
        f'<p style="margin:8px 0 0;color:{BRAND["muted"]};font-size:11px;'
        f'word-break:break-all;">{escape(footer)}</p>'
        if footer
        else ""
    )
    return f"""<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>{escape(heading)}</title>
<style type="text/css">
  body, table, td, a {{ -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }}
  img {{ -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; }}
  @media only screen and (max-width: 600px) {{
    .email-outer {{ padding: 12px 8px !important; }}
    .email-card {{ width: 100% !important; border-radius: 10px !important; }}
    .header-brand {{ padding: 16px 14px 12px !important; }}
    .header-banner {{ padding: 16px !important; }}
    .email-body {{ padding: 18px 16px !important; }}
    .detail-label {{
      display: block !important;
      width: 100% !important;
      padding: 8px 0 2px 0 !important;
      border-bottom: none !important;
      font-size: 12px !important;
    }}
    .detail-value {{
      display: block !important;
      width: 100% !important;
      padding: 0 0 8px 0 !important;
      font-size: 13px !important;
    }}
    .btn-action {{
      display: block !important;
      width: 100% !important;
      margin: 6px 0 !important;
    }}
  }}
</style>
</head>
<body style="margin:0;padding:0;background:{BRAND['surface']};font-family:{_FONT};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
         style="width:100%;border-collapse:collapse;background:{BRAND['surface']};">
    <tr>
      <td class="email-outer" align="center" style="padding:24px 12px;">
        <table role="presentation" class="email-card" width="100%" cellspacing="0" cellpadding="0" border="0"
               style="width:100%;max-width:560px;border-collapse:separate;border-spacing:0;
                      background:{BRAND['card']};border-radius:12px;border:1px solid {BRAND['border']};
                      overflow:hidden;">
          <tr>
            {top_brand_html}
          </tr>
          <tr>
            <td class="header-banner" style="background:{color};padding:18px 24px;text-align:center;">
              <div style="color:#ffffff;font-size:18px;font-weight:700;line-height:1.3;">
                {escape(heading)}
              </div>
              {subtitle_html}
            </td>
          </tr>
          <tr>
            <td class="email-body" style="padding:22px 24px;color:{BRAND['text']};font-size:14px;line-height:1.6;">
              {body}
              {action_html}
              {note_html}
              {_sign_off_block()}
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
               style="width:100%;max-width:560px;border-collapse:collapse;">
          <tr>
            <td style="padding:14px 16px 4px;text-align:center;color:{BRAND['muted']};font-size:11px;line-height:1.5;">
              {escape(SIGN_OFF_ORG)} · {escape(SIGN_OFF_ADDRESS)}
              {extra_footer}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""


__all__ = [
    "ACCENTS",
    "BRAND",
    "PRODUCT_NAME",
    "SIGN_OFF_ADDRESS",
    "SIGN_OFF_ORG",
    "SIGN_OFF_TITLE",
    "actions",
    "button",
    "detail_rows",
    "detail_table",
    "escape",
    "header_logos",
    "note_block",
    "paragraph",
    "render_email",
]
