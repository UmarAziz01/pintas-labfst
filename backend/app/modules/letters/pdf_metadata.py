"""Properti dokumen (document properties) pada berkas PDF surat.

Berkas PDF bisa menyimpan metadata yang dilihat pembaca berkas pada panel
"Properties": judul, penulis, subjek, kata kunci, aplikasi pembuat, dan
tanggal pembuatan. Tanpa metadata ini, surat yang terbit dari sistem akan
terbaca sebagai dokumen tanpa identitas.

WeasyPrint sudah bisa membaca sebagian metadata dari tag ``<meta>`` pada
HTML, tapi tidak untuk field "Aplikasi Pembuat" (:pdf:Producer) — nilai itu
selalu diisi nama WeasyPrint. Karena itu metadata disulam satu kali di sini
dengan :mod:`pypdf` supaya hasilnya sama untuk jalur HTML (WeasyPrint) maupun
PDF cadangan yang disusun sendiri.
"""

from __future__ import annotations

import logging
from io import BytesIO
from typing import Any

logger = logging.getLogger(__name__)

#: Nama aplikasi yang tampil sebagai pembuat berkas.
APPLICATION_NAME = "PINTAS Lab FST UINSA — Sistem Persuratan"

#: Format tanggal yang dipakai nilai ``/CreationDate`` pada PDF.
_PDF_DATE_FORMAT = "D:%Y%m%d%H%M%S"


def _pdf_date(value: Any) -> str | None:
    """Ubah waktu menjadi string tanggal PDF (``D:YYYYMMDDHHmmSS``)."""
    if value is None:
        return None
    if hasattr(value, "strftime"):
        return value.strftime(_PDF_DATE_FORMAT)
    return str(value)


def build_metadata(
    *,
    title: str | None,
    author: str | None,
    subject: str | None,
    keywords: str | None,
    application: str | None = APPLICATION_NAME,
    created_at: Any = None,
) -> dict[str, str]:
    """Susun peta metadata PDF dari nilai surat.

    Field kosong tidak pernah ditulis supaya PDF tidak menampilkan baris
    metadata kosong.
    """
    values = {
        "/Title": (title or "").strip(),
        "/Author": (author or "").strip(),
        "/Subject": (subject or "").strip(),
        "/Keywords": (keywords or "").strip(),
        "/Creator": (application or "").strip(),
        "/Producer": (application or "").strip(),
    }
    created = _pdf_date(created_at)
    if created:
        values["/CreationDate"] = created
    return {key: value for key, value in values.items() if value}


def apply_pdf_metadata(pdf_bytes: bytes, metadata: dict[str, str]) -> bytes:
    """Sulam metadata pada PDF dan kembalikan berkasnya.

    Bila metadata kosong atau berkas tidak bisa dibaca, berkas asli
    dikembalikan tanpa perubahan — surat tetap terbit.
    """
    if not pdf_bytes or not metadata:
        return pdf_bytes
    try:
        from pypdf import PdfReader, PdfWriter
    except Exception:  # noqa: BLE001 - pustaka metadata tidak tersedia
        logger.warning("Pustaka pypdf tidak tersedia; metadata PDF dilewati.")
        return pdf_bytes
    try:
        reader = PdfReader(BytesIO(pdf_bytes))
        writer = PdfWriter(clone_from=reader)
        writer.add_metadata(metadata)
        buffer = BytesIO()
        writer.write(buffer)
        return buffer.getvalue()
    except Exception:  # noqa: BLE001 - metadata tidak boleh menggagalkan surat
        logger.warning("Gagal menyulam metadata PDF; berkas asli dipakai.")
        return pdf_bytes


def merge_pdf_documents(main: bytes, extra: list[bytes]) -> bytes:
    """Gabungkan beberapa PDF menjadi satu berkas.

    Digunakan untuk menyatukan surat beserta lampirannya, supaya pemohon
    menerima satu berkas PDF, bukan berkas terpisah per lampiran.

    Bila penggabungan gagal, berkas utama dikembalikan tanpa perubahan —
    surat tetap terbit.
    """
    if not main or not extra:
        return main
    try:
        from pypdf import PdfReader, PdfWriter
    except Exception:  # noqa: BLE001 - pustaka penggabung tidak tersedia
        logger.warning("Pustaka pypdf tidak tersedia; lampiran tidak digabung.")
        return main
    try:
        writer = PdfWriter()
        for chunk in [main, *extra]:
            if not chunk:
                continue
            for page in PdfReader(BytesIO(chunk)).pages:
                writer.add_page(page)
        buffer = BytesIO()
        writer.write(buffer)
        return buffer.getvalue()
    except Exception:  # noqa: BLE001 - lampiran tidak boleh menggagalkan surat
        logger.warning("Gagal menggabungkan lampiran ke PDF surat; berkas utama dipakai.")
        return main


__all__ = [
    "APPLICATION_NAME",
    "apply_pdf_metadata",
    "build_metadata",
    "merge_pdf_documents",
]
