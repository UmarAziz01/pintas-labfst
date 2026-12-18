"""Katalog jenis surat yang templatenya berupa berkas DOCX.

Template surat internal dibuat di Word: kop, isi, footer, dan gambar latar
sudah tertata. Berkas itu dipakai utuh sebagai *master visual* saat surat
diterbitkan — sistem hanya mengisi placeholder ``<<...>>`` di dalamnya, lalu
mengonversinya ke PDF.

Berkas template ada di ``app/seeds/templates/`` dan ikut ter-deploy bersama
backend. Setiap tenant getting salinannya sendiri di object storage tenant
tersebut, sehingga admin tiap tenant bebas mengganti template-nya lewat
antarmuka tanpa memengaruhi tenant lain.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

#: Folder template DOCX bawaan.
TEMPLATE_DIR = Path(__file__).resolve().parents[2] / "seeds" / "templates"


@dataclass(frozen=True, slots=True)
class DocxLetterTypeSpec:
    """Satu jenis surat dengan template DOCX."""

    #: Kode jenis surat (unik per tenant).
    code: str
    #: Nama jenis surat yang tampil di antarmuka.
    name: str
    #: Kategori surat.
    category: str
    #: Kode layanan asal surat (lihat ``LETTER_SERVICE_FOLDERS``).
    service_code: str
    #: Nama berkas template di dalam :data:`TEMPLATE_DIR`.
    filename: str
    #: Catatan versi template.
    change_note: str


#: Jenis surat dengan template DOCX bawaan.
DOCX_LETTER_TYPE_SPECS: tuple[DocxLetterTypeSpec, ...] = (
    DocxLetterTypeSpec(
        code="SURAT_IZIN_PENELITIAN_INDIVIDU",
        name="Surat Izin Penelitian Individu",
        category="penelitian",
        service_code="PM",
        filename="Izin Penelitian Individu.docx",
        change_note="Template DOCX internal — izin penelitian individu.",
    ),
    DocxLetterTypeSpec(
        code="SURAT_IZIN_PENELITIAN_KOLEKTIF",
        name="Surat Izin Penelitian Kolektif",
        category="penelitian",
        service_code="PM",
        filename="Izin Penelitian Kolektif.docx",
        change_note="Template DOCX internal — izin penelitian kelompok.",
    ),
    DocxLetterTypeSpec(
        code="SURAT_IZIN_PRAKTIKUM",
        name="Surat Izin Praktikum",
        category="praktikum",
        service_code="P",
        filename="Izin Praktikum.docx",
        change_note="Template DOCX internal — izin Contingensi Praktikum.",
    ),
    DocxLetterTypeSpec(
        code="SURAT_PENELITIAN_DOSEN",
        name="Surat Penelitian Dosen",
        category="penelitian",
        service_code="PD",
        filename="Penelitian Dosen.docx",
        change_note="Template DOCX internal — surat penelitian dosen.",
    ),
    DocxLetterTypeSpec(
        code="SURAT_PEMINJAMAN_ALAT_LAPANGAN",
        name="Surat Peminjaman Alat Lapangan",
        category="peminjaman",
        service_code="PAL",
        filename="Peminjaman Alat Lapangan.docx",
        change_note="Template DOCX internal — peminjaman alat lapangan.",
    ),
    DocxLetterTypeSpec(
        code="LOGBOOK_PENELITIAN",
        name="Logbook Penelitian",
        category="penelitian",
        service_code="PM",
        filename="Logbook Penelitian.docx",
        change_note=(
            "Form logbook kosong. Peserta mengunduh format ini, mengisinya di "
            "Word, lalu mengunggah hasilnya sebagai luaran penelitian."
        ),
    ),
)


def read_template(filename: str) -> bytes:
    """Baca isi berkas template DOCX bawaan.

    Raises:
        FileNotFoundError: bila berkas template tidak ada di paket.
    """
    path = TEMPLATE_DIR / filename
    if not path.is_file():
        raise FileNotFoundError(f"Berkas template DOCX tidak ditemukan: {path}")
    return path.read_bytes()


def spec_for_code(code: str) -> DocxLetterTypeSpec | None:
    """Cari spesifikasi jenis surat DOCX berdasarkan kodenya."""
    normalized = code.strip().upper()
    for spec in DOCX_LETTER_TYPE_SPECS:
        if spec.code == normalized:
            return spec
    return None


__all__ = [
    "DOCX_LETTER_TYPE_SPECS",
    "TEMPLATE_DIR",
    "DocxLetterTypeSpec",
    "read_template",
    "spec_for_code",
]
