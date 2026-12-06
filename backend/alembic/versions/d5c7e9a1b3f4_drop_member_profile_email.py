"""drop_member_profile_email

Email anggota kini diambil dari ``users.email`` (satu-satunya sumber), kolom
``member_profiles.email`` dihapus agar tidak ada duplikasi data.

Revision ID: d5c7e9a1b3f4
Revises: c3f8a2d41b7e
Create Date: 2026-12-06 09:00:00.000000

"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "d5c7e9a1b3f4"
down_revision: str | Sequence[str] | None = "c3f8a2d41b7e"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_column("member_profiles", "email")


def downgrade() -> None:
    op.add_column(
        "member_profiles",
        sa.Column("email", sa.String(length=150), nullable=True),
    )
