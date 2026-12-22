"""Hubungkan jenis surat dengan kode layanan dan alur persetujuan.

Jenis surat kini menyimpan ``service_code`` (segmen penomoran) dan
``approval_flow_id`` (alur persetujuan) sendiri, sehingga admin dapat
memverifikasi dan mengubahnya lewat Konfigurasi Surat.

Nilai awal diambil dari pemetaan bawaan sistem dan dari alur persetujuan
yang sudah terdaftar pada ``service_types``.

Revision ID: b4e1d7c2a906
Revises: d5c9e2f71a03
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b4e1d7c2a906"
down_revision: str | None = "d5c9e2f71a03"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: Kode jenis surat -> kode layanan (segmen penomoran).
LETTER_TYPE_SERVICE_CODES: dict[str, str] = {
    "FORM_F06": "Z-UJI",
    "LOGBOOK_PENELITIAN": "PM",
    "SURAT_BEBAS_LAB": "BL",
    "SURAT_BEBAS_TANGGUNGAN_FST": "BL",
    "SURAT_IZIN_LEMBUR_FST": "L",
    "SURAT_IZIN_LEMBUR_KOLEKTIF_FST": "LK",
    "SURAT_IZIN_PENELITIAN": "PM",
    "SURAT_IZIN_PENELITIAN_INDIVIDU": "PM",
    "SURAT_IZIN_PENELITIAN_KOLEKTIF": "PM",
    "SURAT_IZIN_PRAKTIKUM": "P",
    "SURAT_PEMINJAMAN_ALAT_EKSTERNAL_FST": "Z-PAL-EKS",
    "SURAT_PEMINJAMAN_ALAT_FST": "PAL",
    "SURAT_PEMINJAMAN_ALAT_LAPANGAN": "PAL",
    "SURAT_PEMINJAMAN_RUANG_FST": "K",
    "SURAT_PENELITIAN_DOSEN": "PD",
    "SURAT_PENELITIAN_DOSEN_FST": "PD",
    "SURAT_PENELITIAN_EKSTERNAL_FST": "Z-L-EKS",
    "SURAT_PENELITIAN_MAHASISWA_FST": "PM",
    "SURAT_PENELITIAN_MAHASISWA_KOLEKTIF_FST": "PMK",
    "SURAT_PENGANTAR_PRAKTIKUM": "P",
    "SURAT_PENGUJIAN_FST": "Z-UJI",
    "SURAT_PRAKTIKUM_EKSTERNAL_FST": "Z-P-EKS",
    "SURAT_PRAKTIKUM_FST": "P",
}


def upgrade() -> None:
    """Tambah kolom koneksi dan isi nilainya."""
    op.add_column(
        "letter_types",
        sa.Column("service_code", sa.String(length=50), nullable=True),
    )
    op.add_column(
        "letter_types",
        sa.Column(
            "approval_flow_id",
            sa.UUID(),
            sa.ForeignKey("approval_flows.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index(
        "ix_letter_types_tenant_service_code",
        "letter_types",
        ["tenant_id", "service_code"],
    )

    connection = op.get_bind()
    for letter_code, service_code in LETTER_TYPE_SERVICE_CODES.items():
        connection.execute(
            sa.text(
                "UPDATE letter_types SET service_code = :service_code, updated_at = NOW() "
                "WHERE code = :code AND service_code IS NULL"
            ),
            {"service_code": service_code, "code": letter_code},
        )

    # Alur persetujuan diambil dari jenis layanan yang memakai kode layanan
    # yang sama, sehingga surat dan pengajuannya memakai alur yang sama.
    connection.execute(
        sa.text(
            """
            UPDATE letter_types lt
            SET approval_flow_id = st.approval_flow_id, updated_at = NOW()
            FROM service_types st
            WHERE st.tenant_id = lt.tenant_id
              AND st.code = lt.service_code
              AND st.deleted_at IS NULL
              AND st.approval_flow_id IS NOT NULL
              AND lt.approval_flow_id IS NULL
              AND lt.deleted_at IS NULL
            """
        )
    )


def downgrade() -> None:
    """Lepas kolom koneksi."""
    op.drop_index("ix_letter_types_tenant_service_code", table_name="letter_types")
    op.drop_column("letter_types", "approval_flow_id")
    op.drop_column("letter_types", "service_code")
