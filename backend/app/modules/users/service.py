"""Service for member identity data.

Menyediakan operasi baca/tulis data pengenal anggota: golongan anggota
(orang luar / dosen-kalab-staff / mahasiswa-asisten-lab), nomor identitas
(NIP, NIM, KTP, dan dokumen lain), nomor telepon, alamat rumah, dan email.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.exceptions import BadRequestError, NotFoundError
from app.modules.users.models import (
    IDENTITY_TYPES,
    MEMBER_GROUP_EXTERNAL,
    MEMBER_GROUP_INTERNAL_STAFF,
    MEMBER_GROUPS,
    PHONE_LABEL_PRIMARY,
    PHONE_LABELS,
    MemberIdentity,
    MemberPhone,
    MemberProfile,
    TenantMember,
    User,
)
from app.modules.users.schemas import MemberProfileUpsertRequest


class MemberService:
    """CRUD data pengenal anggota dalam satu tenant."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # --------------------------------------------------------------- read

    async def list_members(
        self, tenant_id: uuid.UUID, *, member_group: str | None = None
    ) -> list[dict[str, Any]]:
        """Daftar anggota tenant beserta data pengenalnya (jika ada)."""
        rows = (
            await self.db.execute(
                select(TenantMember, User)
                .join(User, User.id == TenantMember.user_id)
                .where(
                    TenantMember.tenant_id == tenant_id,
                    TenantMember.deleted_at.is_(None),
                    User.deleted_at.is_(None),
                )
                .order_by(User.full_name)
            )
        ).all()

        member_ids = [m.id for m, _ in rows]
        profiles = await self._profiles_by_member(member_ids)
        identities = await self._identities_by_profile(profiles.keys())
        phones = await self._phones_by_profile(profiles.keys())

        result: list[dict[str, Any]] = []
        for member, user in rows:
            profile = profiles.get(member.id)
            if member_group and (profile is None or profile.member_group != member_group):
                continue
            result.append(
                self._serialize(
                    member,
                    user,
                    profile,
                    identities.get(profile.id, []) if profile else [],
                    phones.get(profile.id, []) if profile else [],
                )
            )
        return result

    async def get_member(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID
    ) -> dict[str, Any]:
        """Detail satu anggota beserta data pengenalnya."""
        row = (
            await self.db.execute(
                select(TenantMember, User)
                .join(User, User.id == TenantMember.user_id)
                .where(
                    TenantMember.tenant_id == tenant_id,
                    TenantMember.user_id == user_id,
                    TenantMember.deleted_at.is_(None),
                )
            )
        ).first()
        if row is None:
            raise NotFoundError("Anggota tidak ditemukan pada tenant ini.")

        member, user = row
        profiles = await self._profiles_by_member([member.id])
        profile = profiles.get(member.id)
        identities = await self._identities_by_profile([profile.id] if profile else [])
        phones = await self._phones_by_profile([profile.id] if profile else [])
        return self._serialize(
            member,
            user,
            profile,
            identities.get(profile.id, []) if profile else [],
            phones.get(profile.id, []) if profile else [],
        )

    # -------------------------------------------------------------- write

    async def upsert_profile(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        payload: MemberProfileUpsertRequest,
        *,
        own_record: bool = False,
    ) -> dict[str, Any]:
        """Buat atau perbarui data pengenal seorang anggota.

        ``own_record=True`` dipakai saat anggota mengelola datanya sendiri:
        golongan anggota dan catatan internal milik admin tidak boleh diubah
        atau ditimpa dari sana.
        """
        if payload.member_group not in MEMBER_GROUPS:
            raise BadRequestError(
                f"Golongan anggota tidak dikenal: {payload.member_group}."
            )

        member = (
            await self.db.execute(
                select(TenantMember).where(
                    TenantMember.tenant_id == tenant_id,
                    TenantMember.user_id == user_id,
                    TenantMember.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if member is None:
            raise NotFoundError("Anggota tidak ditemukan pada tenant ini.")

        for identity in payload.identities:
            if identity.identity_type not in IDENTITY_TYPES:
                raise BadRequestError(
                    f"Jenis identitas tidak dikenal: {identity.identity_type}."
                )
        for phone in payload.phones:
            if phone.label not in PHONE_LABELS:
                raise BadRequestError(f"Label telepon tidak dikenal: {phone.label}.")

        # Satu profil per anggota — baris yang pernah di-soft-delete dihidupkan
        # kembali agar constraint unik (tenant_id, member_id) tetap berlaku.
        profile = (
            await self.db.execute(
                select(MemberProfile).where(
                    MemberProfile.tenant_id == tenant_id,
                    MemberProfile.member_id == member.id,
                )
            )
        ).scalar_one_or_none()

        if profile is None:
            profile = MemberProfile(tenant_id=tenant_id, member_id=member.id)
            self.db.add(profile)
        elif profile.deleted_at is not None:
            profile.deleted_at = None

        if own_record:
            # Golongan anggota & catatan internal milik admin: tidak diubah.
            if not profile.member_group:
                profile.member_group = MEMBER_GROUP_EXTERNAL
        else:
            profile.member_group = payload.member_group
            profile.notes = payload.notes

        profile.external_id = payload.external_id
        profile.nip = payload.nip
        profile.nim = payload.nim
        profile.address_line = payload.address_line
        profile.village = payload.village
        profile.district = payload.district
        profile.city = payload.city
        profile.province = payload.province
        profile.postal_code = payload.postal_code
        await self.db.flush()

        await self.db.execute(
            delete(MemberIdentity).where(MemberIdentity.profile_id == profile.id)
        )
        for identity in payload.identities:
            self.db.add(
                MemberIdentity(
                    tenant_id=tenant_id,
                    profile_id=profile.id,
                    identity_type=identity.identity_type,
                    identity_number=identity.identity_number.strip(),
                    is_primary=identity.is_primary,
                )
            )

        await self.db.execute(
            delete(MemberPhone).where(MemberPhone.profile_id == profile.id)
        )
        # Hanya satu nomor boleh ditandai "utama" (dijaga unique index parsial).
        primary_taken = False
        for phone in payload.phones:
            is_primary = phone.is_primary and not primary_taken
            primary_taken = primary_taken or is_primary
            self.db.add(
                MemberPhone(
                    tenant_id=tenant_id,
                    profile_id=profile.id,
                    phone_number=phone.phone_number.strip(),
                    label=phone.label,
                    is_primary=is_primary,
                )
            )

        await self.db.commit()
        return await self.get_member(tenant_id, user_id)

    async def delete_profile(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID
    ) -> dict[str, Any]:
        """Hapus data pengenal seorang anggota (soft delete profil)."""
        member = (
            await self.db.execute(
                select(TenantMember).where(
                    TenantMember.tenant_id == tenant_id,
                    TenantMember.user_id == user_id,
                    TenantMember.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if member is None:
            raise NotFoundError("Anggota tidak ditemukan pada tenant ini.")

        profile = (
            await self.db.execute(
                select(MemberProfile).where(
                    MemberProfile.tenant_id == tenant_id,
                    MemberProfile.member_id == member.id,
                )
            )
        ).scalar_one_or_none()
        if profile is None or profile.deleted_at is not None:
            raise NotFoundError("Data pengenal anggota belum pernah dibuat.")

        await self.db.execute(
            delete(MemberIdentity).where(MemberIdentity.profile_id == profile.id)
        )
        await self.db.execute(
            delete(MemberPhone).where(MemberPhone.profile_id == profile.id)
        )
        profile.deleted_at = datetime.now(UTC)
        await self.db.commit()

        return {
            "member_id": str(member.id),
            "user_id": str(user_id),
            "deleted": True,
        }

    # ------------------------------------------------------------ kontak

    async def ensure_profile(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        *,
        member_group: str | None = None,
    ) -> MemberProfile:
        """Profil anggota pada tenant — dibuat bila belum pernah ada."""
        member = (
            await self.db.execute(
                select(TenantMember).where(
                    TenantMember.tenant_id == tenant_id,
                    TenantMember.user_id == user_id,
                    TenantMember.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if member is None:
            raise NotFoundError("Anggota tidak ditemukan pada tenant ini.")

        profile = (
            await self.db.execute(
                select(MemberProfile).where(
                    MemberProfile.tenant_id == tenant_id,
                    MemberProfile.member_id == member.id,
                )
            )
        ).scalar_one_or_none()

        if profile is None:
            profile = MemberProfile(
                tenant_id=tenant_id,
                member_id=member.id,
                member_group=member_group
                or (
                    MEMBER_GROUP_EXTERNAL
                    if member.member_type == "external"
                    else MEMBER_GROUP_INTERNAL_STAFF
                ),
            )
            self.db.add(profile)
            await self.db.flush()
        elif profile.deleted_at is not None:
            profile.deleted_at = None
            await self.db.flush()
        return profile

    async def set_primary_phone(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        phone_number: str | None,
    ) -> str | None:
        """Simpan nomor telepon utama anggota.

        ``member_phones`` adalah satu-satunya tempat nomor telepon disimpan;
        nomor yang sudah ada diperbarui, nomor lama tidak diduplikasi.
        """
        number = (phone_number or "").strip()
        if not number:
            return None

        profile = await self.ensure_profile(tenant_id, user_id)
        existing = (await self._phones_by_profile([profile.id])).get(profile.id, [])
        primary = next((p for p in existing if p.is_primary), None)

        if primary is not None and primary.phone_number == number:
            primary.label = PHONE_LABEL_PRIMARY
            await self.db.commit()
            return number

        if primary is not None:
            primary.phone_number = number
            primary.label = PHONE_LABEL_PRIMARY
            for phone in existing:
                if phone.id != primary.id:
                    phone.is_primary = False
        else:
            for phone in existing:
                phone.is_primary = False
            self.db.add(
                MemberPhone(
                    tenant_id=tenant_id,
                    profile_id=profile.id,
                    phone_number=number,
                    label=PHONE_LABEL_PRIMARY,
                    is_primary=True,
                )
            )
        await self.db.commit()
        return number

    async def primary_phone(
        self,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID | None = None,
    ) -> str | None:
        """Nomor telepon utama anggota (nomor yang ditandai "utama")."""
        stmt = (
            select(MemberPhone.phone_number)
            .join(MemberProfile, MemberProfile.id == MemberPhone.profile_id)
            .join(TenantMember, TenantMember.id == MemberProfile.member_id)
            .where(
                TenantMember.user_id == user_id,
                TenantMember.deleted_at.is_(None),
                MemberProfile.deleted_at.is_(None),
                MemberPhone.is_primary.is_(True),
            )
        )
        if tenant_id is not None:
            stmt = stmt.where(TenantMember.tenant_id == tenant_id)
        return (await self.db.execute(stmt.limit(1))).scalar_one_or_none()

    async def primary_phones_by_user(
        self, tenant_id: uuid.UUID | None = None
    ) -> dict[uuid.UUID, str]:
        """Nomor utama tiap anggota, dikunci per user id."""
        stmt = (
            select(TenantMember.user_id, MemberPhone.phone_number)
            .join(MemberProfile, MemberProfile.member_id == TenantMember.id)
            .join(MemberPhone, MemberPhone.profile_id == MemberProfile.id)
            .where(
                TenantMember.deleted_at.is_(None),
                MemberProfile.deleted_at.is_(None),
                MemberPhone.is_primary.is_(True),
            )
        )
        if tenant_id is not None:
            stmt = stmt.where(TenantMember.tenant_id == tenant_id)
        result: dict[uuid.UUID, str] = {}
        for user_id, number in (await self.db.execute(stmt)).all():
            result.setdefault(user_id, number)
        return result

    async def notification_target(
        self,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID | None = None,
    ) -> dict[str, str | None]:
        """Tujuan pengiriman informasi & notifikasi seorang anggota.

        Email memakai email akun — satu-satunya sumber email di database.
        Nomor telepon memakai nomor "utama" yang dipilih anggota.
        """
        email = (
            await self.db.execute(select(User.email).where(User.id == user_id))
        ).scalar_one_or_none()
        return {
            "email": email,
            "phone": await self.primary_phone(user_id, tenant_id),
        }

    # ------------------------------------------------------------ helpers

    async def _profiles_by_member(
        self, member_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, MemberProfile]:
        if not member_ids:
            return {}
        rows = (
            await self.db.execute(
                select(MemberProfile).where(
                    MemberProfile.member_id.in_(member_ids),
                    MemberProfile.deleted_at.is_(None),
                )
            )
        ).scalars().all()
        return {p.member_id: p for p in rows}

    async def _identities_by_profile(
        self, profile_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, list[MemberIdentity]]:
        if not profile_ids:
            return {}
        rows = (
            await self.db.execute(
                select(MemberIdentity)
                .where(MemberIdentity.profile_id.in_(profile_ids))
                .order_by(MemberIdentity.is_primary.desc(), MemberIdentity.identity_type)
            )
        ).scalars().all()
        grouped: dict[uuid.UUID, list[MemberIdentity]] = {}
        for row in rows:
            grouped.setdefault(row.profile_id, []).append(row)
        return grouped

    async def _phones_by_profile(
        self, profile_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, list[MemberPhone]]:
        if not profile_ids:
            return {}
        rows = (
            await self.db.execute(
                select(MemberPhone)
                .where(MemberPhone.profile_id.in_(profile_ids))
                .order_by(MemberPhone.is_primary.desc(), MemberPhone.label)
            )
        ).scalars().all()
        grouped: dict[uuid.UUID, list[MemberPhone]] = {}
        for row in rows:
            grouped.setdefault(row.profile_id, []).append(row)
        return grouped

    @staticmethod
    def _serialize(
        member: TenantMember,
        user: User,
        profile: MemberProfile | None,
        identities: list[MemberIdentity],
        phones: list[MemberPhone],
    ) -> dict[str, Any]:
        return {
            "member_id": str(member.id),
            "user_id": str(user.id),
            "tenant_id": str(member.tenant_id),
            "full_name": user.full_name,
            "member_type": member.member_type,
            "member_group": profile.member_group if profile else "external",
            "external_id": profile.external_id if profile else None,
            "nip": profile.nip if profile else None,
            "nim": profile.nim if profile else None,
            "address_line": profile.address_line if profile else None,
            "village": profile.village if profile else None,
            "district": profile.district if profile else None,
            "city": profile.city if profile else None,
            "province": profile.province if profile else None,
            "postal_code": profile.postal_code if profile else None,
            # Email anggota diambil dari akun user — satu-satunya sumber email.
            "email": user.email,
            "notes": profile.notes if profile else None,
            "has_profile": profile is not None,
            # Nomor utama = nomor yang ditandai anggota sebagai "utama".
            "primary_phone": next(
                (p.phone_number for p in phones if p.is_primary), None
            ),
            "identities": [
                {
                    "id": str(i.id),
                    "identity_type": i.identity_type,
                    "identity_number": i.identity_number,
                    "is_primary": i.is_primary,
                }
                for i in identities
            ],
            "phones": [
                {
                    "id": str(p.id),
                    "phone_number": p.phone_number,
                    "label": p.label,
                    "is_primary": p.is_primary,
                }
                for p in phones
            ],
        }
