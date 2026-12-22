"""Tautkan alur persetujuan jenis layanan ke alur bawaan yang sesuai.

Nama alur bawaan beberapa layanan pernah berubah, sehingga layanan yang
sudah tertaut — dan jenis surat yang mewarisi tautan itu — tertinggal ke alur
milik layanan lain (mis. izin lembur kolektif memakai alur izin lembur
individu).

Migrasi ini menautkan ulang hanya bila alur yang terpakai memang alur bawaan
milik kode layanan lain; alur pilihan admin tidak disentuh.

Revision ID: b4e1d7c2a907
Revises: b4e1d7c2a906
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b4e1d7c2a907"
down_revision: str | None = "b4e1d7c2a906"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: Kode layanan -> nama alur persetujuan bawaannya.
DEFAULT_FLOW_NAMES: dict[str, str] = {
    "P": "Persetujuan Praktikum",
    "PM": "Persetujuan Penelitian Mahasiswa",
    "PMK": "Persetujuan Penelitian Mahasiswa Kolektif",
    "PD": "Persetujuan Penelitian Dosen",
    "K": "Persetujuan Peminjaman Ruang",
    "PAL": "Persetujuan Peminjaman Alat ke Lapangan",
    "L": "Persetujuan Izin Lembur",
    "LK": "Persetujuan Izin Lembur Kolektif",
    "BL": "Persetujuan Surat Bebas Tanggungan",
    "Z-P-EKS": "Persetujuan Praktikum Eksternal",
    "Z-L-EKS": "Persetujuan Penelitian Eksternal",
    "Z-UJI": "Persetujuan Pengujian",
    "Z-PAL-EKS": "Persetujuan Peminjaman Alat Eksternal",
}


def _repair(connection: sa.Connection) -> None:
    """Tautkan ulang alur yang tertinggal ke alur bawaan miliknya."""
    tenants = connection.execute(
        sa.text("SELECT DISTINCT tenant_id FROM service_types")
    ).scalars()
    for tenant_id in list(tenants):
        flows = connection.execute(
            sa.text(
                "SELECT id, name FROM approval_flows "
                "WHERE tenant_id = :tenant_id AND deleted_at IS NULL"
            ),
            {"tenant_id": tenant_id},
        ).all()
        flow_by_name = {name: flow_id for flow_id, name in flows}
        target_by_code = {
            code: flow_by_name[name]
            for code, name in DEFAULT_FLOW_NAMES.items()
            if name in flow_by_name
        }
        if not target_by_code:
            continue
        owners: dict[object, set[str]] = {}
        for code, flow_id in target_by_code.items():
            owners.setdefault(flow_id, set()).add(code)

        rows = connection.execute(
            sa.text(
                "SELECT id, code, approval_flow_id FROM service_types "
                "WHERE tenant_id = :tenant_id AND deleted_at IS NULL"
            ),
            {"tenant_id": tenant_id},
        ).all()
        for row_id, code, flow_id in rows:
            target = target_by_code.get((code or "").strip().upper())
            if target is None or flow_id is None or flow_id == target:
                continue
            if flow_id not in owners:
                continue
            if (code or "").strip().upper() in owners[flow_id]:
                continue
            connection.execute(
                sa.text(
                    "UPDATE service_types SET approval_flow_id = :flow_id, updated_at = NOW() "
                    "WHERE id = :id"
                ),
                {"flow_id": target, "id": row_id},
            )

        letter_rows = connection.execute(
            sa.text(
                "SELECT id, service_code, approval_flow_id FROM letter_types "
                "WHERE tenant_id = :tenant_id AND deleted_at IS NULL"
            ),
            {"tenant_id": tenant_id},
        ).all()
        for row_id, service_code, flow_id in letter_rows:
            target = target_by_code.get((service_code or "").strip().upper())
            if target is None or flow_id is None or flow_id == target:
                continue
            if flow_id not in owners:
                continue
            if (service_code or "").strip().upper() in owners[flow_id]:
                continue
            connection.execute(
                sa.text(
                    "UPDATE letter_types SET approval_flow_id = :flow_id, updated_at = NOW() "
                    "WHERE id = :id"
                ),
                {"flow_id": target, "id": row_id},
            )


def upgrade() -> None:
    """Tautkan ulang alur persetujuan yang tertinggal."""
    _repair(op.get_bind())


def downgrade() -> None:
    """Tidak ada perubahan yang perlu dibatalkan."""
