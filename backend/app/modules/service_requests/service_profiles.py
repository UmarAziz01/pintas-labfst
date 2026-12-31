"""Profil jenis layanan — satu sumber kebenaran untuk semua layanan.

Tiap jenis layanan punya sifat yang melekat pada kodenya: kelompok kerjanya,
alokasi stok yang dipakai, isian yang wajib ada, dan kelompok data tambahan
yang boleh masuk ke surat. Sifat itu dikumpulkan di sini supaya modul lain
(service request, surat, persetujuan) tidak perlu menulis ``if code == "..."``
di banyak tempat.

Profil hanya memuat fakta yang melekat pada kode layanan. Nilai yang boleh
diubah admin per tenant — seperti batas hari pengajuan dan urutan blok isian
— tetap disimpan di tabel ``service_types``.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

#: Kelompok layanan yang berkegiatan di laboratorium praktikum.
GROUP_PRACTICUM = "praktikum"
#: Kelompok layanan penelitian (internal maupun eksternal).
GROUP_RESEARCH = "penelitian"
#: Kelompok peminjaman ruang, alat, dan pemakaian fasilitas.
GROUP_LOAN = "peminjaman"
#:_groups_ izin lembur.
GROUP_OVERTIME = "lembur"
#: Kelompok surat keterangan bebas tanggungan.
GROUP_CLEARANCE = "clearance"

#: Semua kelompok layanan yang dikenal.
SERVICE_GROUPS: tuple[str, ...] = (
    GROUP_PRACTICUM,
    GROUP_RESEARCH,
    GROUP_LOAN,
    GROUP_OVERTIME,
    GROUP_CLEARANCE,
)

#: Kunci data surat tambahan untuk acara praktikum.
LETTER_BODY_KIND_PRACTICUM = "praktikum"


@dataclass(frozen=True, slots=True)
class ServiceProfile:
    """Sifat melekat pada satu jenis layanan.

    ``label``, ``pool``, dan *)_days_before dipakai sebagai nilai bawaan saat
    katalog layanan dibuat untuk tenant. Setelah itu admin bebas mengubahnya
    melalui pengaturan jenis layanan.
    """

    code: str
    label: str
    category: str
    group: str
    sub_type: str | None = None
    pool: str | None = None
    needs_approval: bool = True
    requires_tools: bool = False
    requires_room: bool = True
    requires_members: bool = False
    requires_schedule: bool = True
    min_days_before: int = 0
    max_days_before: int | None = 30
    #: Ruangan boleh diisi "Lapangan / Outdoor" — untuk kegiatan di luar lab.
    allows_field_location: bool = False
    #: Kunci data surat tambahan milik kelompok layanan ini (lihat modul surat).
    letter_body_kind: str | None = None

    def as_service_type_defaults(self) -> dict[str, Any]:
        """Nilai bawaan baris ``service_types`` untuk profil ini."""
        return {
            "category": self.category,
            "code": self.code,
            "sub_type": self.sub_type,
            "label": self.label,
            "pool": self.pool,
            "needs_approval": self.needs_approval,
            "requires_tools": self.requires_tools,
            "requires_room": self.requires_room,
            "requires_members": self.requires_members,
            "requires_schedule": self.requires_schedule,
            "min_days_before": self.min_days_before,
            "max_days_before": self.max_days_before,
        }


SERVICE_PROFILES: tuple[ServiceProfile, ...] = (
    ServiceProfile(
        code="P",
        label="Praktikum",
        category="internal",
        group=GROUP_PRACTICUM,
        pool="praktikum",
        requires_tools=True,
        requires_room=True,
        requires_schedule=True,
        min_days_before=3,
        max_days_before=30,
        letter_body_kind=LETTER_BODY_KIND_PRACTICUM,
    ),
    ServiceProfile(
        code="PM",
        label="Penelitian Mahasiswa (Individu)",
        category="internal",
        group=GROUP_RESEARCH,
        pool="penelitian",
        requires_tools=True,
        requires_room=True,
        requires_schedule=True,
        min_days_before=1,
        max_days_before=30,
    ),
    ServiceProfile(
        code="PMK",
        label="Penelitian Mahasiswa Kolektif",
        category="internal",
        group=GROUP_RESEARCH,
        pool="penelitian",
        requires_tools=True,
        requires_room=True,
        requires_members=True,
        requires_schedule=True,
        min_days_before=1,
        max_days_before=30,
    ),
    ServiceProfile(
        code="PD",
        label="Penelitian Dosen",
        category="internal",
        group=GROUP_RESEARCH,
        pool="penelitian",
        requires_tools=True,
        requires_room=True,
        requires_schedule=True,
        min_days_before=1,
        max_days_before=30,
    ),
    ServiceProfile(
        code="PAL",
        label="Peminjaman Alat ke Lapangan",
        category="internal",
        group=GROUP_LOAN,
        pool="penelitian",
        requires_tools=True,
        requires_room=True,
        requires_schedule=True,
        min_days_before=1,
        max_days_before=14,
        allows_field_location=True,
    ),
    ServiceProfile(
        code="K",
        label="Peminjaman Ruang & Fasilitas Non-Praktikum",
        category="internal",
        group=GROUP_LOAN,
        pool=None,
        requires_tools=False,
        requires_room=True,
        requires_schedule=True,
        min_days_before=1,
        max_days_before=30,
    ),
    ServiceProfile(
        code="L",
        label="Izin Lembur Individu",
        category="internal",
        group=GROUP_OVERTIME,
        sub_type="Individu",
        pool=None,
        requires_tools=False,
        requires_room=True,
        requires_schedule=True,
        min_days_before=0,
        max_days_before=30,
    ),
    ServiceProfile(
        code="LK",
        label="Izin Lembur Kolektif",
        category="internal",
        group=GROUP_OVERTIME,
        sub_type="Kolektif",
        pool=None,
        requires_tools=False,
        requires_room=True,
        requires_members=True,
        requires_schedule=True,
        min_days_before=0,
        max_days_before=30,
    ),
    ServiceProfile(
        code="BL",
        label="Surat Keterangan Bebas Tanggungan Lab",
        category="internal",
        group=GROUP_CLEARANCE,
        pool=None,
        requires_tools=False,
        requires_room=False,
        requires_schedule=False,
        min_days_before=0,
        max_days_before=None,
    ),
    ServiceProfile(
        code="Z-P-EKS",
        label="Praktikum Eksternal",
        category="external",
        group=GROUP_PRACTICUM,
        pool="praktikum",
        requires_tools=True,
        requires_room=True,
        requires_schedule=True,
        min_days_before=2,
        max_days_before=60,
        letter_body_kind=LETTER_BODY_KIND_PRACTICUM,
    ),
    ServiceProfile(
        code="Z-L-EKS",
        label="Penelitian Eksternal",
        category="external",
        group=GROUP_RESEARCH,
        pool="penelitian",
        requires_tools=True,
        requires_room=True,
        requires_schedule=True,
        min_days_before=2,
        max_days_before=60,
    ),
    ServiceProfile(
        code="Z-UJI",
        label="Pengujian",
        category="external",
        group=GROUP_RESEARCH,
        pool="penelitian",
        requires_tools=True,
        requires_room=True,
        requires_schedule=True,
        min_days_before=2,
        max_days_before=60,
    ),
    ServiceProfile(
        code="Z-PAL-EKS",
        label="Peminjaman Alat Eksternal",
        category="external",
        group=GROUP_LOAN,
        pool="penelitian",
        requires_tools=True,
        requires_room=True,
        requires_schedule=True,
        min_days_before=2,
        max_days_before=60,
        allows_field_location=True,
    ),
)

#: Kode layanan → profilnya.
SERVICE_PROFILE_BY_CODE: dict[str, ServiceProfile] = {
    profile.code: profile for profile in SERVICE_PROFILES
}

#: Katalog jenis layanan bawaan (isi dropdown form pengajuan).
#:
#: Kode di sini juga menjadi segmen penomoran surat, jadi harus sama dengan
#: daftar segmen pada halaman "Penomoran Surat".
DEFAULT_SERVICE_TYPES: list[dict[str, Any]] = [
    profile.as_service_type_defaults() for profile in SERVICE_PROFILES
]


def profile_for(code: str | None) -> ServiceProfile | None:
    """Profil layanan berdasarkan kodenya (tanpa memuat ulang bila tidak ada)."""
    if not code:
        return None
    return SERVICE_PROFILE_BY_CODE.get(code.strip().upper())


def is_practicum_code(code: str | None) -> bool:
    """Apakah kode layanan ini termasuk kelompok praktikum."""
    profile = profile_for(code)
    return profile is not None and profile.group == GROUP_PRACTICUM


def group_for(code: str | None) -> str | None:
    """Kelompok layanan berdasarkan kodenya (null bila kodenya tak dikenal)."""
    profile = profile_for(code)
    return profile.group if profile is not None else None


__all__ = [
    "DEFAULT_SERVICE_TYPES",
    "GROUP_CLEARANCE",
    "GROUP_LOAN",
    "GROUP_OVERTIME",
    "GROUP_PRACTICUM",
    "GROUP_RESEARCH",
    "LETTER_BODY_KIND_PRACTICUM",
    "SERVICE_GROUPS",
    "SERVICE_PROFILE_BY_CODE",
    "SERVICE_PROFILES",
    "ServiceProfile",
    "group_for",
    "is_practicum_code",
    "profile_for",
]
