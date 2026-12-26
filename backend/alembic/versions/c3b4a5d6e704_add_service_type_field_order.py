"""add service_types.field_order

Urutan blok isian form pengajuan per jenis layanan. Admin dapat mengubah
urutannya lewat layar pengaturan jenis layanan; form publik mengikuti urutan
yang tersimpan.

Revision ID: c3b4a5d6e704
Revises: c3b4a5d6e703
Create Date: 2026-12-25 11:00:00.000000

"""

from collections.abc import Sequence

import json

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "c3b4a5d6e704"
down_revision: str | Sequence[str] | None = "c3b4a5d6e703"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEFAULT_FIELD_ORDER = [
    "service",
    "identity",
    "members",
    "practicum",
    "clearance",
    "activity",
    "schedule",
    "tools",
]
#: Bawaan dalam bentuk literal SQL untuk kolom JSONB.
DEFAULT_FIELD_ORDER_SQL = (
    "'[\"service\", \"identity\", \"members\", \"practicum\", "
    "\"clearance\", \"activity\", \"schedule\", \"tools\"]'::jsonb"
)


def upgrade() -> None:
    op.add_column(
        "service_types",
        sa.Column(
            "field_order",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text(DEFAULT_FIELD_ORDER_SQL),
        ),
    )
    op.execute(
        sa.text(
            "UPDATE service_types SET field_order = CAST(:order AS jsonb)"
        ).bindparams(order=json.dumps(DEFAULT_FIELD_ORDER))
    )


def downgrade() -> None:
    op.drop_column("service_types", "field_order")
