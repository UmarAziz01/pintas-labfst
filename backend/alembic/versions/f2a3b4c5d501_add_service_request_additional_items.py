"""add additional-items & revision tracking to service requests

- ``service_requests.revision_no`` menyimpan jumlah revisi pengajuan yang
  sudah masuk ke surat; nilainya muncul sebagai "Revisi ke-N" pada footer
  surat dan pada halaman pelacakan publik.
- ``service_requests.additional_status`` menyimpan status terakhir alur
  penambahan alat/bahan (``none`` / ``approved`` / ``rejected``).
- ``service_request_items.origin`` menandai asal item: ``initial`` (bawaan
  pengajuan) atau ``additional`` (tambahan pasca-submit).
- ``service_request_items.revision_no`` mencatat revisi tempat item tambahan
  itu ditambahkan; 0 untuk item awal.

Revision ID: f2a3b4c5d501
Revises: e2f3a4b5c103
Create Date: 2026-12-24 15:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "f2a3b4c5d501"
down_revision: str | Sequence[str] | None = "e2f3a4b5c103"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "service_requests",
        sa.Column(
            "revision_no",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
    )
    op.add_column(
        "service_requests",
        sa.Column(
            "additional_status",
            sa.String(length=20),
            nullable=False,
            server_default=sa.text("'none'"),
        ),
    )
    op.add_column(
        "service_request_items",
        sa.Column(
            "origin",
            sa.String(length=20),
            nullable=False,
            server_default=sa.text("'initial'"),
        ),
    )
    op.add_column(
        "service_request_items",
        sa.Column(
            "revision_no",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
    )


def downgrade() -> None:
    op.drop_column("service_request_items", "revision_no")
    op.drop_column("service_request_items", "origin")
    op.drop_column("service_requests", "additional_status")
    op.drop_column("service_requests", "revision_no")
