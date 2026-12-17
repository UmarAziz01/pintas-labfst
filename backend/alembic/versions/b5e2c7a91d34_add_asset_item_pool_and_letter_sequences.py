"""add asset item pool/code and letter sequences

Revision ID: b5e2c7a91d34
Revises: c4a7d2e91b56
Create Date: 2026-12-09 09:20:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b5e2c7a91d34"
down_revision: str | Sequence[str] | None = "c4a7d2e91b56"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # -- asset_items: kode barang custom + alokasi stok (Praktikum/Penelitian)
    op.add_column(
        "asset_items",
        sa.Column("code", sa.String(length=60), nullable=True),
    )
    op.add_column(
        "asset_items",
        sa.Column(
            "pool",
            sa.String(length=20),
            server_default=sa.text("'penelitian'"),
            nullable=False,
        ),
    )
    op.create_index(
        "ix_asset_items_tenant_pool",
        "asset_items",
        ["tenant_id", "pool"],
        unique=False,
    )
    op.create_index(
        "uq_asset_items_tenant_code",
        "asset_items",
        ["tenant_id", "code"],
        unique=True,
        postgresql_where=sa.text("code IS NOT NULL AND deleted_at IS NULL"),
    )

    # -- letter_sequences: penghitung nomor surat per segmen & tahun
    op.create_table(
        "letter_sequences",
        sa.Column("segment", sa.String(length=20), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("last_number", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column(
            "prefix",
            sa.String(length=40),
            nullable=False,
            server_default=sa.text("'Lab-FST'"),
        ),
        sa.Column(
            "format",
            sa.String(length=120),
            nullable=False,
            server_default=sa.text("'{seq}/{prefix}/{segment}/{year}'"),
        ),
        sa.Column(
            "id",
            sa.UUID(),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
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
        sa.PrimaryKeyConstraint("id", name=op.f("pk_letter_sequences")),
        sa.UniqueConstraint(
            "tenant_id",
            "segment",
            "year",
            name="uq_letter_sequences_tenant_segment_year",
        ),
    )
    op.create_index(
        "ix_letter_sequences_tenant_id",
        "letter_sequences",
        ["tenant_id"],
        unique=False,
    )
    op.create_index(
        "ix_letter_sequences_tenant_segment_year",
        "letter_sequences",
        ["tenant_id", "segment", "year"],
        unique=False,
    )
    op.execute("ALTER TABLE letter_sequences ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY tenant_isolation ON letter_sequences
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
    op.execute("DROP POLICY IF EXISTS tenant_isolation ON letter_sequences")
    op.execute("ALTER TABLE letter_sequences DISABLE ROW LEVEL SECURITY")
    op.drop_table("letter_sequences")

    op.drop_index("uq_asset_items_tenant_code", table_name="asset_items")
    op.drop_index("ix_asset_items_tenant_pool", table_name="asset_items")
    op.drop_column("asset_items", "pool")
    op.drop_column("asset_items", "code")
