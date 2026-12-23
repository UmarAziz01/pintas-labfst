"""Ganti dukungan DOCX dengan jalur HTML + TTE.

Sistem Persuratan hanya memakai jalur HTML → PDF. Modul DOCX beserta
desainer layout-nya dihapus:

``letter_type_versions.template_mappings``
    Dipisah dari ``docx_mappings`` supaya pemetaan tanda tangan
    (``signatures``, ``signature_slots``) dan ``builtin_sha256`` tetap
    tersedia bagi jalur HTML.
``letters.file_hash``
    Sidik jari SHA-256 (hex) berkas PDF yang terbit — dasar verifikasi
    keaslian dokumen (TTE).
``letter_attachments.file_hash``
    Sidik jari SHA-256 berkas lampiran.

Revision ID: c2e2f3a4b101
Revises: b4e1d7c2a907
Create Date: 2026-12-22 03:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "c2e2f3a4b101"
down_revision: str | Sequence[str] | None = "b4e1d7c2a907"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: Kunci yang dipindah dari ``docx_mappings`` ke ``template_mappings``.
CARRIED_KEYS = ("signatures", "signature_slots", "builtin_sha256")


def upgrade() -> None:
    op.add_column(
        "letter_type_versions",
        sa.Column(
            "template_mappings",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
    )
    op.add_column(
        "letters",
        sa.Column("file_hash", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "letter_attachments",
        sa.Column("file_hash", sa.String(length=64), nullable=True),
    )

    # Pindahkan pemetaan tanda tangan & sidik jari template bawaan.
    op.execute(
        """
        UPDATE letter_type_versions
        SET template_mappings = (
            SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb)
            FROM jsonb_each(docx_mappings)
            WHERE key IN ('signatures', 'signature_slots', 'builtin_sha256')
        )
        WHERE docx_mappings IS NOT NULL
        """
    )

    # Versi template yang dulu memakai DOCX kini menjadi HTML.
    op.execute(
        "UPDATE letter_type_versions "
        "SET render_mode = 'html' WHERE render_mode = 'docx'"
    )

    op.drop_index(
        "ix_letter_type_versions_tenant_docx",
        table_name="letter_type_versions",
    )
    op.drop_constraint(
        "fk_letter_type_versions_docx_object_id",
        "letter_type_versions",
        type_="foreignkey",
    )
    op.drop_column("letter_type_versions", "docx_mappings")
    op.drop_column("letter_type_versions", "docx_object_id")


def downgrade() -> None:
    op.add_column(
        "letter_type_versions",
        sa.Column(
            "docx_mappings",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
    )
    op.add_column(
        "letter_type_versions",
        sa.Column("docx_object_id", sa.UUID(), nullable=True),
    )
    op.create_foreign_key(
        "fk_letter_type_versions_docx_object_id",
        "letter_type_versions",
        "storage_objects",
        ["docx_object_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_letter_type_versions_tenant_docx",
        "letter_type_versions",
        ["tenant_id", "docx_object_id"],
    )
    op.execute(
        """
        UPDATE letter_type_versions
        SET docx_mappings = docx_mappings || template_mappings
        """
    )
    op.drop_column("letter_type_versions", "template_mappings")
    op.drop_column("letter_attachments", "file_hash")
    op.drop_column("letters", "file_hash")
