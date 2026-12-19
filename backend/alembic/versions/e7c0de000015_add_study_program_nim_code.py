"""add study_programs.nim_code & seed prodi FST scope student

NIM UINSA memuat kode prodi (mis. ``09010623014`` → prodi ``06`` = Sistem
Informasi). Kolom ``nim_code`` menyimpan pemetaan itu supaya form pengajuan
publik bisa mengisi program studi pemohon secara otomatis dari NIM.

Program studi FST jenjang S1 di-seed dengan ``scope='student'`` — dipakai
dropdown "Program Studi" pada form pengajuan, berbeda dari program studi
scope ``practicum`` yang dipakai katalog acara praktikum.

Revision ID: e7c0de000015
Revises: e6c0de000014
Create Date: 2026-12-19 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e7c0de000015"
down_revision: str | Sequence[str] | None = "e6c0de000014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: (kode prodi NIM, kode program studi, nama prodi).
FST_STUDY_PROGRAMS: tuple[tuple[str, str, str], ...] = (
    ("01", "S1-BIO", "Biologi"),
    ("02", "S1-MAT", "Matematika"),
    ("03", "S1-ARS", "Arsitektur"),
    ("04", "S1-IKL", "Ilmu Kelautan"),
    ("05", "S1-TL", "Teknik Lingkungan"),
    ("06", "S1-SI", "Sistem Informasi"),
    ("07", "S1-TS", "Teknik Sipil"),
)


def upgrade() -> None:
    op.add_column(
        "study_programs",
        sa.Column("nim_code", sa.String(length=10), nullable=True),
    )
    op.create_index(
        "uq_study_programs_tenant_nim_code",
        "study_programs",
        ["tenant_id", "nim_code"],
        unique=True,
        postgresql_where=sa.text("nim_code IS NOT NULL AND deleted_at IS NULL"),
    )

    # Hanya tenant yang sudah memakai katalog program studi yang mendapat
    # prodi FST — tenant yang katalognya kosong tidak dipaksa punya.
    for nim_code, code, name in FST_STUDY_PROGRAMS:
        op.execute(
            sa.text(
                """
                INSERT INTO study_programs (
                    tenant_id, code, name, scope, description, nim_code,
                    is_active, created_at, updated_at
                )
                SELECT DISTINCT ON (existing.tenant_id)
                    existing.tenant_id, :code, :name, 'student',
                    'Program studi asal mahasiswa FST jenjang S1', :nim_code,
                    true, now(), now()
                FROM study_programs existing
                WHERE NOT EXISTS (
                    SELECT 1 FROM study_programs already
                    WHERE already.tenant_id = existing.tenant_id
                      AND already.code = :code
                )
                ORDER BY existing.tenant_id
                """
            ).bindparams(nim_code=nim_code, code=code, name=name)
        )


def downgrade() -> None:
    op.execute(
        sa.text(
            """
            DELETE FROM study_programs
            WHERE scope = 'student' AND nim_code IS NOT NULL
            """
        )
    )
    op.drop_index("uq_study_programs_tenant_nim_code", table_name="study_programs")
    op.drop_column("study_programs", "nim_code")
