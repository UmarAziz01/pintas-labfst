import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.app_config.models import AppSetting, TenantAppSetting


class AppConfigRepository:
    """Akses database untuk override setting aplikasi (platform & tenant)."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # ----------------------------------------------------------- platform
    async def list_platform(self) -> list[AppSetting]:
        stmt = select(AppSetting).order_by(AppSetting.key)
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_platform(self, key: str) -> AppSetting | None:
        stmt = select(AppSetting).where(AppSetting.key == key)
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def upsert_platform(
        self,
        *,
        key: str,
        value: Any,
        is_secret: bool,
        updated_by: uuid.UUID | None,
    ) -> AppSetting:
        row = await self.get_platform(key)
        if row is None:
            row = AppSetting(key=key, value=value, is_secret=is_secret)
            self.db.add(row)
        else:
            row.value = value
            row.is_secret = is_secret
            row.updated_by = updated_by
        await self.db.flush()
        return row

    async def delete_platform(self, key: str) -> bool:
        row = await self.get_platform(key)
        if row is None:
            return False
        await self.db.delete(row)
        await self.db.flush()
        return True

    # ------------------------------------------------------------- tenant
    async def list_tenant(self, tenant_id: uuid.UUID) -> list[TenantAppSetting]:
        stmt = (
            select(TenantAppSetting)
            .where(TenantAppSetting.tenant_id == tenant_id)
            .order_by(TenantAppSetting.key)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_tenant(self, tenant_id: uuid.UUID, key: str) -> TenantAppSetting | None:
        stmt = select(TenantAppSetting).where(
            TenantAppSetting.tenant_id == tenant_id,
            TenantAppSetting.key == key,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def upsert_tenant(
        self,
        *,
        tenant_id: uuid.UUID,
        key: str,
        value: Any,
        updated_by: uuid.UUID | None,
    ) -> TenantAppSetting:
        row = await self.get_tenant(tenant_id, key)
        if row is None:
            row = TenantAppSetting(tenant_id=tenant_id, key=key, value=value)
            self.db.add(row)
        else:
            row.value = value
            row.updated_by = updated_by
        await self.db.flush()
        return row

    async def delete_tenant(self, tenant_id: uuid.UUID, key: str) -> bool:
        row = await self.get_tenant(tenant_id, key)
        if row is None:
            return False
        await self.db.delete(row)
        await self.db.flush()
        return True
