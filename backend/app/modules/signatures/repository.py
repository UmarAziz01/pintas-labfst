"""Repository untuk modul tanda tangan digital."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.signatures.models import (
    SIGNATURE_INVITATION_PENDING,
    SIGNATURE_STATUS_ACTIVE,
    SignatureInvitation,
    SignatureProfile,
    SignatureToken,
    SignatureUse,
)


class SignaturesRepository:
    """Akses data profil tanda tangan, token, dan catatan pemakaian."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # ------------------------------------------------------------ profiles

    async def list_profiles(
        self, tenant_id: uuid.UUID, owner_user_id: uuid.UUID | None = None
    ) -> list[SignatureProfile]:
        stmt = select(SignatureProfile).where(
            SignatureProfile.tenant_id == tenant_id,
            SignatureProfile.deleted_at.is_(None),
        )
        if owner_user_id is not None:
            stmt = stmt.where(SignatureProfile.owner_user_id == owner_user_id)
        result = await self.db.execute(stmt.order_by(SignatureProfile.created_at.desc()))
        return list(result.scalars().all())

    async def get_profile(
        self, tenant_id: uuid.UUID, profile_id: uuid.UUID
    ) -> SignatureProfile | None:
        result = await self.db.execute(
            select(SignatureProfile).where(
                SignatureProfile.id == profile_id,
                SignatureProfile.tenant_id == tenant_id,
                SignatureProfile.deleted_at.is_(None),
            )
        )
        return result.scalar_one_or_none()

    async def get_default_profile(
        self, tenant_id: uuid.UUID, owner_user_id: uuid.UUID
    ) -> SignatureProfile | None:
        result = await self.db.execute(
            select(SignatureProfile)
            .where(
                SignatureProfile.tenant_id == tenant_id,
                SignatureProfile.owner_user_id == owner_user_id,
                SignatureProfile.status == SIGNATURE_STATUS_ACTIVE,
                SignatureProfile.deleted_at.is_(None),
            )
            .order_by(SignatureProfile.is_default.desc(), SignatureProfile.created_at.desc())
        )
        return result.scalars().first()

    async def add_profile(self, profile: SignatureProfile) -> SignatureProfile:
        self.db.add(profile)
        await self.db.flush()
        return profile

    async def count_profiles(
        self, tenant_id: uuid.UUID, owner_user_id: uuid.UUID
    ) -> int:
        result = await self.db.execute(
            select(SignatureProfile).where(
                SignatureProfile.tenant_id == tenant_id,
                SignatureProfile.owner_user_id == owner_user_id,
                SignatureProfile.deleted_at.is_(None),
            )
        )
        return len(result.scalars().all())

    # -------------------------------------------------------------- tokens

    async def add_token(self, token: SignatureToken) -> SignatureToken:
        self.db.add(token)
        await self.db.flush()
        return token

    async def get_token(self, tenant_id: uuid.UUID, token_id: uuid.UUID) -> SignatureToken | None:
        result = await self.db.execute(
            select(SignatureToken).where(
                SignatureToken.id == token_id,
                SignatureToken.tenant_id == tenant_id,
            )
        )
        return result.scalar_one_or_none()

    async def get_active_token_for_profile(
        self, tenant_id: uuid.UUID, profile_id: uuid.UUID
    ) -> SignatureToken | None:
        result = await self.db.execute(
            select(SignatureToken).where(
                SignatureToken.tenant_id == tenant_id,
                SignatureToken.profile_id == profile_id,
                SignatureToken.is_active.is_(True),
            )
        )
        return result.scalars().first()

    async def token_exists(self, token: str) -> bool:
        result = await self.db.execute(
            select(SignatureToken).where(SignatureToken.token == token)
        )
        return result.scalar_one_or_none() is not None

    async def get_token_by_value(self, token: str) -> SignatureToken | None:
        result = await self.db.execute(
            select(SignatureToken).where(SignatureToken.token == token)
        )
        return result.scalar_one_or_none()

    # ---------------------------------------------------------------- uses

    async def add_use(self, use: SignatureUse) -> SignatureUse:
        self.db.add(use)
        await self.db.flush()
        return use

    async def list_uses(
        self, tenant_id: uuid.UUID, target_type: str, target_id: uuid.UUID
    ) -> list[SignatureUse]:
        result = await self.db.execute(
            select(SignatureUse).where(
                SignatureUse.tenant_id == tenant_id,
                SignatureUse.target_type == target_type,
                SignatureUse.target_id == target_id,
            )
        )
        return list(result.scalars().all())

    async def list_uses_for_profile(
        self, tenant_id: uuid.UUID, profile_id: uuid.UUID
    ) -> list[SignatureUse]:
        result = await self.db.execute(
            select(SignatureUse).where(
                SignatureUse.tenant_id == tenant_id,
                SignatureUse.profile_id == profile_id,
            )
        )
        return list(result.scalars().all())

    # ---------------------------------------------------------- invitations

    async def add_invitation(self, row: SignatureInvitation) -> SignatureInvitation:
        self.db.add(row)
        await self.db.flush()
        return row

    async def get_invitation(
        self, tenant_id: uuid.UUID, token: str
    ) -> SignatureInvitation | None:
        result = await self.db.execute(
            select(SignatureInvitation).where(
                SignatureInvitation.tenant_id == tenant_id,
                SignatureInvitation.token == token,
            )
        )
        return result.scalar_one_or_none()

    async def get_invitation_any_tenant(self, token: str) -> SignatureInvitation | None:
        """Cari undangan tanpa filter tenant — token sudah jadi rahasianya."""
        result = await self.db.execute(
            select(SignatureInvitation).where(SignatureInvitation.token == token)
        )
        return result.scalar_one_or_none()

    async def invitation_exists(self, token: str) -> bool:
        result = await self.db.execute(
            select(SignatureInvitation).where(SignatureInvitation.token == token)
        )
        return result.scalar_one_or_none() is not None

    async def list_invitations_for_owner(
        self, tenant_id: uuid.UUID, owner_user_id: uuid.UUID
    ) -> list[SignatureInvitation]:
        result = await self.db.execute(
            select(SignatureInvitation).where(
                SignatureInvitation.tenant_id == tenant_id,
                SignatureInvitation.owner_user_id == owner_user_id,
                SignatureInvitation.status == SIGNATURE_INVITATION_PENDING,
            )
        )
        return list(result.scalars().all())

    async def list_invitations_by_context(
        self, tenant_id: uuid.UUID, context_key: str, context_value: str
    ) -> list[SignatureInvitation]:
        """Undangan yang dibuat untuk satu konteks (mis. satu tugas approver)."""
        result = await self.db.execute(
            select(SignatureInvitation).where(
                SignatureInvitation.tenant_id == tenant_id,
                SignatureInvitation.context[context_key].astext == context_value,
            )
        )
        return list(result.scalars().all())


__all__ = ["SignaturesRepository"]
