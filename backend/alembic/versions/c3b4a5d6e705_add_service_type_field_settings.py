"""add service_types.field_settings

Metadata per pertanyaan form pengajuan per jenis layanan: kalimat
pertanyaan, contoh jawaban, panduan jawaban, deskripsi singkat, dan
penanda wajib/opsional.

Revision ID: c3b4a5d6e705
Revises: c3b4a5d6e704
Create Date: 2026-12-25 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "c3b4a5d6e705"
down_revision: str | Sequence[str] | None = "c3b4a5d6e704"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "service_types",
        sa.Column(
            "field_settings",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )


def downgrade() -> None:
    op.drop_column("service_types", "field_settings")
