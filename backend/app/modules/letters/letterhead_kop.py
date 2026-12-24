"""Penyusun kop surat dan latar halaman.

Kop surat resmiLaboratorium mengikuti standar dokumen: logo kiri (UINSA),
logo kanan (Laboratorium), teks instansi di tengah, lalu garis pemisah.
Latar halaman memakai logo laboratorium sebagai watermark.

Gambar disisipkan sebagai data URI PNG supaya konverter HTML ke PDF tidak
perlu mengambil berkas dari object storage — sekaligus menjaga warna logo
tetap utuh (SVG yang dirender oleh LibreOffice bisa berubah menjadi blok
hitam).
"""

from __future__ import annotations

from dataclasses import dataclass

from app.core.config import settings
from app.modules.letters.letter_images import prepare_logo, prepare_watermark

#: Teks kop bawaan mengikuti standar kop laboratorium kampus II.
DEFAULT_KOP_HTML = (
    "<div class=\"letterhead-text\">"
    "<strong>KEMENTERIAN AGAMA</strong><br />"
    "<strong>UNIVERSITAS ISLAM NEGERI SUNAN AMPEL SURABAYA</strong><br />"
    "<strong>FAKULTAS SAINS DAN TEKNOLOGI</strong><br />"
    "<strong>LABORATORIUM</strong><br />"
    "Kampus II UIN Sunan Ampel, Jl. Dr. Ir. H. Soekarno No. 682 "
    "Surabaya 60294 Telp. 082140762545"
    "</div>"
)


@dataclass(frozen=True, slots=True)
class LetterheadAssets:
    """Aset visual kop surat yang sudah siap disisipkan ke HTML."""

    kop_html: str = ""
    background_data_uri: str | None = None


def _logo_raster_height() -> int:
    """Tinggi render SVG logo, tiga kali ukuran tampil supaya tetap tajam."""
    return settings.LETTER_LOGO_HEIGHT_PX * 3


def _logo_tag(data_uri: str | None, alt: str) -> str:
    """Buat tag ``<img>`` logo dengan ukuran tetap dari config.

    Ukuran ditulis sebagai gaya CSS. WeasyPrint mengabaikan atribut
    ``width``/``height`` pada ``<img>`` dan memakai ukuran asli gambar, jadi
    logo tanpa sizing CSS tampil sebesar berkas aslinya.
    """
    if not data_uri:
        return ""
    return (
        f'<img src="{data_uri}" alt="{alt}"'
        f' style="width:{settings.LETTER_LOGO_WIDTH_PX}px;'
        f'height:{settings.LETTER_LOGO_HEIGHT_PX}px"'
        f'width:auto;height:auto;object-fit:contain" />'
    )


async def build_letterhead_assets(
    *,
    logo_left_url: str | None,
    logo_right_url: str | None,
    watermark_url: str | None,
    html_template: str | None,
    tenant_name: str | None,
    letterhead_name: str | None = None,
) -> LetterheadAssets:
    """Susun HTML kop surat dan latar watermark.

    ``watermark_url`` kosong memakai logo kanan sebagai watermark, sebab
    logo laboratory berada di sisi kanan kop.
    """
    left_logo = await prepare_logo(logo_left_url, height=_logo_raster_height())
    right_logo = await prepare_logo(logo_right_url, height=_logo_raster_height())

    kop_text = (html_template or "").strip()
    if not kop_text:
        kop_text = DEFAULT_KOP_HTML
    kop_text = kop_text.replace(
        "{{tenant_name}}", tenant_name or letterhead_name or ""
    )

    kop_html = (
        '<table class="kop" width="100%" cellspacing="0" cellpadding="0">'
        "<tr>"
        f'<td class="kop-logo" style="width:{settings.LETTER_LOGO_WIDTH_PX + 10}px" '
        'align="left">'
        f"{_logo_tag(left_logo.data_uri if left_logo else None, 'Logo kiri')}</td>"
        f'<td class="kop-text" align="center">{kop_text}</td>'
        f'<td class="kop-logo" style="width:{settings.LETTER_LOGO_WIDTH_PX + 10}px" '
        'align="right">'
        f"{_logo_tag(right_logo.data_uri if right_logo else None, 'Logo kanan')}</td>"
        "</tr></table><hr />"
    )

    watermark_source = watermark_url or logo_right_url or logo_left_url
    watermark = await prepare_watermark(watermark_source)

    return LetterheadAssets(
        kop_html=kop_html,
        background_data_uri=watermark.data_uri if watermark else None,
    )


__all__ = ["DEFAULT_KOP_HTML", "LetterheadAssets", "build_letterhead_assets"]
