"""add practicums module

Revision ID: a7c0de000007
Revises: f6c0de000006
Create Date: 2026-12-17 02:45:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a7c0de000007"
down_revision: str | Sequence[str] | None = "f6c0de000006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TENANT_TABLES = (
    "study_programs",
    "practicum_courses",
    "practicum_course_supervisors",
    "practicum_modules",
    "practicum_module_files",
    "practicum_module_items",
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


def _timestamps() -> list[sa.Column]:
    return [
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
    ]


def upgrade() -> None:
    # ------------------------------------------------------- study programs
    op.create_table(
        "study_programs",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        *_timestamps(),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("code", sa.String(length=30), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column(
            "scope",
            sa.String(length=20),
            server_default=sa.text("'practicum'"),
            nullable=False,
        ),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_study_programs")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_study_programs_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_study_programs_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_study_programs_tenant_id"),
    )
    op.create_index(
        "ix_study_programs_tenant_id", "study_programs", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_study_programs_tenant_scope",
        "study_programs",
        ["tenant_id", "scope"],
        unique=False,
    )
    op.create_index(
        "ix_study_programs_tenant_name",
        "study_programs",
        ["tenant_id", "name"],
        unique=False,
    )
    op.create_index(
        "uq_study_programs_tenant_code",
        "study_programs",
        ["tenant_id", "code"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    # ------------------------------------------------------ practicum courses
    op.create_table(
        "practicum_courses",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        *_timestamps(),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("study_program_id", sa.UUID(), nullable=False),
        sa.Column("code", sa.String(length=40), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_practicum_courses")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_practicum_courses_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["study_program_id"],
            ["study_programs.id"],
            name=op.f("fk_practicum_courses_study_program_id_study_programs"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_practicum_courses_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_practicum_courses_tenant_id"),
    )
    op.create_index(
        "ix_practicum_courses_tenant_id", "practicum_courses", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_practicum_courses_tenant_program",
        "practicum_courses",
        ["tenant_id", "study_program_id"],
        unique=False,
    )
    op.create_index(
        "ix_practicum_courses_tenant_title",
        "practicum_courses",
        ["tenant_id", "title"],
        unique=False,
    )
    op.create_index(
        "uq_practicum_courses_tenant_code",
        "practicum_courses",
        ["tenant_id", "code"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    # ------------------------------------------------- course supervisors
    op.create_table(
        "practicum_course_supervisors",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        *_timestamps(),
        sa.Column("course_id", sa.UUID(), nullable=False),
        sa.Column("supervisor_user_id", sa.UUID(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_practicum_course_supervisors")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_practicum_course_supervisors_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["course_id"],
            ["practicum_courses.id"],
            name=op.f("fk_practicum_course_supervisors_course_id_practicum_courses"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["supervisor_user_id"],
            ["users.id"],
            name=op.f("fk_practicum_course_supervisors_supervisor_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "course_id",
            "supervisor_user_id",
            name="uq_practicum_course_supervisors_tenant_course_supervisor",
        ),
    )
    op.create_index(
        "ix_practicum_course_supervisors_tenant_id",
        "practicum_course_supervisors",
        ["tenant_id"],
        unique=False,
    )
    op.create_index(
        "ix_practicum_course_supervisors_tenant_course",
        "practicum_course_supervisors",
        ["tenant_id", "course_id"],
        unique=False,
    )
    op.create_index(
        "ix_practicum_course_supervisors_tenant_supervisor",
        "practicum_course_supervisors",
        ["tenant_id", "supervisor_user_id"],
        unique=False,
    )

    # ----------------------------------------------------- practicum modules
    op.create_table(
        "practicum_modules",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        *_timestamps(),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("course_id", sa.UUID(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_practicum_modules")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_practicum_modules_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["course_id"],
            ["practicum_courses.id"],
            name=op.f("fk_practicum_modules_course_id_practicum_courses"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_practicum_modules_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_practicum_modules_tenant_id"),
    )
    op.create_index(
        "ix_practicum_modules_tenant_id", "practicum_modules", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_practicum_modules_tenant_course",
        "practicum_modules",
        ["tenant_id", "course_id"],
        unique=False,
    )
    op.create_index(
        "ix_practicum_modules_tenant_title",
        "practicum_modules",
        ["tenant_id", "title"],
        unique=False,
    )

    # ----------------------------------------------------- module files
    op.create_table(
        "practicum_module_files",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        *_timestamps(),
        sa.Column("module_id", sa.UUID(), nullable=False),
        sa.Column("storage_object_id", sa.UUID(), nullable=False),
        sa.Column("label", sa.String(length=150), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_practicum_module_files")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_practicum_module_files_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["module_id"],
            ["practicum_modules.id"],
            name=op.f("fk_practicum_module_files_module_id_practicum_modules"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["storage_object_id"],
            ["storage_objects.id"],
            name=op.f("fk_practicum_module_files_storage_object_id_storage_objects"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_practicum_module_files_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "module_id",
            "storage_object_id",
            name="uq_practicum_module_files_tenant_module_object",
        ),
    )
    op.create_index(
        "ix_practicum_module_files_tenant_id",
        "practicum_module_files",
        ["tenant_id"],
        unique=False,
    )
    op.create_index(
        "ix_practicum_module_files_tenant_module",
        "practicum_module_files",
        ["tenant_id", "module_id"],
        unique=False,
    )

    # ----------------------------------------------------- module items
    op.create_table(
        "practicum_module_items",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        *_timestamps(),
        sa.Column("module_id", sa.UUID(), nullable=False),
        sa.Column("asset_item_id", sa.UUID(), nullable=True),
        sa.Column("item_code", sa.String(length=60), nullable=True),
        sa.Column("item_name", sa.String(length=200), nullable=False),
        sa.Column(
            "item_type",
            sa.String(length=20),
            server_default=sa.text("'Alat'"),
            nullable=False,
        ),
        sa.Column("pool", sa.String(length=20), nullable=True),
        sa.Column(
            "quantity",
            sa.Numeric(precision=12, scale=2),
            server_default=sa.text("1"),
            nullable=False,
        ),
        sa.Column(
            "unit",
            sa.String(length=20),
            server_default=sa.text("'unit'"),
            nullable=False,
        ),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_practicum_module_items")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_practicum_module_items_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["module_id"],
            ["practicum_modules.id"],
            name=op.f("fk_practicum_module_items_module_id_practicum_modules"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["asset_item_id"],
            ["asset_items.id"],
            name=op.f("fk_practicum_module_items_asset_item_id_asset_items"),
            ondelete="SET NULL",
        ),
    )
    op.create_index(
        "ix_practicum_module_items_tenant_id",
        "practicum_module_items",
        ["tenant_id"],
        unique=False,
    )
    op.create_index(
        "ix_practicum_module_items_tenant_module",
        "practicum_module_items",
        ["tenant_id", "module_id"],
        unique=False,
    )
    op.create_index(
        "ix_practicum_module_items_tenant_asset_item",
        "practicum_module_items",
        ["tenant_id", "asset_item_id"],
        unique=False,
    )

    for table in TENANT_TABLES:
        _rls(table)


def downgrade() -> None:
    for table in reversed(TENANT_TABLES):
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")

    op.drop_table("practicum_module_items")
    op.drop_table("practicum_module_files")
    op.drop_table("practicum_modules")
    op.drop_table("practicum_course_supervisors")
    op.drop_table("practicum_courses")
    op.drop_table("study_programs")
