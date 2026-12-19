"""Rendering surat menjadi PDF dengan QR keaslian.

Tidak ada pustaka PDF pihak ketiga di ``requirements.txt`` (``jinja2`` dan
``qrcode`` saja yang tersedia), jadi modul ini menulis PDF minimal secara
mandiri: objek PDF standar (Catalog / Pages / Page / Contents / Font / Image)
dengan xref table. Hasilnya PDF 1.4 yang valid dan bisa dibuka di viewer mana
pun, berisi:

* kop surat (logo kiri/kanan + HTML kop) sebagai header,
* isi surat hasil render ``html_template`` + ``body_data``,
* QR code yang menunjuk ke URL verifikasi publik.

Modul juga menyediakan :func:`render_html` (HTML final untuk pratinjau di
web) dan :func:`qr_png_bytes` (QR sebagai PNG) sehingga frontend bisa
menampilkan keduanya tanpa server harus menghasilkan PDF lebih dulu.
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
#: Tinggi pita footer (QR + teks cetak) yang disisakan di bawah isi.
FOOTER_BAND = 60
#: Ukuran QR di footer dalam poin.
FOOTER_QR_SIZE = 46
#: Batas bawah area teks; di bawahnya berada footer.
BODY_BOTTOM = MARGIN + FOOTER_BAND
#: Jumlah baris teks per halaman.
LINES_PER_PAGE = (PAGE_HEIGHT - MARGIN - BODY_BOTTOM) // LINE_HEIGHT + 1

_JINJA_ENV = Environment(
    loader=BaseLoader(),
    autoescape=select_autoescape(default=False, default_for_string=False),
)
_JINJA_ENV.globals["today"] = date.today

_TAG_RE = re.compile(r"<[^>]+>")
_BLOCK_RE = re.compile(r"</(p|div|br|tr|li|h[1-6]|table)>", re.IGNORECASE)
_BR_RE = re.compile(r"<br\s*/?>", re.IGNORECASE)
_SCRIPT_RE = re.compile(r"<(script|style)[^>]*>.*?</\1>", re.IGNORECASE | re.DOTALL)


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


def html_to_text_lines(html: str) -> list[str]:
    """Ubah HTML menjadi daftar baris teks untuk PDF.

    Tag dibuang, blok baris baru menjadi baris baru, dan whitespace
    dirapatkan. Ini bukan renderer HTML penuh — cukup untuk isi surat yang
    berupa paragraf dan tabel sederhana.
    """
    if not html:
        return []
    stripped = _SCRIPT_RE.sub(" ", html)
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


def qr_png_bytes(payload: str, *, box_size: int = 6, border: int = 2) -> bytes:
    """Buat QR code dari ``payload`` sebagai PNG."""
    if not payload:
        raise PdfRenderError("Payload QR tidak boleh kosong.")
    code = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=box_size,
        border=border,
    )
    code.add_data(payload)
    code.make(fit=True)
    image = code.make_image(fill_color="black", back_color="white")
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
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
) -> str:
    """Render HTML final surat (kop + isi + footer QR)."""
    context: dict[str, Any] = dict(body_data or {})
    context.setdefault("letter_no", letter_no or "")
    context.setdefault("doc_code", doc_code or "")
    context.setdefault("qr_code", qr_data_url or "")
    context.setdefault("verify_url", verify_url or "")
    context.setdefault("letterhead_name", letterhead_name or "")

    stamp = format_datetime_id(printed_at or datetime.now())
    body = render_body_html(html_template, context)
    header = letterhead_html or ""

    # QR verifikasi berada di footer, rata kanan, sebelah kanan timestamp cetak.
    qr_tag = (
        f'<img alt="QR verifikasi" src="{qr_data_url}" />' if qr_data_url else ""
    )
    footer = (
        '<div class="letter-footer" style="display: flex; justify-content: '
        'space-between; align-items: flex-end;">'
        '<div class="letter-footer-meta">'
        f"<div>Nomor Surat: {letter_no or '-'}</div>"
        f"<div>tanggal cetak: {stamp}</div>"
        f"<div>Verifikasi: {verify_url or '-'}</div>"
        "</div>"
        f"{qr_tag}"
        "</div>"
    )
    return (
        '<!doctype html><html lang="id"><head><meta charset="utf-8" />'
        "<title>Surat</title></head><body>"
        f"{header}{body}{footer}"
        "</body></html>"
    )


# ------------------------------------------------------------ PDF writer


def _shorten(text: str, limit: int) -> str:
    """Potong teks panjang supaya muat satu baris footer."""
    if len(text) <= limit:
        return text
    return text[: limit - 1] + "\u2026"


def _image_stream(png_bytes: bytes) -> tuple[int, int, bytes]:
    """Ubah PNG menjadi data gambar PDF (RGB + FlateDecode)."""
    with Image.open(io.BytesIO(png_bytes)) as image:
        rgb = image.convert("RGB")
        width, height = rgb.size
        raw = rgb.tobytes()
    return width, height, zlib.compress(raw, 9)


def _build_pdf(
    *,
    pages: list[list[str]],
    qr_png: bytes | None,
    footer_lines: list[str],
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
    5+   Page & Contents (pasangan)
    ==== ==========================
    """
    qr_width = qr_height = 0
    qr_stream = b""
    if qr_png:
        qr_width, qr_height, qr_stream = _image_stream(qr_png)

    catalog_id = 1
    pages_id = 2
    font_id = 3
    image_id = 4
    first_page_id = 5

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
        objects[image_id] = (
            f"<< /Type /XObject /Subtype /Image /Width {qr_width} /Height {qr_height} "
            f"/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode "
            f"/Length {len(qr_stream)} >>\nstream\n".encode("latin-1")
            + qr_stream
            + b"\nendstream"
        )
    else:
        objects[image_id] = b"<< >>"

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
        if qr_png:
            resources += f" /XObject << /Im1 {image_id} 0 R >>"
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
) -> RenderedLetter:
    """Render surat menjadi HTML final + PDF + QR PNG.

    ``verify_url`` adalah URL publik untuk verifikasi keaslian surat; QR pada
    PDF mengarah ke URL tersebut dan dicetak di footer setiap halaman, rata
    kiri, sebelah kiri timestamp cetak.
    """
    qr_png = qr_png_bytes(verify_url)
    qr_data_url = "data:image/png;base64," + base64.b64encode(qr_png).decode("ascii")
    stamp = format_datetime_id(printed_at or datetime.now())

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
    )

    header_lines = html_to_text_lines(letterhead_html or "")
    body_lines = _wrap_lines(html_to_text_lines(render_body_html(html_template, body_data or {})))

    all_lines = header_lines + ["", *body_lines]
    pages: list[list[str]] = [
        all_lines[i : i + LINES_PER_PAGE] for i in range(0, len(all_lines), LINES_PER_PAGE)
    ] or [[]]

    footer_lines = [
        f"Nomor Surat: {letter_no or '-'}",
        f"tanggal cetak: {stamp}",
        f"Verifikasi: {_shorten(verify_url, 88)}",
    ]
    pdf_bytes = _build_pdf(pages=pages, qr_png=qr_png, footer_lines=footer_lines)
    return RenderedLetter(
        html=rendered_html,
        pdf_bytes=pdf_bytes,
        qr_png_bytes=qr_png,
        qr_data_url=qr_data_url,
        verify_url=verify_url,
    )
