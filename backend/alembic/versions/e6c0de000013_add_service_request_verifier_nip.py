"""add verifier_nip to service_requests

Kolom ``verifier_nip`` menyimpan NIP pembimbing yang dipilih pemohon.
Nilainya disalin dari ``member_profiles`` di sisi server saat tiket dibuat,
jadi tidak bisa diisi bebas oleh pemohon.

Revision ID: e6c0de000013
Revises: e6c0de000012
Create Date: 2026-12-19 09:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e6c0de000013"
down_revision: str | Sequence[str] | None = "e6c0de000012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "service_requests",
        sa.Column("verifier_nip", sa.String(length=30), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("service_requests", "verifier_nip")
