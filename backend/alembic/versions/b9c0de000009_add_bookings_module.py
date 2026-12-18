"""add bookings module

Revision ID: b9c0de000009
Revises: b8c0de000008
Create Date: 2026-12-17 12:30:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b9c0de000009"
down_revision: str | Sequence[str] | None = "b8c0de000008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

BOOKINGS = "bookings"
BOOKING_RESOURCES = "booking_resources"
BOOKING_REVISIONS = "booking_resource_revisions"


def _rls(table: str) -> None:
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(
        f"""
        CREATE POLICY tenant_isolation ON {table}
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


def upgrade() -> None:
    # btree_gist dibutuhkan agar kolom UUID bisa jadi bagian exclusion constraint.
    op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")

    op.create_table(
        BOOKINGS,
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
        sa.Column("code", sa.String(length=30), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("purpose", sa.Text(), nullable=True),
        sa.Column("org_unit_id", sa.UUID(), nullable=True),
        sa.Column("room_id", sa.UUID(), nullable=True),
        sa.Column("requester_user_id", sa.UUID(), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.Column("applicant_name", sa.String(length=150), nullable=False),
        sa.Column("applicant_id", sa.String(length=50), nullable=True),
        sa.Column("applicant_email", sa.String(length=200), nullable=True),
        sa.Column("applicant_phone", sa.String(length=30), nullable=True),
        sa.Column("scheduled_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("scheduled_end", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default=sa.text("'reserved'"),
            nullable=False,
        ),
        sa.Column(
            "handover_status",
            sa.String(length=20),
            server_default=sa.text("'pending'"),
            nullable=False,
        ),
        sa.Column("handover_note", sa.Text(), nullable=True),
        sa.Column("handed_over_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "return_status",
            sa.String(length=20),
            server_default=sa.text("'not_returned'"),
            nullable=False,
        ),
        sa.Column("returned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("return_note", sa.Text(), nullable=True),
        sa.Column(
            "liability_status",
            sa.String(length=20),
            server_default=sa.text("'none'"),
            nullable=False,
        ),
        sa.Column("liability_note", sa.Text(), nullable=True),
        sa.Column("practicum_module_id", sa.UUID(), nullable=True),
        sa.Column("overtime_letter_id", sa.UUID(), nullable=True),
        sa.Column(
            "auto_description",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bookings")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_bookings_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["org_unit_id"],
            ["org_units.id"],
            name=op.f("fk_bookings_org_unit_id_org_units"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["room_id"],
            ["rooms.id"],
            name=op.f("fk_bookings_room_id_rooms"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["requester_user_id"],
            ["users.id"],
            name=op.f("fk_bookings_requester_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_bookings_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["practicum_module_id"],
            ["practicum_modules.id"],
            name=op.f("fk_bookings_practicum_module_id_practicum_modules"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["overtime_letter_id"],
            ["letters.id"],
            name=op.f("fk_bookings_overtime_letter_id_letters"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_bookings_tenant_id"),
    )
    op.create_index("ix_bookings_tenant_id", BOOKINGS, ["tenant_id"], unique=False)
    op.create_index(
        "uq_bookings_tenant_code",
        BOOKINGS,
        ["tenant_id", "code"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )
    op.create_index(
        "ix_bookings_tenant_status", BOOKINGS, ["tenant_id", "status"], unique=False
    )
    op.create_index(
        "ix_bookings_tenant_requester",
        BOOKINGS,
        ["tenant_id", "requester_user_id"],
        unique=False,
    )
    op.create_index(
        "ix_bookings_tenant_schedule",
        BOOKINGS,
        ["tenant_id", "scheduled_start", "scheduled_end"],
        unique=False,
    )
    op.create_index(
        "ix_bookings_tenant_room", BOOKINGS, ["tenant_id", "room_id"], unique=False
    )

    op.create_table(
        BOOKING_RESOURCES,
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
        sa.Column("booking_id", sa.UUID(), nullable=False),
        sa.Column(
            "resource_type",
            sa.String(length=20),
            server_default=sa.text("'room'"),
            nullable=False,
        ),
        sa.Column("room_id", sa.UUID(), nullable=True),
        sa.Column("asset_unit_id", sa.UUID(), nullable=True),
        sa.Column("asset_item_id", sa.UUID(), nullable=True),
        sa.Column("asset_stock_id", sa.UUID(), nullable=True),
        sa.Column("item_name", sa.String(length=200), nullable=False),
        sa.Column("item_code", sa.String(length=60), nullable=True),
        sa.Column(
            "quantity",
            sa.Numeric(precision=12, scale=2),
            server_default=sa.text("1"),
            nullable=False,
        ),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default=sa.text("'held'"),
            nullable=False,
        ),
        sa.Column("condition_required", sa.String(length=20), nullable=True),
        sa.Column("condition_on_return", sa.String(length=20), nullable=True),
        sa.Column(
            "handover_status",
            sa.String(length=20),
            server_default=sa.text("'pending'"),
            nullable=False,
        ),
        sa.Column("handover_note", sa.Text(), nullable=True),
        sa.Column("handed_over_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "return_completeness",
            sa.String(length=20),
            server_default=sa.text("'not_returned'"),
            nullable=False,
        ),
        sa.Column("returned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("returned_qty", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_booking_resources")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_booking_resources_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["booking_id"],
            ["bookings.id"],
            name=op.f("fk_booking_resources_booking_id_bookings"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["room_id"],
            ["rooms.id"],
            name=op.f("fk_booking_resources_room_id_rooms"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["asset_unit_id"],
            ["asset_units.id"],
            name=op.f("fk_booking_resources_asset_unit_id_asset_units"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["asset_item_id"],
            ["asset_items.id"],
            name=op.f("fk_booking_resources_asset_item_id_asset_items"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["asset_stock_id"],
            ["asset_stocks.id"],
            name=op.f("fk_booking_resources_asset_stock_id_asset_stocks"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_booking_resources_tenant_id"),
    )
    op.create_index(
        "ix_booking_resources_tenant_id", BOOKING_RESOURCES, ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_booking_resources_tenant_booking",
        BOOKING_RESOURCES,
        ["tenant_id", "booking_id"],
        unique=False,
    )
    op.create_index(
        "ix_booking_resources_tenant_room",
        BOOKING_RESOURCES,
        ["tenant_id", "room_id"],
        unique=False,
    )
    op.create_index(
        "ix_booking_resources_tenant_unit",
        BOOKING_RESOURCES,
        ["tenant_id", "asset_unit_id"],
        unique=False,
    )
    op.create_index(
        "ix_booking_resources_tenant_window",
        BOOKING_RESOURCES,
        ["tenant_id", "starts_at", "ends_at"],
        unique=False,
    )

    # Anti-bentrok di level database: satu ruang / satu unit alat tidak boleh
    # dipakai dua tiket pada rentang waktu yang saling tumpang tindih.
    op.execute(
        f"""
        ALTER TABLE {BOOKING_RESOURCES}
        ADD CONSTRAINT ex_booking_resources_room_window
        EXCLUDE USING gist (
            room_id WITH =,
            tstzrange(starts_at, ends_at, '[)') WITH &&
        )
        WHERE (room_id IS NOT NULL AND status = 'held')
        """
    )
    op.execute(
        f"""
        ALTER TABLE {BOOKING_RESOURCES}
        ADD CONSTRAINT ex_booking_resources_unit_window
        EXCLUDE USING gist (
            asset_unit_id WITH =,
            tstzrange(starts_at, ends_at, '[)') WITH &&
        )
        WHERE (asset_unit_id IS NOT NULL AND status = 'held')
        """
    )

    op.create_table(
        BOOKING_REVISIONS,
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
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
        sa.Column("booking_id", sa.UUID(), nullable=False),
        sa.Column("resource_id", sa.UUID(), nullable=True),
        sa.Column(
            "action",
            sa.String(length=20),
            server_default=sa.text("'added'"),
            nullable=False,
        ),
        sa.Column("item_name", sa.String(length=200), nullable=False),
        sa.Column("quantity", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.Column("created_by_name", sa.String(length=150), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_booking_resource_revisions")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_booking_resource_revisions_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["booking_id"],
            ["bookings.id"],
            name=op.f("fk_booking_resource_revisions_booking_id_bookings"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["resource_id"],
            ["booking_resources.id"],
            name=op.f("fk_booking_resource_revisions_resource_id_booking_resources"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_booking_resource_revisions_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_booking_resource_revisions_tenant_id"),
    )
    op.create_index(
        "ix_booking_resource_revisions_tenant_id",
        BOOKING_REVISIONS,
        ["tenant_id"],
        unique=False,
    )
    op.create_index(
        "ix_booking_resource_revisions_tenant_booking",
        BOOKING_REVISIONS,
        ["tenant_id", "booking_id"],
        unique=False,
    )

    _rls(BOOKINGS)
    _rls(BOOKING_RESOURCES)
    _rls(BOOKING_REVISIONS)

    # Syarat "own_only" tidak pernah dievaluasi oleh PolicyEngine, sehingga
    # grant booking:read / booking:create jadi mati bagi Dosen dan Mahasiswa.
    # Pembatasan cakupan dipindah ke lapisan service (pemohon melihat miliknya).
    op.execute(
        """
        UPDATE role_permissions rp
        SET conditions = NULL
        FROM permissions p, roles r
        WHERE rp.permission_id = p.id
          AND rp.role_id = r.id
          AND p.code IN ('booking:read', 'booking:create')
          AND r.code IN ('DOSEN', 'MAHASISWA', 'EXTERNAL_GUEST')
          AND rp.conditions IS NOT NULL
        """
    )


def downgrade() -> None:
    op.execute(
        """
        UPDATE role_permissions rp
        SET conditions = CASE
            WHEN r.code = 'EXTERNAL_GUEST' THEN '{"external_allowed": true}'::jsonb
            ELSE '{"own_only": true}'::jsonb
        END
        FROM permissions p, roles r
        WHERE rp.permission_id = p.id
          AND rp.role_id = r.id
          AND p.code IN ('booking:read', 'booking:create')
          AND r.code IN ('DOSEN', 'MAHASISWA', 'EXTERNAL_GUEST')
          AND rp.conditions IS NULL
        """
    )

    for table in (BOOKING_REVISIONS, BOOKING_RESOURCES, BOOKINGS):
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")

    op.drop_index("ix_booking_resource_revisions_tenant_booking", table_name=BOOKING_REVISIONS)
    op.drop_index("ix_booking_resource_revisions_tenant_id", table_name=BOOKING_REVISIONS)
    op.drop_table(BOOKING_REVISIONS)

    op.drop_index("ix_booking_resources_tenant_window", table_name=BOOKING_RESOURCES)
    op.drop_index("ix_booking_resources_tenant_unit", table_name=BOOKING_RESOURCES)
    op.drop_index("ix_booking_resources_tenant_room", table_name=BOOKING_RESOURCES)
    op.drop_index("ix_booking_resources_tenant_booking", table_name=BOOKING_RESOURCES)
    op.drop_index("ix_booking_resources_tenant_id", table_name=BOOKING_RESOURCES)
    op.drop_table(BOOKING_RESOURCES)

    op.drop_index("ix_bookings_tenant_room", table_name=BOOKINGS)
    op.drop_index("ix_bookings_tenant_schedule", table_name=BOOKINGS)
    op.drop_index("ix_bookings_tenant_requester", table_name=BOOKINGS)
    op.drop_index("ix_bookings_tenant_status", table_name=BOOKINGS)
    op.drop_index("uq_bookings_tenant_code", table_name=BOOKINGS)
    op.drop_index("ix_bookings_tenant_id", table_name=BOOKINGS)
    op.drop_table(BOOKINGS)
