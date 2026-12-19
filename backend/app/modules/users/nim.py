"""Penerjemah NIM mahasiswa UINSA menjadi identitas akademik.

Nomor Induk Mahasiswa UINSA memuat informasi program studi secara implisit.
Contoh ``09010623014``::

    09  |  01  |  06  |  23  | 014
    ^      ^      ^      ^      ^
    |      |      |      |      urut absensi dalam prodi
    |      |      |      tahun masuk (2023)
    |      |      kode program studi
    |      kode jalur masuk
    kode fakultas

Artinya NIM cukup untuk mengetahui prodi asal mahasiswa tanpa perlu
menanyakan atau menebak. Modul ini dipakai form pengajuan layanan publik:
saat pemohon mengetik NIM, program studinya langsung terisi.

Pemetaan kode prodi berikut berlaku untuk jenjang S1 Fakultas Sains dan
Teknologi (FST)::

    01 Biologi          02 Matematika        03 Arsitektur
    04 Ilmu Kelautan   05 Teknik Lingkungan 06 Sistem Informasi
    07 Teknik Sipil
"""

import re
from dataclasses import dataclass
from typing import Any

#: Panjang NIM lengkap (fakultas + jalur + prodi + tahun + urut).
NIM_LENGTH = 11

#: Prodi FST jenjang S1: kode prodi pada NIM → (kode program studi, nama prodi).
FST_STUDY_PROGRAMS: tuple[dict[str, str], ...] = (
    {"nim_code": "01", "code": "S1-BIO", "name": "Biologi"},
    {"nim_code": "02", "code": "S1-MAT", "name": "Matematika"},
    {"nim_code": "03", "code": "S1-ARS", "name": "Arsitektur"},
    {"nim_code": "04", "code": "S1-IKL", "name": "Ilmu Kelautan"},
    {"nim_code": "05", "code": "S1-TL", "name": "Teknik Lingkungan"},
    {"nim_code": "06", "code": "S1-SI", "name": "Sistem Informasi"},
    {"nim_code": "07", "code": "S1-TS", "name": "Teknik Sipil"},
)

#: Kode prodi pada NIM → nama prodi.
FST_STUDY_PROGRAM_CODES: dict[str, str] = {
    program["nim_code"]: program["name"] for program in FST_STUDY_PROGRAMS
}

#: Kode fakultas → nama fakultas.
FACULTY_CODES: dict[str, str] = {
    "09": "Fakultas Sains dan Teknologi",
}

#: Kode jalur masuk. Namanya belum baku di sumber data, jadi yang dipakai
#: hanya kodenya (``Jalur 01``) — tidak perlu ditebak.
ENTRY_PATH_CODES: tuple[str, ...] = ("01", "02", "03", "04", "05")

_DIGITS_ONLY = re.compile(r"^\d+$")


@dataclass(frozen=True, slots=True)
class NimIdentity:
    """Hasil pembacaan NIM menjadi data akademik."""

    nim: str
    faculty_code: str
    faculty_name: str | None
    entry_path_code: str
    entry_path_name: str | None
    study_program_code: str
    study_program_name: str | None
    cohort_year: int | None
    sequence: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "nim": self.nim,
            "faculty_code": self.faculty_code,
            "faculty_name": self.faculty_name,
            "entry_path_code": self.entry_path_code,
            "entry_path_name": self.entry_path_name,
            "study_program_code": self.study_program_code,
            "study_program_name": self.study_program_name,
            "cohort_year": self.cohort_year,
            "sequence": self.sequence,
        }


def parse_nim(nim: str) -> NimIdentity | None:
    """Baca NIM menjadi data akademik, atau ``None`` bila formatnya tak dikenal.

    Format tak dikenal tidak dianggap error: NIM eksternal, NIP, atau nomor
    identitas mitra sering diketik di kolom yang sama, dan pemohon tetap
    boleh mengisi isian identitasnya secara manual.
    """
    key = nim.strip()
    if len(key) != NIM_LENGTH or not _DIGITS_ONLY.match(key):
        return None

    faculty_code = key[0:2]
    entry_path_code = key[2:4]
    study_program_code = key[4:6]
    year_code = key[6:8]
    sequence = key[8:11]

    # Tahun masuk dua digit: 00-49 → 2000-an, 50-99 → 1900-an.
    year = int(year_code)
    cohort_year = year + 2000 if year < 50 else year + 1900

    return NimIdentity(
        nim=key,
        faculty_code=faculty_code,
        faculty_name=FACULTY_CODES.get(faculty_code),
        entry_path_code=entry_path_code,
        entry_path_name=(
            f"Jalur {entry_path_code}" if entry_path_code in ENTRY_PATH_CODES else None
        ),
        study_program_code=study_program_code,
        study_program_name=FST_STUDY_PROGRAM_CODES.get(study_program_code),
        cohort_year=cohort_year,
        sequence=sequence,
    )


def list_fst_study_programs() -> list[dict[str, str]]:
    """Daftar program studi FST jenjang S1 beserta kode NIM-nya."""
    return [dict(program) for program in FST_STUDY_PROGRAMS]
