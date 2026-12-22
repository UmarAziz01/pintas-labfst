"""add watermark image to tenant letterheads

- ``tenant_letterheads.watermark_url`` menunjuk logo yang dipakai sebagai
  watermark latar halaman surat (logo laboratorium).
- Logo kop (kiri/kanan) dan watermark sudah tersedia sebagai kolom URL;
  field baru ini hanya memisahkan ketiganya supaya logo yang sama bisa
  dipakai di kop dan di latar halaman.

Revision ID: c2b4a6d8e0f1
Revises: b1d2f4a6c8e0
Create Date: 2026-12-22 02:10:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c2b4a6d8e0f1"
down_revision: str | Sequence[str] | None = "b1d2f4a6c8e0"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "tenant_letterheads",
        sa.Column("watermark_url", sa.String(length=500), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("tenant_letterheads", "watermark_url")
