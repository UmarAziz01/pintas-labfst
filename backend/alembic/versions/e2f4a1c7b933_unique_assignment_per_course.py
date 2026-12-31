"""unique assignment per practicum course

Uniqueness penugasan Asprak diubah dari per mata kuliah menjadi per acara,
sehingga satu Asprak boleh mengampu beberapa kelas dari mata kuliah yang sama.

Revision ID: e2f4a1c7b933
Revises: d5e7f8a9b012
Create Date: 2026-12-29 11:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e2f4a1c7b933"
down_revision: str | Sequence[str] | None = "d5e7f8a9b012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint(
        "uq_asprak_subject_assignments_tenant_profile_subject_period",
        "asprak_subject_assignments",
        type_="unique",
    )
    op.create_index(
        "uq_asprak_assignments_profile_subject_period_course",
        "asprak_subject_assignments",
        [
            "tenant_id",
            "asprak_profile_id",
            "subject_code",
            "academic_period",
            sa.text(
                "(COALESCE(practicum_course_id, "
                "'00000000-0000-0000-0000-000000000000'::uuid))"
            ),
        ],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index(
        "uq_asprak_assignments_profile_subject_period_course",
        table_name="asprak_subject_assignments",
    )
    op.create_unique_constraint(
        "uq_asprak_subject_assignments_tenant_profile_subject_period",
        "asprak_subject_assignments",
        ["tenant_id", "asprak_profile_id", "subject_code", "academic_period"],
    )
