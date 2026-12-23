"""add letter approval logs table

Revision ID: d1e2f3a4b102
Revises: c2e2f3a4b101
Create Date: 2026-12-22 10:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d1e2f3a4b102"
down_revision: str | Sequence[str] | None = "c2e2f3a4b101"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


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
    op.create_table(
        "letter_approval_logs",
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
        sa.Column("letter_id", sa.UUID(), nullable=False),
        sa.Column("approver_id", sa.UUID(), nullable=True),
        sa.Column("role_level", sa.String(length=50), server_default=sa.text("''"), nullable=False),
        sa.Column(
            "action",
            sa.String(length=20),
            server_default=sa.text("'APPROVED'"),
            nullable=False,
        ),
        sa.Column("catatan", sa.Text(), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("signature_hash", sa.String(length=64), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_letter_approval_logs")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_letter_approval_logs_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["letter_id"],
            ["letters.id"],
            name=op.f("fk_letter_approval_logs_letter_id_letters"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["approver_id"],
            ["users.id"],
            name=op.f("fk_letter_approval_logs_approver_id_users"),
            ondelete="SET NULL",
        ),
    )
    op.create_index(
        "ix_letter_approval_logs_tenant_letter",
        "letter_approval_logs",
        ["tenant_id", "letter_id"],
    )
    op.create_index(
        "ix_letter_approval_logs_tenant_approver",
        "letter_approval_logs",
        ["tenant_id", "approver_id"],
    )
    _rls("letter_approval_logs")


def downgrade() -> None:
    op.drop_index("ix_letter_approval_logs_tenant_approver", table_name="letter_approval_logs")
    op.drop_index("ix_letter_approval_logs_tenant_letter", table_name="letter_approval_logs")
    op.drop_table("letter_approval_logs")
