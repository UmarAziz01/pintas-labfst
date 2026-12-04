import uuid
from datetime import UTC, datetime

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import LoginHistory, Session
from app.modules.org_units.models import OrgUnit
from app.modules.tenants.models import Tenant, TenantIdentityProvider
from app.modules.users.models import PlatformAdmin, TenantMember, User, UserIdentity


class AuthRepository:
    """Database access layer for authentication, sessions, and tenant resolution."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_user_by_email(self, email: str) -> User | None:
        stmt = select(User).where(
            func.lower(User.email) == email.lower(),
            User.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_user_by_username(self, username: str) -> User | None:
        stmt = select(User).where(
            func.lower(User.username) == username.lower(),
            User.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_user_by_identifier(self, identifier: str) -> User | None:
        normalized = identifier.strip().lower()
        stmt = select(User).where(
            or_(
                func.lower(User.email) == normalized,
                func.lower(User.username) == normalized,
            ),
            User.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_user_by_id(self, user_id: uuid.UUID) -> User | None:
        stmt = select(User).where(User.id == user_id, User.deleted_at.is_(None))
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def create_user(
        self,
        *,
        email: str,
        full_name: str,
        password_hash: str | None,
        username: str | None = None,
        phone: str | None = None,
        email_verified_at: datetime | None = None,
        status: str = "active",
    ) -> User:
        user = User(
            email=email.lower(),
            username=username.lower() if username else None,
            full_name=full_name,
            password_hash=password_hash,
            password_updated_at=datetime.now(UTC) if password_hash else None,
            phone=phone,
            email_verified_at=email_verified_at,
            status=status,
        )
        self.db.add(user)
        await self.db.flush()
        return user

    async def is_platform_admin(self, user_id: uuid.UUID) -> bool:
        stmt = select(PlatformAdmin.id).where(PlatformAdmin.user_id == user_id)
        return (await self.db.execute(stmt)).scalar_one_or_none() is not None

    async def get_tenant_by_slug(self, slug: str) -> Tenant | None:
        stmt = select(Tenant).where(
            Tenant.slug == slug,
            Tenant.deleted_at.is_(None),
            Tenant.is_active.is_(True),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_tenant_by_id(self, tenant_id: uuid.UUID) -> Tenant | None:
        stmt = select(Tenant).where(
            Tenant.id == tenant_id,
            Tenant.deleted_at.is_(None),
            Tenant.is_active.is_(True),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_tenant_by_code_or_slug(self, code_or_slug: str) -> Tenant | None:
        norm = code_or_slug.strip().lower()
        stmt = select(Tenant).where(
            or_(func.lower(Tenant.slug) == norm, func.lower(Tenant.code) == norm),
            Tenant.deleted_at.is_(None),
            Tenant.is_active.is_(True),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_all_active_tenants(self) -> list[Tenant]:
        stmt = (
            select(Tenant)
            .where(Tenant.deleted_at.is_(None), Tenant.is_active.is_(True))
            .order_by(Tenant.name.asc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def list_user_tenants(self, user_id: uuid.UUID) -> list[tuple[Tenant, str]]:
        stmt = (
            select(Tenant, TenantMember.member_type)
            .join(TenantMember, TenantMember.tenant_id == Tenant.id)
            .where(
                TenantMember.user_id == user_id,
                TenantMember.deleted_at.is_(None),
                TenantMember.status == "active",
                Tenant.deleted_at.is_(None),
                Tenant.is_active.is_(True),
            )
            .order_by(Tenant.name.asc())
        )
        return list((await self.db.execute(stmt)).all())

    async def list_org_units_by_tenant_ids(
        self,
        tenant_ids: list[uuid.UUID],
    ) -> list[OrgUnit]:
        if not tenant_ids:
            return []
        stmt = (
            select(OrgUnit)
            .where(
                OrgUnit.tenant_id.in_(tenant_ids),
                OrgUnit.deleted_at.is_(None),
                OrgUnit.is_active.is_(True),
            )
            .order_by(OrgUnit.path.asc(), OrgUnit.name.asc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_tenant_member(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
    ) -> TenantMember | None:
        stmt = select(TenantMember).where(
            TenantMember.tenant_id == tenant_id,
            TenantMember.user_id == user_id,
            TenantMember.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def create_tenant_member(
        self,
        *,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        member_type: str = "external",
        status: str = "active",
    ) -> TenantMember:
        member = TenantMember(
            tenant_id=tenant_id,
            user_id=user_id,
            member_type=member_type,
            status=status,
        )
        self.db.add(member)
        await self.db.flush()
        return member

    async def get_tenant_idp(self, tenant_id: uuid.UUID) -> TenantIdentityProvider | None:
        stmt = (
            select(TenantIdentityProvider)
            .where(
                TenantIdentityProvider.tenant_id == tenant_id,
                TenantIdentityProvider.is_active.is_(True),
            )
            .limit(1)
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_user_identity(
        self,
        issuer_url: str,
        provider_sub: str,
    ) -> UserIdentity | None:
        stmt = select(UserIdentity).where(
            UserIdentity.issuer_url == issuer_url,
            UserIdentity.provider_sub == provider_sub,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def create_user_identity(
        self,
        *,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID | None,
        provider: str,
        issuer_url: str,
        provider_sub: str,
        preferred_username: str | None,
        email_at_link_time: str | None,
    ) -> UserIdentity:
        identity = UserIdentity(
            user_id=user_id,
            tenant_id=tenant_id,
            provider=provider,
            issuer_url=issuer_url,
            provider_sub=provider_sub,
            preferred_username=preferred_username,
            email_at_link_time=email_at_link_time,
            last_login_at=datetime.now(UTC),
        )
        self.db.add(identity)
        await self.db.flush()
        return identity

    async def create_session(
        self,
        *,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID | None,
        auth_provider: str,
        refresh_token_hash: str,
        expires_at: datetime,
        ip_address: str | None = None,
        user_agent: str | None = None,
        idp_session_id: str | None = None,
        idp_refresh_token_enc: str | None = None,
    ) -> Session:
        session = Session(
            user_id=user_id,
            tenant_id=tenant_id,
            auth_provider=auth_provider,
            refresh_token_hash=refresh_token_hash,
            expires_at=expires_at,
            ip_address=ip_address,
            user_agent=user_agent,
            idp_session_id=idp_session_id,
            idp_refresh_token_enc=idp_refresh_token_enc,
        )
        self.db.add(session)
        await self.db.flush()
        return session

    async def get_active_session_by_hash(self, token_hash: str) -> Session | None:
        now = datetime.now(UTC)
        stmt = select(Session).where(
            Session.refresh_token_hash == token_hash,
            Session.revoked_at.is_(None),
            Session.expires_at > now,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def revoke_session(self, session_id: uuid.UUID) -> None:
        stmt = (
            update(Session)
            .where(Session.id == session_id, Session.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )
        await self.db.execute(stmt)

    async def revoke_all_user_sessions(self, user_id: uuid.UUID) -> None:
        stmt = (
            update(Session)
            .where(Session.user_id == user_id, Session.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )
        await self.db.execute(stmt)

    async def record_login_history(
        self,
        *,
        tenant_id: uuid.UUID | None,
        user_id: uuid.UUID | None,
        identifier: str | None,
        auth_provider: str,
        status: str,
        failure_reason: str | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> LoginHistory:
        entry = LoginHistory(
            tenant_id=tenant_id,
            user_id=user_id,
            identifier=identifier,
            auth_provider=auth_provider,
            status=status,
            failure_reason=failure_reason,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        self.db.add(entry)
        await self.db.flush()
        return entry
