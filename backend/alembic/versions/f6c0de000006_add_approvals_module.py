"""add approvals module

Revision ID: f6c0de000006
Revises: e5c0de000005
Create Date: 2026-12-14 12:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "f6c0de000006"
down_revision: str | Sequence[str] | None = "e5c0de000005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TENANT_TABLES = (
    "approval_flows",
    "approval_flow_steps",
    "approval_requests",
    "approval_tasks",
    "approval_action_tokens",
    "approval_request_timeline",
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
    # ------------------------------------------------------------- flows
    op.create_table(
        "approval_flows",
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
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("entity_type", sa.String(length=50), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_approval_flows")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_approval_flows_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_approval_flows_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("tenant_id", "name", name="uq_approval_flows_tenant_name"),
    )
    op.create_index("ix_approval_flows_tenant_id", "approval_flows", ["tenant_id"], unique=False)
    op.create_index(
        "ix_approval_flows_tenant_entity_type",
        "approval_flows",
        ["tenant_id", "entity_type"],
        unique=False,
    )
    op.create_index(
        "ix_approval_flows_tenant_is_active",
        "approval_flows",
        ["tenant_id", "is_active"],
        unique=False,
    )

    # --------------------------------------------------------- flow steps
    op.create_table(
        "approval_flow_steps",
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
        sa.Column("flow_id", sa.UUID(), nullable=False),
        sa.Column("step_order", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("approver_type", sa.String(length=30), nullable=False),
        sa.Column("approver_ref", sa.String(length=64), nullable=True),
        sa.Column("approver_role_code", sa.String(length=50), nullable=True),
        sa.Column("min_approvals", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column("condition", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("sla_hours", sa.Integer(), nullable=True),
        sa.Column("allow_return", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_approval_flow_steps")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_approval_flow_steps_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["flow_id"],
            ["approval_flows.id"],
            name=op.f("fk_approval_flow_steps_flow_id_approval_flows"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "flow_id", "step_order", name="uq_approval_flow_steps_flow_step_order"
        ),
    )
    op.create_index(
        "ix_approval_flow_steps_tenant_id", "approval_flow_steps", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_approval_flow_steps_tenant_flow",
        "approval_flow_steps",
        ["tenant_id", "flow_id"],
        unique=False,
    )

    # ----------------------------------------------------------- requests
    op.create_table(
        "approval_requests",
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
        sa.Column("flow_id", sa.UUID(), nullable=True),
        sa.Column("flow_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("entity_type", sa.String(length=50), nullable=False),
        sa.Column("entity_id", sa.String(length=64), nullable=False),
        sa.Column("requester_user_id", sa.UUID(), nullable=True),
        sa.Column("requester_unit_id", sa.UUID(), nullable=True),
        sa.Column("subject_unit_id", sa.UUID(), nullable=True),
        sa.Column(
            "status", sa.String(length=20), server_default=sa.text("'pending'"), nullable=False
        ),
        sa.Column("current_step_order", sa.Integer(), nullable=True),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("context", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_approval_requests")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_approval_requests_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["flow_id"],
            ["approval_flows.id"],
            name=op.f("fk_approval_requests_flow_id_approval_flows"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["requester_user_id"],
            ["users.id"],
            name=op.f("fk_approval_requests_requester_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["requester_unit_id"],
            ["org_units.id"],
            name=op.f("fk_approval_requests_requester_unit_id_org_units"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["subject_unit_id"],
            ["org_units.id"],
            name=op.f("fk_approval_requests_subject_unit_id_org_units"),
            ondelete="SET NULL",
        ),
    )
    op.create_index(
        "ix_approval_requests_tenant_id", "approval_requests", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_approval_requests_tenant_status",
        "approval_requests",
        ["tenant_id", "status"],
        unique=False,
    )
    op.create_index(
        "ix_approval_requests_tenant_entity",
        "approval_requests",
        ["tenant_id", "entity_type", "entity_id"],
        unique=False,
    )
    op.create_index(
        "ix_approval_requests_tenant_requester",
        "approval_requests",
        ["tenant_id", "requester_user_id"],
        unique=False,
    )
    op.create_index(
        "ix_approval_requests_tenant_due_at",
        "approval_requests",
        ["tenant_id", "due_at"],
        unique=False,
    )

    # --------------------------------------------------------------- tasks
    op.create_table(
        "approval_tasks",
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
        sa.Column("approval_request_id", sa.UUID(), nullable=False),
        sa.Column("step_order", sa.Integer(), nullable=False),
        sa.Column("assignee_user_id", sa.UUID(), nullable=True),
        sa.Column("assignee_role_code", sa.String(length=50), nullable=True),
        sa.Column("assignee_unit_id", sa.UUID(), nullable=True),
        sa.Column(
            "status", sa.String(length=20), server_default=sa.text("'pending'"), nullable=False
        ),
        sa.Column("decision_note", sa.Text(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by", sa.UUID(), nullable=True),
        sa.Column("signature_hash", sa.String(length=64), nullable=True),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_approval_tasks")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_approval_tasks_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["approval_request_id"],
            ["approval_requests.id"],
            name=op.f("fk_approval_tasks_approval_request_id_approval_requests"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["assignee_user_id"],
            ["users.id"],
            name=op.f("fk_approval_tasks_assignee_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["assignee_unit_id"],
            ["org_units.id"],
            name=op.f("fk_approval_tasks_assignee_unit_id_org_units"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["decided_by"],
            ["users.id"],
            name=op.f("fk_approval_tasks_decided_by_users"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint(
            "approval_request_id",
            "step_order",
            "assignee_user_id",
            name="uq_approval_tasks_request_step_assignee",
        ),
    )
    op.create_index("ix_approval_tasks_tenant_id", "approval_tasks", ["tenant_id"], unique=False)
    op.create_index(
        "ix_approval_tasks_tenant_request",
        "approval_tasks",
        ["tenant_id", "approval_request_id"],
        unique=False,
    )
    op.create_index(
        "ix_approval_tasks_tenant_assignee",
        "approval_tasks",
        ["tenant_id", "assignee_user_id", "status"],
        unique=False,
    )

    # -------------------------------------------------------- action tokens
    op.create_table(
        "approval_action_tokens",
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
        sa.Column("approval_request_id", sa.UUID(), nullable=False),
        sa.Column("task_id", sa.UUID(), nullable=True),
        sa.Column("token", sa.String(length=80), nullable=False),
        sa.Column(
            "action", sa.String(length=20), server_default=sa.text("'approve'"), nullable=False
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_approval_action_tokens")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_approval_action_tokens_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["approval_request_id"],
            ["approval_requests.id"],
            name=op.f("fk_approval_action_tokens_approval_request_id_approval_requests"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["task_id"],
            ["approval_tasks.id"],
            name=op.f("fk_approval_action_tokens_task_id_approval_tasks"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("token", name="uq_approval_action_tokens_token"),
    )
    op.create_index(
        "ix_approval_action_tokens_tenant_id",
        "approval_action_tokens",
        ["tenant_id"],
        unique=False,
    )
    op.create_index(
        "ix_approval_action_tokens_tenant_request",
        "approval_action_tokens",
        ["tenant_id", "approval_request_id"],
        unique=False,
    )

    # ----------------------------------------------------------- timeline
    op.create_table(
        "approval_request_timeline",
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
        sa.Column("approval_request_id", sa.UUID(), nullable=False),
        sa.Column("event_code", sa.String(length=40), nullable=False),
        sa.Column("title", sa.String(length=150), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("from_status", sa.String(length=20), nullable=True),
        sa.Column("to_status", sa.String(length=20), nullable=True),
        sa.Column("actor_user_id", sa.UUID(), nullable=True),
        sa.Column("actor_name", sa.String(length=150), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_approval_request_timeline")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_approval_request_timeline_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["approval_request_id"],
            ["approval_requests.id"],
            name=op.f("fk_approval_request_timeline_approval_request_id_requests"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"],
            ["users.id"],
            name=op.f("fk_approval_request_timeline_actor_user_id_users"),
            ondelete="SET NULL",
        ),
    )
    op.create_index(
        "ix_approval_request_timeline_tenant_id",
        "approval_request_timeline",
        ["tenant_id"],
        unique=False,
    )
    op.create_index(
        "ix_approval_request_timeline_tenant_request",
        "approval_request_timeline",
        ["tenant_id", "approval_request_id"],
        unique=False,
    )
    op.create_index(
        "ix_approval_request_timeline_tenant_created",
        "approval_request_timeline",
        ["tenant_id", "created_at"],
        unique=False,
    )

    for table in TENANT_TABLES:
        _rls(table)


def downgrade() -> None:
    for table in reversed(TENANT_TABLES):
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")

    op.drop_table("approval_request_timeline")
    op.drop_table("approval_action_tokens")
    op.drop_table("approval_tasks")
    op.drop_table("approval_requests")
    op.drop_table("approval_flow_steps")
    op.drop_table("approval_flows")
