"""add email notifications and one-click approval tokens

Revision ID: e1a4c8f2b7d9
Revises: d3f8a1c6b472
Create Date: 2026-12-10 10:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "e1a4c8f2b7d9"
down_revision: str | Sequence[str] | None = "d3f8a1c6b472"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TENANT_TABLES = (
    "service_request_approval_tokens",
    "email_logs",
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
    # ---------------------------------------- email verifikator pada tiket
    op.add_column(
        "service_requests",
        sa.Column("verifier_email", sa.String(length=200), nullable=True),
    )

    # --------------------------------------------- token persetujuan sekali pakai
    op.create_table(
        "service_request_approval_tokens",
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
        sa.Column("token", sa.String(length=80), nullable=False),
        sa.Column("action", sa.String(length=20), server_default=sa.text("'approve'"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_service_request_approval_tokens")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_service_request_approval_tokens_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["request_id"],
            ["service_requests.id"],
            name=op.f("fk_service_request_approval_tokens_request_id_service_requests"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "token", name=op.f("uq_service_request_approval_tokens_token")
        ),
    )
    op.create_index(
        "ix_service_request_approval_tokens_tenant_id",
        "service_request_approval_tokens",
        ["tenant_id"],
        unique=False,
    )
    op.create_index(
        "ix_service_request_approval_tokens_tenant_request",
        "service_request_approval_tokens",
        ["tenant_id", "request_id"],
        unique=False,
    )

    # ------------------------------------------------------- jejak email terkirim
    op.create_table(
        "email_logs",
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
        sa.Column("recipient", sa.String(length=200), nullable=False),
        sa.Column("subject", sa.String(length=250), nullable=False),
        sa.Column("template", sa.String(length=60), nullable=False),
        sa.Column("status", sa.String(length=20), server_default=sa.text("'sent'"), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_email_logs")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_email_logs_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
    )
    op.create_index("ix_email_logs_tenant_id", "email_logs", ["tenant_id"], unique=False)
    op.create_index(
        "ix_email_logs_tenant_created", "email_logs", ["tenant_id", "created_at"], unique=False
    )
    op.create_index(
        "ix_email_logs_tenant_recipient", "email_logs", ["tenant_id", "recipient"], unique=False
    )

    for table in TENANT_TABLES:
        _rls(table)


def downgrade() -> None:
    for table in reversed(TENANT_TABLES):
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")

    op.drop_table("email_logs")
    op.drop_table("service_request_approval_tokens")
    op.drop_column("service_requests", "verifier_email")
