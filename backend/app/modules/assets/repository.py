"""Tenant-scoped data access for the assets (inventory) module."""

import uuid
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.modules.assets.models import (
    AssetCategory,
    AssetItem,
    AssetStock,
    AssetStockLog,
    AssetUnit,
    StorageLocation,
)
from app.modules.org_units.models import OrgUnit
from app.modules.rooms.models import Room


class AssetRepository:
    """Database access for categories, locations, items, units and stocks."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # ------------------------------------------------------------- categories

    async def list_categories(
        self, tenant_id: uuid.UUID
    ) -> list[tuple[AssetCategory, str | None, int]]:
        parent = aliased(AssetCategory)
        stmt = (
            select(
                AssetCategory,
                parent.name.label("parent_name"),
                func.count(AssetItem.id).label("item_count"),
            )
            .outerjoin(parent, parent.id == AssetCategory.parent_id)
            .outerjoin(AssetItem, AssetItem.category_id == AssetCategory.id)
            .where(
                AssetCategory.tenant_id == tenant_id,
                AssetCategory.deleted_at.is_(None),
            )
            .group_by(AssetCategory.id, parent.name)
            .order_by(AssetCategory.code)
        )
        rows = list((await self.db.execute(stmt)).all())
        return [(row[0], row.parent_name, int(row.item_count or 0)) for row in rows]

    async def get_category(
        self, tenant_id: uuid.UUID, category_id: uuid.UUID
    ) -> AssetCategory | None:
        stmt = select(AssetCategory).where(
            AssetCategory.id == category_id,
            AssetCategory.tenant_id == tenant_id,
            AssetCategory.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_category_by_code(
        self, tenant_id: uuid.UUID, code: str
    ) -> AssetCategory | None:
        stmt = select(AssetCategory).where(
            AssetCategory.tenant_id == tenant_id,
            func.lower(AssetCategory.code) == code.strip().lower(),
            AssetCategory.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_category_name(
        self, tenant_id: uuid.UUID, category_id: uuid.UUID
    ) -> str | None:
        stmt = select(AssetCategory.name).where(
            AssetCategory.id == category_id,
            AssetCategory.tenant_id == tenant_id,
            AssetCategory.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    # -------------------------------------------------------------- locations

    async def list_locations(
        self, tenant_id: uuid.UUID
    ) -> list[tuple[StorageLocation, str | None, str | None, int]]:
        stmt = (
            select(
                StorageLocation,
                OrgUnit.name.label("org_unit_name"),
                Room.name.label("room_name"),
                func.count(AssetUnit.id).label("unit_count"),
            )
            .outerjoin(OrgUnit, OrgUnit.id == StorageLocation.org_unit_id)
            .outerjoin(Room, Room.id == StorageLocation.room_id)
            .outerjoin(AssetUnit, AssetUnit.location_id == StorageLocation.id)
            .where(
                StorageLocation.tenant_id == tenant_id,
                StorageLocation.deleted_at.is_(None),
            )
            .group_by(StorageLocation.id, OrgUnit.name, Room.name)
            .order_by(StorageLocation.code)
        )
        rows = list((await self.db.execute(stmt)).all())
        return [
            (row[0], row.org_unit_name, row.room_name, int(row.unit_count or 0))
            for row in rows
        ]

    async def get_location(
        self, tenant_id: uuid.UUID, location_id: uuid.UUID
    ) -> StorageLocation | None:
        stmt = select(StorageLocation).where(
            StorageLocation.id == location_id,
            StorageLocation.tenant_id == tenant_id,
            StorageLocation.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_location_by_code(
        self, tenant_id: uuid.UUID, code: str
    ) -> StorageLocation | None:
        stmt = select(StorageLocation).where(
            StorageLocation.tenant_id == tenant_id,
            func.lower(StorageLocation.code) == code.strip().lower(),
            StorageLocation.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_location_names(
        self, tenant_id: uuid.UUID, location_id: uuid.UUID
    ) -> tuple[str | None, str | None]:
        stmt = (
            select(OrgUnit.name, Room.name)
            .select_from(StorageLocation)
            .outerjoin(OrgUnit, OrgUnit.id == StorageLocation.org_unit_id)
            .outerjoin(Room, Room.id == StorageLocation.room_id)
            .where(
                StorageLocation.id == location_id,
                StorageLocation.tenant_id == tenant_id,
                StorageLocation.deleted_at.is_(None),
            )
        )
        row = (await self.db.execute(stmt)).one_or_none()
        return (row[0], row[1]) if row else (None, None)

    # ------------------------------------------------------------------ items

    async def list_items(
        self,
        tenant_id: uuid.UUID,
        *,
        category_id: uuid.UUID | None = None,
        tracking_mode: str | None = None,
        is_active: bool | None = None,
        is_loanable: bool | None = None,
        search: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[tuple[AssetItem, str | None, int, Decimal]], int]:
        filters = [AssetItem.tenant_id == tenant_id, AssetItem.deleted_at.is_(None)]
        if category_id is not None:
            filters.append(AssetItem.category_id == category_id)
        if tracking_mode is not None:
            filters.append(AssetItem.tracking_mode == tracking_mode)
        if is_active is not None:
            filters.append(AssetItem.is_active == is_active)
        if is_loanable is not None:
            filters.append(AssetItem.is_loanable == is_loanable)
        if search:
            pattern = f"%{search.lower()}%"
            filters.append(
                func.lower(AssetItem.name).like(pattern)
                | func.lower(func.coalesce(AssetItem.brand, "")).like(pattern)
                | func.lower(func.coalesce(AssetItem.model, "")).like(pattern)
            )

        unit_count = (
            select(func.count(AssetUnit.id))
            .where(AssetUnit.item_id == AssetItem.id, AssetUnit.deleted_at.is_(None))
            .correlate(AssetItem)
            .scalar_subquery()
        )
        stock_qty = (
            select(func.coalesce(func.sum(AssetStock.quantity), 0))
            .where(AssetStock.item_id == AssetItem.id)
            .correlate(AssetItem)
            .scalar_subquery()
        )

        total_stmt = select(func.count()).select_from(AssetItem).where(*filters)
        total = int((await self.db.execute(total_stmt)).scalar_one())

        stmt = (
            select(
                AssetItem,
                AssetCategory.name.label("category_name"),
                unit_count.label("unit_count"),
                stock_qty.label("stock_quantity"),
            )
            .outerjoin(AssetCategory, AssetCategory.id == AssetItem.category_id)
            .where(*filters)
            .order_by(AssetItem.name)
            .limit(limit)
            .offset(offset)
        )
        rows = list((await self.db.execute(stmt)).all())
        return (
            [(row[0], row.category_name, int(row.unit_count or 0), Decimal(str(row.stock_quantity or 0))) for row in rows],
            total,
        )

    async def get_item(
        self, tenant_id: uuid.UUID, item_id: uuid.UUID
    ) -> AssetItem | None:
        stmt = select(AssetItem).where(
            AssetItem.id == item_id,
            AssetItem.tenant_id == tenant_id,
            AssetItem.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_item_name(
        self, tenant_id: uuid.UUID, item_id: uuid.UUID
    ) -> str | None:
        stmt = select(AssetItem.name).where(
            AssetItem.id == item_id,
            AssetItem.tenant_id == tenant_id,
            AssetItem.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def count_items_in_category(
        self, tenant_id: uuid.UUID, category_id: uuid.UUID
    ) -> int:
        stmt = select(func.count()).select_from(AssetItem).where(
            AssetItem.tenant_id == tenant_id,
            AssetItem.category_id == category_id,
            AssetItem.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one())

    # ------------------------------------------------------------------ units

    async def list_units(
        self,
        tenant_id: uuid.UUID,
        *,
        item_id: uuid.UUID | None = None,
        location_id: uuid.UUID | None = None,
        lifecycle_status: str | None = None,
        condition_status: str | None = None,
        search: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[tuple[AssetUnit, str | None, str | None]], int]:
        filters = [AssetUnit.tenant_id == tenant_id, AssetUnit.deleted_at.is_(None)]
        if item_id is not None:
            filters.append(AssetUnit.item_id == item_id)
        if location_id is not None:
            filters.append(AssetUnit.location_id == location_id)
        if lifecycle_status is not None:
            filters.append(AssetUnit.lifecycle_status == lifecycle_status)
        if condition_status is not None:
            filters.append(AssetUnit.condition_status == condition_status)
        if search:
            pattern = f"%{search.lower()}%"
            filters.append(
                func.lower(func.coalesce(AssetUnit.asset_code, "")).like(pattern)
                | func.lower(func.coalesce(AssetUnit.serial_number, "")).like(pattern)
            )

        total_stmt = select(func.count()).select_from(AssetUnit).where(*filters)
        total = int((await self.db.execute(total_stmt)).scalar_one())

        stmt = (
            select(
                AssetUnit,
                AssetItem.name.label("item_name"),
                StorageLocation.name.label("location_name"),
            )
            .outerjoin(AssetItem, AssetItem.id == AssetUnit.item_id)
            .outerjoin(StorageLocation, StorageLocation.id == AssetUnit.location_id)
            .where(*filters)
            .order_by(AssetItem.name, AssetUnit.asset_code)
            .limit(limit)
            .offset(offset)
        )
        rows = list((await self.db.execute(stmt)).all())
        return [(row[0], row.item_name, row.location_name) for row in rows], total

    async def get_unit(
        self, tenant_id: uuid.UUID, unit_id: uuid.UUID
    ) -> AssetUnit | None:
        stmt = select(AssetUnit).where(
            AssetUnit.id == unit_id,
            AssetUnit.tenant_id == tenant_id,
            AssetUnit.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_unit_by_asset_code(
        self, tenant_id: uuid.UUID, asset_code: str
    ) -> AssetUnit | None:
        stmt = select(AssetUnit).where(
            AssetUnit.tenant_id == tenant_id,
            func.lower(AssetUnit.asset_code) == asset_code.strip().lower(),
            AssetUnit.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def count_units_in_location(
        self, tenant_id: uuid.UUID, location_id: uuid.UUID
    ) -> int:
        stmt = select(func.count()).select_from(AssetUnit).where(
            AssetUnit.tenant_id == tenant_id,
            AssetUnit.location_id == location_id,
            AssetUnit.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one())

    # ----------------------------------------------------------------- stocks

    async def list_stocks(
        self,
        tenant_id: uuid.UUID,
        *,
        item_id: uuid.UUID | None = None,
        location_id: uuid.UUID | None = None,
        below_threshold_only: bool = False,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[tuple[AssetStock, str | None, str | None, str | None, Decimal | None]], int]:
        filters = [AssetStock.tenant_id == tenant_id]
        if item_id is not None:
            filters.append(AssetStock.item_id == item_id)
        if location_id is not None:
            filters.append(AssetStock.location_id == location_id)
        if below_threshold_only:
            filters.append(
                AssetStock.quantity
                < func.coalesce(AssetItem.min_stock_threshold, Decimal("0"))
            )

        total_stmt = select(func.count()).select_from(AssetStock).where(*filters)
        total = int((await self.db.execute(total_stmt)).scalar_one())

        stmt = (
            select(
                AssetStock,
                AssetItem.name.label("item_name"),
                AssetItem.unit_name.label("unit_name"),
                StorageLocation.name.label("location_name"),
                AssetItem.min_stock_threshold.label("min_stock_threshold"),
            )
            .outerjoin(AssetItem, AssetItem.id == AssetStock.item_id)
            .outerjoin(StorageLocation, StorageLocation.id == AssetStock.location_id)
            .where(*filters)
            .order_by(AssetItem.name, StorageLocation.name)
            .limit(limit)
            .offset(offset)
        )
        rows = list((await self.db.execute(stmt)).all())
        return [
            (
                row[0],
                row.item_name,
                row.unit_name,
                row.location_name,
                row.min_stock_threshold,
            )
            for row in rows
        ], total

    async def get_stock(
        self, tenant_id: uuid.UUID, stock_id: uuid.UUID
    ) -> AssetStock | None:
        stmt = select(AssetStock).where(
            AssetStock.id == stock_id, AssetStock.tenant_id == tenant_id
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_stock_by_item_location(
        self, tenant_id: uuid.UUID, item_id: uuid.UUID, location_id: uuid.UUID
    ) -> AssetStock | None:
        stmt = select(AssetStock).where(
            AssetStock.tenant_id == tenant_id,
            AssetStock.item_id == item_id,
            AssetStock.location_id == location_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def count_stocks_for_item(
        self, tenant_id: uuid.UUID, item_id: uuid.UUID
    ) -> int:
        stmt = select(func.count()).select_from(AssetStock).where(
            AssetStock.tenant_id == tenant_id, AssetStock.item_id == item_id
        )
        return int((await self.db.execute(stmt)).scalar_one())

    # ------------------------------------------------------------- stock logs

    async def list_stock_logs(
        self, tenant_id: uuid.UUID, stock_id: uuid.UUID, *, limit: int = 50
    ) -> list[AssetStockLog]:
        stmt = (
            select(AssetStockLog)
            .where(
                AssetStockLog.tenant_id == tenant_id,
                AssetStockLog.stock_id == stock_id,
            )
            .order_by(AssetStockLog.created_at.desc())
            .limit(limit)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def add_stock_log(self, log: AssetStockLog) -> None:
        self.db.add(log)
