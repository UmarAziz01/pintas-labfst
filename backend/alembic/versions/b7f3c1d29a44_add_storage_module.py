"""add_storage_module

Revision ID: b7f3c1d29a44
Revises: 73027d8ba47e
Create Date: 2026-12-05 09:12:03.114927

"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "b7f3c1d29a44"
down_revision: str | Sequence[str] | None = "73027d8ba47e"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "storage_folders",
        sa.Column("parent_id", sa.UUID(), nullable=True),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("slug", sa.String(length=150), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("prefix", sa.String(length=400), nullable=False),
        sa.Column(
            "is_system",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column(
            "is_web_asset",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column(
            "default_visibility",
            sa.String(length=20),
            server_default=sa.text("'private'"),
            nullable=False,
        ),
        sa.Column("created_by", sa.UUID(), nullable=True),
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
        sa.ForeignKeyConstraint(
            ["created_by"], ["users.id"], name=op.f("fk_storage_folders_created_by_users"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["parent_id"],
            ["storage_folders.id"],
            name=op.f("fk_storage_folders_parent_id_storage_folders"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_storage_folders")),
        sa.UniqueConstraint(
            "tenant_id", "parent_id", "slug", name="uq_storage_folders_tenant_parent_slug"
        ),
    )
    op.create_index(op.f("ix_storage_folders_tenant_id"), "storage_folders", ["tenant_id"])
    op.create_index(
        "ix_storage_folders_tenant_parent", "storage_folders", ["tenant_id", "parent_id"]
    )
    op.create_index(
        "ix_storage_folders_tenant_category", "storage_folders", ["tenant_id", "category"]
    )

    op.create_table(
        "storage_objects",
        sa.Column("tenant_slug", sa.String(length=100), nullable=False),
        sa.Column("bucket", sa.String(length=100), nullable=False),
        sa.Column("object_key", sa.String(length=500), nullable=False),
        sa.Column("public_bucket", sa.String(length=100), nullable=True),
        sa.Column("public_object_key", sa.String(length=500), nullable=True),
        sa.Column(
            "visibility",
            sa.String(length=20),
            server_default=sa.text("'private'"),
            nullable=False,
        ),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("folder_id", sa.UUID(), nullable=True),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=150), nullable=False),
        sa.Column(
            "size_bytes",
            sa.BigInteger(),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column("sha256", sa.String(length=64), nullable=True),
        sa.Column(
            "is_web_asset",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column("asset_category", sa.String(length=40), nullable=True),
        sa.Column(
            "download_count",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column("last_downloaded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("uploaded_by", sa.UUID(), nullable=True),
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
        sa.ForeignKeyConstraint(
            ["folder_id"],
            ["storage_folders.id"],
            name=op.f("fk_storage_objects_folder_id_storage_folders"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["uploaded_by"],
            ["users.id"],
            name=op.f("fk_storage_objects_uploaded_by_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_storage_objects")),
        sa.UniqueConstraint(
            "tenant_id", "bucket", "object_key", name="uq_storage_objects_tenant_key"
        ),
    )
    op.create_index(op.f("ix_storage_objects_tenant_id"), "storage_objects", ["tenant_id"])
    op.create_index(
        "ix_storage_objects_tenant_folder", "storage_objects", ["tenant_id", "folder_id"]
    )
    op.create_index(
        "ix_storage_objects_tenant_visibility", "storage_objects", ["tenant_id", "visibility"]
    )
    op.create_index(
        "ix_storage_objects_tenant_category", "storage_objects", ["tenant_id", "category"]
    )
    op.create_index(
        "ix_storage_objects_tenant_web_asset", "storage_objects", ["tenant_id", "is_web_asset"]
    )

    op.create_table(
        "storage_shares",
        sa.Column("object_id", sa.UUID(), nullable=False),
        sa.Column("share_type", sa.String(length=20), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=True),
        sa.Column("role_id", sa.UUID(), nullable=True),
        sa.Column("token", sa.String(length=64), nullable=True),
        sa.Column(
            "can_download",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("max_downloads", sa.Integer(), nullable=True),
        sa.Column(
            "download_count",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=False),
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
        sa.ForeignKeyConstraint(
            ["created_by"], ["users.id"], name=op.f("fk_storage_shares_created_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["role_id"], ["roles.id"], name=op.f("fk_storage_shares_role_id_roles"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_storage_shares_user_id_users"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["object_id"],
            ["storage_objects.id"],
            name=op.f("fk_storage_shares_object_id_storage_objects"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_storage_shares")),
        sa.UniqueConstraint("token", name=op.f("uq_storage_shares_token")),
    )
    op.create_index(op.f("ix_storage_shares_tenant_id"), "storage_shares", ["tenant_id"])
    op.create_index(
        "ix_storage_shares_tenant_object", "storage_shares", ["tenant_id", "object_id"]
    )
    op.create_index("ix_storage_shares_tenant_user", "storage_shares", ["tenant_id", "user_id"])
    op.create_index("ix_storage_shares_tenant_role", "storage_shares", ["tenant_id", "role_id"])
    op.create_index("ix_storage_shares_token", "storage_shares", ["token"])

    op.create_table(
        "storage_tenant_usage",
        sa.Column(
            "used_bytes",
            sa.BigInteger(),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column(
            "object_count",
            sa.Integer(),
            server_default=sa.text("0"),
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
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_storage_tenant_usage_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("tenant_id", name=op.f("pk_storage_tenant_usage")),
    )

    # Enable PostgreSQL Row-Level Security (RLS) on tenant-scoped storage tables.
    for tbl in (
        "storage_folders",
        "storage_objects",
        "storage_shares",
        "storage_tenant_usage",
    ):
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
    for tbl in (
        "storage_tenant_usage",
        "storage_shares",
        "storage_objects",
        "storage_folders",
    ):
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {tbl}")
        op.execute(f"ALTER TABLE {tbl} DISABLE ROW LEVEL SECURITY")

    op.drop_table("storage_tenant_usage")
    op.drop_index("ix_storage_shares_token", table_name="storage_shares")
    op.drop_index("ix_storage_shares_tenant_role", table_name="storage_shares")
    op.drop_index("ix_storage_shares_tenant_user", table_name="storage_shares")
    op.drop_index("ix_storage_shares_tenant_object", table_name="storage_shares")
    op.drop_index(op.f("ix_storage_shares_tenant_id"), "storage_shares")
    op.drop_table("storage_shares")
    op.drop_index("ix_storage_objects_tenant_web_asset", table_name="storage_objects")
    op.drop_index("ix_storage_objects_tenant_category", table_name="storage_objects")
    op.drop_index("ix_storage_objects_tenant_visibility", table_name="storage_objects")
    op.drop_index("ix_storage_objects_tenant_folder", table_name="storage_objects")
    op.drop_index(op.f("ix_storage_objects_tenant_id"), "storage_objects")
    op.drop_table("storage_objects")
    op.drop_index("ix_storage_folders_tenant_category", table_name="storage_folders")
    op.drop_index("ix_storage_folders_tenant_parent", table_name="storage_folders")
    op.drop_index(op.f("ix_storage_folders_tenant_id"), "storage_folders")
    op.drop_table("storage_folders")
