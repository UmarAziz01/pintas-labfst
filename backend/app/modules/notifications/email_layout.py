"""Satu sumber layout untuk seluruh email transaksional.

Semua email memakai kerangka yang sama: latar luar, kartu putih, pita header
berwarna, isi, tombol aksi, dan kaki. Template per email hanya mengisi
bagian-bagian itu — tidak ada HTML yang ditulis ulang per template, sehingga
perubahan tampilan cukup dilakukan di satu tempat.

Gaya ditulis sebagai atribut ``style`` pada elemen, bukan lewat blok
``<style>``: sebagian mail client menyaring blok tersebut sehingga format
yang amazing hilang.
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
    "muted": "#6b7280",
    "border": "#e5e7eb",
    "surface": "#f4f5f7",
    "card": "#ffffff",
}

#: Warna header according to jenis email.
ACCENTS: dict[str, tuple[str, str]] = {
    "primary": (BRAND["primary"], BRAND["primary_soft"]),
    "info": (BRAND["info"], BRAND["info_soft"]),
    "warning": (BRAND["warning"], BRAND["warning_soft"]),
    "danger": (BRAND["danger"], BRAND["danger_soft"]),
}

#: Nama produk yang tampil di pita header.
PRODUCT_NAME = "Lab-FST · Sistem Manajemen Laboratorium"

_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif"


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
    """Baris label/nilai pada tabel detail pengajuan."""
    cells: list[str] = []
    for label, value in pairs:
        if value in (None, ""):
            continue
        cells.append(
            '<tr>'
            '<td style="padding:6px 16px;color:#6b7280;font-size:13px;width:130px;" valign="top">'
            f"{escape(label)}</td>"
            '<td style="padding:6px 16px;color:#111827;font-size:13px;font-weight:600;">'
            f"{escape(value)}</td>"
            "</tr>"
        )
    return "".join(cells)


def detail_table(pairs: list[tuple[str, Any]]) -> str:
    """Tabel detail pengajuan; baris kosong dilewati."""
    rows = detail_rows(pairs)
    if not rows:
        return ""
    return (
        '<table style="width:100%;border-collapse:collapse;margin:0 0 18px;">'
        f"{rows}</table>"
    )


def button(label: str, url: str, *, variant: str = "primary") -> str:
    """Tombol aksi.

    ``variant`` menentukan warna: ``primary``, ``outline``, ``danger``, atau
    ``warning``.
    """
    styles = {
        "primary": f"background:{BRAND['primary']};color:#ffffff;",
        "info": f"background:{BRAND['info']};color:#ffffff;",
        "warning": f"background:{BRAND['warning']};color:#ffffff;",
        "danger": f"background:#ffffff;color:{BRAND['danger']};border:1px solid #fecaca;",
        "outline": (
            f"background:#ffffff;color:{BRAND['primary']};"
            f"border:1px solid {BRAND['primary_border']};"
        ),
    }
    style = (
        "display:inline-block;padding:11px 22px;border-radius:8px;font-weight:600;"
        "font-size:14px;text-decoration:none;"
        + styles.get(variant, styles["primary"])
    )
    return f'<a href="{escape(url)}" style="{style}">{escape(label)}</a>'


def actions(buttons: list[tuple[str, str, str]]) -> str:
    """Blok tombol yang berbaris di tengah."""
    if not buttons:
        return ""
    rendered = " ".join(
        button(label, url, variant=variant) for label, url, variant in buttons
    )
    return f'<div style="text-align:center;margin:22px 0 6px;">{rendered}</div>'


def note_block(text: str) -> str:
    """Catatan kecil di bawah isi email."""
    return (
        '<p style="margin:16px 0 0;color:#6b7280;font-size:12px;">'
        f"{escape(text)}</p>"
    )


def paragraph(text: str) -> str:
    """Paragraf isi email."""
    return f'<p style="margin:0 0 14px;">{text}</p>'


def _logo(url: str, height: int, *, align: str) -> str:
    """Logo pada pita header.

    Gambar memakai ``display:block`` supaya tidak ada celah di bawahnya —
    sebagian mail client menambahkan spasi tak terlihat pada <img> inline.
    """
    if not url:
        return ""
    return (
        f'<img src="{escape(url)}" alt="" '
        f'style="display:block;border:0;height:{height}px;max-width:180px;'
        f'object-fit:contain;text-align:{align};">'
    )


def header_logos() -> str:
    """Baris logo kiri-kanan pada pita header.

    URL logo diambil dari environment (``EMAIL_HEADER_LOGO_LEFT_URL`` dan
    ``EMAIL_HEADER_LOGO_RIGHT_URL``) supaya jenis surat tidak perlu tahu
    dari mana logo berasal.
    """
    from app.core.config import settings

    left = settings.EMAIL_HEADER_LOGO_LEFT_URL.strip()
    right = settings.EMAIL_HEADER_LOGO_RIGHT_URL.strip()
    if not left and not right:
        return ""
    height = max(16, min(settings.EMAIL_HEADER_LOGO_HEIGHT, 96))
    return (
        '<table role="presentation" width="100%" style="width:100%;border-collapse:collapse;">'
        "<tr>"
        f'<td style="padding:0;vertical-align:middle;text-align:left;width:50%;">'
        f"{_logo(left, height, align='left')}</td>"
        f'<td style="padding:0;vertical-align:middle;text-align:right;width:50%;">'
        f"{_logo(right, height, align='right')}</td>"
        "</tr></table>"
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
    """Kerangka email yang dipakai semua template.

    Args:
        heading: judul besar pada pita header.
        subtitle: baris kecil di bawah judul.
        body: isi email (sudah HTML).
        action_html: blok tombol, biasanya dari :func:`actions`.
        accent: warna pita header — ``primary``, ``info``, ``warning``,
            atau ``danger``.
        note: catatan kecil di bawah blok tombol.
        footer: catatan kaki; bila kosong dipakai catatan bawaan.
    """
    color, soft = ACCENTS.get(accent, ACCENTS["primary"])
    logos_html = header_logos()
    logos_block = (
        f'<div style="margin-bottom:14px;">{logos_html}</div>' if logos_html else ""
    )
    subtitle_html = (
        f'<div style="color:{soft};font-size:12px;margin-top:2px;">{escape(subtitle)}</div>'
        if subtitle
        else ""
    )
    note_html = note_block(note) if note else ""
    footer_html = (
        f'<p style="margin:20px 0 0;color:{BRAND["muted"]};font-size:12px;text-align:center;">'
        f"{escape(footer)}</p>"
        if footer
        else ""
    )
    return f"""<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(heading)}</title>
</head>
<body style="margin:0;padding:0;background:{BRAND['surface']};">
    <div style="font-family:{_FONT};background:{BRAND['surface']};padding:24px;">
      <div style="max-width:560px;margin:0 auto;background:{BRAND['card']};border-radius:12px;
                  border:1px solid {BRAND['border']};overflow:hidden;">
        <div style="background:{color};padding:18px 24px;">
          {logos_block}
          <div style="color:#ffffff;font-size:15px;font-weight:700;">{escape(heading)}</div>
          {subtitle_html}
        </div>
        <div style="padding:22px 24px;color:{BRAND['text']};font-size:14px;line-height:1.6;">
          {body}
          {action_html}
          {note_html}
          {footer_html}
        </div>
      </div>
    </div>
</body>
</html>
    """


__all__ = [
    "ACCENTS",
    "BRAND",
    "PRODUCT_NAME",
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
