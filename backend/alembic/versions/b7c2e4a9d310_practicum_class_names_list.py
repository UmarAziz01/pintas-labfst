"""Kelas praktikum jadi daftar (multi-select) pada acara praktikum.

Kolom ``class_name`` (teks tunggal) diganti ``class_names`` (JSONB) supaya
katalog bisa menyimpan lebih dari satu kelas. Form pengajuan tetap memilih
satu kelas saja.

Revision ID: b7c2e4a9d310
Revises: f3a5b7c9d214
Create Date: 2026-12-29 14:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "b7c2e4a9d310"
down_revision: str | Sequence[str] | None = "f3a5b7c9d214"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "practicum_courses",
        sa.Column(
            "class_names",
            postgresql.JSONB(),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
    )
    # Kelas lama jadi elemen pertama daftar.
    op.execute(
        """
        UPDATE practicum_courses
        SET class_names = to_jsonb(ARRAY[class_name])
        WHERE class_name IS NOT NULL AND btrim(class_name) <> ''
        """
    )
    op.drop_column("practicum_courses", "class_name")


def downgrade() -> None:
    op.add_column(
        "practicum_courses",
        sa.Column("class_name", sa.String(length=60), nullable=True),
    )
    op.execute(
        """
        UPDATE practicum_courses
        SET class_name = class_names->>0
        WHERE class_names IS NOT NULL AND jsonb_array_length(class_names) > 0
        """
    )
    op.drop_column("practicum_courses", "class_names")
