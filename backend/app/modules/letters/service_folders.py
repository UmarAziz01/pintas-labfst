"""Pemetaan surat ke folder penyimpanan per layanan.

Surat terbit dipisah per layanan: setiap layanan di halaman landing punya
folder sendiri di object storage sehingga arsip mudah dipilah tanpa harus
membuka satu folder surat yang berisi semua layanan.

Penentuan folder memakai dua sumber, berurutan:

1. Pengajuan layanan asal surat (``Letter.source_service_request_id``) —
   dipakai bila surat dibuat dari sebuah pengajuan.
2. Kode layanan bawaan jenis suratnya — dipakai untuk surat yang dibuat
   manual lewat menu Persuratan.

Surat tanpa sumber layanan yang cocok disimpan di folder ``Surat`` (root).
"""

from app.core.storage import LETTER_SERVICE_FOLDERS
from app.modules.letters.docx_templates import DOCX_LETTER_TYPE_SPECS
from app.modules.letters.models import (
    DEFAULT_FORM_F06,
    DEFAULT_SURAT_BEBAS_LAB,
    DEFAULT_SURAT_IZIN_PENELITIAN,
    DEFAULT_SURAT_PENGANTAR_PRAKTIKUM,
)
from app.modules.letters.service_templates import SERVICE_LETTER_SPECS

#: Kode layanan → slug folder surat.
SERVICE_CODE_TO_SLUG: dict[str, str] = {
    code: slug for code, slug, _ in LETTER_SERVICE_FOLDERS
}

#: Kode jenis surat → kode layanan asal surat.
#:
#: Surat siap pakai (HTML) diletakkan lebih dulu supaya layanan memakai
#: template yang sudah lengkap dengan blok tanda tangan dan QR keaslian.
#: Jenis surat bawaan lama dan varian DOCX tetap dipetakan sebagai pilihan
#: lain untuk layanan yang sama.
LETTER_TYPE_SERVICE_CODES: dict[str, str] = {
    **{spec.code: spec.service_code for spec in SERVICE_LETTER_SPECS},
    DEFAULT_SURAT_IZIN_PENELITIAN: "PM",
    DEFAULT_SURAT_PENGANTAR_PRAKTIKUM: "P",
    DEFAULT_SURAT_BEBAS_LAB: "BL",
    DEFAULT_FORM_F06: "Z-UJI",
    **{spec.code: spec.service_code for spec in DOCX_LETTER_TYPE_SPECS},
}

#: Kode layanan → kode jenis surat. Satu layanan bisa punya beberapa jenis
#: surat; yang dipakai adalah jenis surat pertama pada daftar.
SERVICE_LETTER_TYPE_CODES: dict[str, str] = {}
for _letter_code, _service_code in LETTER_TYPE_SERVICE_CODES.items():
    SERVICE_LETTER_TYPE_CODES.setdefault(_service_code, _letter_code)


def letter_type_code_for_service(service_code: str | None) -> str | None:
    """Kode jenis surat yang dipakai sebuah kode layanan."""
    if not service_code:
        return None
    return SERVICE_LETTER_TYPE_CODES.get(service_code.strip().upper())


def folder_slug_for_service(service_code: str | None) -> str | None:
    """Slug folder surat untuk sebuah kode layanan."""
    if not service_code:
        return None
    return SERVICE_CODE_TO_SLUG.get(service_code.strip().upper())


__all__ = [
    "LETTER_TYPE_SERVICE_CODES",
    "SERVICE_CODE_TO_SLUG",
    "SERVICE_LETTER_TYPE_CODES",
    "folder_slug_for_service",
    "letter_type_code_for_service",
]
