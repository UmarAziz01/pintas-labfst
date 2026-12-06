"""add_member_profiles

Revision ID: c3f8a2d41b7e
Revises: 071a246c33d3
Create Date: 2026-12-05 20:10:00.000000

"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "c3f8a2d41b7e"
down_revision: str | Sequence[str] | None = "071a246c33d3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TENANT_TABLES = (
    "member_profiles",
    "member_identities",
    "member_phones",
)


def upgrade() -> None:
    op.create_table(
        "member_profiles",
        sa.Column("member_id", sa.UUID(), nullable=False),
        sa.Column(
            "member_group",
            sa.String(length=20),
            server_default=sa.text("'external'"),
            nullable=False,
        ),
        sa.Column("external_id", sa.String(length=50), nullable=True),
        sa.Column("nip", sa.String(length=30), nullable=True),
        sa.Column("nim", sa.String(length=30), nullable=True),
        sa.Column("address_line", sa.Text(), nullable=True),
        sa.Column("village", sa.String(length=100), nullable=True),
        sa.Column("district", sa.String(length=100), nullable=True),
        sa.Column("city", sa.String(length=100), nullable=True),
        sa.Column("province", sa.String(length=100), nullable=True),
        sa.Column("postal_code", sa.String(length=10), nullable=True),
        sa.Column("email", sa.String(length=150), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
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
            ["member_id"],
            ["tenant_members.id"],
            name=op.f("fk_member_profiles_member_id_tenant_members"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_member_profiles")),
        sa.UniqueConstraint("tenant_id", "id", name="uq_member_profiles_tenant_id"),
        sa.UniqueConstraint(
            "tenant_id", "member_id", name="uq_member_profiles_tenant_member"
        ),
    )
    op.create_index(
        op.f("ix_member_profiles_tenant_id"), "member_profiles", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_member_profiles_tenant_group",
        "member_profiles",
        ["tenant_id", "member_group"],
        unique=False,
    )
    op.create_index(
        "ix_member_profiles_tenant_nip", "member_profiles", ["tenant_id", "nip"], unique=False
    )
    op.create_index(
        "ix_member_profiles_tenant_nim", "member_profiles", ["tenant_id", "nim"], unique=False
    )

    op.create_table(
        "member_identities",
        sa.Column("profile_id", sa.UUID(), nullable=False),
        sa.Column(
            "identity_type",
            sa.String(length=30),
            server_default=sa.text("'ktp'"),
            nullable=False,
        ),
        sa.Column("identity_number", sa.String(length=60), nullable=False),
        sa.Column(
            "is_primary", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column(
            "id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_member_identities")),
        sa.UniqueConstraint("tenant_id", "id", name="uq_member_identities_tenant_id"),
    )
    op.create_index(
        op.f("ix_member_identities_tenant_id"),
        "member_identities",
        ["tenant_id"],
        unique=False,
    )
    op.create_index(
        "ix_member_identities_tenant_profile",
        "member_identities",
        ["tenant_id", "profile_id"],
        unique=False,
    )
    op.create_index(
        "ix_member_identities_tenant_number",
        "member_identities",
        ["tenant_id", "identity_number"],
        unique=False,
    )

    op.create_table(
        "member_phones",
        sa.Column("profile_id", sa.UUID(), nullable=False),
        sa.Column("phone_number", sa.String(length=30), nullable=False),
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
            "id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_member_phones")),
        sa.UniqueConstraint("tenant_id", "id", name="uq_member_phones_tenant_id"),
    )
    op.create_index(
        op.f("ix_member_phones_tenant_id"), "member_phones", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_member_phones_tenant_profile",
        "member_phones",
        ["tenant_id", "profile_id"],
        unique=False,
    )
    op.create_index(
        "ix_member_phones_tenant_number",
        "member_phones",
        ["tenant_id", "phone_number"],
        unique=False,
    )

    # Enable PostgreSQL Row-Level Security (RLS) on tenant-scoped member tables.
    for tbl in TENANT_TABLES:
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
    for tbl in reversed(TENANT_TABLES):
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {tbl}")
        op.execute(f"ALTER TABLE {tbl} DISABLE ROW LEVEL SECURITY")

    op.drop_table("member_phones")
    op.drop_index("ix_member_phones_tenant_number", table_name="member_phones")
    op.drop_index("ix_member_phones_tenant_profile", table_name="member_phones")
    op.drop_index(op.f("ix_member_phones_tenant_id"), table_name="member_phones")

    op.drop_table("member_identities")
    op.drop_index("ix_member_identities_tenant_number", table_name="member_identities")
    op.drop_index("ix_member_identities_tenant_profile", table_name="member_identities")
    op.drop_index(op.f("ix_member_identities_tenant_id"), table_name="member_identities")

    op.drop_table("member_profiles")
    op.drop_index("ix_member_profiles_tenant_nim", table_name="member_profiles")
    op.drop_index("ix_member_profiles_tenant_nip", table_name="member_profiles")
    op.drop_index("ix_member_profiles_tenant_group", table_name="member_profiles")
    op.drop_index(op.f("ix_member_profiles_tenant_id"), table_name="member_profiles")
