"""Selaraskan kode jenis layanan dengan matriks layanan.

Kode jenis layanan menjadi segmen nomor surat, jadi daftar kode lama
(``P-EKS``, ``PM-EKS``, ``UJI``, ``PAL-EKS``, ``BEBAS``, dan ``L`` versi
kolektif) diganti ke kode baku: ``Z-P-EKS``, ``Z-L-EKS``, ``Z-UJI``,
``Z-PAL-EKS``, ``BL``, dan ``LK``. Label jenis layanan ikut diselaraskan
agar sama dengan katalog bawaan sistem.

Revision ID: b7e2c4d19a30
Revises: c2b4a6d8e0f1
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b7e2c4d19a30"
down_revision: str | None = "c2b4a6d8e0f1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: (kategori, kode lama, sub-type lama) → (kode baru, sub-type baru).
#:
#: ``L`` versi kolektif memakai kode sendiri, jadi pemindahannya tidak
#: boleh ikut diterapkan ke kode layanan pada pengajuan — pengajuan lembur
#: individu tetap memakai kode ``L``.
CODE_RENAMES: tuple[tuple[str, str, str | None, str, str | None], ...] = (
    ("external", "P-EKS", None, "Z-P-EKS", None),
    ("external", "PM-EKS", None, "Z-L-EKS", None),
    ("external", "UJI", None, "Z-UJI", None),
    ("external", "PAL-EKS", None, "Z-PAL-EKS", None),
    ("internal", "BEBAS", None, "BL", None),
    ("internal", "L", "Kolektif", "LK", "Kolektif"),
)

#: Kode lama → kode baru untuk pengajuan yang sudah tercatat.
REQUEST_CODE_RENAMES: tuple[tuple[str, str], ...] = (
    ("P-EKS", "Z-P-EKS"),
    ("PM-EKS", "Z-L-EKS"),
    ("UJI", "Z-UJI"),
    ("PAL-EKS", "Z-PAL-EKS"),
    ("BEBAS", "BL"),
)

#: (kategori, kode, sub-type) → label baku.
LABELS: tuple[tuple[str, str, str | None, str], ...] = (
    ("internal", "P", None, "Praktikum"),
    ("internal", "PM", None, "Penelitian Mahasiswa (Individu)"),
    ("internal", "PMK", None, "Penelitian Mahasiswa Kolektif"),
    ("internal", "PD", None, "Penelitian Dosen"),
    ("internal", "PAL", None, "Peminjaman Alat ke Lapangan"),
    ("internal", "K", None, "Peminjaman Ruang & Fasilitas Non-Praktikum"),
    ("internal", "L", "Individu", "Izin Lembur Individu"),
    ("internal", "LK", "Kolektif", "Izin Lembur Kolektif"),
    ("internal", "BL", None, "Surat Keterangan Bebas Tanggungan Lab"),
    ("external", "Z-P-EKS", None, "Praktikum Eksternal"),
    ("external", "Z-L-EKS", None, "Penelitian Eksternal"),
    ("external", "Z-UJI", None, "Pengujian"),
    ("external", "Z-PAL-EKS", None, "Peminjaman Alat Eksternal"),
)

#: Jenis layanan yang wajib memakai persetujuan berjenjang.
APPROVAL_REQUIRED: tuple[tuple[str, str, str | None], ...] = (
    ("internal", "K", None),
)


def upgrade() -> None:
    """Ganti kode lama dan samakan label dengan katalog bawaan."""
    connection = op.get_bind()
    service_types = sa.table(
        "service_types",
        sa.column("category", sa.String),
        sa.column("code", sa.String),
        sa.column("sub_type", sa.String),
        sa.column("label", sa.String),
        sa.column("needs_approval", sa.Boolean),
    )
    service_requests = sa.table(
        "service_requests",
        sa.column("service_code", sa.String),
    )

    for category, old_code, old_sub, new_code, new_sub in CODE_RENAMES:
        connection.execute(
            service_types.update()
            .where(
                service_types.c.category == category,
                service_types.c.code == old_code,
                service_types.c.sub_type == old_sub
                if old_sub is not None
                else service_types.c.sub_type.is_(None),
            )
            .values(code=new_code, sub_type=new_sub)
        )

    for category, code, sub_type, label in LABELS:
        condition = service_types.c.category == category
        condition = condition & (service_types.c.code == code)
        condition = (
            condition & (service_types.c.sub_type == sub_type)
            if sub_type is not None
            else condition & service_types.c.sub_type.is_(None)
        )
        connection.execute(
            service_types.update().where(condition).values(label=label)
        )

    for category, code, sub_type in APPROVAL_REQUIRED:
        condition = service_types.c.category == category
        condition = condition & (service_types.c.code == code)
        condition = (
            condition & (service_types.c.sub_type == sub_type)
            if sub_type is not None
            else condition & service_types.c.sub_type.is_(None)
        )
        connection.execute(
            service_types.update().where(condition).values(needs_approval=True)
        )

    # Pengajuan lama ikut memakai kode baru supaya suratnya tetap ketemu
    # jenis surat yang sesuai.
    for old_code, new_code in REQUEST_CODE_RENAMES:
        connection.execute(
            service_requests.update()
            .where(service_requests.c.service_code == old_code)
            .values(service_code=new_code)
        )


def downgrade() -> None:
    """Kembalikan kode jenis layanan ke daftar lama."""
    connection = op.get_bind()
    service_types = sa.table(
        "service_types",
        sa.column("category", sa.String),
        sa.column("code", sa.String),
        sa.column("sub_type", sa.String),
    )

    service_requests = sa.table(
        "service_requests",
        sa.column("service_code", sa.String),
    )

    for category, old_code, old_sub, new_code, new_sub in CODE_RENAMES:
        condition = service_types.c.category == category
        condition = condition & (service_types.c.code == new_code)
        condition = (
            condition & (service_types.c.sub_type == new_sub)
            if new_sub is not None
            else condition & service_types.c.sub_type.is_(None)
        )
        connection.execute(
            service_types.update()
            .where(condition)
            .values(code=old_code, sub_type=old_sub)
        )
        if (old_code, new_code) in REQUEST_CODE_RENAMES:
            connection.execute(
                service_requests.update()
                .where(service_requests.c.service_code == new_code)
                .values(service_code=old_code)
            )
