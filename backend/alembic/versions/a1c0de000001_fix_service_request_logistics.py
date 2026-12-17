"""fix service request logistics

Revision ID: a1c0de000001
Revises: e1a4c8f2b7d9
Create Date: 2026-12-14 09:00:00.000000

Perubahan pendukung bugfix modul pengajuan layanan:

* ``service_requests.rejected_at`` — waktu penolakan (admin maupun email).
* ``service_requests.nomor_surat_pengantar`` — nomor surat pengantar manual.
* ``service_request_items.asset_unit_id`` — unit fisik yang dipinjam (PAL).
* ``service_request_items.asset_stock_id`` — baris stok yang dikunci, supaya
  reservasi stok bisa dilepas tepat pada baris yang sama.
* ``asset_stock_logs.actor_id`` — jadi nullable, mutasi stok yang dipicu
  pengajuan (tanpa pemohon yang login) tidak punya aktor pengguna.

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a1c0de000001"
down_revision: str | Sequence[str] | None = "e1a4c8f2b7d9"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # ------------------------------------------------- service_requests
    op.add_column(
        "service_requests",
        sa.Column("rejected_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "service_requests",
        sa.Column("nomor_surat_pengantar", sa.String(length=60), nullable=True),
    )

    # ---------------------------------------------- service_request_items
    op.add_column(
        "service_request_items",
        sa.Column("asset_unit_id", sa.UUID(), nullable=True),
    )
    op.add_column(
        "service_request_items",
        sa.Column("asset_stock_id", sa.UUID(), nullable=True),
    )
    op.create_foreign_key(
        "fk_service_request_items_asset_unit_id_asset_units",
        "service_request_items",
        "asset_units",
        ["asset_unit_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_service_request_items_asset_stock_id_asset_stocks",
        "service_request_items",
        "asset_stocks",
        ["asset_stock_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_service_request_items_tenant_unit",
        "service_request_items",
        ["tenant_id", "asset_unit_id"],
        unique=False,
    )
    op.create_index(
        "ix_service_request_items_tenant_stock",
        "service_request_items",
        ["tenant_id", "asset_stock_id"],
        unique=False,
    )

    # --------------------------------------------------- asset_stock_logs
    op.drop_constraint(
        "fk_asset_stock_logs_actor_id_users", "asset_stock_logs", type_="foreignkey"
    )
    op.alter_column("asset_stock_logs", "actor_id", existing_type=sa.UUID(), nullable=True)
    op.create_foreign_key(
        "fk_asset_stock_logs_actor_id_users",
        "asset_stock_logs",
        "users",
        ["actor_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_asset_stock_logs_actor_id_users", "asset_stock_logs", type_="foreignkey"
    )
    op.alter_column("asset_stock_logs", "actor_id", existing_type=sa.UUID(), nullable=False)
    op.create_foreign_key(
        "fk_asset_stock_logs_actor_id_users",
        "asset_stock_logs",
        "users",
        ["actor_id"],
        ["id"],
        ondelete="RESTRICT",
    )

    op.drop_index("ix_service_request_items_tenant_stock", table_name="service_request_items")
    op.drop_index("ix_service_request_items_tenant_unit", table_name="service_request_items")
    op.drop_constraint(
        "fk_service_request_items_asset_stock_id_asset_stocks",
        "service_request_items",
        type_="foreignkey",
    )
    op.drop_constraint(
        "fk_service_request_items_asset_unit_id_asset_units",
        "service_request_items",
        type_="foreignkey",
    )
    op.drop_column("service_request_items", "asset_stock_id")
    op.drop_column("service_request_items", "asset_unit_id")

    op.drop_column("service_requests", "nomor_surat_pengantar")
    op.drop_column("service_requests", "rejected_at")
