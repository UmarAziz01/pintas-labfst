"""add service_request_item_units for locked inventory units

Tabel ini memetakan baris item pengajuan dengan unit fisik yang dikunci
di inventaris. Satu item bisa meminta banyak unit (mis. 50 access point),
jadi pemetaannya butuh tabel tersendiri — "nama barang + jumlah" inilah
yang mengunci unit di inventaris selama pengajuan berjalan.

Revision ID: c3b4a5d6e702
Revises: f2a3b4c5d501
Create Date: 2026-12-24 17:10:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "c3b4a5d6e702"
down_revision: str | Sequence[str] | None = "f2a3b4c5d501"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "service_request_item_units",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("request_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("asset_unit_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "status",
            sa.String(length=20),
            nullable=False,
            server_default=sa.text("'reserved'"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["asset_unit_id"],
            ["asset_units.id"],
            name=op.f("fk_service_request_item_units_asset_unit_id_asset_units"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["item_id"],
            ["service_request_items.id"],
            name=op.f("fk_service_request_item_units_item_id_service_request_items"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["request_id"],
            ["service_requests.id"],
            name=op.f("fk_service_request_item_units_request_id_service_requests"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_service_request_item_units")),
        sa.UniqueConstraint(
            "tenant_id",
            "item_id",
            "asset_unit_id",
            name="uq_sri_units_item_unit",
        ),
    )
    op.create_index(
        "ix_service_request_item_units_tenant_request",
        "service_request_item_units",
        ["tenant_id", "request_id"],
    )
    op.create_index(
        "ix_service_request_item_units_tenant_item",
        "service_request_item_units",
        ["tenant_id", "item_id"],
    )
    op.create_index(
        "ix_service_request_item_units_tenant_id",
        "service_request_item_units",
        ["tenant_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_service_request_item_units_tenant_id",
        table_name="service_request_item_units",
    )
    op.drop_index(
        "ix_service_request_item_units_tenant_item",
        table_name="service_request_item_units",
    )
    op.drop_index(
        "ix_service_request_item_units_tenant_request",
        table_name="service_request_item_units",
    )
    op.drop_table("service_request_item_units")
