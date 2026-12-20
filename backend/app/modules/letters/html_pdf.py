"""Konversi HTML surat menjadi PDF memakai LibreOffice headless.

PDF bawaan :mod:`app.modules.letters.pdf_renderer` disusun dari baris teks,
jadi kop, tabel, dan gambar tanda tangan kehilangan tata letak template. Untuk
surat HTML, LibreOffice dipakai agar isi template tampil apa adanya di PDF.

Bila LibreOffice tidak tersedia atau konversinya gagal, pemanggil memakai
PDF bawaan sebagai cadangan.
"""

from __future__ import annotations

import asyncio
import logging
import shutil
import tempfile
from pathlib import Path

logger = logging.getLogger(__name__)

#: Filter LibreOffice untuk HTML → PDF (import Writer/Web).
HTML_TO_PDF_FILTER = "pdf:writer_web_pdf_Export"


def soffice_binary() -> str | None:
    """Path binary LibreOffice, atau ``None`` bila tidak terpasang."""
    return shutil.which("soffice") or shutil.which("libreoffice")


def is_converter_available() -> bool:
    """Apakah konversi HTML → PDF tersedia di lingkungan ini."""
    return soffice_binary() is not None


async def convert_html_to_pdf(html: str, *, timeout: float = 90.0) -> bytes | None:
    """Konversi HTML menjadi PDF.

    Mengembalikan ``None`` bila LibreOffice tidak tersedia, konversinya
    gagal, atau hasilnya tidak terbaca — pemanggil lalu memakai PDF bawaan.
    """
    binary = soffice_binary()
    if binary is None:
        return None

    workdir = Path(tempfile.mkdtemp(prefix="html2pdf-"))
    try:
        source = workdir / "surat.html"
        source.write_text(html, encoding="utf-8")
        profile = workdir / "profile"
        cmd = [
            binary,
            "--headless",
            "--norestore",
            "--invisible",
            f"-env:UserInstallation=file://{profile}",
            "--convert-to",
            HTML_TO_PDF_FILTER,
            "--outdir",
            str(workdir),
            str(source),
        ]
        try:
            process = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
        except OSError:
            logger.warning("Gagal menjalankan LibreOffice untuk konversi HTML.")
            return None

        try:
            _, stderr = await asyncio.wait_for(process.communicate(), timeout=timeout)
        except TimeoutError:
            process.kill()
            await process.wait()
            logger.warning("Konversi HTML ke PDF melewati batas %.0f detik.", timeout)
            return None

        if process.returncode != 0:
            detail = (stderr or b"").decode("utf-8", "replace").strip()
            logger.warning("LibreOffice gagal mengonversi HTML ke PDF: %s", detail)
            return None

        produced = workdir / "surat.pdf"
        if not produced.exists():
            logger.warning("LibreOffice tidak menghasilkan berkas PDF.")
            return None
        return produced.read_bytes()
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


__all__ = [
    "HTML_TO_PDF_FILTER",
    "convert_html_to_pdf",
    "is_converter_available",
    "soffice_binary",
]
