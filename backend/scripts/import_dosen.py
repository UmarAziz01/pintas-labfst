"""Impor data dosen FST menjadi pengguna pada tenant laboratorium.

Membaca ``data-dosen.json`` (hasil ekspor dari Simbangti/GTK) lalu membuat
untuk setiap dosen:

- ``users``            — akun login (email, nama lengkap, username).
- ``tenant_members``   — keanggotaan pada tenant FST-UINSA.
- ``member_profiles``  — NIP dan golongan anggota ``internal_staff``.
- ``member_emails``    — alamat email tambahan (utama + pribadi).
- ``user_roles``       — role ``DOSEN`` dengan cakupan root tenant.

Pemakaian::

    PYTHONPATH=. .venv/bin/python scripts/import_dosen.py --tenant fst-uinsa \
        --file ../data-dosen.json --dry-run

Idempoten: akun, keanggotaan, profil, dan role yang sudah ada dilewati
sehingga aman dijalankan berulang kali.
"""

import argparse
import asyncio
import json
import re
import unicodedata
import uuid
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import async_session_maker
from app.core.security import hash_password
from app.modules.iam.models import Role, UserRole
from app.modules.org_units.models import OrgUnit  # noqa: F401 - mendaftarkan tabel org_units
from app.modules.tenants.models import Tenant
from app.modules.users.models import (
    MEMBER_GROUP_INTERNAL_STAFF,
    EMAIL_LABEL_INSTITUTION,
    EMAIL_LABEL_PERSONAL,
    EMAIL_LABEL_PRIMARY,
    MemberEmail,
    MemberProfile,
    TenantMember,
    User,
)

DEFAULT_TENANT_SLUG = "fst-uinsa"
DEFAULT_SOURCE_FILE = Path(__file__).resolve().parents[2] / "data-dosen.json"
DEFAULT_PASSWORD = "Sinflab123!"

#: Role yang diberikan ke dosen.
DOSEN_ROLE_CODE = "DOSEN"

#: Label kolom pada berkas sumber.
COL_PRODI = "Program Studi"
COL_NAME = "Nama Dosen Lengkap dan Gelar"
COL_NIP = "NIP"
COL_EMAIL_INSTITUTION = "Email Institusi"
COL_EMAIL_PERSONAL = "Email Pribadi"


def _clean(value: object) -> str:
    """Bersihkan nilai dari sumber: ``None``/``nan``/spasi excess."""
    text = "" if value is None else str(value).strip()
    if text.lower() in {"none", "nan", "null", "-"}:
        return ""
    return text


def _slug(text: str) -> str:
    """Buat slug ASCII untuk username/email cadangan."""
    normalized = unicodedata.normalize("NFKD", text)
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii")
    ascii_text = re.sub(r"[^A-Za-z0-9]+", ".", ascii_text).strip(".").lower()
    return ascii_text or "dosen"


def _fallback_email(name: str, nip: str) -> str:
    """Buat email cadangan untuk dosen tanpa alamat email sama sekali.

    Format ``dosen-<nama>-<kode>@uinsa.ac.id`` dipakai supaya jelas bahwa
    alamat ini bukan email resmi — admin perlu menggantinya lewat
    ``UsersAccountsPage`` bila dosen kemudian memberi tahu alamatnya.

    Kode diturunkan dari NIP, atau ``0000`` bila NIP belum ada. Hasilnya
    deterministik: menjalankan impor dua kali tidak menghasilkan alamat
    berbeda untuk orang yang sama.
    """
    base = _slug(re.sub(r"\b(Dr\.|Drs\.|S\.|M\.|M\.T|M\.Si|MP|M\.K|M\.Si\.|A\.M\.T)\b", "", name))
    code = nip[-4:] if nip else "0000"
    return f"dosen-{base}-{code}@uinsa.ac.id"


async def _resolve_tenant(session: AsyncSession, slug: str) -> Tenant:
    tenant = (
        await session.execute(select(Tenant).where(Tenant.slug == slug, Tenant.deleted_at.is_(None)))
    ).scalar_one_or_none()
    if tenant is None:
        raise SystemExit(f"Tenant '{slug}' tidak ditemukan.")
    return tenant


async def _dosen_role(session: AsyncSession, tenant_id: uuid.UUID) -> Role:
    role = (
        await session.execute(
            select(Role).where(
                Role.tenant_id == tenant_id,
                Role.code == DOSEN_ROLE_CODE,
                Role.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if role is None:
        raise SystemExit(f"Role '{DOSEN_ROLE_CODE}' belum ada di tenant ini.")
    return role


def _group_rows(rows: list[dict[str, object]]) -> list[dict[str, object]]:
    """Gabungkan baris yang menunjuk orang yang sama.

    Dosen yang mengampu dua program studi muncul dua kali dengan NIP sama;
    satu orang harus tetap punya satu akun.
    """
    groups: dict[tuple[str, str], dict[str, object]] = {}
    for row in rows:
        name = _clean(row.get(COL_NAME))
        nip = _clean(row.get(COL_NIP))
        email_inst = _clean(row.get(COL_EMAIL_INSTITUTION)).lower()
        email_pers = _clean(row.get(COL_EMAIL_PERSONAL)).lower()
        if nip:
            key = ("nip", nip)
        elif email_inst:
            key = ("email", email_inst)
        elif email_pers:
            key = ("email", email_pers)
        else:
            key = ("name", name.lower())
        group = groups.get(key)
        if group is None:
            group = {
                "name": name,
                "nip": nip,
                "email_institution": email_inst,
                "email_personal": email_pers,
                "programs": [],
            }
            groups[key] = group
        else:
            if not group["email_institution"] and email_inst:
                group["email_institution"] = email_inst
            if not group["email_personal"] and email_pers:
                group["email_personal"] = email_pers
        program = _clean(row.get(COL_PRODI))
        if program and program not in group["programs"]:
            group["programs"].append(program)
    return list(groups.values())


async def _find_user_by_nip(
    session: AsyncSession, tenant_id: uuid.UUID, nip: str
) -> User | None:
    """Cari akun yang sudah punya profil dengan NIP tersebut.

    NIP adalah identitas yang paling stabil: email bisa berubah atau belum
    ada sama sekali, sedangkan NIP selalu sama untuk orang yang sama.
    """
    if not nip:
        return None
    result = await session.execute(
        select(User)
        .join(TenantMember, TenantMember.user_id == User.id)
        .join(MemberProfile, MemberProfile.member_id == TenantMember.id)
        .where(
            MemberProfile.tenant_id == tenant_id,
            MemberProfile.nip == nip,
            MemberProfile.deleted_at.is_(None),
            TenantMember.deleted_at.is_(None),
            User.deleted_at.is_(None),
        )
    )
    return result.scalars().first()


async def _find_user_by_name(
    session: AsyncSession, tenant_id: uuid.UUID, full_name: str
) -> User | None:
    """Cari akun lewat nama lengkap — dipakai untuk dosen tanpa NIP."""
    result = await session.execute(
        select(User)
        .join(TenantMember, TenantMember.user_id == User.id)
        .join(MemberProfile, MemberProfile.member_id == TenantMember.id)
        .where(
            MemberProfile.tenant_id == tenant_id,
            MemberProfile.nip.is_(None),
            func.lower(User.full_name) == full_name.strip().lower(),
            MemberProfile.deleted_at.is_(None),
            TenantMember.deleted_at.is_(None),
            User.deleted_at.is_(None),
        )
    )
    return result.scalars().first()


async def _ensure_user(
    session: AsyncSession,
    *,
    tenant_id: uuid.UUID,
    email: str,
    username_base: str,
    taken_usernames: set[str],
    full_name: str,
    password_hash: str,
    nip: str,
) -> tuple[User, bool]:
    """Buat akun bila belum ada; kembalikan (user, dibuat?).

    Akun yang sudah ada dicocokkan lewat NIP lebih dulu, baru lewat email,
    supaya impor dua kali tidak menghasilkan akun ganda untuk orang yang
    sama.
    """
    existing = await _find_user_by_nip(session, tenant_id, nip)
    if existing is None:
        existing = await _find_user_by_name(session, tenant_id, full_name)
    if existing is None:
        existing = (
            await session.execute(
                select(User).where(
                    func.lower(User.email) == email.lower(), User.deleted_at.is_(None)
                )
            )
        ).scalar_one_or_none()
    if existing is not None:
        return existing, False

    username = await _ensure_username(session, username_base, taken_usernames)
    user = User(
        email=email.lower(),
        username=username,
        full_name=full_name,
        password_hash=password_hash,
        password_updated_at=datetime.now(UTC),
        must_change_password=True,
        status="active",
    )
    session.add(user)
    await session.flush()
    return user, True


async def _ensure_username(
    session: AsyncSession, preferred: str, taken: set[str]
) -> str:
    """Pastikan username unik (kolomnya unik secara global)."""
    candidate = preferred
    counter = 2
    while candidate in taken:
        candidate = f"{preferred}{counter}"
        counter += 1
    taken.add(candidate)
    return candidate


async def _ensure_membership(
    session: AsyncSession, tenant_id: uuid.UUID, user_id: uuid.UUID
) -> tuple[TenantMember, bool]:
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
            member_type="internal",
            status="active",
        )
        session.add(member)
        await session.flush()
        return member, True
    if member.deleted_at is not None:
        member.deleted_at = None
        member.status = "active"
    return member, False


async def _ensure_profile(
    session: AsyncSession,
    *,
    tenant_id: uuid.UUID,
    member: TenantMember,
    nip: str,
    notes: str,
) -> MemberProfile:
    profile = (
        await session.execute(
            select(MemberProfile).where(
                MemberProfile.tenant_id == tenant_id,
                MemberProfile.member_id == member.id,
            )
        )
    ).scalar_one_or_none()
    if profile is None:
        profile = MemberProfile(tenant_id=tenant_id, member_id=member.id)
        session.add(profile)
    elif profile.deleted_at is not None:
        profile.deleted_at = None

    profile.member_group = MEMBER_GROUP_INTERNAL_STAFF
    if nip:
        profile.nip = nip
    profile.notes = notes
    profile.notify_account_email = True
    await session.flush()
    return profile


async def _ensure_emails(
    session: AsyncSession,
    *,
    tenant_id: uuid.UUID,
    profile: MemberProfile,
    account_email: str,
    email_institution: str,
    email_personal: str,
) -> None:
    """Simpan alamat email tambahan dan aktifkan notifikasi kenya.

    Aturan: email pribadi selalu disimpan sebagai alamat tambahan (label
    ``pribadi``) dan dipakai untuk notifikasi,-patahan bila email tersebut
    justru menjadi email akun. Alamat email institusi disimpan bila berbeda
    dari email akun. Hanya satu alamat yang boleh ditandai ``is_primary``,
    jadi email institusi (bila ada) yang menjadi alamat utama.
    """
    wanted: list[tuple[str, str]] = []
    if email_institution and email_institution.lower() != account_email.lower():
        wanted.append((email_institution, EMAIL_LABEL_INSTITUTION))
    if email_personal:
        wanted.append((email_personal, EMAIL_LABEL_PERSONAL))
    if not wanted:
        return

    primary_address = wanted[0][0].lower()
    # Hanya satu alamat boleh ditandai utama per profil — kalau sudah ada,
    # alamat yang sudah ada dipertahankan.
    existing_primary = (
        await session.execute(
            select(MemberEmail).where(
                MemberEmail.tenant_id == tenant_id,
                MemberEmail.profile_id == profile.id,
                MemberEmail.is_primary.is_(True),
            )
        )
    ).scalar_one_or_none()
    primary_taken = existing_primary is not None
    for address, label in wanted:
        existing = (
            await session.execute(
                select(MemberEmail).where(
                    MemberEmail.tenant_id == tenant_id,
                    MemberEmail.profile_id == profile.id,
                    func.lower(MemberEmail.email_address) == address.lower(),
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            existing.use_for_notification = True
            continue
        is_primary = not primary_taken and address.lower() == primary_address
        primary_taken = primary_taken or is_primary
        session.add(
            MemberEmail(
                tenant_id=tenant_id,
                profile_id=profile.id,
                email_address=address,
                label=label,
                is_primary=is_primary,
                use_for_notification=True,
            )
        )
    await session.flush()


async def _dedupe_accounts(session: AsyncSession, tenant_id: uuid.UUID) -> int:
    """Hapus akun ganda yang terlanjur tercipta untuk orang yang sama.

    Dua akun dianggap milik orang yang sama bila NIP-nya sama. Untuk dosen
    tanpa NIP, pencocokan memakai nama lengkap dan daftar program studi yang
    sama. Akun paling lama disimpan, sisanya dihapus — cascade database
    ikut cleans up keanggotaan, profil, alamat email, dan role-nya.
    """
    rows = (
        await session.execute(
            select(
                User.id,
                User.created_at,
                MemberProfile.nip,
                User.full_name,
                MemberProfile.notes,
            )
            .join(TenantMember, TenantMember.user_id == User.id)
            .join(MemberProfile, MemberProfile.member_id == TenantMember.id)
            .where(
                MemberProfile.tenant_id == tenant_id,
                MemberProfile.notes.like("Program Studi%"),
                MemberProfile.deleted_at.is_(None),
                TenantMember.deleted_at.is_(None),
                User.deleted_at.is_(None),
            )
        )
    ).all()

    groups: dict[tuple[str, str], list[tuple[uuid.UUID, object]]] = {}
    for user_id, created_at, nip, full_name, notes in rows:
        if nip:
            key = ("nip", str(nip))
        else:
            key = ("nama", f"{str(full_name or '').lower()}|{notes or ''}")
        groups.setdefault(key, []).append((user_id, created_at))

    removed = 0
    for entries in groups.values():
        if len(entries) < 2:
            continue
        entries.sort(key=lambda item: item[1])
        for user_id, _ in entries[1:]:
            await session.execute(delete(User).where(User.id == user_id))
            removed += 1
    if removed:
        await session.flush()
    return removed


async def _ensure_role(
    session: AsyncSession,
    *,
    tenant_id: uuid.UUID,
    user_id: uuid.UUID,
    role_id: uuid.UUID,
) -> bool:
    """Beri role DOSEN dengan cakupan root tenant (``org_unit_id`` NULL)."""
    existing = (
        await session.execute(
            select(UserRole).where(
                UserRole.tenant_id == tenant_id,
                UserRole.user_id == user_id,
                UserRole.role_id == role_id,
                UserRole.org_unit_id.is_(None),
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
            org_unit_id=None,
            include_descendants=True,
            source="import",
        )
    )
    return True


async def run(tenant_slug: str, source: Path, dry_run: bool) -> None:
    raw = json.loads(source.read_text(encoding="utf-8"))
    groups = _group_rows(raw)
    print(f"Sumber: {source} — {len(raw)} baris, {len(groups)} dosen unik.")

    async with async_session_maker() as session:
        tenant = await _resolve_tenant(session, tenant_slug)
        role = await _dosen_role(session, tenant.id)
        print(f"Tenant: {tenant.code} ({tenant.id}) · role: {role.code}")

        removed = await _dedupe_accounts(session, tenant.id)
        if removed:
            print(f"Akun ganda yang ditemukan: {removed} (dihapus).")

        taken_usernames = set(
            (await session.execute(select(User.username).where(User.username.is_not(None))))
            .scalars()
            .all()
        )
        taken_emails = set(
            (await session.execute(select(User.email))).scalars().all()
        )

        created_users = 0
        created_members = 0
        created_profiles = 0
        created_roles = 0
        password_hash = hash_password(DEFAULT_PASSWORD)

        for group in groups:
            name = str(group["name"])
            nip = str(group["nip"])
            email_inst = str(group["email_institution"])
            email_pers = str(group["email_personal"])
            programs = list(group["programs"])  # type: ignore[arg-type]
            note = f"Program Studi: {', '.join(programs)}" if programs else None

            key = nip or name.strip().lower()
            email = email_inst or email_pers or _fallback_email(name, nip)
            taken_emails.add(email.lower())

            username_base = f"dosen_{nip}" if nip else f"dosen_{_slug(name)[:40]}"

            user, made_user = await _ensure_user(
                session,
                tenant_id=tenant.id,
                email=email,
                username_base=username_base,
                taken_usernames=taken_usernames,
                full_name=name,
                password_hash=password_hash,
                nip=nip,
            )
            created_users += int(made_user)

            member, made_member = await _ensure_membership(session, tenant.id, user.id)
            created_members += int(made_member)

            profile = await _ensure_profile(
                session,
                tenant_id=tenant.id,
                member=member,
                nip=nip,
                notes=note or "",
            )
            created_profiles += 1

            await _ensure_emails(
                session,
                tenant_id=tenant.id,
                profile=profile,
                account_email=user.email,
                email_institution=email_inst,
                email_personal=email_pers,
            )

            created_roles += int(
                await _ensure_role(
                    session, tenant_id=tenant.id, user_id=user.id, role_id=role.id
                )
            )

        if dry_run:
            await session.rollback()
            print("Mode dry-run — perubahan dibatalkan.")
        else:
            await session.commit()

        print(
            f"Akun baru: {created_users} · profil: {created_profiles} · "
            f"role DOSEN baru: {created_roles}"
        )
        if not dry_run:
            print(f"Password awal semua akun: {DEFAULT_PASSWORD} (wajib diganti saat login).")


def main() -> None:
    parser = argparse.ArgumentParser(description="Impor data dosen menjadi pengguna.")
    parser.add_argument("--tenant", default=DEFAULT_TENANT_SLUG, help="Slug tenant tujuan.")
    parser.add_argument("--file", type=Path, default=DEFAULT_SOURCE_FILE, help="Berkas JSON sumber.")
    parser.add_argument("--dry-run", action="store_true", help="Tidak menyimpan perubahan.")
    args = parser.parse_args()

    source = args.file if args.file.exists() else DEFAULT_SOURCE_FILE
    asyncio.run(run(args.tenant, source, args.dry_run))


if __name__ == "__main__":
    main()
