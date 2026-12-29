"""Rendering surat menjadi PDF dengan QR keaslian.

Surat dirender sebagai HTML (Jinja2) lalu dikonversi menjadi PDF memakai
WeasyPrint — renderer CSS penuh yang menghormati ``@page``, ``display:
grid``, ``display: flexbox``, gambar latar, dan ``position: fixed``.
Karena itu blok tanda tangan dapat disusun sebagai grid, kop surat tetap
menempati tempatnya, dan watermark/logo labored tampil di setiap halaman.

Surat disusun dari beberapa bagian: kop surat (terkunci, dari pengaturan),
blok kendali dokumen (terkunci, dari pengaturan), isi surat, blok tanda
tangan elektronik, dan footer. Bagian terkunci tidak boleh disunting dari
editor template.

Modul ini menyediakan :func:`render_document` (HTML final untuk pratinjau
di web) dan :func:`qr_png_bytes` (QR sebagai PNG) sehingga frontend bisa
menampilkan keduanya tanpa server harus menghasilkan PDF lebih dulu.
:func:`render_pdf` tetap menyediakan susunan PDF minimal buatan sendiri
sebagai cadangan terakhir bila konverter HTML tidak tersedia.
"""

from __future__ import annotations

import base64
import html as html_lib
import io
import re
import zlib
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

import qrcode
from jinja2 import BaseLoader, Environment, TemplateError, TemplateSyntaxError, select_autoescape
from PIL import Image

from app.common.utils import format_datetime_id
from app.core.config import settings
from app.modules.letters.template_parts import split_template
from app.modules.letters.tte import TTE_DISCLAIMER, render_tte_region

from qrcode.image.styledpil import StyledPilImage
from qrcode.image.styles.moduledrawers import RoundedModuleDrawer,CircleModuleDrawer, GappedSquareModuleDrawer  # atau CircleModuleDrawer
from qrcode.image.styles.colormasks import SolidFillColorMask
from functools import lru_cache
import httpx
import cairosvg
from qrcode.image.styledpil import StyledPilImage
from qrcode.image.styles.moduledrawers import RoundedModuleDrawer
from qrcode.image.styles.colormasks import SolidFillColorMask

QR_LOGO_SVG_URL = (
    "https://dashboardicons.com/pb/api/files/community_gallery/"
    "3ld4e8r8j3r4lq3/lab_fst_base_hbe3mkhcuu.svg"
)
QR_LOGO_PNG_URL = "https://s3.sinflab.my.id/pintas-media-public/docs/tenants/fst-uinsa/web_assets/bc26b0e0-Logo-Putih-di-Latar-Putih.png"

# @lru_cache(maxsize=1)
# def _fetch_qr_logo_png(url: str = QR_LOGO_SVG_URL, size: int = 128) -> bytes | None:
#     """Unduh SVG logo dari URL, konversi ke PNG transparan, dan cache di memori."""
#     try:
#         resp = httpx.get(url, timeout=5.0)
#         resp.raise_for_status()
#         return cairosvg.svg2png(bytestring=resp.content, output_width=size, output_height=size)
#     except Exception:
#         return None

@lru_cache(maxsize=1)
def _fetch_qr_logo_png(url: str = QR_LOGO_PNG_URL) -> bytes | None:
    """Unduh logo PNG dari URL dan cache di memori."""
    try:
        resp = httpx.get(url, timeout=5.0)
        resp.raise_for_status()
        return resp.content
    except Exception:
        return None
#: Lebar halaman A4 dalam poin.
PAGE_WIDTH = 595
#: Tinggi halaman A4 dalam poin.
PAGE_HEIGHT = 842
#: Margin halaman dalam poin.
MARGIN = 56
#: Ukuran font teks dalam poin.
FONT_SIZE = 11
#: Jarak antar baris dalam poin.
LINE_HEIGHT = 16
#: Lebar maksimum satu baris teks sebelum dibungkus.
MAX_LINE_WIDTH = 88
#: Tinggi pita footer (QR + teks cetak + disclaimer) yang disisakan di bawah
#: isi. Harus memuat QR 2,5 cm beserta disclaimer wajib.
FOOTER_BAND = 120
#: Cadangan ruang di bawah area isi untuk pita footer. Pita footer memakai
#: ``position: fixed`` sehingga WeasyPrint mengulangnya di setiap halaman;
#: ruang bawah halaman dibuat lebih besar supaya isi surat tidak menabrak
#: pita tersebut.
FOOTER_RESERVE_PT = 75
#: Ukuran QR di footer dalam poin (72 pt = 2,54 cm — minimum spesifikasi).
FOOTER_QR_SIZE = 30
#: Ukuran QR di footer dalam piksel CSS (96 px = 2,54 cm).
FOOTER_QR_SIZE_PX = 40
#: Batas bawah area teks; di bawahnya berada footer.
BODY_BOTTOM = MARGIN + FOOTER_BAND
#: Jumlah baris teks per halaman.
LINES_PER_PAGE = (PAGE_HEIGHT - MARGIN - BODY_BOTTOM) // LINE_HEIGHT + 1
#: Batas ukuran gambar (QR tanda tangan) yang disisipkan ke isi surat.
#: Cukup besar supaya QR 2,5 cm tidak terpotong.
IMAGE_MAX_WIDTH = 200
IMAGE_MAX_HEIGHT = 100
#: Berapa banyak baris teks yang dipakai satu blok gambar.
IMAGE_BLOCK_LINES = 5

#: Faktor ubah satuan CSS ke poin.
_LENGTH_TO_PT = {
    "pt": 1.0,
    "px": 0.75,
    "in": 72.0,
    "cm": 28.3465,
    "mm": 2.83465,
}


def _length_to_pt(value: str, default: float = 56.0) -> float:
    """Ubah panjang CSS (``2cm``, ``20mm``, ``56pt``) menjadi poin.

    Margin bawah ``@page`` harus disisakan lebih besar supaya pita footer
    yang memakai ``position: fixed`` tidak menabrak isi surat. Karena itu
    margin yang dikonfigurasi perlu diterjemahkan ke satuan poin dulu.
    """
    text = str(value or "").strip().lower()
    if not text:
        return default
    for unit, factor in _LENGTH_TO_PT.items():
        if text.endswith(unit):
            number = text[: -len(unit)].strip()
            try:
                return float(number) * factor
            except ValueError:
                return default
    try:
        return float(text)
    except ValueError:
        return default


#: Margin bawah halaman dalam poin — margin dikonfigurasi ditambah ruang
#: untuk pita footer yang diulang di setiap halaman.
# PAGE_MARGIN_BOTTOM_PT = _length_to_pt(settings.LETTER_PAGE_MARGIN) + FOOTER_RESERVE_PT
PAGE_MARGIN_BOTTOM_PT = 80.0
PAGE_MARGIN_TOP_PT = 28.0
#: Gaya dasar HTML surat. Dipakai untuk pratinjau di peramban maupun saat
#: konversi ke PDF — gaya ini yang membuat kop, tabel, dan blok tanda tangan
#: tetap rapi.
#:
#: Font, ukuran, jarak baris, dan margin halaman diambil dari
#: ``app.core.config`` supaya administrator dapat mengubahnya lewat
#: environment tanpa menyentuh kode.
LETTER_STYLE = (
    "<style>"
    f"@page {{ size: A4; margin: {settings.LETTER_PAGE_MARGIN};"
    f" margin-top: {PAGE_MARGIN_TOP_PT:.1f}pt;"
    f" margin-bottom: {PAGE_MARGIN_BOTTOM_PT:.1f}pt;"
    " @bottom-center { content: element(letter-footer); width: 100%;"
    " vertical-align: bottom; } }"
    f"body {{ font-family: '{settings.LETTER_FONT_FAMILY}', serif;"
    f" font-size: {settings.LETTER_FONT_SIZE};"
    f" line-height: {settings.LETTER_LINE_HEIGHT};"
    " margin: 0; padding-bottom: 0; }"
    "table { border-collapse: collapse; }"
    "table.data td { border: 1px solid #000; padding: 2px 5px; }"
    "table.kop { width: 100%; border-collapse: collapse; }"
    "table.kop td { border: none; padding: 0; }"
    "table.kop td.kop-text { text-align: center; }"
    "table.kop p { margin: 0; }"
    "table.kop img { width: auto; height: 55px; max-width: 100%; object-fit: contain; display: block; }"
    "table.kop p.kop-title { font-weight: bold; }"
    "table.box { width: 100%; table-layout: fixed; border-collapse: collapse;"
    " box-sizing: border-box; margin-top: 3pt; margin-bottom: 5pt; }"
    "table.box td { border: 1px solid #000; padding: 2pt 5pt;"
    " box-sizing: border-box; vertical-align: middle; }"
    "table.box td.box-title { width: 40%; text-align: center;"
    " font-weight: bold; font-size: 9.5pt; line-height: 1.15; }"
    "table.box td.box-meta { width: 45%; font-size: 8.5pt;"
    " vertical-align: middle; line-height: 1.2; }"
    "table.box td.box-empty { width: 15%; }"
    "table.field { width: 100%; }"
    "table.field td { border: none; padding: 0 4pt; }"
    "table.field td.field-label { width: 32%; }"
    "p { margin: 3pt 0 3pt 0; }"
    "p.letter-no { text-align: center; margin: 3pt 0 6pt 0; }"
    "p.section { margin: 6pt 0 1pt 0; }"
    "table.sig { margin-top: 8pt; page-break-inside: avoid; }"
    "table.sig td { border: none; vertical-align: top; padding: 0 4pt; }"
    "h2 { text-align: center; margin: 6pt 0 3pt 0; }"
    "/* Blok tanda tangan elektronik — penuh 100% agar 2 TTE mentok kiri-kanan. */"
    ".tte-block { margin-top: 10pt; page-break-inside: avoid; break-inside: avoid;"
    " column-gap: 12pt; row-gap: 12pt; }"
    ".tte-block.tte-grid { display: grid; width: 100%; }"
    ".tte-block.tte-flex { display: flex; flex-wrap: wrap;"
    " justify-content: space-between; width: 100%; }"
    "table.tte-block { width: 100% !important; table-layout: fixed;"
    " border-collapse: collapse; margin-top: 10pt; }"
    "table.tte-block td { border: none; vertical-align: top; padding: 0; }"
    ".tte-cell { text-align: center; box-sizing: border-box; }"
    ".tte-label { font-size: 11pt; }"
    ".tte-where { font-size: 11pt; }"
    ".tte-role { margin-top: 4pt; font-size: 11pt; }"
    ".tte-sign { margin-top: 4pt; }"
    ".tte-sign img { display: block; margin: 0 auto; }"
    ".tte-name { margin-top: 4pt; font-weight: bold; }"
    ".tte-nip { font-size: 10pt; margin-top: 1pt; }"
    "/* Pita footer dokumen — tetap di setiap halaman. */"
    ".letter-footer { position: running(letter-footer); width: 100%;"
    " border-top: 0.5pt solid #666; padding-top: 4pt; padding-bottom: 4pt; }"
    ".letter-footer td { border: none; vertical-align: top; }"
    ".letter-footer-meta { font-size: 8pt; line-height: 1.35; }"
    ".letter-footer-note { font-size: 6pt; line-height: 1.2; }"
    ".letter-footer-qr img { display: block; }"
    "</style>"
)




_JINJA_ENV = Environment(
    loader=BaseLoader(),
    autoescape=select_autoescape(default=False, default_for_string=False),
)
_JINJA_ENV.globals["today"] = date.today

_TAG_RE = re.compile(r"<[^>]+>")
_BLOCK_RE = re.compile(r"</(p|div|br|tr|li|h[1-6]|table)>", re.IGNORECASE)
_CELL_RE = re.compile(r"(<td\b[^>]*>)(.*?)(</td>)", re.IGNORECASE | re.DOTALL)
_BR_RE = re.compile(r"<br\s*/?>", re.IGNORECASE)
_SCRIPT_RE = re.compile(r"<(script|style)[^>]*>.*?</\1>", re.IGNORECASE | re.DOTALL)
_IMG_TAG_RE = re.compile(r"<img\b[^>]*>", re.IGNORECASE)
_ATTR_RE = re.compile(r"([a-zA-Z0-9_-]+)\s*=\s*\"([^\"]*)\"")
_IMAGE_TOKEN_RE = re.compile(r"^@@IMG:([A-Za-z0-9_-]+)@@$")


class PdfRenderError(RuntimeError):
    """Gagal menyusun PDF (mis. QR tidak bisa dibuat)."""


@dataclass(slots=True)
class RenderedLetter:
    """Hasil render satu surat."""

    html: str
    pdf_bytes: bytes
    qr_png_bytes: bytes
    qr_data_url: str
    verify_url: str


# ---------------------------------------------------------------- helpers


def _escape_pdf_text(text: str) -> str:
    """Escape teks untuk operator string PDF dan batasi ke WinAnsi."""
    cleaned = text.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")
    return cleaned.encode("cp1252", errors="replace").decode("latin-1")


def _flatten_cell_paragraphs(html: str) -> str:
    """Ratakan paragraf di dalam sel tabel menjadi satu baris.

    Sel isian dibungkus ``<p>`` supaya jaraknya rapat di PDF hasil
    konversi HTML. Penampil PDF bawaan menyusun teks per baris, jadi
    penutup paragraf di dalam sel tidak boleh menjadi pemisah baris.
    """

    def _replace(match: re.Match[str]) -> str:
        content = match.group(2).replace("</p>", " ")
        return f"{match.group(1)}{content}{match.group(3)}"

    return _CELL_RE.sub(_replace, html)


def html_to_text_lines(html: str) -> list[str]:
    """Ubah HTML menjadi daftar baris teks untuk PDF.

    Tag dibuang, blok baris baru menjadi baris baru, dan whitespace
    dirapatkan. Ini bukan renderer HTML penuh — cukup untuk isi surat yang
    berupa paragraf dan tabel sederhana.
    """
    if not html:
        return []
    stripped = _SCRIPT_RE.sub(" ", html)
    stripped = _flatten_cell_paragraphs(stripped)
    stripped = _BR_RE.sub("\n", stripped)
    stripped = _BLOCK_RE.sub("\n", stripped)
    stripped = _TAG_RE.sub("", stripped)
    stripped = html_lib.unescape(stripped)
    lines: list[str] = []
    for raw in stripped.splitlines():
        line = " ".join(raw.split())
        if line:
            lines.append(line)
    return lines


def _wrap_lines(lines: list[str], width: int = MAX_LINE_WIDTH) -> list[str]:
    """Bungkus baris panjang agar muat dalam lebar halaman."""
    wrapped: list[str] = []
    for line in lines:
        if len(line) <= width:
            wrapped.append(line)
            continue
        current = ""
        for word in line.split(" "):
            candidate = f"{current} {word}".strip()
            if len(candidate) <= width:
                current = candidate
            else:
                if current:
                    wrapped.append(current)
                current = word
        if current:
            wrapped.append(current)
    return wrapped


def _img_attributes(tag: str) -> dict[str, str]:
    return {key.lower(): value for key, value in _ATTR_RE.findall(tag)}


def extract_pdf_images(html: str) -> dict[str, bytes]:
    """Ambil gambar yang ditandai ``data-pdf-img`` dari sebuah HTML.

    Tag ``<img>`` yang ditandai atribut ``data-pdf-img`` disisipkan ke PDF
    pada posisi baris tempat tag itu berada. Isinya harus berupa PNG yang
    disandikan sebagai data URL.
    """
    images: dict[str, bytes] = {}
    for match in _IMG_TAG_RE.finditer(html or ""):
        attrs = _img_attributes(match.group(0))
        key = (attrs.get("data-pdf-img") or "").strip()
        src = attrs.get("src") or ""
        if not key or not src.startswith("data:image/png;base64,"):
            continue
        try:
            images[key] = base64.b64decode(src.split(",", 1)[1], validate=False)
        except (ValueError, TypeError):
            continue
    return images


def html_to_layout_lines(html: str) -> list[str]:
    """Ubah HTML menjadi baris teks dengan penanda gambar.

    Berbeda dengan :func:`html_to_text_lines`, gambar tidak dihapus begitu
    saja: setiap ``<img data-pdf-img="...">`` menjadi baris penanda sendiri
    supaya penyusun PDF bisa menaruh gambar di posisi yang benar.
    """
    if not html:
        return []

    def _replace(match: re.Match[str]) -> str:
        attrs = _img_attributes(match.group(0))
        key = (attrs.get("data-pdf-img") or "").strip()
        if not key:
            return " "
        return f"\n@@IMG:{key}@@\n"

    return html_to_text_lines(_IMG_TAG_RE.sub(_replace, html))


def _image_token_key(line: str) -> str | None:
    """Kunci gambar pada satu baris penanda, bila baris itu berisi gambar."""
    match = _IMAGE_TOKEN_RE.match(line.strip())
    return match.group(1) if match else None


# def qr_png_bytes(payload: str, *, box_size: int = 6, border: int = 2) -> bytes:
#     """Buat QR code transparan dengan sudut membulat sebagai PNG."""
#     if not payload:
#         raise PdfRenderError("Payload QR tidak boleh kosong.")
#     code = qrcode.QRCode(
#         version=None,
#         error_correction=qrcode.constants.ERROR_CORRECT_H,  # lebih aman untuk scanner
#         box_size=box_size,
#         border=border,
#     )
#     code.add_data(payload)
#     code.make(fit=True)

#     # Buat gambar RGBA dengan background transparan
#     image = code.make_image(
#         image_factory=StyledPilImage,
#         module_drawer=GappedSquareModuleDrawer(),
#         color_mask=SolidFillColorMask(
#             back_color=(255, 255, 255, 0),   # transparan penuh
#             front_color=(15, 23, 42, 255),   # slate gelap (bisa diganti hitam (0, 0, 0, 255))
#         ),
#     )

#     buffer = io.BytesIO()
#     image.save(buffer, format="PNG")
#     return buffer.getvalue()

def qr_png_bytes(
    payload: str,
    *,
    box_size: int = 8,
    border: int = 2,
    with_logo: bool = True,
) -> bytes:
    """Buat QR code transparan, modul & 3 sudut rounded, dengan logo SVG di tengah."""
    if not payload:
        raise PdfRenderError("Payload QR tidak boleh kosong.")

    code = qrcode.QRCode(
        version=None,
        # Wajib HIGH (H) agar QR tetap terbaca walau bagian tengah tertutup logo
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=box_size,
        border=border,
    )
    code.add_data(payload)
    code.make(fit=True)

    qr_img = code.make_image(
        image_factory=StyledPilImage,
        module_drawer=RoundedModuleDrawer(),
        eye_drawer=RoundedModuleDrawer(),  # <-- 3 tanda sudut ikut rounded
        color_mask=SolidFillColorMask(
            back_color=(255, 255, 255, 0),  # transparan
            front_color=(15, 23, 42, 255),  # slate gelap (kontras aman)
        ),
    ).convert("RGBA")

    if with_logo:
        logo_bytes = _fetch_qr_logo_png()
        if logo_bytes:
            with Image.open(io.BytesIO(logo_bytes)) as logo:
                logo = logo.convert("RGBA")
                # Ukuran logo ~22% dari sisi QR agar tidak merusak keterbacaan
                max_logo = int(min(qr_img.size) * 0.22)
                logo.thumbnail((max_logo, max_logo), Image.Resampling.LANCZOS)

                # Beri sedikit padding putih/bersih di bawah logo supaya kontras
                pos = (
                    (qr_img.width - logo.width) // 2,
                    (qr_img.height - logo.height) // 2,
                )
                qr_img.paste(logo, pos, mask=logo)

    buffer = io.BytesIO()
    qr_img.save(buffer, format="PNG")
    return buffer.getvalue()

def validate_template(html_template: str) -> None:
    """Periksa sintaks template Jinja sebelum disimpan.

    Template surat ditulis admin lewat antarmuka, jadi kesalahan kurung kurawal
    (`{{field}` alih-alih `{{field}}`) harus tertangkap lebih awal dengan pesan
    yang bisa ditindaklanjuti — bukan meledak saat surat diterbitkan.
    """
    try:
        _JINJA_ENV.parse(html_template or "")
    except TemplateError as exc:
        raise PdfRenderError(f"Template surat tidak valid: {exc}") from exc


def render_body_html(html_template: str, body_data: dict[str, Any]) -> str:
    """Render isi surat (tanpa kop dan QR) dari template + data isian."""
    context: dict[str, Any] = dict(body_data or {})
    try:
        return _JINJA_ENV.from_string(html_template or "").render(**context)
    except TemplateSyntaxError as exc:
        # Kurung kurawal tidak berpasangan — beri pesan yang bisa ditindaklanjuti.
        raise PdfRenderError(
            f"Template surat tidak valid (sintaks): {exc}. "
            "Pastikan setiap placeholder ditulis lengkap, contoh {{nama}}."
        ) from exc
    except TemplateError as exc:
        raise PdfRenderError(f"Template surat gagal dirender: {exc}") from exc


def _letter_context(
    body_data: dict[str, Any] | None,
    *,
    letter_no: str | None,
    doc_code: str | None,
    qr_data_url: str | None,
    verify_url: str | None,
    letterhead_name: str | None,
) -> dict[str, Any]:
    """Konteks render bersama untuk HTML dan PDF."""
    context: dict[str, Any] = dict(body_data or {})
    context.setdefault("letter_no", letter_no or "")
    context.setdefault("doc_code", doc_code or "")
    context.setdefault("qr_code", qr_data_url or "")
    context.setdefault("verify_url", verify_url or "")
    context.setdefault("letterhead_name", letterhead_name or "")
    return context


def _revision_line(body_data: dict[str, Any] | None) -> str:
    """Baris footer "Revisi ke-N" untuk revisi pengajuan.

    Berbeda dari nomor Revisi pada header Dokumen Kontrol yang mewakili versi
    template SOP, nilai ini menyatakan jumlah revisi pengajuan (mis. tambahan
    alat/bahan) yang sudah masuk ke surat.
    """
    raw = (body_data or {}).get("revision_no")
    if raw in (None, "", 0):
        return ""
    try:
        number = int(raw)
    except (TypeError, ValueError):
        return ""
    if number <= 0:
        return ""
    return f"Revisi ke-{number}"


def _footer_stamps(
    approved_at: datetime | None, printed_at: datetime | None
) -> tuple[str, str]:
    """Dua stempel waktu footer: saat disahkan dan saat dicetak.

    "Disahkan pada" memakai waktu surat disahkan (terbit/disetujui), dengan
    fallback ke waktu cetak bila surat belum punya waktu pengesahan sendiri.
    """
    approved = approved_at or printed_at or datetime.now()
    printed = printed_at or datetime.now()
    return format_datetime_id(approved), format_datetime_id(printed)


def render_html(
    html_template: str,
    body_data: dict[str, Any],
    *,
    letterhead_html: str | None = None,
    letterhead_name: str | None = None,
    letter_no: str | None = None,
    doc_code: str | None = None,
    qr_data_url: str | None = None,
    verify_url: str | None = None,
    printed_at: datetime | None = None,
    approved_at: datetime | None = None,
    background_data_uri: str | None = None,
    doc_control_html: str | None = None,
    tte_slots: list[Any] | None = None,
    tte_layout: Any = None,
) -> str:
    """Render HTML final surat (kop + isi + tanda tangan + footer QR).

    ``background_data_uri`` dipakai untuk watermark logo laboratorium sebagai
    latar halaman. WeasyPrint membaca ``background-image`` pada ``<body>``,
    sedangkan LibreOffice memakai atribut ``background`` — keduanya dipasang
    supaya watermark tetap tampil di jalur konversi mana pun.

    ``tte_slots`` berisi penandatangan yang sudah ditandatangani; server
    mengisi blok tanda tangan pada template — baik blok otomatis grid/
    flexbox maupun token yang dikelilingi markup admin.
    """
    context = _letter_context(
        body_data,
        letter_no=letter_no,
        doc_code=doc_code,
        qr_data_url=qr_data_url,
        verify_url=verify_url,
        letterhead_name=letterhead_name,
    )

    approved_stamp, printed_stamp = _footer_stamps(approved_at, printed_at)
    parts = split_template(html_template)
    body = render_body_html(parts.body or html_template, context)
    tte = render_tte_region(
        parts.tte,
        list(tte_slots or []),
        layout=tte_layout,
        render=lambda html: render_body_html(html, context),
    )
    footer_region = render_body_html(parts.footer, context)
    header = letterhead_html or ""

    # QR verifikasi berada di footer, rata kanan, sebelah kanan timestamp cetak.
    # Ukuran ditulis sebagai gaya CSS: WeasyPrint mengabaikan atribut
    # ``width``/``height`` pada ``<img>`` dan memakai ukuran asli gambar.
    qr_tag = (
        f'<img alt="QR verifikasi" style="width:{FOOTER_QR_SIZE_PX}px;'
        f'height:{FOOTER_QR_SIZE_PX}px" src="{qr_data_url}" />'
        if qr_data_url
        else ""
    )
    disclaimer = TTE_DISCLAIMER.format(verify_url=verify_url or "-")
    revision_line = _revision_line(body_data)
    footer = (
        '<table class="letter-footer" width="100%" cellspacing="0" cellpadding="0">'
        "<tr>"
        '<td class="letter-footer-meta">'
        f"<div>Disahkan pada: {approved_stamp}</div>"
        f"<div>Dicetak pada: {printed_stamp}</div>"
        f"<div>Verifikasi: {verify_url or '-'}</div>"
        + (f"<div>{revision_line}</div>" if revision_line else "")
        + f"{footer_region}"
        "</td>"
        f'<td class="letter-footer-qr" align="right">{qr_tag}</td>'
        "</tr>"
        '<tr><td colspan="2" class="letter-footer-note">'
        f"{disclaimer}"
        "</td></tr></table>"
    )
    body_attrs = f' background="{background_data_uri}"' if background_data_uri else ""
    page_bg_style = (
        "<style>"
        "@page {"
        f" background-image: url('{background_data_uri}');"
        " background-repeat: no-repeat;"
        " background-position: center center;"
        # Watermark dibuat sebagai PNG sepanjang satu halaman A4, jadi
        # ``cover`` menempatkannya tepat di halaman — bukan dipotong
        # mengikuti kotak isi yang lebih kecil.
        " background-size: 220% auto;"
        "}"
        "</style>"
        if background_data_uri
        else ""
    )

    return (
        '<!doctype html><html lang="id"><head><meta charset="utf-8" />'
        f"<title>Surat</title>{LETTER_STYLE}{page_bg_style}</head>"
        f"<body{body_attrs}>"
        f"{header}{doc_control_html or ''}{body}{tte}{footer}"
        "</body></html>"
    )


# ------------------------------------------------------------ PDF writer


def _shorten(text: str, limit: int) -> str:
    """Potong teks panjang supaya muat satu baris footer."""
    if len(text) <= limit:
        return text
    return text[: limit - 1] + "\u2026"


def _image_stream(png_bytes: bytes) -> tuple[int, int, bytes]:
    """Ubah PNG menjadi data gambar PDF (RGB berlatar putih + FlateDecode).

    Gambar berlatar transparan ditempel lebih dulu ke kanvas putih —
    tanpa itu, area transparan dibiarkan apa adanya dan bagian gambar
    yang tadinya bening berubah menjadi kotak hitam.
    """
    with Image.open(io.BytesIO(png_bytes)) as image:
        if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
            rgba = image.convert("RGBA")
            background = Image.new("RGB", rgba.size, (255, 255, 255))
            background.paste(rgba, mask=rgba.split()[3])
            rgb = background
        else:
            rgb = image.convert("RGB")
        width, height = rgb.size
        raw = rgb.tobytes()
    return width, height, zlib.compress(raw, 9)


def _image_object(width: int, height: int, stream: bytes) -> bytes:
    return (
        f"<< /Type /XObject /Subtype /Image /Width {width} /Height {height} "
        f"/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode "
        f"/Length {len(stream)} >>\nstream\n".encode("latin-1")
        + stream
        + b"\nendstream"
    )


def _fit_box(pixel_width: int, pixel_height: int) -> tuple[float, float]:
    """Ukuran gambar dalam poin, diperkecil tanpa mengubah rasio."""
    if pixel_width <= 0 or pixel_height <= 0:
        return float(IMAGE_MAX_WIDTH), float(IMAGE_MAX_HEIGHT)
    ratio = min(IMAGE_MAX_WIDTH / pixel_width, IMAGE_MAX_HEIGHT / pixel_height)
    return pixel_width * ratio, pixel_height * ratio


def _build_pdf(
    *,
    pages: list[list[str]],
    qr_png: bytes | None,
    footer_lines: list[str],
    images: dict[str, bytes] | None = None,
) -> bytes:
    """Susun file PDF dari daftar halaman (tiap halaman = daftar baris).

    Penomoran objek dibuat eksplisit supaya rujukan silang (Catalog -> Pages,
    Pages -> Page, Page -> Contents/Font/Image) dapat ditulis langsung:

    ==== ==========================
    No. Objek
    ==== ==========================
    1    Catalog
    2    Pages
    3    Font (Helvetica)
    4    Image (QR)
    5+   Image (tanda tangan)
    ..   Page & Contents (pasangan)
    ==== ==========================
    """
    images = images or {}
    qr_width = qr_height = 0
    qr_stream = b""
    if qr_png:
        qr_width, qr_height, qr_stream = _image_stream(qr_png)

    catalog_id = 1
    pages_id = 2
    font_id = 3
    qr_image_id = 4

    image_ids: dict[str, int] = {}
    image_boxes: dict[str, tuple[float, float]] = {}
    image_objects: dict[int, bytes] = {}
    next_id = 5
    for key, png_bytes in images.items():
        try:
            pixel_width, pixel_height, stream = _image_stream(png_bytes)
        except Exception:  # noqa: BLE001 - gambar rusak dilewati, surat tetap terbit
            continue
        image_ids[key] = next_id
        image_boxes[key] = _fit_box(pixel_width, pixel_height)
        image_objects[next_id] = _image_object(pixel_width, pixel_height, stream)
        next_id += 1
    first_page_id = next_id

    page_count = max(len(pages), 1)
    page_ids = [first_page_id + 2 * i for i in range(page_count)]

    objects: dict[int, bytes] = {}

    objects[catalog_id] = f"<< /Type /Catalog /Pages {pages_id} 0 R >>".encode("latin-1")
    objects[pages_id] = (
        f"<< /Type /Pages /Count {page_count} /Kids "
        f"[{' '.join(f'{pid} 0 R' for pid in page_ids)}] >>"
    ).encode("latin-1")
    objects[font_id] = (
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
    )
    if qr_png:
        objects[qr_image_id] = _image_object(qr_width, qr_height, qr_stream)
    else:
        objects[qr_image_id] = b"<< >>"
    objects.update(image_objects)

    image_keys = list(image_ids)
    for index, lines in enumerate(pages):
        page_id = page_ids[index]
        content_id = page_id + 1
        content_parts: list[bytes] = []

        # Footer setiap halaman: QR rata kanan, teks cetak di sebelah
        # kirinya.
        if qr_png:
            qr_x = PAGE_WIDTH - MARGIN - FOOTER_QR_SIZE
            content_parts.append(
                f"q {FOOTER_QR_SIZE} 0 0 {FOOTER_QR_SIZE} {qr_x} {MARGIN} cm /Im1 Do Q\n".encode(
                    "latin-1"
                )
            )
        text_x = MARGIN
        text_y = MARGIN + (FOOTER_QR_SIZE - 12 if qr_png else 0)
        for offset, footer_line in enumerate(footer_lines):
            content_parts.append(
                f"BT /F1 8 Tf {text_x} {text_y - offset * 11} Td "
                f"({_escape_pdf_text(footer_line)}) Tj ET\n".encode("latin-1")
            )

        y = PAGE_HEIGHT - MARGIN
        for line in lines:
            if y < BODY_BOTTOM:
                break
            image_key = _image_token_key(line)
            if image_key is not None and image_key in image_ids:
                width, height = image_boxes[image_key]
                slot = image_keys.index(image_key) + 2
                content_parts.append(
                    f"q {width:.2f} 0 0 {height:.2f} {MARGIN} {y - height:.2f} cm "
                    f"/Im{slot} Do Q\n".encode("latin-1")
                )
                y -= height + 8
                continue
            content_parts.append(
                f"BT /F1 {FONT_SIZE} Tf {MARGIN} {y} Td ({_escape_pdf_text(line)}) Tj ET\n".encode(
                    "latin-1"
                )
            )
            y -= LINE_HEIGHT

        content = b"".join(content_parts)
        objects[content_id] = (
            f"<< /Length {len(content)} >>\nstream\n".encode("latin-1")
            + content
            + b"\nendstream"
        )

        resources = f"/Font << /F1 {font_id} 0 R >>"
        xobjects: list[str] = []
        if qr_png:
            xobjects.append(f"/Im1 {qr_image_id} 0 R")
        for slot, key in enumerate(image_keys, start=2):
            xobjects.append(f"/Im{slot} {image_ids[key]} 0 R")
        if xobjects:
            resources += " /XObject << " + " ".join(xobjects) + " >>"
        objects[page_id] = (
            f"<< /Type /Page /Parent {pages_id} 0 R "
            f"/MediaBox [0 0 {PAGE_WIDTH} {PAGE_HEIGHT}] "
            f"/Resources << {resources} >> /Contents {content_id} 0 R >>"
        ).encode("latin-1")

    total_objects = max(objects) + 1

    # --- serialisasi dengan xref table ---
    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets: dict[int, int] = {}
    for number in range(1, total_objects):
        body = objects.get(number, b"<< >>")
        offsets[number] = len(out)
        out += f"{number} 0 obj\n".encode("latin-1")
        out += body
        out += b"\nendobj\n"

    xref_offset = len(out)
    out += f"xref\n0 {total_objects}\n".encode("latin-1")
    out += b"0000000000 65535 f \n"
    for number in range(1, total_objects):
        out += f"{offsets[number]:010d} 00000 n \n".encode("latin-1")
    out += (
        f"trailer\n<< /Size {total_objects} /Root {catalog_id} 0 R >>\n"
        f"startxref\n{xref_offset}\n%%EOF\n"
    ).encode("latin-1")
    return bytes(out)


def _paginate(lines: list[str], limit: int = LINES_PER_PAGE) -> list[list[str]]:
    """Bagi baris ke halaman; blok gambar tidak pernah terpenggal."""
    pages: list[list[str]] = []
    current: list[str] = []
    used = 0
    for line in lines:
        weight = IMAGE_BLOCK_LINES if _image_token_key(line) else 1
        if current and used + weight > limit:
            pages.append(current)
            current = []
            used = 0
        current.append(line)
        used += weight
    if current:
        pages.append(current)
    return pages or [[]]


def render_pdf(
    html_template: str,
    body_data: dict[str, Any],
    *,
    letterhead_html: str | None = None,
    letterhead_name: str | None = None,
    letter_no: str | None = None,
    doc_code: str | None = None,
    verify_url: str,
    printed_at: datetime | None = None,
    approved_at: datetime | None = None,
    background_data_uri: str | None = None,
    doc_control_html: str | None = None,
    tte_slots: list[Any] | None = None,
    tte_layout: Any = None,
) -> RenderedLetter:
    """Render surat menjadi HTML final + PDF + QR PNG.

    ``verify_url`` adalah URL publik untuk verifikasi keaslian surat; QR pada
    PDF mengarah ke URL tersebut dan dicetak di footer setiap halaman, rata
    kiri, sebelah kiri timestamp cetak.

    PDF yang dikembalikan di sini disusun sendiri sebagai baris teks —
    dipakai sebagai cadangan terakhir bila WeasyPrint tidak tersedia.
    Jalur utama adalah WeasyPrint (lihat ``weasy_pdf``) yang menghormati
    CSS grid/flexbox dan tata letak template apa adanya.

    Gambar bertanda ``data-pdf-img`` (mis. tanda tangan digital) disisipkan ke
    PDF pada posisi baris tempat tag tersebut berada.
    """
    qr_png = qr_png_bytes(verify_url)
    qr_data_url = "data:image/png;base64," + base64.b64encode(qr_png).decode("ascii")
    approved_stamp, printed_stamp = _footer_stamps(approved_at, printed_at)

    context = _letter_context(
        body_data,
        letter_no=letter_no,
        doc_code=doc_code,
        qr_data_url=qr_data_url,
        verify_url=verify_url,
        letterhead_name=letterhead_name,
    )

    rendered_html = render_html(
        html_template,
        body_data,
        letterhead_html=letterhead_html,
        letterhead_name=letterhead_name,
        letter_no=letter_no,
        doc_code=doc_code,
        qr_data_url=qr_data_url,
        verify_url=verify_url,
        printed_at=printed_at,
        approved_at=approved_at,
        background_data_uri=background_data_uri,
        doc_control_html=doc_control_html,
        tte_slots=tte_slots,
        tte_layout=tte_layout,
    )

    parts = split_template(html_template)
    header_lines = html_to_text_lines(letterhead_html or "")
    body_lines = _wrap_lines(
        html_to_layout_lines(render_body_html(parts.body or html_template, context))
    )
    tte_lines = _wrap_lines(
        html_to_layout_lines(
            render_tte_region(
                parts.tte,
                list(tte_slots or []),
                layout=tte_layout,
                render=lambda html: render_body_html(html, context),
            )
        )
    )

    all_lines = header_lines + ["", *body_lines, *tte_lines]
    pages = _paginate(all_lines)

    disclaimer = TTE_DISCLAIMER.format(verify_url=verify_url or "-")
    footer_lines = [
        f"Disahkan pada: {approved_stamp}",
        f"Dicetak pada: {printed_stamp}",
        f"Verifikasi: {_shorten(verify_url, 88)}",
        *_wrap_lines([disclaimer], width=88),
    ]
    revision_line = _revision_line(body_data)
    if revision_line:
        footer_lines.insert(3, revision_line)
    pdf_bytes = _build_pdf(
        pages=pages,
        qr_png=qr_png,
        footer_lines=footer_lines,
        images=extract_pdf_images(html_template),
    )
    return RenderedLetter(
        html=rendered_html,
        pdf_bytes=pdf_bytes,
        qr_png_bytes=qr_png,
        qr_data_url=qr_data_url,
        verify_url=verify_url,
    )
