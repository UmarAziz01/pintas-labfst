"""Unit test pemetaan surat ke folder penyimpanan per layanan.

Cakupan:

* ``SYSTEM_FOLDER_SPECS`` memuat sepuluh folder layanan di bawah ``letters``,
* prefix MinIO di ``app/core/storage.py`` sinkron dengan baris DB,
* ``folder_slug_for_service`` memetakan kode layanan ke slug folder,
* setiap jenis surat bawaan punya kode layanan yang dikenal.
"""

from __future__ import annotations

from app.core.storage import LETTER_SERVICE_FOLDERS, storage_layout
from app.modules.letters.docx_templates import DOCX_LETTER_TYPE_SPECS
from app.modules.letters.models import (
    DEFAULT_FORM_F06,
    DEFAULT_SURAT_IZIN_PENELITIAN,
    DEFAULT_SURAT_PENGANTAR_PRAKTIKUM,
)
from app.modules.letters.service_folders import (
    LETTER_TYPE_SERVICE_CODES,
    SERVICE_CODE_TO_SLUG,
    folder_slug_for_service,
)
from app.modules.storage.seed import SYSTEM_FOLDER_SPECS

#: Seluruh slug folder layanan yang harus ada di tree penyimpanan.
EXPECTED_SLUGS = {
    "praktikum",
    "penelitian-mahasiswa",
    "penelitian-dosen",
    "peminjaman-alat-lapangan",
    "peminjaman-ruang",
    "izin-lembur",
    "praktikum-eksternal",
    "penelitian-eksternal",
    "pengujian",
    "peminjaman-alat-eksternal",
}


def test_ten_letter_service_folders_declared() -> None:
    assert len(LETTER_SERVICE_FOLDERS) == 10
    assert {slug for _, slug, _ in LETTER_SERVICE_FOLDERS} == EXPECTED_SLUGS


def test_system_folder_specs_contain_letter_service_folders() -> None:
    spec_paths = {path for path, _, _ in SYSTEM_FOLDER_SPECS}
    for _, slug, _ in LETTER_SERVICE_FOLDERS:
        assert f"letters/{slug}" in spec_paths

    letter_specs = {
        path: (name, category)
        for path, name, category in SYSTEM_FOLDER_SPECS
        if path.startswith("letters/")
    }
    for _, slug, name in LETTER_SERVICE_FOLDERS:
        assert letter_specs[f"letters/{slug}"] == (name, "letters")


def test_minio_prefixes_match_database_rows() -> None:
    prefixes = {
        folder.prefix.split("/{tenant_slug}/", 1)[1]
        for folder in storage_layout.folders
        if "{tenant_slug}" in folder.prefix
    }
    for _, slug, _ in LETTER_SERVICE_FOLDERS:
        assert f"letters/{slug}" in prefixes


def test_folder_slug_for_service() -> None:
    assert folder_slug_for_service("P") == "praktikum"
    assert folder_slug_for_service("pm") == "penelitian-mahasiswa"
    assert folder_slug_for_service("PAL-EKS") == "peminjaman-alat-eksternal"
    assert folder_slug_for_service("TIDAK-ADA") is None
    assert folder_slug_for_service(None) is None


def test_known_letter_types_map_to_known_service_codes() -> None:
    for code in (
        DEFAULT_SURAT_IZIN_PENELITIAN,
        DEFAULT_SURAT_PENGANTAR_PRAKTIKUM,
        DEFAULT_FORM_F06,
    ):
        assert LETTER_TYPE_SERVICE_CODES[code] in SERVICE_CODE_TO_SLUG

    for spec in DOCX_LETTER_TYPE_SPECS:
        assert spec.service_code in SERVICE_CODE_TO_SLUG
        assert LETTER_TYPE_SERVICE_CODES[spec.code] == spec.service_code
