"""Seeder anggota laboratorium + data pengenal untuk tenant FST-UINSA.

Mengisi tiga golongan anggota ke seluruh laboratorium yang sudah ada:

- ``external``       — orang luar, pengenal utama KTP.
- ``internal_staff`` — dosen, kepala lab, staff laboratorium (NIP).
- ``internal_student`` — mahasiswa, asisten laboratorium, laboran (NIM).

Setiap anggota mendapat profil pengenal: nomor identitas (bisa lebih dari
satu), nomor telepon (bisa lebih dari satu), dan alamat rumah.

Pemakaian::

    PYTHONPATH=. .venv/bin/python -m app.seeds.member_profile_seed --tenant fst-uinsa

Idempoten: anggota, keanggotaan tenant, role, dan profil yang sudah ada
dilewati sehingga aman dijalankan berulang kali.
"""

import argparse
import asyncio
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import async_session_maker
from app.core.security import hash_password
from app.modules.iam.models import Role, UserRole
from app.modules.org_units.models import OrgUnit
from app.modules.tenants.models import Tenant
from app.modules.users.models import (
    MEMBER_GROUP_EXTERNAL,
    MEMBER_GROUP_INTERNAL_STAFF,
    MEMBER_GROUP_INTERNAL_STUDENT,
    MemberIdentity,
    MemberPhone,
    MemberProfile,
    TenantMember,
    User,
)

DEFAULT_TENANT_SLUG = "fst-uinsa"
DEFAULT_SEED_PASSWORD = "Sinflab123!"

#: Nomor badan untuk pengenal, diturunkan dari indeks agar deterministik.
NIP_BASE = 19680912
NIM_BASE = 205011000
KTP_BASE = 357304


@dataclass(frozen=True)
class MemberPlan:
    """Satu Planned anggota beserta profil pengenalnya."""

    role_code: str
    member_group: str
    full_name: str
    external_id: str | None = None
    nip: str | None = None
    nim: str | None = None
    phone: str | None = None
    second_phone: str | None = None
    email: str | None = None
    identity_number: str | None = None
    identity_type: str = "ktp"


#: Nama-given dan nama-keluarga dikombinasikan agar setiap anggota unik.
FIRST_NAMES: tuple[str, ...] = (
    "Ahmad", "Siti", "Budi", "Dewi", "Rizky", "Nurul", "Agus", "Indah",
    "Fajar", "Ratna", "Yusuf", "Fitri", "Dimas", "Euis", "Hendra", "Lina",
    "Arief", "Maya", "Bayu", "Rina", "Teguh", "Wulan", "Surya", "Nadia",
    "Eko", "Putri", "Rudi", "Citra", "Iwan", "Anisa", "Bagus", "Sekar",
    "Galih", "Tika", "Reza", "Annisa", "Dwi", "Yuni", "Farhan", "Rani",
    "Hafiz", "Sri", "Ilham", "Mega", "Aditya", "Melati", "Satria", "Zahra",
)

LAST_NAMES: tuple[str, ...] = (
    "Ramadhan", "Santoso", "Prasetyo", "Nugroho", "Hidayat", "Setiawan",
    "Permatasari", "Kurniawan", "Handayani", "Kusuma", "Maulana", "Wibowo",
    "Fadhilah", "Firmansyah", "Safitri", "Utami", "Widuri", "Ningsih",
    "Hardiyanti", "Sihombing", "Gunawan", "Halim", "Kurnia", "Lestari",
    "Maharani", "Nugraha", "Pranoto", "Rahmawati", "Suprianto", "Wulandari",
)

#: Gelar akademik untuk dosen, kepala lab, dan staff laboratorium.
ACADEMIC_TITLES: tuple[str, ...] = ("Dr. ", "Drs. ", "Ir. ", "Dr. ")


#: Alamat rumah (kelurahan, kecamatan, kota, provinsi, kode pos) untuk Solo.
DISTRICTS: tuple[tuple[str, str, str, str], ...] = (
    ("Manahan", "Sukoharjo", "Surakarta", "57136"),
    ("Sriwedari", "Sukoharjo", "Surakarta", "57136"),
    ("Jebres", "Jebres", "Surakarta", "57134"),
    ("Kadipiro", "Jebres", "Surakarta", "57134"),
    ("Sumping", "Laweyan", "Surakarta", "57131"),
    ("Puntersari", "Laweyan", "Surakarta", "57131"),
    ("Panjalu", "Banjarsari", "Surakarta", "57133"),
    ("Jurug", "Banjarsari", "Surakarta", "57133"),
    ("Serengan", "Serengan", "Surakarta", "57129"),
    ("Kratonan", "Serengan", "Surakarta", "57129"),
)

STREETS: tuple[str, ...] = (
    "Jl. Adi Sucipto No. 12",
    "Jl. Ir. Sutami No. 45",
    "Jl. Slamet Riyadi No. 88",
    "Jl. Ahmad Yani No. 21",
    "Jl. Kartasura No. 7",
    "Jl. Dr. Radjiman No. 33",
)


# --------------------------------------------------------------- generator


def _strip_accents(text: str) -> str:
    return (
        text.replace("é", "e")
        .replace("è", "e")
        .replace("ë", "e")
        .replace("ü", "u")
        .replace("ö", "o")
        .replace("ä", "a")
        .replace("'", "")
    )


def _email_name(full_name: str) -> str:
    cleaned = _strip_accents(full_name).lower()
    parts = [p for p in cleaned.replace(".", " ").split() if p]
    # Buang gelar akademik (dr, ir, drs) dari lokal email.
    parts = [p for p in parts if p not in {"dr", "drs", "ir", "prof"}]
    if not parts:
        return "user"
    if len(parts) == 1:
        return parts[0]
    return f"{parts[0]}.{parts[-1]}"


def _nip(index: int) -> str:
    """NIP 18 digit: lahir (YYYYMMDD) + 01 + tipe + nomor urut + huruf."""
    year = 1970 + (index % 30)
    month = (index % 12) + 1
    day = (index % 28) + 1
    sequence = f"{index % 1000000:06d}"
    return f"{year}{month:02d}{day:02d}{1994 + (index % 20)}01{sequence}"


def _nim(index: int) -> str:
    """NIM 12 digit UINSA: tahun masuk + fakultas + nomor urut."""
    entry_year = 2020 + (index % 6)
    faculty = f"{(index % 12) + 1:02d}"
    return f"{entry_year}{faculty}{(index % 1000000):06d}"


def _ktp(index: int) -> str:
    """Nomor KTP 16 digit."""
    return f"{KTP_BASE}{(index % 1000):03d}{(index % 10000):04d}{(index % 100):02d}{index % 10}"


def _phone(index: int) -> str:
    return f"0812{(index * 7919) % 100000000:08d}"


def _person(index: int, *, academic: bool) -> str:
    """Nama unik untuk indeks ke-``index`` (kombinasi nama-given + nama-keluarga)."""
    first = FIRST_NAMES[index % len(FIRST_NAMES)]
    # Pasangan diacak agar nama keluarga juga berubah antar anggota, bukan
    # hanya antar laboratorium. Takrif injective untuk index < 1440.
    last = LAST_NAMES[(index * 11 + index // len(FIRST_NAMES)) % len(LAST_NAMES)]
    name = f"{first} {last}"
    if academic:
        return f"{ACADEMIC_TITLES[index % len(ACADEMIC_TITLES)]}{name}"
    return name


def _plans_for_lab(lab_index: int) -> list[MemberPlan]:
    """Susunan anggota untuk satu laboratorium."""
    plans: list[MemberPlan] = []
    base = lab_index * 6

    kalab = _person(base, academic=True)
    plans.append(
        MemberPlan(
            role_code="KALAB",
            member_group=MEMBER_GROUP_INTERNAL_STAFF,
            full_name=kalab,
            nip=_nip(base + 1),
            phone=_phone(base + 1),
            second_phone=_phone(base + 500),
            email=f"{_email_name(kalab)}@uinsa.ac.id",
            external_id=_ktp(base + 1),
            identity_number=_ktp(base + 1),
        )
    )

    dosen = _person(base + 1, academic=True)
    plans.append(
        MemberPlan(
            role_code="DOSEN",
            member_group=MEMBER_GROUP_INTERNAL_STAFF,
            full_name=dosen,
            nip=_nip(base + 2),
            phone=_phone(base + 2),
            email=f"{_email_name(dosen)}@uinsa.ac.id",
            external_id=_ktp(base + 2),
            identity_number=_ktp(base + 2),
        )
    )

    laboran = _person(base + 2, academic=False)
    plans.append(
        MemberPlan(
            role_code="STAFF_LAB",
            member_group=MEMBER_GROUP_INTERNAL_STAFF,
            full_name=laboran,
            nip=_nip(base + 3),
            phone=_phone(base + 3),
            email=f"{_email_name(laboran)}@uinsa.ac.id",
            external_id=_ktp(base + 3),
            identity_number=_ktp(base + 3),
        )
    )

    aslab = _person(base + 3, academic=False)
    plans.append(
        MemberPlan(
            role_code="ASLAB",
            member_group=MEMBER_GROUP_INTERNAL_STUDENT,
            full_name=aslab,
            nim=_nim(base + 4),
            phone=_phone(base + 4),
            email=f"{_email_name(aslab)}@student.uinsa.ac.id",
            external_id=_ktp(base + 4),
            identity_number=_ktp(base + 4),
        )
    )

    mhs = _person(base + 4, academic=False)
    plans.append(
        MemberPlan(
            role_code="MAHASISWA",
            member_group=MEMBER_GROUP_INTERNAL_STUDENT,
            full_name=mhs,
            nim=_nim(base + 5),
            phone=_phone(base + 5),
            email=f"{_email_name(mhs)}@student.uinsa.ac.id",
            external_id=_ktp(base + 5),
            identity_number=_ktp(base + 5),
        )
    )

    if lab_index % 5 == 0:
        tamu = _person(base + 5, academic=False)
        plans.append(
            MemberPlan(
                role_code="EXTERNAL_GUEST",
                member_group=MEMBER_GROUP_EXTERNAL,
                full_name=tamu,
                phone=_phone(base + 6),
                email=f"{_email_name(tamu)}@gmail.com",
                external_id=_ktp(base + 6),
            identity_number=_ktp(base + 6),
            )
        )

    return plans


# ------------------------------------------------------------------ helpers


async def _get_or_create_user(
    session: AsyncSession,
    *,
    email: str,
    full_name: str,
    password_hash: str,
    username: str | None = None,
) -> tuple[User, bool]:
    existing = (
        await session.execute(
            select(User).where(
                func.lower(User.email) == email.lower(),
                User.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return existing, False

    now = datetime.now(UTC)
    user = User(
        email=email.lower(),
        username=username,
        full_name=full_name,
        password_hash=password_hash,
        password_updated_at=now,
        email_verified_at=now,
        status="active",
    )
    session.add(user)
    await session.flush()
    return user, True


async def _ensure_membership(
    session: AsyncSession, tenant_id: uuid.UUID, user_id: uuid.UUID, member_type: str
) -> TenantMember:
    member = (
        await session.execute(
            select(TenantMember).where(
                TenantMember.tenant_id == tenant_id,
                TenantMember.user_id == user_id,
            )
        )
    ).scalar_one_or_none()
    if member is None:
        member = TenantMember(
            tenant_id=tenant_id,
            user_id=user_id,
            member_type=member_type,
            status="active",
        )
        session.add(member)
        await session.flush()
    elif member.deleted_at is not None:
        member.deleted_at = None
        member.status = "active"
    return member


async def _ensure_user_role(
    session: AsyncSession,
    *,
    tenant_id: uuid.UUID,
    user_id: uuid.UUID,
    role_id: uuid.UUID,
    org_unit_id: uuid.UUID,
    granted_by: uuid.UUID,
) -> bool:
    existing = (
        await session.execute(
            select(UserRole).where(
                UserRole.tenant_id == tenant_id,
                UserRole.user_id == user_id,
                UserRole.role_id == role_id,
                UserRole.org_unit_id == org_unit_id,
                UserRole.revoked_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return False
    session.add(
        UserRole(
            tenant_id=tenant_id,
            user_id=user_id,
            role_id=role_id,
            org_unit_id=org_unit_id,
            include_descendants=False,
            source="seed",
            granted_by=granted_by,
        )
    )
    return True


async def _ensure_profile(
    session: AsyncSession,
    *,
    tenant_id: uuid.UUID,
    member: TenantMember,
    plan: MemberPlan,
    address: tuple[str, str, str, str],
    street: str,
) -> bool:
    profile = (
        await session.execute(
            select(MemberProfile).where(
                MemberProfile.tenant_id == tenant_id,
                MemberProfile.member_id == member.id,
                MemberProfile.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    created = profile is None
    if profile is None:
        profile = MemberProfile(tenant_id=tenant_id, member_id=member.id)
        session.add(profile)

    village, district, city, postal = address
    profile.member_group = plan.member_group
    profile.external_id = plan.external_id
    profile.nip = plan.nip
    profile.nim = plan.nim
    profile.address_line = street
    profile.village = village
    profile.district = district
    profile.city = city
    profile.province = "Jawa Tengah"
    profile.postal_code = postal
    await session.flush()

    has_identity = (
        await session.execute(
            select(MemberIdentity).where(MemberIdentity.profile_id == profile.id).limit(1)
        )
    ).scalar_one_or_none()
    if has_identity is None and plan.identity_number:
        session.add(
            MemberIdentity(
                tenant_id=tenant_id,
                profile_id=profile.id,
                identity_type=plan.identity_type,
                identity_number=plan.identity_number,
                is_primary=True,
            )
        )

    has_phone = (
        await session.execute(
            select(MemberPhone).where(MemberPhone.profile_id == profile.id).limit(1)
        )
    ).scalar_one_or_none()
    if has_phone is None and plan.phone:
        session.add(
            MemberPhone(
                tenant_id=tenant_id,
                profile_id=profile.id,
                phone_number=plan.phone,
                label="utama",
                is_primary=True,
            )
        )
        if plan.second_phone:
            session.add(
                MemberPhone(
                    tenant_id=tenant_id,
                    profile_id=profile.id,
                    phone_number=plan.second_phone,
                    label="hp",
                    is_primary=False,
                )
            )

    return created


async def _ensure_profile_for_existing_member(
    session: AsyncSession,
    *,
    tenant_id: uuid.UUID,
    member: TenantMember,
    member_group: str,
    identity_number: str,
    phone_number: str,
    index: int,
) -> None:
    """Lengkapi anggota lama yang belum punya profil pengenal."""
    address = DISTRICTS[index % len(DISTRICTS)]
    street = STREETS[index % len(STREETS)]

    profile = (
        await session.execute(
            select(MemberProfile).where(
                MemberProfile.tenant_id == tenant_id,
                MemberProfile.member_id == member.id,
                MemberProfile.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if profile is None:
        profile = MemberProfile(
            tenant_id=tenant_id,
            member_id=member.id,
            member_group=member_group,
            external_id=identity_number if member_group == MEMBER_GROUP_EXTERNAL else None,
            nip=_nip(index + 500) if member_group == MEMBER_GROUP_INTERNAL_STAFF else None,
            nim=_nim(index + 500) if member_group == MEMBER_GROUP_INTERNAL_STUDENT else None,
            address_line=street,
            village=address[0],
            district=address[1],
            city=address[2],
            province="Jawa Tengah",
            postal_code=address[3],
        )
        session.add(profile)
        await session.flush()

    has_identity = (
        await session.execute(
            select(MemberIdentity).where(MemberIdentity.profile_id == profile.id).limit(1)
        )
    ).scalar_one_or_none()
    if has_identity is None:
        session.add(
            MemberIdentity(
                tenant_id=tenant_id,
                profile_id=profile.id,
                identity_type="ktp",
                identity_number=identity_number,
                is_primary=True,
            )
        )

    has_phone = (
        await session.execute(
            select(MemberPhone).where(MemberPhone.profile_id == profile.id).limit(1)
        )
    ).scalar_one_or_none()
    if has_phone is None:
        session.add(
            MemberPhone(
                tenant_id=tenant_id,
                profile_id=profile.id,
                phone_number=phone_number or _phone(index + 500),
                label="utama",
                is_primary=True,
            )
        )


# -------------------------------------------------------------------- seeder


async def seed_member_profiles(
    session: AsyncSession,
    *,
    tenant_slug: str = DEFAULT_TENANT_SLUG,
    verbose: bool = True,
) -> dict[str, int]:
    """Isi anggota + data pengenal untuk seluruh laboratorium milik tenant."""
    tenant = (
        await session.execute(
            select(Tenant).where(
                Tenant.slug == tenant_slug, Tenant.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    if tenant is None:
        raise RuntimeError(f"Tenant '{tenant_slug}' tidak ditemukan.")
    tenant_id = tenant.id

    roles = {
        row.code: row
        for row in (
            await session.execute(
                select(Role).where(
                    Role.tenant_id == tenant_id,
                    Role.deleted_at.is_(None),
                )
            )
        )
        .scalars()
        .all()
    }
    lab_units = (
        (
            await session.execute(
                select(OrgUnit).where(
                    OrgUnit.tenant_id == tenant_id,
                    OrgUnit.deleted_at.is_(None),
                    OrgUnit.type == "laboratory",
                )
            )
        )
        .scalars()
        .all()
    )
    admin = (
        await session.execute(
            select(TenantMember, User)
            .join(User, User.id == TenantMember.user_id)
            .where(
                TenantMember.tenant_id == tenant_id,
                TenantMember.deleted_at.is_(None),
                User.deleted_at.is_(None),
            )
            .limit(1)
        )
    ).first()
    granted_by = admin[1].id if admin else None

    # Satu hash untuk seluruh akun hasil seeding — bcrypt mahal, tidak perlu
    # dihitung ulang untuk setiap anggota.
    password_hash = hash_password(DEFAULT_SEED_PASSWORD)

    stats = {
        "laboratories": len(lab_units),
        "users_created": 0,
        "profiles_created": 0,
        "roles_assigned": 0,
    }

    for lab_index, lab in enumerate(sorted(lab_units, key=lambda o: o.code)):
        for plan in _plans_for_lab(lab_index):
            role = roles.get(plan.role_code)
            if role is None:
                continue

            email = plan.email or f"{_email_name(plan.full_name)}@uinsa.ac.id"
            username = f"seed_{lab.code}_{plan.role_code}".lower()

            user, user_created = await _get_or_create_user(
                session,
                email=email,
                full_name=plan.full_name,
                password_hash=password_hash,
                username=username,
            )
            if user_created:
                stats["users_created"] += 1

            member_type = (
                "internal"
                if plan.member_group != MEMBER_GROUP_EXTERNAL
                else "external"
            )
            member = await _ensure_membership(
                session, tenant_id, user.id, member_type
            )

            address = DISTRICTS[lab_index % len(DISTRICTS)]
            street = STREETS[(lab_index + len(plan.full_name)) % len(STREETS)]
            profile_created = await _ensure_profile(
                session,
                tenant_id=tenant_id,
                member=member,
                plan=plan,
                address=address,
                street=street,
            )
            if profile_created:
                stats["profiles_created"] += 1

            role_assigned = await _ensure_user_role(
                session,
                tenant_id=tenant_id,
                user_id=user.id,
                role_id=role.id,
                org_unit_id=lab.id,
                granted_by=granted_by,
            )
            if role_assigned:
                stats["roles_assigned"] += 1

        if verbose and (lab_index + 1) % 10 == 0:
            print(f"  - {lab_index + 1}/{len(lab_units)} laboratorium terisi")

    # Lengkapi anggota lama yang belum punya profil pengenal.
    existing_members = (
        (
            await session.execute(
                select(TenantMember, User)
                .join(User, User.id == TenantMember.user_id)
                .where(
                    TenantMember.tenant_id == tenant_id,
                    TenantMember.deleted_at.is_(None),
                )
            )
        )
        .all()
    )
    for index, (member, user) in enumerate(existing_members):
        profile_exists = (
            await session.execute(
                select(func.count())
                .select_from(MemberProfile)
                .where(
                    MemberProfile.tenant_id == tenant_id,
                    MemberProfile.member_id == member.id,
                    MemberProfile.deleted_at.is_(None),
                )
            )
        ).scalar_one()
        if profile_exists:
            continue

        role_codes = (
            await session.execute(
                select(Role.code)
                .join(UserRole, UserRole.role_id == Role.id)
                .where(
                    UserRole.tenant_id == tenant_id,
                    UserRole.user_id == user.id,
                    UserRole.revoked_at.is_(None),
                )
            )
        ).scalars().all()

        if "MAHASISWA" in role_codes or "ASLAB" in role_codes:
            group = MEMBER_GROUP_INTERNAL_STUDENT
        elif member.member_type == "internal":
            group = MEMBER_GROUP_INTERNAL_STAFF
        else:
            group = MEMBER_GROUP_EXTERNAL

        await _ensure_profile_for_existing_member(
            session,
            tenant_id=tenant_id,
            member=member,
            member_group=group,
            identity_number=_ktp(9000 + index),
            phone_number=_phone(index + 500),
            index=index,
        )
        stats["profiles_created"] += 1

    await session.commit()
    return stats


async def _run(tenant_slug: str) -> None:
    async with async_session_maker() as session:
        stats = await seed_member_profiles(session, tenant_slug=tenant_slug)
    print(f"Seeding anggota tenant '{tenant_slug}' selesai:")
    for key, value in stats.items():
        print(f"  {key}: {value}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Seed anggota laboratorium + data pengenal (NIP/NIM/KTP) untuk tenant."
    )
    parser.add_argument(
        "--tenant",
        default=DEFAULT_TENANT_SLUG,
        help="Slug tenant yang akan diisi anggota dan data pengenalnya.",
    )
    args = parser.parse_args()
    asyncio.run(_run(args.tenant))


if __name__ == "__main__":
    main()
