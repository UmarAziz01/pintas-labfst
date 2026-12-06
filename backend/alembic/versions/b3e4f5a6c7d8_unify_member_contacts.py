"""unify_member_contacts

Nomor telepon dan email tidak lagi diduplikasi di dua tabel.

- ``users.phone`` dihapus; nomor telepon kini hanya ada di ``member_phones``
  (satu profil anggota bisa punya beberapa nomor, satu ditandai "utama").
- ``users.email`` tetap satu-satunya sumber email (dipakai untuk login sekaligus
  sebagai alamat tujuan notifikasi).

Data ``users.phone`` dimigrasikan ke ``member_phones`` sebelum kolomnya
dihapus, dan profil anggota yang belum punya dibuat lebih dulu.

Revision ID: b3e4f5a6c7d8
Revises: d5c7e9a1b3f4
Create Date: 2026-12-06 12:00:00.000000

"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "b3e4f5a6c7d8"
down_revision: str | Sequence[str] | None = "d5c7e9a1b3f4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Setiap anggota (tenant_members) harus punya profil agar nomor
    #    teleponnya punya tempat penyimpanan.
    op.execute(
        """
        INSERT INTO member_profiles (
            id, tenant_id, member_id, member_group, created_at, updated_at
        )
        SELECT
            gen_random_uuid(),
            tm.tenant_id,
            tm.id,
            CASE
                WHEN tm.member_type = 'external' THEN 'external'
                ELSE 'internal_staff'
            END,
            now(),
            now()
        FROM tenant_members tm
        WHERE tm.deleted_at IS NULL
          AND NOT EXISTS (
                SELECT 1 FROM member_profiles mp
                WHERE mp.member_id = tm.id AND mp.deleted_at IS NULL
          )
        """
    )

    # 2. Pindahkan nomor telepon akun ke member_phones. Nomor jadi "utama"
    #    hanya kalau profil belum punya nomor utama.
    op.execute(
        """
        INSERT INTO member_phones (
            id, tenant_id, profile_id, phone_number, label, is_primary
        )
        SELECT
            gen_random_uuid(),
            mp.tenant_id,
            mp.id,
            u.phone,
            CASE
                WHEN EXISTS (
                    SELECT 1 FROM member_phones p2
                    WHERE p2.profile_id = mp.id AND p2.is_primary
                ) THEN 'hp'
                ELSE 'utama'
            END,
            NOT EXISTS (
                SELECT 1 FROM member_phones p2
                WHERE p2.profile_id = mp.id AND p2.is_primary
            )
        FROM member_profiles mp
        JOIN tenant_members tm
            ON tm.id = mp.member_id AND tm.deleted_at IS NULL
        JOIN users u ON u.id = tm.user_id
        WHERE mp.deleted_at IS NULL
          AND u.phone IS NOT NULL
          AND NOT EXISTS (
                SELECT 1 FROM member_phones p
                WHERE p.profile_id = mp.id AND p.phone_number = u.phone
          )
        """
    )

    # 3. Satu nomor utama per profil.
    op.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS uq_member_phones_one_primary
        ON member_phones (profile_id)
        WHERE is_primary
        """
    )

    # 4. Kolom duplikat dihapus — nomor telepon kini hanya di member_phones.
    op.drop_column("users", "phone")


def downgrade() -> None:
    op.add_column(
        "users",
        sa.Column("phone", sa.String(length=30), nullable=True),
    )

    op.execute(
        """
        UPDATE users u
        SET phone = sub.phone_number
        FROM (
            SELECT tm.user_id, p.phone_number
            FROM tenant_members tm
            JOIN member_profiles mp ON mp.member_id = tm.id AND mp.deleted_at IS NULL
            JOIN member_phones p ON p.profile_id = mp.id AND p.is_primary
            WHERE tm.deleted_at IS NULL
        ) sub
        WHERE u.id = sub.user_id
        """
    )

    op.execute("DROP INDEX IF EXISTS uq_member_phones_one_primary")
