"""Service for member identity data.

Menyediakan operasi baca/tulis data pengenal anggota: golongan anggota
(orang luar / dosen-kalab-staff / mahasiswa-asisten-lab), nomor identitas
(NIP, NIM, KTP, dan dokumen lain), nomor telepon, alamat email tambahan,
dan alamat rumah.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import and_, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.exceptions import BadRequestError, NotFoundError
from app.modules.users.models import (
    EMAIL_LABELS,
    IDENTITY_TYPES,
    MEMBER_GROUP_EXTERNAL,
    MEMBER_GROUP_INTERNAL_STAFF,
    MEMBER_GROUPS,
    PHONE_LABEL_PRIMARY,
    PHONE_LABELS,
    MemberEmail,
    MemberIdentity,
    MemberPhone,
    MemberProfile,
    TenantMember,
    User,
)
from app.modules.users.schemas import (
    MemberEmailCreateRequest,
    MemberEmailInput,
    MemberEmailUpdateRequest,
    MemberNotificationRequest,
    MemberProfileUpsertRequest,
)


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
        emails = await self._emails_by_profile(profiles.keys())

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
                    emails.get(profile.id, []) if profile else [],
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
        emails = await self._emails_by_profile([profile.id] if profile else [])
        return self._serialize(
            member,
            user,
            profile,
            identities.get(profile.id, []) if profile else [],
            phones.get(profile.id, []) if profile else [],
            emails.get(profile.id, []) if profile else [],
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
        if payload.emails is not None:
            for email in payload.emails:
                if email.label not in EMAIL_LABELS:
                    raise BadRequestError(f"Label email tidak dikenal: {email.label}.")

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
        if payload.notify_account_email is not None:
            profile.notify_account_email = payload.notify_account_email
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

        # Daftar email hanya diganti bila pemanggil mengirimkannya.
        if payload.emails is not None:
            await self.db.execute(
                delete(MemberEmail).where(MemberEmail.profile_id == profile.id)
            )
            await self._save_emails(tenant_id, user_id, profile.id, payload.emails)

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
        await self.db.execute(
            delete(MemberEmail).where(MemberEmail.profile_id == profile.id)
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

    # ------------------------------------------------------------ email

    async def list_emails(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        """Daftar alamat email tambahan seorang anggota."""
        profile = await self._profile_of(tenant_id, user_id)
        if profile is None:
            return []
        rows = (await self._emails_by_profile([profile.id])).get(profile.id, [])
        return [self._serialize_email(row) for row in rows]

    async def create_email(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        payload: MemberEmailCreateRequest,
    ) -> dict[str, Any]:
        """Tambah satu alamat email tambahan seorang anggota."""
        if payload.label not in EMAIL_LABELS:
            raise BadRequestError(f"Label email tidak dikenal: {payload.label}.")

        profile = await self.ensure_profile(tenant_id, user_id)
        address = self._normalize_address(payload.email_address)
        await self._assert_address_free(tenant_id, user_id, profile.id, address)

        existing = (await self._emails_by_profile([profile.id])).get(profile.id, [])
        is_primary = payload.is_primary
        if is_primary:
            for row in existing:
                row.is_primary = False
        elif not existing:
            # Email pertama otomatis menjadi alamat utama.
            is_primary = True

        email = MemberEmail(
            tenant_id=tenant_id,
            profile_id=profile.id,
            email_address=address,
            label=payload.label,
            is_primary=is_primary,
            use_for_notification=payload.use_for_notification,
        )
        self.db.add(email)
        await self.db.commit()
        await self.db.refresh(email)
        return self._serialize_email(email)

    async def update_email(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        email_id: uuid.UUID,
        payload: MemberEmailUpdateRequest,
    ) -> dict[str, Any]:
        """Ubah satu alamat email tambahan seorang anggota."""
        profile = await self._profile_of(tenant_id, user_id)
        if profile is None:
            raise NotFoundError("Data pengenal anggota belum pernah dibuat.")

        email = (
            await self.db.execute(
                select(MemberEmail).where(
                    MemberEmail.id == email_id,
                    MemberEmail.profile_id == profile.id,
                )
            )
        ).scalar_one_or_none()
        if email is None:
            raise NotFoundError("Alamat email tidak ditemukan.")

        existing = (await self._emails_by_profile([profile.id])).get(profile.id, [])

        if payload.label is not None:
            if payload.label not in EMAIL_LABELS:
                raise BadRequestError(f"Label email tidak dikenal: {payload.label}.")
            email.label = payload.label

        if payload.email_address is not None:
            address = self._normalize_address(payload.email_address)
            if address != email.email_address:
                await self._assert_address_free(
                    tenant_id, user_id, profile.id, address, exclude_id=email.id
                )
                email.email_address = address

        if payload.is_primary is not None:
            if payload.is_primary:
                for row in existing:
                    if row.id != email.id:
                        row.is_primary = False
                email.is_primary = True
            elif email.is_primary:
                # Alamat utama hanya bisa dilepas bila ada alamat lain.
                others = [row for row in existing if row.id != email.id]
                if others:
                    email.is_primary = False
                    others[0].is_primary = True

        if payload.use_for_notification is not None:
            email.use_for_notification = payload.use_for_notification

        await self.db.commit()
        await self.db.refresh(email)
        return self._serialize_email(email)

    async def delete_email(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        email_id: uuid.UUID,
    ) -> dict[str, Any]:
        """Hapus satu alamat email tambahan seorang anggota."""
        profile = await self._profile_of(tenant_id, user_id)
        if profile is None:
            raise NotFoundError("Data pengenal anggota belum pernah dibuat.")

        email = (
            await self.db.execute(
                select(MemberEmail).where(
                    MemberEmail.id == email_id,
                    MemberEmail.profile_id == profile.id,
                )
            )
        ).scalar_one_or_none()
        if email is None:
            raise NotFoundError("Alamat email tidak ditemukan.")

        existing = (await self._emails_by_profile([profile.id])).get(profile.id, [])
        was_primary = email.is_primary
        await self.db.delete(email)
        await self.db.flush()

        if was_primary:
            # Alamat utama yang dihapus digantikan oleh alamat yang tersisa.
            others = [row for row in existing if row.id != email.id]
            if others:
                others[0].is_primary = True

        await self.db.commit()
        return {"id": str(email_id), "deleted": True}

    async def set_notification_targets(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        payload: MemberNotificationRequest,
    ) -> dict[str, Any]:
        """Tetapkan alamat email mana yang dipakai sebagai tujuan notifikasi.

        Anggota boleh mencentang lebih dari satu alamat; email akun ikut
        dipakai bila ``include_account`` tetap ``True``.
        """
        profile = await self.ensure_profile(tenant_id, user_id)
        rows = (await self._emails_by_profile([profile.id])).get(profile.id, [])
        wanted = {str(value).strip().lower() for value in payload.email_ids}
        for row in rows:
            row.use_for_notification = str(row.id) in wanted

        profile.notify_account_email = payload.include_account
        await self.db.commit()

        return {
            "notify_account_email": profile.notify_account_email,
            "notification_emails": await self.notification_emails(user_id, tenant_id),
        }

    async def primary_email(
        self,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID | None = None,
    ) -> str | None:
        """Alamat email tambahan yang ditandai "utama" seorang anggota."""
        stmt = (
            select(MemberEmail.email_address)
            .join(MemberProfile, MemberProfile.id == MemberEmail.profile_id)
            .join(TenantMember, TenantMember.id == MemberProfile.member_id)
            .where(
                TenantMember.user_id == user_id,
                TenantMember.deleted_at.is_(None),
                MemberProfile.deleted_at.is_(None),
                MemberEmail.is_primary.is_(True),
            )
        )
        if tenant_id is not None:
            stmt = stmt.where(TenantMember.tenant_id == tenant_id)
        return (await self.db.execute(stmt.limit(1))).scalar_one_or_none()

    async def email_addresses(
        self,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID | None = None,
    ) -> list[str]:
        """Semua alamat email tambahan seorang anggota (utama didahulukan)."""
        stmt = (
            select(MemberEmail.email_address)
            .join(MemberProfile, MemberProfile.id == MemberEmail.profile_id)
            .join(TenantMember, TenantMember.id == MemberProfile.member_id)
            .where(
                TenantMember.user_id == user_id,
                TenantMember.deleted_at.is_(None),
                MemberProfile.deleted_at.is_(None),
            )
            .order_by(MemberEmail.is_primary.desc(), MemberEmail.created_at)
        )
        if tenant_id is not None:
            stmt = stmt.where(TenantMember.tenant_id == tenant_id)
        return [row for row in (await self.db.execute(stmt)).scalars().all()]

    async def notification_email(
        self,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID | None = None,
    ) -> str | None:
        """Alamat email tujuan pengiriman untuk seorang anggota.

        Alamat pertama yang dipilih anggota (untuk notifikasi) dipakai lebih
        dulu; bila belum ada, alamat email akun yang dipakai.
        """
        addresses = await self.notification_emails(user_id, tenant_id)
        return addresses[0] if addresses else None

    async def notification_emails(
        self,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID | None = None,
    ) -> list[str]:
        """Semua alamat email yang dipakai sebagai tujuan notifikasi.

        Anggota bisa mencentang lebih dari satu alamat email tambahan; email
        akun ikut ditambahkan bila anggota membiarkannya aktif. Bila tidak
        ada satu pun alamat yang aktif, email akun tetap dipakai supaya
        notifikasi tidak hilang.
        """
        account_email = (
            await self.db.execute(select(User.email).where(User.id == user_id))
        ).scalar_one_or_none()

        include_account = True
        stmt = (
            select(
                MemberEmail.email_address,
                MemberEmail.is_primary,
            )
            .join(MemberProfile, MemberProfile.id == MemberEmail.profile_id)
            .join(TenantMember, TenantMember.id == MemberProfile.member_id)
            .where(
                TenantMember.user_id == user_id,
                TenantMember.deleted_at.is_(None),
                MemberProfile.deleted_at.is_(None),
                MemberEmail.use_for_notification.is_(True),
            )
            .order_by(MemberEmail.is_primary.desc(), MemberEmail.created_at)
        )
        if tenant_id is not None:
            stmt = stmt.where(TenantMember.tenant_id == tenant_id)
        rows = (await self.db.execute(stmt)).all()

        flag_stmt = (
            select(MemberProfile.notify_account_email)
            .join(TenantMember, TenantMember.id == MemberProfile.member_id)
            .where(
                TenantMember.user_id == user_id,
                TenantMember.deleted_at.is_(None),
                MemberProfile.deleted_at.is_(None),
            )
        )
        if tenant_id is not None:
            flag_stmt = flag_stmt.where(TenantMember.tenant_id == tenant_id)
        flag = (await self.db.execute(flag_stmt.limit(1))).scalar_one_or_none()
        if flag is not None:
            include_account = flag

        addresses: list[str] = []
        if account_email and include_account:
            addresses.append(account_email.strip().lower())
        for address, _ in rows:
            value = address.strip().lower()
            if value and value not in addresses:
                addresses.append(value)

        if not addresses and account_email:
            addresses.append(account_email.strip().lower())
        return addresses

    async def email_options(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        """Daftar alamat email yang bisa dipilih sebagai tujuan pengiriman.

        Memuat alamat email akun dan seluruh alamat email tambahan anggota,
        sehingga pengirim bisa memilih salah satu sesuai kebutuhan.
        """
        await self._member_row(tenant_id, user_id)
        account_email = (
            await self.db.execute(select(User.email).where(User.id == user_id))
        ).scalar_one_or_none()

        profile = await self._profile_of(tenant_id, user_id)
        include_account = profile.notify_account_email if profile is not None else True

        options: list[dict[str, Any]] = []
        if account_email:
            options.append(
                {
                    "email_address": account_email,
                    "label": "akun",
                    "is_primary": False,
                    "use_for_notification": include_account,
                    "source": "account",
                }
            )

        if profile is not None:
            rows = (await self._emails_by_profile([profile.id])).get(profile.id, [])
            options.extend(
                {
                    "email_address": row.email_address,
                    "label": row.label,
                    "is_primary": row.is_primary,
                    "use_for_notification": row.use_for_notification,
                    "source": "member",
                }
                for row in rows
            )
        return options

    async def notification_target(
        self,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID | None = None,
    ) -> dict[str, str | None]:
        """Tujuan pengiriman informasi & notifikasi seorang anggota.

        Email memakai alamat yang dipilih anggota (ditandai "utama"); bila
        belum ada, email akun yang dipakai. Nomor telepon memakai nomor
        "utama" yang dipilih anggota.
        """
        return {
            "email": await self.notification_email(user_id, tenant_id),
            "phone": await self.primary_phone(user_id, tenant_id),
        }

    # ------------------------------------------------------------ helpers

    async def _member_row(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID
    ) -> TenantMember:
        """Keanggotaan tenant seorang anggota."""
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
        return member

    async def _profile_of(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID
    ) -> MemberProfile | None:
        """Profil pengenal seorang anggota — ``None`` bila belum pernah dibuat."""
        member = await self._member_row(tenant_id, user_id)
        return (
            await self.db.execute(
                select(MemberProfile).where(
                    MemberProfile.tenant_id == tenant_id,
                    MemberProfile.member_id == member.id,
                    MemberProfile.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()

    async def _save_emails(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        profile_id: uuid.UUID,
        emails: list[MemberEmailInput],
    ) -> None:
        """Simpan daftar alamat email seorang anggota (dipakai simpan profil)."""
        seen: set[str] = set()
        primary_taken = False
        for email in emails:
            address = self._normalize_address(email.email_address)
            if address in seen:
                raise BadRequestError(f"Alamat email {address} dobel dalam daftar.")
            seen.add(address)
            await self._assert_address_free(tenant_id, user_id, profile_id, address)
            is_primary = email.is_primary and not primary_taken
            primary_taken = primary_taken or is_primary
            self.db.add(
                MemberEmail(
                    tenant_id=tenant_id,
                    profile_id=profile_id,
                    email_address=address,
                    label=email.label,
                    is_primary=is_primary,
                    use_for_notification=email.use_for_notification,
                )
            )

    @staticmethod
    def _normalize_address(value: str) -> str:
        return (value or "").strip().lower()

    async def _assert_address_free(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        profile_id: uuid.UUID,
        address: str,
        *,
        exclude_id: uuid.UUID | None = None,
    ) -> None:
        """Pastikan alamat email belum dipakai dan bukan email akun anggota."""
        account_email = (
            await self.db.execute(select(User.email).where(User.id == user_id))
        ).scalar_one_or_none()
        if account_email and address == account_email.strip().lower():
            raise BadRequestError(
                "Alamat ini sama dengan email akun. Email akun sudah dipakai untuk "
                "login dan sebagai tujuan notifikasi, jadi tidak perlu didaftarkan lagi."
            )

        stmt = select(MemberEmail).where(
            MemberEmail.profile_id == profile_id,
            func.lower(MemberEmail.email_address) == address,
        )
        if exclude_id is not None:
            stmt = stmt.where(MemberEmail.id != exclude_id)
        if (await self.db.execute(stmt)).scalar_one_or_none() is not None:
            raise BadRequestError(f"Alamat email {address} sudah dipakai anggota ini.")

    @staticmethod
    def _serialize_email(email: MemberEmail) -> dict[str, Any]:
        return {
            "id": str(email.id),
            "email_address": email.email_address,
            "label": email.label,
            "is_primary": email.is_primary,
            "use_for_notification": email.use_for_notification,
        }

    async def identifiers_by_user(
        self, tenant_id: uuid.UUID, user_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, str]:
        """Nomor identitas (NIP atau NIM) anggota untuk beberapa pengguna.

        Dipakai surat pengajuan untuk menulis nomor induk di bawah nama
        penandatangan — sumbernya data anggota, bukan ketikan manual.
        Nilainya sudah memakai label ``NIP.``/``NIM.``.
        """
        if not user_ids:
            return {}
        stmt = (
            select(TenantMember.user_id, MemberProfile.nip, MemberProfile.nim)
            .join(
                MemberProfile,
                and_(
                    MemberProfile.member_id == TenantMember.id,
                    MemberProfile.tenant_id == tenant_id,
                    MemberProfile.deleted_at.is_(None),
                ),
            )
            .where(
                TenantMember.tenant_id == tenant_id,
                TenantMember.user_id.in_(user_ids),
            )
        )
        rows = (await self.db.execute(stmt)).all()
        result: dict[uuid.UUID, str] = {}
        for row in rows:
            if row.nip:
                # NIP lebih preferred daripada NIM bila satu anggota punya
                # dua keanggotaan dalam tenant yang sama.
                result[row.user_id] = f"NIP. {row.nip}"
            elif row.nim and row.user_id not in result:
                result[row.user_id] = f"NIM. {row.nim}"
        return result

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

    async def _emails_by_profile(
        self, profile_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, list[MemberEmail]]:
        if not profile_ids:
            return {}
        rows = (
            await self.db.execute(
                select(MemberEmail)
                .where(MemberEmail.profile_id.in_(profile_ids))
                .order_by(MemberEmail.is_primary.desc(), MemberEmail.created_at)
            )
        ).scalars().all()
        grouped: dict[uuid.UUID, list[MemberEmail]] = {}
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
        emails: list[MemberEmail],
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
            # Email akun anggota — dipakai untuk login dan tujuan notifikasi.
            # Alamat email tambahan ada di member_emails.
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
            "emails": [
                {
                    "id": str(e.id),
                    "email_address": e.email_address,
                    "label": e.label,
                    "is_primary": e.is_primary,
                    "use_for_notification": e.use_for_notification,
                }
                for e in emails
            ],
            "primary_email": next(
                (e.email_address for e in emails if e.is_primary), None
            ),
            "notify_account_email": (
                profile.notify_account_email if profile is not None else True
            ),
            "notification_emails": MemberService._notification_emails_of(
                user.email,
                profile,
                emails,
            ),
        }

    @staticmethod
    def _notification_emails_of(
        account_email: str,
        profile: MemberProfile | None,
        emails: list[MemberEmail],
    ) -> list[str]:
        """Daftar tujuan notifikasi anggota dari data yang sudah dimuat."""
        include_account = (
            profile.notify_account_email if profile is not None else True
        )
        addresses: list[str] = []
        if account_email and include_account:
            addresses.append(account_email.strip().lower())
        for email in emails:
            if not email.use_for_notification:
                continue
            value = email.email_address.strip().lower()
            if value and value not in addresses:
                addresses.append(value)
        if not addresses and account_email:
            addresses.append(account_email.strip().lower())
        return addresses
