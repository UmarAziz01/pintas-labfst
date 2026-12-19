"""Daftar pembimbing/verifikator yang diambil dari basis data pengguna.

Pemohon tidak mengetik nama atau NIP secara bebas: dia memilih dari daftar
orang yang sudah terdaftar sebagai anggota tenant. Modul ini jadi satu
sources of truth untuk:
- daftar pilihan di form publik (``GET /public/verifiers``);
- resolusi ``verifier_user_id`` menjadi nama/email/NIP ketika tiket dibuat.

Data NIP diambil dari ``member_profiles`` sehingga selalu sama dengan
data resmi pegawai, bukan ketikan pemohon.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import and_, distinct, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.iam.models import Role, UserRole
from app.modules.users.models import MemberProfile, TenantMember, User

#: Role yang boleh dipilih sebagai pembimbing/verifikator pengajuan.
VERIFIER_ROLE_CODES: tuple[str, ...] = ("DOSEN", "KALAB", "DEKAN_KAPRODI")

#: Batas jumlah baris yang dikembalikan ke form publik.
MAX_VERIFIERS = 200


def _verifier_select(tenant_id: uuid.UUID):
    """Query dasar verifikator aktif beserta data pengenalnya."""
    now = datetime.now(UTC)
    return (
        select(
            User.id,
            User.full_name,
            User.email,
            MemberProfile.nip,
            MemberProfile.member_group,
            func.array_agg(distinct(Role.code)).label("role_codes"),
        )
        .join(UserRole, UserRole.user_id == User.id)
        .join(Role, Role.id == UserRole.role_id)
        .join(TenantMember, TenantMember.user_id == User.id)
        .outerjoin(
            MemberProfile,
            and_(
                MemberProfile.member_id == TenantMember.id,
                MemberProfile.tenant_id == tenant_id,
                MemberProfile.deleted_at.is_(None),
            ),
        )
        .where(
            UserRole.tenant_id == tenant_id,
            UserRole.revoked_at.is_(None),
            UserRole.valid_from <= now,
            or_(UserRole.valid_until.is_(None), UserRole.valid_until > now),
            Role.tenant_id == tenant_id,
            Role.code.in_(VERIFIER_ROLE_CODES),
            Role.is_active.is_(True),
            Role.deleted_at.is_(None),
            User.deleted_at.is_(None),
            TenantMember.tenant_id == tenant_id,
            # Keanggotaan tenant sengaja tidak disaring `deleted_at`/`status`:
            # hak akses di aplikasi ini ditentukan ``user_roles`` yang belum
            # dicabut (lihat ``app.modules.iam.service``), jadi seorang dosen
            # tetap bisa dipilih meski baris keanggotaannya di-soft-delete.
        )
    )


def _serialize_verifier(row: Any) -> dict[str, Any]:
    role_codes = [code for code in (row[5] or []) if code]
    return {
        "id": str(row[0]),
        "name": row[1],
        "email": row[2],
        "nip": row[3],
        "member_group": row[4],
        "role_code": role_codes[0] if role_codes else None,
        "role_codes": role_codes,
    }


async def list_verifiers(
    db: AsyncSession,
    tenant_id: uuid.UUID,
    *,
    search: str | None = None,
    role_codes: tuple[str, ...] | None = None,
    limit: int = MAX_VERIFIERS,
) -> list[dict[str, Any]]:
    """Daftar verifikator aktif, satu baris per orang.

    ``role_codes`` menyaring role yang mau ditampilkan — form yang butuh
    "dosen pembimbing" saja bisa meminta role ``DOSEN``.
    """
    stmt = _verifier_select(tenant_id)
    if role_codes:
        stmt = stmt.where(Role.code.in_(role_codes))
    if search:
        pattern = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(User.full_name).like(pattern),
                func.lower(User.email).like(pattern),
                func.lower(func.coalesce(MemberProfile.nip, "")).like(pattern),
            )
        )
    stmt = (
        stmt.group_by(
            User.id,
            User.full_name,
            User.email,
            MemberProfile.nip,
            MemberProfile.member_group,
        )
        .order_by(User.full_name)
        .limit(limit)
    )
    rows = (await db.execute(stmt)).all()
    return [_serialize_verifier(row) for row in rows]


async def resolve_verifier(
    db: AsyncSession, tenant_id: uuid.UUID, user_id: uuid.UUID
) -> dict[str, Any] | None:
    """Detail satu verifikator, atau ``None`` bila tidak eligible.

    Dipakai server-side ketika tiket dibuat supaya nama, email, dan NIP
    yang tersimpan berasal dari basis data, bukan dari kiriman klien.
    """
    stmt = (
        _verifier_select(tenant_id)
        .where(User.id == user_id)
        .group_by(
            User.id,
            User.full_name,
            User.email,
            MemberProfile.nip,
            MemberProfile.member_group,
        )
        .limit(1)
    )
    row = (await db.execute(stmt)).first()
    return _serialize_verifier(row) if row is not None else None
