"""Tambah kelas, jam mulai, unit lab, dan ruang lab pada acara praktikum.

Revision ID: f3a5b7c9d214
Revises: e2f4a1c7b933
Create Date: 2026-12-29 10:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "f3a5b7c9d214"
down_revision: str | Sequence[str] | None = "e2f4a1c7b933"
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
    op.add_column(
        "practicum_courses",
        sa.Column("class_name", sa.String(length=60), nullable=True),
    )
    op.add_column(
        "practicum_courses",
        sa.Column(
            "start_time",
            sa.Time(),
            server_default=sa.text("'08:00:00'"),
            nullable=False,
        ),
    )
    op.add_column(
        "practicum_courses",
        sa.Column("org_unit_id", sa.UUID(), nullable=True),
    )
    op.create_foreign_key(
        op.f("fk_practicum_courses_org_unit_id_org_units"),
        "practicum_courses",
        "org_units",
        ["org_unit_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.create_table(
        "practicum_course_rooms",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        *_timestamps(),
        sa.Column("course_id", sa.UUID(), nullable=False),
        sa.Column("room_id", sa.UUID(), nullable=False),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_practicum_course_rooms")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_practicum_course_rooms_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["course_id"],
            ["practicum_courses.id"],
            name=op.f("fk_practicum_course_rooms_course_id_practicum_courses"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["room_id"],
            ["rooms.id"],
            name=op.f("fk_practicum_course_rooms_room_id_rooms"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_practicum_course_rooms_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint(
            "tenant_id", "id", name="uq_practicum_course_rooms_tenant_id"
        ),
        sa.UniqueConstraint(
            "tenant_id", "course_id", "room_id", name="uq_practicum_course_rooms_tenant"
        ),
    )
    op.create_index(
        "ix_practicum_course_rooms_tenant_id",
        "practicum_course_rooms",
        ["tenant_id"],
        unique=False,
    )
    op.create_index(
        "ix_practicum_course_rooms_tenant_course",
        "practicum_course_rooms",
        ["tenant_id", "course_id"],
        unique=False,
    )
    op.create_index(
        "ix_practicum_course_rooms_tenant_room",
        "practicum_course_rooms",
        ["tenant_id", "room_id"],
        unique=False,
    )
    _rls("practicum_course_rooms")


def downgrade() -> None:
    op.drop_index(
        "ix_practicum_course_rooms_tenant_room", table_name="practicum_course_rooms"
    )
    op.drop_index(
        "ix_practicum_course_rooms_tenant_course", table_name="practicum_course_rooms"
    )
    op.drop_index(
        "ix_practicum_course_rooms_tenant_id", table_name="practicum_course_rooms"
    )
    op.drop_table("practicum_course_rooms")
    op.drop_constraint(
        op.f("fk_practicum_courses_org_unit_id_org_units"),
        "practicum_courses",
        type_="foreignkey",
    )
    op.drop_column("practicum_courses", "org_unit_id")
    op.drop_column("practicum_courses", "start_time")
    op.drop_column("practicum_courses", "class_name")
