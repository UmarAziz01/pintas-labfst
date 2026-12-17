"""add people module (Asprak & Aslab directories)

Revision ID: e5c0de000005
Revises: d4c0de000004
Create Date: 2026-12-14 09:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "e5c0de000005"
down_revision: str | Sequence[str] | None = "d4c0de000004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TENANT_TABLES = (
    "asprak_profiles",
    "asprak_subject_assignments",
    "asprak_submissions",
    "lab_assignments",
    "asprak_certificates",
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
    # ------------------------------------------------------- asprak profiles
    op.create_table(
        "asprak_profiles",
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
        sa.Column("user_id", sa.UUID(), nullable=True),
        sa.Column("full_name", sa.String(length=150), nullable=False),
        sa.Column("student_id", sa.String(length=50), nullable=False),
        sa.Column("study_program", sa.String(length=150), nullable=True),
        sa.Column("class_name", sa.String(length=60), nullable=True),
        sa.Column("cohort_year", sa.Integer(), nullable=True),
        sa.Column("current_semester", sa.Integer(), nullable=True),
        sa.Column(
            "status", sa.String(length=20), server_default=sa.text("'active'"), nullable=False
        ),
        sa.Column("phone", sa.String(length=30), nullable=True),
        sa.Column("email", sa.String(length=150), nullable=True),
        sa.Column("assigned_to_org_unit_id", sa.UUID(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_asprak_profiles")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_asprak_profiles_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_asprak_profiles_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["assigned_to_org_unit_id"],
            ["org_units.id"],
            name=op.f("fk_asprak_profiles_assigned_to_org_unit_id_org_units"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint(
            "tenant_id", "student_id", name="uq_asprak_profiles_tenant_student_id"
        ),
    )
    op.create_index("ix_asprak_profiles_tenant_id", "asprak_profiles", ["tenant_id"], unique=False)
    op.create_index(
        "ix_asprak_profiles_tenant_status", "asprak_profiles", ["tenant_id", "status"], unique=False
    )
    op.create_index(
        "ix_asprak_profiles_tenant_org_unit",
        "asprak_profiles",
        ["tenant_id", "assigned_to_org_unit_id"],
        unique=False,
    )
    op.create_index(
        "ix_asprak_profiles_tenant_cohort",
        "asprak_profiles",
        ["tenant_id", "cohort_year"],
        unique=False,
    )
    op.create_index(
        "ix_asprak_profiles_tenant_study_program",
        "asprak_profiles",
        ["tenant_id", "study_program"],
        unique=False,
    )

    # --------------------------------------------------- subject assignments
    op.create_table(
        "asprak_subject_assignments",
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
        sa.Column("asprak_profile_id", sa.UUID(), nullable=False),
        sa.Column("subject_code", sa.String(length=30), nullable=False),
        sa.Column("subject_name", sa.String(length=150), nullable=False),
        sa.Column("class_name", sa.String(length=60), nullable=True),
        sa.Column("academic_period", sa.String(length=30), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_asprak_subject_assignments")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_asprak_subject_assignments_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["asprak_profile_id"],
            ["asprak_profiles.id"],
            name=op.f("fk_asprak_subject_assignments_asprak_profile_id_asprak_profiles"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "asprak_profile_id",
            "subject_code",
            "academic_period",
            name="uq_asprak_subject_assignments_tenant_profile_subject_period",
        ),
    )
    op.create_index(
        "ix_asprak_subject_assignments_tenant_id",
        "asprak_subject_assignments",
        ["tenant_id"],
        unique=False,
    )
    op.create_index(
        "ix_asprak_subject_assignments_tenant_subject",
        "asprak_subject_assignments",
        ["tenant_id", "subject_code", "academic_period"],
        unique=False,
    )
    op.create_index(
        "ix_asprak_subject_assignments_tenant_profile",
        "asprak_subject_assignments",
        ["tenant_id", "asprak_profile_id"],
        unique=False,
    )

    # ---------------------------------------------------------- submissions
    op.create_table(
        "asprak_submissions",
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
        sa.Column("asprak_profile_id", sa.UUID(), nullable=True),
        sa.Column("proposed_full_name", sa.String(length=150), nullable=True),
        sa.Column("proposed_student_id", sa.String(length=50), nullable=True),
        sa.Column("proposed_study_program", sa.String(length=150), nullable=True),
        sa.Column("proposed_cohort_year", sa.Integer(), nullable=True),
        sa.Column("academic_period", sa.String(length=30), nullable=False),
        sa.Column("subject_code", sa.String(length=30), nullable=True),
        sa.Column("subject_name", sa.String(length=150), nullable=True),
        sa.Column(
            "status", sa.String(length=20), server_default=sa.text("'submitted'"), nullable=False
        ),
        sa.Column("submitted_by", sa.UUID(), nullable=True),
        sa.Column(
            "submitted_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("reviewed_by", sa.UUID(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=True),
        sa.Column("sk_document_ref", sa.String(length=500), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_asprak_submissions")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_asprak_submissions_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["asprak_profile_id"],
            ["asprak_profiles.id"],
            name=op.f("fk_asprak_submissions_asprak_profile_id_asprak_profiles"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["submitted_by"],
            ["users.id"],
            name=op.f("fk_asprak_submissions_submitted_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by"],
            ["users.id"],
            name=op.f("fk_asprak_submissions_reviewed_by_users"),
            ondelete="SET NULL",
        ),
    )
    op.create_index("ix_asprak_submissions_tenant_id", "asprak_submissions", ["tenant_id"], unique=False)
    op.create_index(
        "ix_asprak_submissions_tenant_status",
        "asprak_submissions",
        ["tenant_id", "status"],
        unique=False,
    )
    op.create_index(
        "ix_asprak_submissions_tenant_period",
        "asprak_submissions",
        ["tenant_id", "academic_period"],
        unique=False,
    )
    op.create_index(
        "ix_asprak_submissions_tenant_profile",
        "asprak_submissions",
        ["tenant_id", "asprak_profile_id"],
        unique=False,
    )

    # ------------------------------------------------------- lab assignments
    op.create_table(
        "lab_assignments",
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
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("org_unit_id", sa.UUID(), nullable=False),
        sa.Column(
            "role_in_lab", sa.String(length=20), server_default=sa.text("'assistant'"), nullable=False
        ),
        sa.Column("academic_period", sa.String(length=30), nullable=False),
        sa.Column("valid_from", sa.Date(), nullable=True),
        sa.Column("valid_until", sa.Date(), nullable=True),
        sa.Column(
            "status", sa.String(length=20), server_default=sa.text("'active'"), nullable=False
        ),
        sa.Column("sk_document_ref", sa.String(length=500), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lab_assignments")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_lab_assignments_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_lab_assignments_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["org_unit_id"],
            ["org_units.id"],
            name=op.f("fk_lab_assignments_org_unit_id_org_units"),
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "user_id",
            "org_unit_id",
            "academic_period",
            name="uq_lab_assignments_tenant_user_org_period",
        ),
    )
    op.create_index("ix_lab_assignments_tenant_id", "lab_assignments", ["tenant_id"], unique=False)
    op.create_index(
        "ix_lab_assignments_tenant_period_status",
        "lab_assignments",
        ["tenant_id", "academic_period", "status"],
        unique=False,
    )
    op.create_index(
        "ix_lab_assignments_tenant_org_unit",
        "lab_assignments",
        ["tenant_id", "org_unit_id"],
        unique=False,
    )

    # ---------------------------------------------------------- certificates
    op.create_table(
        "asprak_certificates",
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
        sa.Column("asprak_profile_id", sa.UUID(), nullable=False),
        sa.Column("certificate_type", sa.String(length=30), nullable=False),
        sa.Column("academic_period", sa.String(length=30), nullable=False),
        sa.Column("subject_name", sa.String(length=150), nullable=False),
        sa.Column("serial_number", sa.String(length=120), nullable=False),
        sa.Column("qr_token", sa.String(length=64), nullable=False),
        sa.Column(
            "issued_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("issued_by", sa.UUID(), nullable=True),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "status", sa.String(length=20), server_default=sa.text("'issued'"), nullable=False
        ),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revocation_reason", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_asprak_certificates")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_asprak_certificates_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["asprak_profile_id"],
            ["asprak_profiles.id"],
            name=op.f("fk_asprak_certificates_asprak_profile_id_asprak_profiles"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["issued_by"],
            ["users.id"],
            name=op.f("fk_asprak_certificates_issued_by_users"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint(
            "tenant_id", "serial_number", name="uq_asprak_certificates_tenant_serial"
        ),
        sa.UniqueConstraint("qr_token", name="uq_asprak_certificates_qr_token"),
    )
    op.create_index("ix_asprak_certificates_tenant_id", "asprak_certificates", ["tenant_id"], unique=False)
    op.create_index(
        "ix_asprak_certificates_tenant_profile",
        "asprak_certificates",
        ["tenant_id", "asprak_profile_id"],
        unique=False,
    )
    op.create_index(
        "ix_asprak_certificates_tenant_period",
        "asprak_certificates",
        ["tenant_id", "academic_period", "status"],
        unique=False,
    )

    for table in TENANT_TABLES:
        _rls(table)


def downgrade() -> None:
    for table in reversed(TENANT_TABLES):
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")

    op.drop_table("asprak_certificates")
    op.drop_table("lab_assignments")
    op.drop_table("asprak_submissions")
    op.drop_table("asprak_subject_assignments")
    op.drop_table("asprak_profiles")
