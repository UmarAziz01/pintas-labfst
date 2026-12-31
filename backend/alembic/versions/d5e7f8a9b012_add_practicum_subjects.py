"""add practicum subjects and asprak links

Menambah master mata kuliah praktikum (``practicum_subjects``), menautkan
acara (``practicum_courses.subject_id``), dan menautkan penugasan Asprak ke
acara (``asprak_subject_assignments.practicum_course_id``).

Revision ID: d5e7f8a9b012
Revises: c4b6d8e0f901
Create Date: 2026-12-29 09:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d5e7f8a9b012"
down_revision: str | Sequence[str] | None = "c4b6d8e0f901"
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
    # ------------------------------------------------------- practicum subjects
    op.create_table(
        "practicum_subjects",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        *_timestamps(),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("study_program_id", sa.UUID(), nullable=False),
        sa.Column("code", sa.String(length=40), nullable=True),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_practicum_subjects")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_practicum_subjects_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["study_program_id"],
            ["study_programs.id"],
            name=op.f("fk_practicum_subjects_study_program_id_study_programs"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_practicum_subjects_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_practicum_subjects_tenant_id"),
    )
    op.create_index(
        "ix_practicum_subjects_tenant_id", "practicum_subjects", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_practicum_subjects_tenant_program",
        "practicum_subjects",
        ["tenant_id", "study_program_id"],
        unique=False,
    )
    op.create_index(
        "ix_practicum_subjects_tenant_name",
        "practicum_subjects",
        ["tenant_id", "name"],
        unique=False,
    )
    op.create_index(
        "uq_practicum_subjects_tenant_program_code",
        "practicum_subjects",
        ["tenant_id", "study_program_id", "code"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )
    _rls("practicum_subjects")

    # ------------------------------------------------------ course → subject
    op.add_column(
        "practicum_courses",
        sa.Column("subject_id", sa.UUID(), nullable=True),
    )
    op.create_foreign_key(
        "fk_practicum_courses_subject_id_practicum_subjects",
        "practicum_courses",
        "practicum_subjects",
        ["subject_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index(
        "ix_practicum_courses_tenant_subject",
        "practicum_courses",
        ["tenant_id", "subject_id"],
        unique=False,
    )

    # Backfill: tiap acara lama jadi mata kuliah sendiri (id disalin agar
    # penautan bisa langsung diisi).
    op.execute(
        """
        INSERT INTO practicum_subjects
            (id, tenant_id, study_program_id, code, name, description,
             is_active, created_at, updated_at)
        SELECT c.id, c.tenant_id, c.study_program_id, c.code, c.title,
               c.description, c.is_active, now(), now()
        FROM practicum_courses c
        WHERE c.deleted_at IS NULL
        ON CONFLICT DO NOTHING
        """
    )
    op.execute(
        """
        UPDATE practicum_courses c
        SET subject_id = s.id
        FROM practicum_subjects s
        WHERE s.id = c.id AND c.subject_id IS NULL
        """
    )

    # -------------------------------------------------- asprak → course
    op.add_column(
        "asprak_subject_assignments",
        sa.Column("practicum_course_id", sa.UUID(), nullable=True),
    )
    op.create_foreign_key(
        "fk_asprak_subject_assignments_course_id_practicum_courses",
        "asprak_subject_assignments",
        "practicum_courses",
        ["practicum_course_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_asprak_subject_assignments_tenant_course",
        "asprak_subject_assignments",
        ["tenant_id", "practicum_course_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_asprak_subject_assignments_tenant_course",
        table_name="asprak_subject_assignments",
    )
    op.drop_constraint(
        "fk_asprak_subject_assignments_course_id_practicum_courses",
        "asprak_subject_assignments",
        type_="foreignkey",
    )
    op.drop_column("asprak_subject_assignments", "practicum_course_id")

    op.drop_index("ix_practicum_courses_tenant_subject", table_name="practicum_courses")
    op.drop_constraint(
        "fk_practicum_courses_subject_id_practicum_subjects",
        "practicum_courses",
        type_="foreignkey",
    )
    op.drop_column("practicum_courses", "subject_id")

    op.execute("DROP POLICY IF EXISTS tenant_isolation ON practicum_subjects")
    op.drop_table("practicum_subjects")
