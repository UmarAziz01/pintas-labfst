"""add service requests module

Revision ID: d3f8a1c6b472
Revises: b5e2c7a91d34
Create Date: 2026-12-09 12:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "d3f8a1c6b472"
down_revision: str | Sequence[str] | None = "b5e2c7a91d34"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TENANT_TABLES = (
    "service_types",
    "service_requests",
    "service_request_items",
    "service_request_assignees",
    "service_request_members",
    "service_request_timeline",
)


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
    # -------------------------------------------------------- service types
    op.create_table(
        "service_types",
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
        sa.Column(
            "category", sa.String(length=20), server_default=sa.text("'internal'"), nullable=False
        ),
        sa.Column("code", sa.String(length=20), nullable=False),
        sa.Column("sub_type", sa.String(length=20), nullable=True),
        sa.Column("label", sa.String(length=150), nullable=False),
        sa.Column("pool", sa.String(length=20), nullable=True),
        sa.Column("needs_approval", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("requires_tools", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("requires_room", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("requires_members", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_service_types")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_service_types_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "category",
            "code",
            "sub_type",
            name="uq_service_types_tenant_category_code_subtype",
        ),
    )
    op.create_index("ix_service_types_tenant_id", "service_types", ["tenant_id"], unique=False)
    op.create_index(
        "ix_service_types_tenant_category", "service_types", ["tenant_id", "category"], unique=False
    )
    op.create_index(
        "ix_service_types_tenant_code", "service_types", ["tenant_id", "code"], unique=False
    )

    # ------------------------------------------------------ service requests
    op.create_table(
        "service_requests",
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
        sa.Column("ticket_code", sa.String(length=30), nullable=False),
        sa.Column("letter_no", sa.String(length=60), nullable=False),
        sa.Column("letter_year", sa.Integer(), nullable=False),
        sa.Column("service_type_id", sa.UUID(), nullable=False),
        sa.Column("category", sa.String(length=20), nullable=False),
        sa.Column("service_code", sa.String(length=20), nullable=False),
        sa.Column("service_label", sa.String(length=150), nullable=False),
        sa.Column("title", sa.String(length=250), nullable=False),
        sa.Column("applicant_name", sa.String(length=150), nullable=False),
        sa.Column("applicant_id", sa.String(length=50), nullable=False),
        sa.Column("applicant_batch", sa.String(length=50), nullable=True),
        sa.Column("applicant_email", sa.String(length=200), nullable=True),
        sa.Column("applicant_phone", sa.String(length=30), nullable=True),
        sa.Column("applicant_org", sa.String(length=150), nullable=True),
        sa.Column("requester_user_id", sa.UUID(), nullable=True),
        sa.Column("org_unit_id", sa.UUID(), nullable=True),
        sa.Column("room_id", sa.UUID(), nullable=True),
        sa.Column("scheduled_date", sa.Date(), nullable=False),
        sa.Column("scheduled_start", sa.Time(), nullable=True),
        sa.Column("scheduled_end", sa.Time(), nullable=True),
        sa.Column("verifier_user_id", sa.UUID(), nullable=True),
        sa.Column("verifier_name", sa.String(length=150), nullable=True),
        sa.Column(
            "approval_status", sa.String(length=20), server_default=sa.text("'pending'"), nullable=False
        ),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
        sa.Column(
            "pickup_status", sa.String(length=20), server_default=sa.text("'not_taken'"), nullable=False
        ),
        sa.Column("picked_up_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("pickup_note", sa.Text(), nullable=True),
        sa.Column(
            "return_status",
            sa.String(length=20),
            server_default=sa.text("'not_returned'"),
            nullable=False,
        ),
        sa.Column("returned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("return_note", sa.Text(), nullable=True),
        sa.Column(
            "liability_status", sa.String(length=20), server_default=sa.text("'none'"), nullable=False
        ),
        sa.Column("is_practicum", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "practicum_completed", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column("status", sa.String(length=20), server_default=sa.text("'submitted'"), nullable=False),
        sa.Column("tracking_token", sa.String(length=64), nullable=False),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_service_requests")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_service_requests_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["service_type_id"],
            ["service_types.id"],
            name=op.f("fk_service_requests_service_type_id_service_types"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["requester_user_id"],
            ["users.id"],
            name=op.f("fk_service_requests_requester_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["verifier_user_id"],
            ["users.id"],
            name=op.f("fk_service_requests_verifier_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_service_requests_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["org_unit_id"],
            ["org_units.id"],
            name=op.f("fk_service_requests_org_unit_id_org_units"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["room_id"],
            ["rooms.id"],
            name=op.f("fk_service_requests_room_id_rooms"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint(
            "tenant_id", "ticket_code", name="uq_service_requests_tenant_ticket"
        ),
        sa.UniqueConstraint("tenant_id", "letter_no", name="uq_service_requests_tenant_letter"),
    )
    op.create_index("ix_service_requests_tenant_id", "service_requests", ["tenant_id"], unique=False)
    op.create_index(
        "ix_service_requests_tenant_status", "service_requests", ["tenant_id", "status"], unique=False
    )
    op.create_index(
        "ix_service_requests_tenant_category",
        "service_requests",
        ["tenant_id", "category"],
        unique=False,
    )
    op.create_index(
        "ix_service_requests_tenant_applicant",
        "service_requests",
        ["tenant_id", "applicant_id"],
        unique=False,
    )
    op.create_index(
        "ix_service_requests_tenant_submitted",
        "service_requests",
        ["tenant_id", "submitted_at"],
        unique=False,
    )

    # ------------------------------------------------------------- items
    op.create_table(
        "service_request_items",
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
        sa.Column("request_id", sa.UUID(), nullable=False),
        sa.Column("asset_item_id", sa.UUID(), nullable=True),
        sa.Column("item_code", sa.String(length=60), nullable=True),
        sa.Column("item_name", sa.String(length=200), nullable=False),
        sa.Column("item_type", sa.String(length=20), server_default=sa.text("'Alat'"), nullable=False),
        sa.Column("pool", sa.String(length=20), nullable=True),
        sa.Column("quantity", sa.Numeric(12, 2), server_default=sa.text("1"), nullable=False),
        sa.Column("unit", sa.String(length=20), server_default=sa.text("'unit'"), nullable=False),
        sa.Column("released_qty", sa.Numeric(12, 2), server_default=sa.text("0"), nullable=False),
        sa.Column("returned_qty", sa.Numeric(12, 2), server_default=sa.text("0"), nullable=False),
        sa.Column(
            "condition_required", sa.String(length=20), server_default=sa.text("'good'"), nullable=False
        ),
        sa.Column("unit_condition", sa.String(length=20), nullable=True),
        sa.Column(
            "status", sa.String(length=20), server_default=sa.text("'requested'"), nullable=False
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_service_request_items")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_service_request_items_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["request_id"],
            ["service_requests.id"],
            name=op.f("fk_service_request_items_request_id_service_requests"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["asset_item_id"],
            ["asset_items.id"],
            name=op.f("fk_service_request_items_asset_item_id_asset_items"),
            ondelete="SET NULL",
        ),
    )
    op.create_index(
        "ix_service_request_items_tenant_id", "service_request_items", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_service_request_items_tenant_request",
        "service_request_items",
        ["tenant_id", "request_id"],
        unique=False,
    )

    # --------------------------------------------------------- assignees
    op.create_table(
        "service_request_assignees",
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
        sa.Column("request_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=True),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("student_id", sa.String(length=50), nullable=True),
        sa.Column("subject", sa.String(length=150), nullable=True),
        sa.Column("status", sa.String(length=20), server_default=sa.text("'pending'"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_service_request_assignees")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_service_request_assignees_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["request_id"],
            ["service_requests.id"],
            name=op.f("fk_service_request_assignees_request_id_service_requests"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_service_request_assignees_user_id_users"),
            ondelete="SET NULL",
        ),
    )
    op.create_index(
        "ix_service_request_assignees_tenant_id", "service_request_assignees", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_service_request_assignees_tenant_request",
        "service_request_assignees",
        ["tenant_id", "request_id"],
        unique=False,
    )

    # ----------------------------------------------------------- members
    op.create_table(
        "service_request_members",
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
        sa.Column("request_id", sa.UUID(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("member_id", sa.String(length=50), nullable=True),
        sa.Column("is_leader", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_service_request_members")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_service_request_members_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["request_id"],
            ["service_requests.id"],
            name=op.f("fk_service_request_members_request_id_service_requests"),
            ondelete="CASCADE",
        ),
    )
    op.create_index(
        "ix_service_request_members_tenant_id", "service_request_members", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_service_request_members_tenant_request",
        "service_request_members",
        ["tenant_id", "request_id"],
        unique=False,
    )

    # ---------------------------------------------------------- timeline
    op.create_table(
        "service_request_timeline",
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
        sa.Column("request_id", sa.UUID(), nullable=False),
        sa.Column("event_code", sa.String(length=40), nullable=False),
        sa.Column("title", sa.String(length=150), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("from_status", sa.String(length=20), nullable=True),
        sa.Column("to_status", sa.String(length=20), nullable=True),
        sa.Column("actor_user_id", sa.UUID(), nullable=True),
        sa.Column("actor_name", sa.String(length=150), nullable=True),
        sa.Column("visibility", sa.String(length=20), server_default=sa.text("'public'"), nullable=False),
        sa.Column("metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_service_request_timeline")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_service_request_timeline_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["request_id"],
            ["service_requests.id"],
            name=op.f("fk_service_request_timeline_request_id_service_requests"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"],
            ["users.id"],
            name=op.f("fk_service_request_timeline_actor_user_id_users"),
            ondelete="SET NULL",
        ),
    )
    op.create_index(
        "ix_service_request_timeline_tenant_id", "service_request_timeline", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_service_request_timeline_tenant_request",
        "service_request_timeline",
        ["tenant_id", "request_id"],
        unique=False,
    )
    op.create_index(
        "ix_service_request_timeline_tenant_created",
        "service_request_timeline",
        ["tenant_id", "created_at"],
        unique=False,
    )

    for table in TENANT_TABLES:
        _rls(table)


def downgrade() -> None:
    for table in reversed(TENANT_TABLES):
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")

    op.drop_table("service_request_timeline")
    op.drop_table("service_request_members")
    op.drop_table("service_request_assignees")
    op.drop_table("service_request_items")
    op.drop_table("service_requests")
    op.drop_table("service_types")
