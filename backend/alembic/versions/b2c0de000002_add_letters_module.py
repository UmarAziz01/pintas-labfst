"""add letters module

Revision ID: b2c0de000002
Revises: a1c0de000001
Create Date: 2026-12-14 09:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "b2c0de000002"
down_revision: str | Sequence[str] | None = "a1c0de000001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TENANT_TABLES = (
    "tenant_letterheads",
    "document_number_formats",
    "letter_types",
    "letter_type_versions",
    "letters",
    "letter_attachments",
    "research_outputs",
    "sample_submissions",
    "letter_counters",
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
    # ------------------------------------------------------- kop surat
    op.create_table(
        "tenant_letterheads",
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
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column(
            "level", sa.String(length=20), server_default=sa.text("'platform'"), nullable=False
        ),
        sa.Column("logo_left_url", sa.String(length=500), nullable=True),
        sa.Column("logo_right_url", sa.String(length=500), nullable=True),
        sa.Column("html_template", sa.Text(), server_default=sa.text("''"), nullable=False),
        sa.Column("is_default", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_tenant_letterheads")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_tenant_letterheads_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
    )
    op.create_index(
        "ix_tenant_letterheads_tenant_id", "tenant_letterheads", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_tenant_letterheads_tenant_level",
        "tenant_letterheads",
        ["tenant_id", "level"],
        unique=False,
    )
    op.create_index(
        "ix_tenant_letterheads_tenant_default",
        "tenant_letterheads",
        ["tenant_id", "is_default"],
        unique=False,
    )

    # ----------------------------------------------- format penomoran
    op.create_table(
        "document_number_formats",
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
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column(
            "pattern",
            sa.String(length=255),
            server_default=sa.text("'{{SEQ}}/{{DOC_CODE}}/{{YEAR}}'"),
            nullable=False,
        ),
        sa.Column(
            "reset_policy", sa.String(length=20), server_default=sa.text("'yearly'"), nullable=False
        ),
        sa.Column("reset_at_month_day", sa.String(length=5), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_document_number_formats")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_document_number_formats_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
    )
    op.create_index(
        "ix_document_number_formats_tenant_id",
        "document_number_formats",
        ["tenant_id"],
        unique=False,
    )
    op.create_index(
        "ix_document_number_formats_tenant_active",
        "document_number_formats",
        ["tenant_id", "is_active"],
        unique=False,
    )

    # ------------------------------------------------- counter variabel
    op.create_table(
        "letter_counters",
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
        sa.Column("scope_key", sa.String(length=120), nullable=False),
        sa.Column("period_key", sa.String(length=40), nullable=False),
        sa.Column("last_number", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_letter_counters")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_letter_counters_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "scope_key",
            "period_key",
            name="uq_letter_counters_scope_period",
        ),
    )
    op.create_index(
        "ix_letter_counters_tenant_id", "letter_counters", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_letter_counters_tenant_scope",
        "letter_counters",
        ["tenant_id", "scope_key"],
        unique=False,
    )

    # ----------------------------------------------------- jenis surat
    op.create_table(
        "letter_types",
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
        sa.Column("code", sa.String(length=50), nullable=False),
        sa.Column("category", sa.String(length=40), server_default=sa.text("'umum'"), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column(
            "requires_approval", sa.Boolean(), server_default=sa.text("true"), nullable=False
        ),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("letterhead_id", sa.UUID(), nullable=True),
        sa.Column("number_format_id", sa.UUID(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_letter_types")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_letter_types_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["letterhead_id"],
            ["tenant_letterheads.id"],
            name=op.f("fk_letter_types_letterhead_id_tenant_letterheads"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["number_format_id"],
            ["document_number_formats.id"],
            name=op.f("fk_letter_types_number_format_id_document_number_formats"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("tenant_id", "code", name="uq_letter_types_tenant_code"),
    )
    op.create_index("ix_letter_types_tenant_id", "letter_types", ["tenant_id"], unique=False)
    op.create_index(
        "ix_letter_types_tenant_category", "letter_types", ["tenant_id", "category"], unique=False
    )
    op.create_index(
        "ix_letter_types_tenant_active", "letter_types", ["tenant_id", "is_active"], unique=False
    )

    # ----------------------------------------------------------- versi
    op.create_table(
        "letter_type_versions",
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
        sa.Column("letter_type_id", sa.UUID(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column(
            "form_schema",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("html_template", sa.Text(), server_default=sa.text("''"), nullable=False),
        sa.Column("change_note", sa.Text(), nullable=True),
        sa.Column("is_published", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_letter_type_versions")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_letter_type_versions_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["letter_type_id"],
            ["letter_types.id"],
            name=op.f("fk_letter_type_versions_letter_type_id_letter_types"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "letter_type_id", "version", name="uq_letter_type_versions_type_version"
        ),
    )
    op.create_index(
        "ix_letter_type_versions_tenant_id", "letter_type_versions", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_letter_type_versions_tenant_type",
        "letter_type_versions",
        ["tenant_id", "letter_type_id"],
        unique=False,
    )

    # ----------------------------------------------------------- surat
    op.create_table(
        "letters",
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
        sa.Column("letter_type_id", sa.UUID(), nullable=False),
        sa.Column("letter_type_version_id", sa.UUID(), nullable=False),
        sa.Column("letter_no", sa.String(length=120), nullable=True),
        sa.Column("doc_code", sa.String(length=50), nullable=True),
        sa.Column("subject", sa.String(length=255), nullable=True),
        sa.Column(
            "recipients",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "body_data",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("rendered_html", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), server_default=sa.text("'draft'"), nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("issued_by", sa.UUID(), nullable=True),
        sa.Column("qr_token", sa.String(length=80), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revocation_reason", sa.Text(), nullable=True),
        sa.Column("source_service_request_id", sa.UUID(), nullable=True),
        sa.Column("related_letter_type_id", sa.UUID(), nullable=True),
        sa.Column("letterhead_id", sa.UUID(), nullable=True),
        sa.Column("pdf_object_id", sa.UUID(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_letters")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_letters_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["letter_type_id"],
            ["letter_types.id"],
            name=op.f("fk_letters_letter_type_id_letter_types"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["letter_type_version_id"],
            ["letter_type_versions.id"],
            name=op.f("fk_letters_letter_type_version_id_letter_type_versions"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["issued_by"],
            ["users.id"],
            name=op.f("fk_letters_issued_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["source_service_request_id"],
            ["service_requests.id"],
            name=op.f("fk_letters_source_service_request_id_service_requests"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["related_letter_type_id"],
            ["letter_types.id"],
            name=op.f("fk_letters_related_letter_type_id_letter_types"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["letterhead_id"],
            ["tenant_letterheads.id"],
            name=op.f("fk_letters_letterhead_id_tenant_letterheads"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["pdf_object_id"],
            ["storage_objects.id"],
            name=op.f("fk_letters_pdf_object_id_storage_objects"),
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("tenant_id", "letter_no", name="uq_letters_tenant_letter_no"),
        sa.UniqueConstraint("qr_token", name="uq_letters_qr_token"),
    )
    op.create_index("ix_letters_tenant_id", "letters", ["tenant_id"], unique=False)
    op.create_index(
        "ix_letters_tenant_type", "letters", ["tenant_id", "letter_type_id"], unique=False
    )
    op.create_index(
        "ix_letters_tenant_status", "letters", ["tenant_id", "status"], unique=False
    )
    op.create_index(
        "ix_letters_tenant_request",
        "letters",
        ["tenant_id", "source_service_request_id"],
        unique=False,
    )
    op.create_index(
        "ix_letters_tenant_issued", "letters", ["tenant_id", "issued_at"], unique=False
    )

    # ------------------------------------------------------- lampiran
    op.create_table(
        "letter_attachments",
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
        sa.Column("letter_id", sa.UUID(), nullable=False),
        sa.Column("storage_object_id", sa.UUID(), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=150), nullable=True),
        sa.Column("size_bytes", sa.Integer(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_letter_attachments")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_letter_attachments_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["letter_id"],
            ["letters.id"],
            name=op.f("fk_letter_attachments_letter_id_letters"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["storage_object_id"],
            ["storage_objects.id"],
            name=op.f("fk_letter_attachments_storage_object_id_storage_objects"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "letter_id", "storage_object_id", name="uq_letter_attachments_letter_object"
        ),
    )
    op.create_index(
        "ix_letter_attachments_tenant_id", "letter_attachments", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_letter_attachments_tenant_letter",
        "letter_attachments",
        ["tenant_id", "letter_id"],
        unique=False,
    )

    # ----------------------------------------------- luaran penelitian
    op.create_table(
        "research_outputs",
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
        sa.Column("requester_user_id", sa.UUID(), nullable=True),
        sa.Column("applicant_name", sa.String(length=150), nullable=False),
        sa.Column("applicant_id", sa.String(length=50), nullable=True),
        sa.Column(
            "output_type", sa.String(length=30), server_default=sa.text("'logbook'"), nullable=False
        ),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("source_request_id", sa.UUID(), nullable=True),
        sa.Column("file_ref", sa.String(length=500), nullable=True),
        sa.Column("verified", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("verified_by", sa.UUID(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_research_outputs")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_research_outputs_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["requester_user_id"],
            ["users.id"],
            name=op.f("fk_research_outputs_requester_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["source_request_id"],
            ["service_requests.id"],
            name=op.f("fk_research_outputs_source_request_id_service_requests"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["verified_by"],
            ["users.id"],
            name=op.f("fk_research_outputs_verified_by_users"),
            ondelete="SET NULL",
        ),
    )
    op.create_index(
        "ix_research_outputs_tenant_id", "research_outputs", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_research_outputs_tenant_requester",
        "research_outputs",
        ["tenant_id", "requester_user_id"],
        unique=False,
    )
    op.create_index(
        "ix_research_outputs_tenant_verified",
        "research_outputs",
        ["tenant_id", "verified"],
        unique=False,
    )
    op.create_index(
        "ix_research_outputs_tenant_source",
        "research_outputs",
        ["tenant_id", "source_request_id"],
        unique=False,
    )

    # ------------------------------------------------- sampel (F-06)
    op.create_table(
        "sample_submissions",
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
        sa.Column("letter_id", sa.UUID(), nullable=True),
        sa.Column("reference_no", sa.String(length=60), nullable=True),
        sa.Column("applicant_name", sa.String(length=150), nullable=False),
        sa.Column("applicant_id", sa.String(length=50), nullable=True),
        sa.Column("sample_description", sa.Text(), nullable=False),
        sa.Column("quantity", sa.Numeric(12, 2), server_default=sa.text("1"), nullable=False),
        sa.Column("unit", sa.String(length=30), server_default=sa.text("'sampel'"), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("received_by", sa.UUID(), nullable=True),
        sa.Column("condition_on_receipt", sa.String(length=100), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sample_submissions")),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            name=op.f("fk_sample_submissions_tenant_id_tenants"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["letter_id"],
            ["letters.id"],
            name=op.f("fk_sample_submissions_letter_id_letters"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["received_by"],
            ["users.id"],
            name=op.f("fk_sample_submissions_received_by_users"),
            ondelete="SET NULL",
        ),
    )
    op.create_index(
        "ix_sample_submissions_tenant_id", "sample_submissions", ["tenant_id"], unique=False
    )
    op.create_index(
        "ix_sample_submissions_tenant_letter",
        "sample_submissions",
        ["tenant_id", "letter_id"],
        unique=False,
    )
    op.create_index(
        "ix_sample_submissions_tenant_received",
        "sample_submissions",
        ["tenant_id", "received_at"],
        unique=False,
    )

    for table in TENANT_TABLES:
        _rls(table)


def downgrade() -> None:
    for table in reversed(TENANT_TABLES):
        op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")

    op.drop_table("sample_submissions")
    op.drop_table("research_outputs")
    op.drop_table("letter_attachments")
    op.drop_table("letters")
    op.drop_table("letter_type_versions")
    op.drop_table("letter_types")
    op.drop_table("letter_counters")
    op.drop_table("document_number_formats")
    op.drop_table("tenant_letterheads")
