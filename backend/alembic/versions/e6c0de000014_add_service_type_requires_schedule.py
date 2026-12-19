"""add requires_schedule & form_data, relax service_requests.scheduled_date

- ``service_types.requires_schedule`` menandai jenis layanan yang butuh jadwal.
  Surat keterangan bebas tanggungan tidak punya tanggal penggunaan.
- ``service_requests.form_data`` menyimpan isian khas per jenis layanan
  (mis. "keperluan") tanpa menambah kolom per layanan.
- ``service_requests.scheduled_date`` jadi boleh NULL supaya tiket tanpa
  jadwal bisa disimpan.

Revision ID: e6c0de000014
Revises: e6c0de000013
Create Date: 2026-12-19 10:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "e6c0de000014"
down_revision: str | Sequence[str] | None = "e6c0de000013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CLEARANCE_TYPE = {
    "category": "internal",
    "code": "BEBAS",
    "sub_type": None,
    "label": "Surat Keterangan Bebas Tanggungan Lab",
    "pool": None,
    "needs_approval": True,
    "requires_tools": False,
    "requires_room": False,
    "requires_members": False,
    "requires_schedule": False,
    "is_active": True,
}


def upgrade() -> None:
    op.add_column(
        "service_types",
        sa.Column(
            "requires_schedule",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
    )
    op.add_column(
        "service_requests",
        sa.Column(
            "form_data",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
    )
    op.alter_column("service_requests", "scheduled_date", nullable=True)

    # Tenant yang sudah punya katalog jenis layanan ikut mendapat entri
    # surat bebas tanggungan. Tenant tanpa katalog apa pun akan mendapat
    # seluruh katalog bawaan (termasuk entri ini) saat katalognya diminta.
    op.execute(
        sa.text(
            """
            INSERT INTO service_types (
                tenant_id, category, code, sub_type, label, pool, needs_approval,
                requires_tools, requires_room, requires_members, requires_schedule,
                is_active, created_at, updated_at
            )
            SELECT DISTINCT ON (existing.tenant_id)
                existing.tenant_id, :category, :code, :sub_type, :label, :pool,
                :needs_approval, :requires_tools, :requires_room, :requires_members,
                :requires_schedule, :is_active, now(), now()
            FROM service_types existing
            WHERE NOT EXISTS (
                SELECT 1 FROM service_types already
                WHERE already.tenant_id = existing.tenant_id
                  AND already.category = :category
                  AND already.code = :code
            )
            ORDER BY existing.tenant_id
            """
        ).bindparams(
            category=CLEARANCE_TYPE["category"],
            code=CLEARANCE_TYPE["code"],
            sub_type=CLEARANCE_TYPE["sub_type"],
            label=CLEARANCE_TYPE["label"],
            pool=CLEARANCE_TYPE["pool"],
            needs_approval=CLEARANCE_TYPE["needs_approval"],
            requires_tools=CLEARANCE_TYPE["requires_tools"],
            requires_room=CLEARANCE_TYPE["requires_room"],
            requires_members=CLEARANCE_TYPE["requires_members"],
            requires_schedule=CLEARANCE_TYPE["requires_schedule"],
            is_active=CLEARANCE_TYPE["is_active"],
        )
    )


def downgrade() -> None:
    op.execute(
        sa.text(
            """
            DELETE FROM service_types
            WHERE code = 'BEBAS' AND sub_type IS NULL
            """
        )
    )
    op.alter_column("service_requests", "scheduled_date", nullable=False)
    op.drop_column("service_requests", "form_data")
    op.drop_column("service_types", "requires_schedule")
