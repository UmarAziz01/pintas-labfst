"""add_assets_module

Revision ID: 071a246c33d3
Revises: dbc4f08587df
Create Date: 2026-12-05 17:05:00.000000

"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "071a246c33d3"
down_revision: str | Sequence[str] | None = "dbc4f08587df"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TENANT_TABLES = (
    "asset_categories",
    "storage_locations",
    "asset_items",
    "asset_units",
    "asset_stocks",
    "asset_stock_logs",
)


def upgrade() -> None:
    op.create_table(
        "asset_categories",
        sa.Column("parent_id", sa.UUID(), nullable=True),
        sa.Column("code", sa.String(length=30), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column(
            "id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["parent_id"],
            ["asset_categories.id"],
            name=op.f("fk_asset_categories_parent_id_asset_categories"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_asset_categories")),
        sa.UniqueConstraint("tenant_id", "id", name="uq_asset_categories_tenant_id"),
    )
    op.create_index(
        op.f("ix_asset_categories_tenant_id"), "asset_categories", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_asset_categories_tenant_parent",
        "asset_categories",
        ["tenant_id", "parent_id"],
        unique=False,
    )
    op.create_index(
        "uq_asset_categories_tenant_code",
        "asset_categories",
        ["tenant_id", "code"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "storage_locations",
        sa.Column("org_unit_id", sa.UUID(), nullable=True),
        sa.Column("room_id", sa.UUID(), nullable=True),
        sa.Column("code", sa.String(length=30), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column(
            "id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["org_unit_id"],
            ["org_units.id"],
            name=op.f("fk_storage_locations_org_unit_id_org_units"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["room_id"],
            ["rooms.id"],
            name=op.f("fk_storage_locations_room_id_rooms"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_storage_locations")),
        sa.UniqueConstraint("tenant_id", "id", name="uq_storage_locations_tenant_id"),
    )
    op.create_index(
        op.f("ix_storage_locations_tenant_id"), "storage_locations", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_storage_locations_tenant_org_unit",
        "storage_locations",
        ["tenant_id", "org_unit_id"],
        unique=False,
    )
    op.create_index(
        "uq_storage_locations_tenant_code",
        "storage_locations",
        ["tenant_id", "code"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "asset_items",
        sa.Column("category_id", sa.UUID(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("brand", sa.String(length=100), nullable=True),
        sa.Column("model", sa.String(length=100), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "tracking_mode",
            sa.String(length=20),
            server_default=sa.text("'individual'"),
            nullable=False,
        ),
        sa.Column("unit_name", sa.String(length=30), nullable=True),
        sa.Column("min_stock_threshold", sa.Numeric(14, 3), nullable=True),
        sa.Column(
            "is_loanable", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column("loan_rules", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False
        ),
        sa.Column(
            "id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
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
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["category_id"],
            ["asset_categories.id"],
            name=op.f("fk_asset_items_category_id_asset_categories"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_asset_items")),
        sa.UniqueConstraint("tenant_id", "id", name="uq_asset_items_tenant_id"),
    )
    op.create_index(op.f("ix_asset_items_tenant_id"), "asset_items", ["tenant_id"], unique=False)
    op.create_index(
        "ix_asset_items_tenant_category",
        "asset_items",
        ["tenant_id", "category_id"],
        unique=False,
    )
    op.create_index(
        "ix_asset_items_tenant_name", "asset_items", ["tenant_id", "name"], unique=False
    )
    op.create_index(
        "ix_asset_items_tenant_tracking_mode",
        "asset_items",
        ["tenant_id", "tracking_mode"],
        unique=False,
    )

    op.create_table(
        "asset_units",
        sa.Column("item_id", sa.UUID(), nullable=False),
        sa.Column("location_id", sa.UUID(), nullable=False),
        sa.Column("asset_code", sa.String(length=100), nullable=True),
        sa.Column("serial_number", sa.String(length=100), nullable=True),
        sa.Column(
            "lifecycle_status",
            sa.String(length=20),
            server_default=sa.text("'available'"),
            nullable=False,
        ),
        sa.Column(
            "condition_status",
            sa.String(length=20),
            server_default=sa.text("'good'"),
            nullable=False,
        ),
        sa.Column("purchase_date", sa.Date(), nullable=True),
        sa.Column("purchase_price", sa.Numeric(14, 2), nullable=True),
        sa.Column("supplier", sa.String(length=150), nullable=True),
        sa.Column("funding_source", sa.String(length=100), nullable=True),
        sa.Column("warranty_expires_at", sa.Date(), nullable=True),
        sa.Column("useful_life_years", sa.Integer(), nullable=True),
        sa.Column("disposed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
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
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["item_id"],
            ["asset_items.id"],
            name=op.f("fk_asset_units_item_id_asset_items"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["location_id"],
            ["storage_locations.id"],
            name=op.f("fk_asset_units_location_id_storage_locations"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_asset_units")),
        sa.UniqueConstraint("tenant_id", "id", name="uq_asset_units_tenant_id"),
    )
    op.create_index(op.f("ix_asset_units_tenant_id"), "asset_units", ["tenant_id"], unique=False)
    op.create_index(
        "ix_asset_units_tenant_item", "asset_units", ["tenant_id", "item_id"], unique=False
    )
    op.create_index(
        "ix_asset_units_tenant_location_status",
        "asset_units",
        ["tenant_id", "location_id", "lifecycle_status"],
        unique=False,
    )
    op.create_index(
        "ix_asset_units_tenant_serial",
        "asset_units",
        ["tenant_id", "serial_number"],
        unique=False,
    )
    op.create_index(
        "uq_asset_units_tenant_asset_code",
        "asset_units",
        ["tenant_id", "asset_code"],
        unique=True,
        postgresql_where=sa.text("asset_code IS NOT NULL AND deleted_at IS NULL"),
    )

    op.create_table(
        "asset_stocks",
        sa.Column("item_id", sa.UUID(), nullable=False),
        sa.Column("location_id", sa.UUID(), nullable=False),
        sa.Column(
            "quantity",
            sa.Numeric(14, 3),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column(
            "id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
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
            ["item_id"],
            ["asset_items.id"],
            name=op.f("fk_asset_stocks_item_id_asset_items"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["location_id"],
            ["storage_locations.id"],
            name=op.f("fk_asset_stocks_location_id_storage_locations"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_asset_stocks")),
        sa.UniqueConstraint("tenant_id", "id", name="uq_asset_stocks_tenant_id"),
    )
    op.create_index(op.f("ix_asset_stocks_tenant_id"), "asset_stocks", ["tenant_id"], unique=False)
    op.create_index(
        "uq_stock_item_location",
        "asset_stocks",
        ["tenant_id", "item_id", "location_id"],
        unique=True,
    )

    op.create_table(
        "asset_stock_logs",
        sa.Column("stock_id", sa.UUID(), nullable=False),
        sa.Column("actor_id", sa.UUID(), nullable=False),
        sa.Column("change_type", sa.String(length=20), nullable=False),
        sa.Column("quantity", sa.Numeric(14, 3), nullable=False),
        sa.Column("quantity_after", sa.Numeric(14, 3), nullable=False),
        sa.Column("ref_type", sa.String(length=30), nullable=True),
        sa.Column("ref_id", sa.UUID(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
            name=op.f("fk_asset_stock_logs_actor_id_users"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["stock_id"],
            ["asset_stocks.id"],
            name=op.f("fk_asset_stock_logs_stock_id_asset_stocks"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_asset_stock_logs")),
    )
    op.create_index(
        op.f("ix_asset_stock_logs_tenant_id"), "asset_stock_logs", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_asset_stock_logs_tenant_stock_created",
        "asset_stock_logs",
        ["tenant_id", "stock_id", "created_at"],
        unique=False,
    )

    # Enable PostgreSQL Row-Level Security (RLS) on tenant-scoped asset tables.
    for tbl in TENANT_TABLES:
        op.execute(f"ALTER TABLE {tbl} ENABLE ROW LEVEL SECURITY")
        op.execute(
            f"""
            CREATE POLICY tenant_isolation ON {tbl}
            USING (
                NULLIF(current_setting('app.tenant_id', true), '') IS NULL
                OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
            )
            WITH CHECK (
                NULLIF(current_setting('app.tenant_id', true), '') IS NULL
                OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
            )
            """
        )


def downgrade() -> None:
    for tbl in reversed(TENANT_TABLES):
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {tbl}")
        op.execute(f"ALTER TABLE {tbl} DISABLE ROW LEVEL SECURITY")

    op.drop_table("asset_stock_logs")
    op.drop_index(
        "ix_asset_stock_logs_tenant_stock_created", table_name="asset_stock_logs"
    )
    op.drop_index(op.f("ix_asset_stock_logs_tenant_id"), table_name="asset_stock_logs")

    op.drop_table("asset_stocks")
    op.drop_index("uq_stock_item_location", table_name="asset_stocks")
    op.drop_index(op.f("ix_asset_stocks_tenant_id"), table_name="asset_stocks")

    op.drop_table("asset_units")
    op.drop_index("uq_asset_units_tenant_asset_code", table_name="asset_units")
    op.drop_index("ix_asset_units_tenant_serial", table_name="asset_units")
    op.drop_index(
        "ix_asset_units_tenant_location_status", table_name="asset_units"
    )
    op.drop_index("ix_asset_units_tenant_item", table_name="asset_units")
    op.drop_index(op.f("ix_asset_units_tenant_id"), table_name="asset_units")

    op.drop_table("asset_items")
    op.drop_index("ix_asset_items_tenant_tracking_mode", table_name="asset_items")
    op.drop_index("ix_asset_items_tenant_name", table_name="asset_items")
    op.drop_index("ix_asset_items_tenant_category", table_name="asset_items")
    op.drop_index(op.f("ix_asset_items_tenant_id"), table_name="asset_items")

    op.drop_table("storage_locations")
    op.drop_index("uq_storage_locations_tenant_code", table_name="storage_locations")
    op.drop_index(
        "ix_storage_locations_tenant_org_unit", table_name="storage_locations"
    )
    op.drop_index(op.f("ix_storage_locations_tenant_id"), table_name="storage_locations")

    op.drop_table("asset_categories")
    op.drop_index("uq_asset_categories_tenant_code", table_name="asset_categories")
    op.drop_index(
        "ix_asset_categories_tenant_parent", table_name="asset_categories"
    )
    op.drop_index(op.f("ix_asset_categories_tenant_id"), table_name="asset_categories")
