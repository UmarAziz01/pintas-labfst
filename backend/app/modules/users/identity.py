"""Pencarian identitas pemohon dari NIM/NIP.

Form pengajuan layanan publik diisi pemohon secara manual. Ketika pemohon
sudah terdaftar di aplikasi, sebagian isian bisa diambil dari basis data
supaya tidak salah ketik. Modul ini menjawab satu pertanyaan: "NIM/NIP ini
milik siapa, dan data kontak apa yang sudah tercatat?"

Sumber data:

1. ``member_profiles`` — anggota tenant (mahasiswa, dosen, laboran) yang punya
   ``nim`` atau ``nip``. Nama diambil dari ``users.full_name``, email dari
   ``users.email`` atau ``member_emails`` (alamat "utama"), telepon dari
   ``member_phones``.
2. ``asprak_profiles`` — direktori Asisten Praktikum yang punya ``student_id``.

NIM yang terdaftar di basis data pengguna boleh jadi belum punya profil
anggota sama sekali. Untuk kasus itu, NIM tetap bisa dibaca karena formatnya
mengandung kode prodi dan tahun masuk (lihat ``app.modules.users.nim``), jadi
program studi pemohon tetap terisi walau nama dan kontaknya diisi manual.
"""

import uuid
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.people.models import AsprakProfile
from app.modules.practicums.models import StudyProgram
from app.modules.users.models import MemberEmail, MemberPhone, MemberProfile, TenantMember, User
from app.modules.users.nim import NimIdentity, parse_nim

#: Sumber data yang dipakai untuk mengisi form.
SOURCE_MEMBER = "member"
SOURCE_ASPRAK = "asprak"
SOURCE_NIM = "nim"


async def _lookup_member(
    db: AsyncSession, tenant_id: uuid.UUID, identifier: str
) -> dict[str, Any] | None:
    """Cari anggota tenant berdasarkan NIM atau NIP."""
    key = identifier.upper()
    stmt = (
        select(
            MemberProfile.id,
            User.full_name,
            User.email,
            MemberProfile.member_group,
            MemberProfile.nim,
            MemberProfile.nip,
        )
        .join(TenantMember, TenantMember.user_id == User.id)
        .join(
            MemberProfile,
            (MemberProfile.member_id == TenantMember.id)
            & (MemberProfile.tenant_id == tenant_id)
            & (MemberProfile.deleted_at.is_(None)),
        )
        .where(
            MemberProfile.tenant_id == tenant_id,
            TenantMember.tenant_id == tenant_id,
            User.deleted_at.is_(None),
            or_(
                func.upper(MemberProfile.nim) == key,
                func.upper(MemberProfile.nip) == key,
            ),
        )
        .limit(1)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        return None

    profile_id, full_name, account_email, member_group, nim, nip = row
    email = await _primary_email(db, tenant_id, profile_id) or account_email
    phone = await _primary_phone(db, tenant_id, profile_id)

    return {
        "source": SOURCE_MEMBER,
        "full_name": full_name,
        "email": email,
        "phone": phone,
        "study_program": None,
        "cohort_year": None,
        "member_group": member_group,
        "identifier": nim or nip,
    }


async def _primary_email(
    db: AsyncSession, tenant_id: uuid.UUID, profile_id: uuid.UUID
) -> str | None:
    """Alamat email "utama" profil, atau alamat notifikasi pertama."""
    stmt = (
        select(MemberEmail.email_address)
        .where(
            MemberEmail.tenant_id == tenant_id,
            MemberEmail.profile_id == profile_id,
            or_(MemberEmail.is_primary.is_(True), MemberEmail.use_for_notification.is_(True)),
        )
        .order_by(MemberEmail.is_primary.desc(), MemberEmail.label)
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def _primary_phone(
    db: AsyncSession, tenant_id: uuid.UUID, profile_id: uuid.UUID
) -> str | None:
    """Nomor telepon "utama" profil."""
    stmt = (
        select(MemberPhone.phone_number)
        .where(
            MemberPhone.tenant_id == tenant_id,
            MemberPhone.profile_id == profile_id,
            MemberPhone.is_primary.is_(True),
        )
        .limit(1)
    )
    phone = (await db.execute(stmt)).scalar_one_or_none()
    if phone is not None:
        return phone
    stmt = (
        select(MemberPhone.phone_number)
        .where(
            MemberPhone.tenant_id == tenant_id,
            MemberPhone.profile_id == profile_id,
        )
        .order_by(MemberPhone.label)
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def _lookup_asprak(
    db: AsyncSession, tenant_id: uuid.UUID, identifier: str
) -> dict[str, Any] | None:
    """Cari Asprak berdasarkan NIM (``student_id``)."""
    stmt = (
        select(
            AsprakProfile.full_name,
            AsprakProfile.email,
            AsprakProfile.phone,
            AsprakProfile.study_program,
            AsprakProfile.cohort_year,
            AsprakProfile.status,
        )
        .where(
            AsprakProfile.tenant_id == tenant_id,
            AsprakProfile.deleted_at.is_(None),
            AsprakProfile.student_id == identifier,
        )
        .limit(1)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        return None

    full_name, email, phone, study_program, cohort_year, status = row
    return {
        "source": SOURCE_ASPRAK,
        "full_name": full_name,
        "email": email,
        "phone": phone,
        "study_program": study_program,
        "cohort_year": cohort_year,
        "member_group": "internal_student",
        "identifier": identifier,
        "status": status,
    }


async def _resolve_study_program(
    db: AsyncSession, tenant_id: uuid.UUID, nim_identity: NimIdentity | None
) -> dict[str, Any] | None:
    """Program studi (scope student) yang cocok dengan kode prodi pada NIM."""
    if nim_identity is None:
        return None
    stmt = (
        select(StudyProgram.id, StudyProgram.code, StudyProgram.name)
        .where(
            StudyProgram.tenant_id == tenant_id,
            StudyProgram.deleted_at.is_(None),
            StudyProgram.nim_code == nim_identity.study_program_code,
        )
        .order_by(StudyProgram.scope.desc(), StudyProgram.name)
        .limit(1)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        # Program studinya belum dibuat di tenant ini — nama prodi dari kode
        # NIM tetap dikembalikan supaya isian form tidak kosong.
        if nim_identity.study_program_name is None:
            return None
        return {
            "id": None,
            "code": None,
            "name": nim_identity.study_program_name,
            "nim_code": nim_identity.study_program_code,
        }
    return {
        "id": str(row[0]),
        "code": row[1],
        "name": row[2],
        "nim_code": nim_identity.study_program_code,
    }


async def lookup_identity(
    db: AsyncSession, tenant_id: uuid.UUID, identifier: str
) -> dict[str, Any] | None:
    """Cari identitas pemohon berdasarkan NIM/NIP.

    Mengembalikan ``None`` bila identifier tidak terdaftar dan formatnya bukan
    NIM UINSA. Untuk NIM UINSA yang belum terdaftar, datadikembalikan dengan
    ``source="nim"`` — isian nama/kontak kosong (diisi manual), tapi prodi
    dan angkatan sudah diketahui dari NIM-nya.
    """
    key = identifier.strip()
    if not key:
        return None

    nim_identity = parse_nim(key)
    study_program = await _resolve_study_program(db, tenant_id, nim_identity)

    found = await _lookup_member(db, tenant_id, key)
    if found is None:
        found = await _lookup_asprak(db, tenant_id, key)

    if found is not None:
        if study_program is not None:
            found["study_program"] = study_program
        if found.get("cohort_year") is None and nim_identity is not None:
            found["cohort_year"] = nim_identity.cohort_year
        found["nim"] = nim_identity.to_dict() if nim_identity else None
        return found

    if nim_identity is None:
        return None

    return {
        "source": SOURCE_NIM,
        "full_name": None,
        "email": None,
        "phone": None,
        "study_program": study_program,
        "cohort_year": nim_identity.cohort_year,
        "member_group": None,
        "identifier": key,
        "nim": nim_identity.to_dict(),
    }
