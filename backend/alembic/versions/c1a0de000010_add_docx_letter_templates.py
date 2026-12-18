"""add docx template support to letter type versions

Revision ID: c1a0de000010
Revises: b9c0de000009
Create Date: 2026-12-18 04:10:00.000000

Menambah dukungan template DOCX pada ``letter_type_versions``:

``render_mode``
    ``html`` (default, jalur lama) atau ``docx`` (template Word sebagai master).
``docx_object_id``
    Objek DOCX master di object storage.
``docx_mappings``
    Peta placeholder ``<<...>>`` ke field formulir + field sistem otomatis.

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "c1a0de000010"
down_revision: str | Sequence[str] | None = "b9c0de000009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "letter_type_versions",
        sa.Column(
            "render_mode",
            sa.String(length=10),
            nullable=False,
            server_default=sa.text("'html'"),
        ),
    )
    op.add_column(
        "letter_type_versions",
        sa.Column("docx_object_id", sa.UUID(), nullable=True),
    )
    op.add_column(
        "letter_type_versions",
        sa.Column(
            "docx_mappings",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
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


def downgrade() -> None:
    op.drop_index("ix_letter_type_versions_tenant_docx", table_name="letter_type_versions")
    op.drop_constraint(
        "fk_letter_type_versions_docx_object_id",
        "letter_type_versions",
        type_="foreignkey",
    )
    op.drop_column("letter_type_versions", "docx_mappings")
    op.drop_column("letter_type_versions", "docx_object_id")
    op.drop_column("letter_type_versions", "render_mode")
