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
    DEFAULT_SURAT_IZIN_PENELITIAN,
    DEFAULT_SURAT_PENGANTAR_PRAKTIKUM,
)

#: Kode layanan → slug folder surat.
SERVICE_CODE_TO_SLUG: dict[str, str] = {
    code: slug for code, slug, _ in LETTER_SERVICE_FOLDERS
}

#: Kode jenis surat → kode layanan asal surat.
LETTER_TYPE_SERVICE_CODES: dict[str, str] = {
    DEFAULT_SURAT_IZIN_PENELITIAN: "PM",
    DEFAULT_SURAT_PENGANTAR_PRAKTIKUM: "P",
    DEFAULT_FORM_F06: "UJI",
    **{spec.code: spec.service_code for spec in DOCX_LETTER_TYPE_SPECS},
}


def folder_slug_for_service(service_code: str | None) -> str | None:
    """Slug folder surat untuk sebuah kode layanan."""
    if not service_code:
        return None
    return SERVICE_CODE_TO_SLUG.get(service_code.strip().upper())


__all__ = [
    "LETTER_TYPE_SERVICE_CODES",
    "SERVICE_CODE_TO_SLUG",
    "folder_slug_for_service",
]
