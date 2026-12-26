"""add service_types.min_days_before & max_days_before

Batas waktu pengajuan per jenis layanan:

- ``min_days_before`` jarak hari minimum terhadap tanggal kegiatan
  (1 = minimal H-1, 0 = boleh pada hari yang sama).
- ``max_days_before`` batas atas jarak hari (NULL = tanpa batas atas).

Revision ID: c3b4a5d6e703
Revises: c3b4a5d6e702
Create Date: 2026-12-25 10:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c3b4a5d6e703"
down_revision: str | Sequence[str] | None = "c3b4a5d6e702"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: Batas bawaan per kode layanan: (minimal hari, maksimal hari).
DEFAULT_WINDOWS: dict[str, tuple[int, int | None]] = {
    "P": (1, 30),
    "PM": (1, 30),
    "PMK": (1, 30),
    "PD": (1, 30),
    "PAL": (1, 14),
    "K": (1, 30),
    "L": (0, 30),
    "LK": (0, 30),
    "BL": (0, None),
    "Z-P-EKS": (2, 60),
    "Z-L-EKS": (2, 60),
    "Z-UJI": (2, 60),
    "Z-PAL-EKS": (2, 60),
}


def upgrade() -> None:
    op.add_column(
        "service_types",
        sa.Column(
            "min_days_before",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
    )
    op.add_column(
        "service_types",
        sa.Column(
            "max_days_before",
            sa.Integer(),
            nullable=True,
        ),
    )

    # Katalog yang sudah ada ikut diberi batas bawaan sesuai kodenya.
    for code, (min_days, max_days) in DEFAULT_WINDOWS.items():
        op.execute(
            sa.text(
                """
                UPDATE service_types
                SET min_days_before = :min_days,
                    max_days_before = :max_days
                WHERE code = :code
                """
            ).bindparams(
                min_days=min_days,
                max_days=max_days,
                code=code,
            )
        )


def downgrade() -> None:
    op.drop_column("service_types", "max_days_before")
    op.drop_column("service_types", "min_days_before")
