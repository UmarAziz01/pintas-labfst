"""add_member_emails

Tabel ``member_emails`` menyimpan alamat email tambahan seorang anggota —
satu anggota boleh punya lebih dari satu alamat, satu ditandai "utama".

Alamat email akun (``users.email``) tidak disalin ke tabel ini supaya
tidak ada duplikasi: akun tetap memakai satu alamat untuk login, tabel ini
menyimpan alamat lain yang dipakai sebagai tujuan pengiriman email.

- unik per profil (``lower(email_address)``) — satu alamat tidak bisa dobel;
- unik parsial per profil untuk ``is_primary`` — hanya satu alamat utama.

Revision ID: e6c0de000012
Revises: d2a0de000011
Create Date: 2026-12-18 10:00:00.000000

"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "e6c0de000012"
down_revision: str | Sequence[str] | None = "d2a0de000011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "member_emails",
        sa.Column("profile_id", sa.UUID(), nullable=False),
        sa.Column("email_address", sa.String(length=150), nullable=False),
        sa.Column(
            "label",
            sa.String(length=20),
            server_default=sa.text("'utama'"),
            nullable=False,
        ),
        sa.Column(
            "is_primary", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column(
            "use_for_notification",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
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
            ["profile_id"],
            ["member_profiles.id"],
            name=op.f("fk_member_emails_profile_id_member_profiles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_member_emails")),
        sa.UniqueConstraint("tenant_id", "id", name="uq_member_emails_tenant_id"),
    )
    op.create_index(
        op.f("ix_member_emails_tenant_id"), "member_emails", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_member_emails_tenant_profile",
        "member_emails",
        ["tenant_id", "profile_id"],
        unique=False,
    )
    op.create_index(
        "ix_member_emails_tenant_address",
        "member_emails",
        ["tenant_id", "email_address"],
        unique=False,
    )
    # Satu alamat yang sama tidak boleh ada dua kali dalam satu profil.
    op.create_index(
        "uq_member_emails_profile_address",
        "member_emails",
        ["profile_id", sa.text("lower(email_address)")],
        unique=True,
    )
    # Hanya satu alamat yang boleh ditandai "utama" per profil.
    op.create_index(
        "uq_member_emails_one_primary",
        "member_emails",
        ["profile_id"],
        unique=True,
        postgresql_where=sa.text("is_primary"),
    )

    # Email akun ikut jadi tujuan notifikasi; anggota boleh mencentang
    # alamat mana saja yang dipakai untuk notifikasi.
    op.add_column(
        "member_profiles",
        sa.Column(
            "notify_account_email",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
    )

    op.execute("ALTER TABLE member_emails ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY tenant_isolation ON member_emails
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
    op.drop_column("member_profiles", "notify_account_email")

    op.execute("DROP POLICY IF EXISTS tenant_isolation ON member_emails")
    op.execute("ALTER TABLE member_emails DISABLE ROW LEVEL SECURITY")

    op.drop_index(
        "uq_member_emails_one_primary",
        table_name="member_emails",
        postgresql_where=sa.text("is_primary"),
    )
    op.drop_index("uq_member_emails_profile_address", table_name="member_emails")
    op.drop_index("ix_member_emails_tenant_address", table_name="member_emails")
    op.drop_index("ix_member_emails_tenant_profile", table_name="member_emails")
    op.drop_index(op.f("ix_member_emails_tenant_id"), table_name="member_emails")
    op.drop_table("member_emails")
