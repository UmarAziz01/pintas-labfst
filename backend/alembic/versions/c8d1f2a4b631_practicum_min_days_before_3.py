"""Minimal H-3 untuk pengajuan praktikum (kode layanan ``P``).

Layanan ``P`` kini mewajibkan pengajuan minimal tiga hari sebelum tanggal
kegiatan, mengikuti katalog bawaan di
``app.modules.service_requests.service.DEFAULT_SERVICE_TYPES``.

Revision ID: c8d1f2a4b631
Revises: b7c2e4a9d310
Create Date: 2026-12-31 09:15:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c8d1f2a4b631"
down_revision: str | Sequence[str] | None = "b7c2e4a9d310"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        sa.text(
            """
            UPDATE service_types
            SET min_days_before = 3
            WHERE code = 'P' AND min_days_before <> 3
            """
        )
    )


def downgrade() -> None:
    op.execute(
        sa.text(
            """
            UPDATE service_types
            SET min_days_before = 1
            WHERE code = 'P' AND min_days_before = 3
            """
        )
    )
