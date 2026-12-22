"""Tambahkan bulan angka romawi ke format nomor surat.

Format baku nomor surat mengikuti spek: ``{SEQUENCE}/Lab-FST/{KODE_LAYANAN}/
{URUT_BULAN_ANGKA_ROMAWI}/{TAHUN}``, mis. ``081/Lab-FST/P/XII/2026``.
Baris sequence yang sudah ada ikut diperbarui ke format baru.

Revision ID: c4a1f7b92e10
Revises: b7e2c4d19a30
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c4a1f7b92e10"
down_revision: str | None = "b7e2c4d19a30"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_FORMAT = "{seq}/{prefix}/{segment}/{year}"
NEW_FORMAT = "{seq}/{prefix}/{segment}/{month}/{year}"


def upgrade() -> None:
    """Ganti format lama pada baris sequence dan default kolomnya."""
    connection = op.get_bind()
    connection.execute(
        sa.text("UPDATE letter_sequences SET format = :new WHERE format = :old"),
        {"new": NEW_FORMAT, "old": OLD_FORMAT},
    )
    op.alter_column(
        "letter_sequences",
        "format",
        server_default=sa.text(f"'{NEW_FORMAT}'"),
    )


def downgrade() -> None:
    """Kembalikan format lama dan buang bulan romawi."""
    connection = op.get_bind()
    connection.execute(
        sa.text("UPDATE letter_sequences SET format = :old WHERE format = :new"),
        {"old": OLD_FORMAT, "new": NEW_FORMAT},
    )
    op.alter_column(
        "letter_sequences",
        "format",
        server_default=sa.text(f"'{OLD_FORMAT}'"),
    )
