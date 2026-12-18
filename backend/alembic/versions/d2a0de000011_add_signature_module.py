"""add digital signature module

Revision ID: d2a0de000011
Revises: c1a0de000010
Create Date: 2026-12-18 05:00:00.000000

Menambah tiga tabel untuk tanda tangan digital:

``signature_profiles``
    Profil tanda tangan milik pengguna: gambar yang diunggah atau digambar di
    layar, beserta nama/NIP/NIM untuk watermark.
``signature_tokens``
    Token publik per profil; dipakai untuk menyusun QR tanda tangan dan
    untuk halaman verifikasi tanpa login.
``signature_uses``
    Catatan pemakaian profil tanda tangan pada surat atau pengajuan layanan.

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d2a0de000011"
down_revision: str | Sequence[str] | None = "c1a0de000010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TENANT_TABLES = (
    "signature_profiles",
    "signature_tokens",
    "signature_uses",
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
    # ------------------------------------------------------ signature profiles
    op.create_table(
        "signature_profiles",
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
        sa.Column("owner_user_id", sa.UUID(), nullable=False),
        sa.Column("label", sa.String(length=120), nullable=False),
        sa.Column(
            "source",
            sa.String(length=20),
            server_default=sa.text("'upload'"),
            nullable=False,
        ),
        sa.Column("image_object_id", sa.UUID(), nullable=True),
        sa.Column("signer_name", sa.String(length=150), nullable=True),
        sa.Column("signer_identifier", sa.String(length=50), nullable=True),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default=sa.text("'active'"),
            nullable=False,
        ),
        sa.Column(
            "is_default",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_signature_profiles")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_signature_profiles_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["owner_user_id"],
            ["users.id"],
            name=op.f("fk_signature_profiles_owner_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["image_object_id"],
            ["storage_objects.id"],
            name=op.f("fk_signature_profiles_image_object_id_storage_objects"),
            ondelete="SET NULL",
        ),
    )
    op.create_index(
        "ix_signature_profiles_tenant_id", "signature_profiles", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_signature_profiles_tenant_owner",
        "signature_profiles",
        ["tenant_id", "owner_user_id"],
        unique=False,
    )
    op.create_index(
        "ix_signature_profiles_tenant_status",
        "signature_profiles",
        ["tenant_id", "status"],
        unique=False,
    )

    # ------------------------------------------------------- signature tokens
    op.create_table(
        "signature_tokens",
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
        sa.Column("profile_id", sa.UUID(), nullable=False),
        sa.Column("token", sa.String(length=80), nullable=False),
        sa.Column("watermark_token", sa.String(length=80), nullable=False),
        sa.Column(
            "is_active",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_signature_tokens")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_signature_tokens_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"],
            ["signature_profiles.id"],
            name=op.f("fk_signature_tokens_profile_id_signature_profiles"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("token", name="uq_signature_tokens_token"),
    )
    op.create_index(
        "ix_signature_tokens_tenant_id", "signature_tokens", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_signature_tokens_tenant_profile",
        "signature_tokens",
        ["tenant_id", "profile_id"],
        unique=False,
    )

    # ---------------------------------------------------------- signature uses
    op.create_table(
        "signature_uses",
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
        sa.Column("profile_id", sa.UUID(), nullable=False),
        sa.Column("token_id", sa.UUID(), nullable=True),
        sa.Column("target_type", sa.String(length=30), nullable=False),
        sa.Column("target_id", sa.UUID(), nullable=False),
        sa.Column("context_label", sa.String(length=255), nullable=True),
        sa.Column(
            "used_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_signature_uses")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_signature_uses_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["profile_id"],
            ["signature_profiles.id"],
            name=op.f("fk_signature_uses_profile_id_signature_profiles"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["token_id"],
            ["signature_tokens.id"],
            name=op.f("fk_signature_uses_token_id_signature_tokens"),
            ondelete="SET NULL",
        ),
    )
    op.create_index("ix_signature_uses_tenant_id", "signature_uses", ["tenant_id"], unique=False)
    op.create_index(
        "ix_signature_uses_tenant_profile",
        "signature_uses",
        ["tenant_id", "profile_id"],
        unique=False,
    )
    op.create_index(
        "ix_signature_uses_tenant_target",
        "signature_uses",
        ["tenant_id", "target_type", "target_id"],
        unique=False,
    )

    for table in TENANT_TABLES:
        _rls(table)


def downgrade() -> None:
    op.drop_table("signature_uses")
    op.drop_table("signature_tokens")
    op.drop_table("signature_profiles")
