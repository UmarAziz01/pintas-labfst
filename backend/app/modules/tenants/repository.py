import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.org_units.models import OrgUnit
from app.modules.tenants.models import Tenant, TenantIdentityProvider, TenantSubscription
from app.modules.users.models import PlatformAdmin, TenantMember, User


class TenantRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def is_platform_admin(self, user_id: uuid.UUID) -> bool:
        stmt = select(PlatformAdmin.id).where(PlatformAdmin.user_id == user_id)
        return (await self.db.execute(stmt)).scalar_one_or_none() is not None

    async def get_by_id(self, tenant_id: uuid.UUID) -> Tenant | None:
        stmt = select(Tenant).where(Tenant.id == tenant_id, Tenant.deleted_at.is_(None))
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_by_slug(self, slug: str) -> Tenant | None:
        stmt = select(Tenant).where(
            func.lower(Tenant.slug) == slug.lower(),
            Tenant.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_by_custom_domain(self, domain: str) -> Tenant | None:
        stmt = select(Tenant).where(
            func.lower(Tenant.custom_domain) == domain.lower(),
            Tenant.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def exists_code_or_slug(self, code: str, slug: str) -> bool:
        stmt = select(Tenant.id).where(
            Tenant.deleted_at.is_(None),
            or_(
                func.lower(Tenant.slug) == slug.lower(),
                func.lower(Tenant.code) == code.lower(),
            ),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none() is not None

    async def get_by_code_or_slug(self, identifier: str) -> Tenant | None:
        cleaned = identifier.strip().lower()
        stmt = select(Tenant).where(
            Tenant.deleted_at.is_(None),
            or_(
                func.lower(Tenant.slug) == cleaned,
                func.lower(Tenant.code) == cleaned,
            ),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_all_active(self) -> list[Tenant]:
        stmt = select(Tenant).where(Tenant.deleted_at.is_(None)).order_by(Tenant.name)
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_active_subscription(self, tenant_id: uuid.UUID) -> TenantSubscription | None:
        stmt = (
            select(TenantSubscription)
            .where(TenantSubscription.tenant_id == tenant_id)
            .order_by(TenantSubscription.created_at.desc())
            .limit(1)
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_idp(self, tenant_id: uuid.UUID) -> TenantIdentityProvider | None:
        stmt = (
            select(TenantIdentityProvider)
            .where(TenantIdentityProvider.tenant_id == tenant_id)
            .limit(1)
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_org_units(self, tenant_id: uuid.UUID | None = None) -> list[OrgUnit]:
        stmt = select(OrgUnit).where(OrgUnit.deleted_at.is_(None)).order_by(OrgUnit.path)
        if tenant_id is not None:
            stmt = stmt.where(OrgUnit.tenant_id == tenant_id)
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_org_unit(self, tenant_id: uuid.UUID, org_unit_id: uuid.UUID) -> OrgUnit | None:
        stmt = select(OrgUnit).where(
            OrgUnit.id == org_unit_id,
            OrgUnit.tenant_id == tenant_id,
            OrgUnit.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_org_unit_by_id(self, org_unit_id: uuid.UUID) -> OrgUnit | None:
        stmt = select(OrgUnit).where(
            OrgUnit.id == org_unit_id,
            OrgUnit.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_org_unit_by_code(self, tenant_id: uuid.UUID, code: str) -> OrgUnit | None:
        stmt = select(OrgUnit).where(
            OrgUnit.tenant_id == tenant_id,
            func.upper(OrgUnit.code) == code.strip().upper(),
            OrgUnit.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_user_by_id(self, user_id: uuid.UUID) -> User | None:
        stmt = select(User).where(User.id == user_id, User.deleted_at.is_(None))
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_user_by_email(self, email: str) -> User | None:
        stmt = select(User).where(
            func.lower(User.email) == email.strip().lower(),
            User.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_user_by_username(self, username: str) -> User | None:
        stmt = select(User).where(
            func.lower(User.username) == username.strip().lower(),
            User.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_tenant_member(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        *,
        include_deleted: bool = False,
    ) -> TenantMember | None:
        stmt = select(TenantMember).where(
            TenantMember.tenant_id == tenant_id,
            TenantMember.user_id == user_id,
        )
        if not include_deleted:
            stmt = stmt.where(TenantMember.deleted_at.is_(None))
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_all_users(self) -> list[User]:
        stmt = select(User).where(User.deleted_at.is_(None)).order_by(User.created_at.desc())
        return list((await self.db.execute(stmt)).scalars().all())

    async def list_tenant_members_for_user(self, user_id: uuid.UUID) -> list[TenantMember]:
        """Keanggotaan tenant (aktif) seorang user."""
        stmt = select(TenantMember).where(
            TenantMember.user_id == user_id,
            TenantMember.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalars().all()

    async def list_tenant_members(self, tenant_id: uuid.UUID) -> list[tuple[TenantMember, User]]:
        stmt = (
            select(TenantMember, User)
            .join(User, User.id == TenantMember.user_id)
            .where(
                TenantMember.tenant_id == tenant_id,
                TenantMember.deleted_at.is_(None),
                User.deleted_at.is_(None),
            )
            .order_by(User.full_name)
        )
        return list((await self.db.execute(stmt)).all())

    async def count_members(self, tenant_id: uuid.UUID) -> int:
        stmt = select(func.count(TenantMember.id)).where(
            TenantMember.tenant_id == tenant_id,
            TenantMember.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one())

    async def count_org_units(self, tenant_id: uuid.UUID) -> int:
        stmt = select(func.count(OrgUnit.id)).where(
            OrgUnit.tenant_id == tenant_id,
            OrgUnit.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one())