"""Render HTML surat menjadi PDF memakai WeasyPrint.

WeasyPrint adalah renderer HTML berbasis CSS yang understands ``@page``,
``display: grid``, ``display: flexbox``, dan gambar latar — sehingga blok
tanda tangan (grid), kop surat, serta watermark/logo labored bisa dirender
apa adanya. Jinja2 lebih dulu mengisi isian, baru HTML ini dikonversi.

Konversi berjalan di thread worker karena WeasyPrint bersifat sinkron dan
memakan CPU; pemanggil tidak boleh memblokir event loop.
"""

from __future__ import annotations

import asyncio
import logging

logger = logging.getLogger(__name__)

#: Renderer PDF bawaan (HTML → PDF).
_BACKEND = "weasyprint"


def is_converter_available() -> bool:
    """Apakah WeasyPrint terpasang di lingkungan ini."""
    try:
        import weasyprint  # noqa: F401
    except Exception:  # noqa: BLE001 - pustaka bisa gagal diimpor karena dependensi sistem
        return False
    return True


def _render_sync(html: str, base_url: str | None) -> bytes | None:
    """Konversi HTML → PDF secara sinkron."""
    try:
        from weasyprint import HTML
    except Exception as exc:  # noqa: BLE001 - dependensi pustaka hilang
        logger.warning("WeasyPrint tidak tersedia: %s", exc)
        return None

    try:
        return HTML(string=html, base_url=base_url).write_pdf()
    except Exception as exc:  # noqa: BLE001 - HTML rusak tidak boleh menggagalkan penerbitan
        logger.warning("WeasyPrint gagal mengonversi HTML ke PDF: %s", exc)
        return None


async def render_html_to_pdf(html: str, *, base_url: str | None = None) -> bytes | None:
    """Konversi HTML menjadi PDF.

    Mengembalikan ``None`` bila WeasyPrint tidak tersedia atau konversinya
    gagal — pemanggil lalu memakai konverter cadangan.
    """
    if not (html or "").strip():
        return None
    return await asyncio.to_thread(_render_sync, html, base_url)


__all__ = ["is_converter_available", "render_html_to_pdf"]
