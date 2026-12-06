"""add_rooms_module

Revision ID: dbc4f08587df
Revises: b7f3c1d29a44
Create Date: 2026-12-05 14:22:08.169951

"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "dbc4f08587df"
down_revision: str | Sequence[str] | None = "b7f3c1d29a44"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "rooms",
        sa.Column("org_unit_id", sa.UUID(), nullable=False),
        sa.Column("code", sa.String(length=30), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column(
            "room_type",
            sa.String(length=30),
            server_default=sa.text("'laboratory'"),
            nullable=False,
        ),
        sa.Column("location", sa.String(length=150), nullable=True),
        sa.Column("capacity", sa.Integer(), nullable=True),
        sa.Column("facilities", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "is_bookable", sa.Boolean(), server_default=sa.text("true"), nullable=False
        ),
        sa.Column("approval_flow_id", sa.UUID(), nullable=True),
        sa.Column("required_letter_type_id", sa.UUID(), nullable=True),
        sa.Column("booking_rules", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False
        ),
        sa.Column("created_by", sa.UUID(), nullable=True),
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
            ["created_by"], ["users.id"], name=op.f("fk_rooms_created_by_users"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["org_unit_id"],
            ["org_units.id"],
            name=op.f("fk_rooms_org_unit_id_org_units"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_rooms")),
        sa.UniqueConstraint("tenant_id", "id", name="uq_rooms_tenant_id"),
    )
    op.create_index(op.f("ix_rooms_tenant_id"), "rooms", ["tenant_id"], unique=False)
    op.create_index(
        "ix_rooms_tenant_org_unit", "rooms", ["tenant_id", "org_unit_id"], unique=False
    )
    op.create_index(
        "ix_rooms_tenant_room_type", "rooms", ["tenant_id", "room_type"], unique=False
    )
    op.create_index(
        "uq_rooms_tenant_code",
        "rooms",
        ["tenant_id", "code"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "room_blocks",
        sa.Column("room_id", sa.UUID(), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reason", sa.String(length=255), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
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
            ["created_by"],
            ["users.id"],
            name=op.f("fk_room_blocks_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["room_id"],
            ["rooms.id"],
            name=op.f("fk_room_blocks_room_id_rooms"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_room_blocks")),
    )
    op.create_index(
        op.f("ix_room_blocks_tenant_id"), "room_blocks", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_room_blocks_tenant_room", "room_blocks", ["tenant_id", "room_id"], unique=False
    )
    op.create_index(
        "ix_room_blocks_room_starts", "room_blocks", ["room_id", "starts_at"], unique=False
    )

    # Enable PostgreSQL Row-Level Security (RLS) on tenant-scoped room tables.
    for tbl in ("rooms", "room_blocks"):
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
    for tbl in ("room_blocks", "rooms"):
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {tbl}")
        op.execute(f"ALTER TABLE {tbl} DISABLE ROW LEVEL SECURITY")

    op.drop_table("room_blocks")
    op.drop_index("ix_room_blocks_room_starts", table_name="room_blocks")
    op.drop_index("ix_room_blocks_tenant_room", table_name="room_blocks")
    op.drop_index(op.f("ix_room_blocks_tenant_id"), table_name="room_blocks")

    op.drop_table("rooms")
    op.drop_index("uq_rooms_tenant_code", table_name="rooms")
    op.drop_index("ix_rooms_tenant_room_type", table_name="rooms")
    op.drop_index("ix_rooms_tenant_org_unit", table_name="rooms")
    op.drop_index(op.f("ix_rooms_tenant_id"), table_name="rooms")
