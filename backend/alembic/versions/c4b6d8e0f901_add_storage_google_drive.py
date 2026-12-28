"""add storage google drive integration

Menambah flag sinkronisasi Google Drive pada folder dan berkas storage,
serta tabel koneksi Google Drive per tenant.

Revision ID: c4b6d8e0f901
Revises: c3b4a5d6e705
Create Date: 2026-12-28 10:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c4b6d8e0f901"
down_revision: str | Sequence[str] | None = "c3b4a5d6e705"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "storage_folders",
        sa.Column(
            "sync_to_drive",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "storage_folders",
        sa.Column("drive_folder_id", sa.String(length=150), nullable=True),
    )
    op.add_column(
        "storage_objects",
        sa.Column("drive_file_id", sa.String(length=150), nullable=True),
    )
    op.add_column(
        "storage_objects",
        sa.Column("drive_synced_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "storage_drive_connections",
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.Column("access_token", sa.Text(), nullable=False),
        sa.Column("refresh_token", sa.Text(), nullable=True),
        sa.Column("root_folder_id", sa.String(length=150), nullable=True),
        sa.Column("account_email", sa.String(length=255), nullable=True),
        sa.Column("last_sync_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "connected_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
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
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_storage_drive_connections_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("tenant_id", name=op.f("pk_storage_drive_connections")),
    )

    op.execute("ALTER TABLE storage_drive_connections ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY tenant_isolation ON storage_drive_connections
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
    op.drop_table("storage_drive_connections")
    op.drop_column("storage_objects", "drive_synced_at")
    op.drop_column("storage_objects", "drive_file_id")
    op.drop_column("storage_folders", "drive_folder_id")
    op.drop_column("storage_folders", "sync_to_drive")
