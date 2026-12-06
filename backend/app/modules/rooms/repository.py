"""Tenant-scoped data access for the rooms module."""

import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.org_units.models import OrgUnit
from app.modules.rooms.models import Room, RoomBlock


class RoomRepository:
    """Database access for rooms and their blocking calendar."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # --------------------------------------------------------------- rooms

    async def list_rooms(
        self,
        tenant_id: uuid.UUID,
        *,
        org_unit_id: uuid.UUID | None = None,
        room_type: str | None = None,
        is_bookable: bool | None = None,
        is_active: bool | None = True,
        search: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[tuple[Room, str | None]], int]:
        filters = [
            Room.tenant_id == tenant_id,
            Room.deleted_at.is_(None),
        ]
        if org_unit_id is not None:
            filters.append(Room.org_unit_id == org_unit_id)
        if room_type is not None:
            filters.append(Room.room_type == room_type)
        if is_bookable is not None:
            filters.append(Room.is_bookable == is_bookable)
        if is_active is not None:
            filters.append(Room.is_active == is_active)
        if search:
            pattern = f"%{search.lower()}%"
            filters.append(
                func.lower(Room.name).like(pattern) | func.lower(Room.code).like(pattern)
            )

        total_stmt = select(func.count()).select_from(Room).where(*filters)
        total = int((await self.db.execute(total_stmt)).scalar_one())

        stmt = (
            select(Room, OrgUnit.name)
            .outerjoin(OrgUnit, OrgUnit.id == Room.org_unit_id)
            .where(*filters)
            .order_by(Room.code)
            .limit(limit)
            .offset(offset)
        )
        rows = list((await self.db.execute(stmt)).all())
        return rows, total

    async def get_room(
        self, tenant_id: uuid.UUID, room_id: uuid.UUID
    ) -> tuple[Room, str | None] | None:
        stmt = (
            select(Room, OrgUnit.name)
            .outerjoin(OrgUnit, OrgUnit.id == Room.org_unit_id)
            .where(Room.id == room_id, Room.tenant_id == tenant_id, Room.deleted_at.is_(None))
        )
        return (await self.db.execute(stmt)).one_or_none()

    async def get_room_by_code(
        self, tenant_id: uuid.UUID, code: str
    ) -> Room | None:
        stmt = select(Room).where(
            Room.tenant_id == tenant_id,
            func.lower(Room.code) == code.strip().lower(),
            Room.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def org_unit_exists(self, tenant_id: uuid.UUID, org_unit_id: uuid.UUID) -> bool:
        stmt = select(func.count()).select_from(OrgUnit).where(
            OrgUnit.id == org_unit_id,
            OrgUnit.tenant_id == tenant_id,
            OrgUnit.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one()) > 0

    async def get_org_unit_name(
        self, tenant_id: uuid.UUID, org_unit_id: uuid.UUID
    ) -> str | None:
        stmt = select(OrgUnit.name).where(
            OrgUnit.id == org_unit_id,
            OrgUnit.tenant_id == tenant_id,
            OrgUnit.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def count_rooms_in_org_unit(self, tenant_id: uuid.UUID, org_unit_id: uuid.UUID) -> int:
        stmt = select(func.count()).select_from(Room).where(
            Room.tenant_id == tenant_id,
            Room.org_unit_id == org_unit_id,
            Room.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one())

    # --------------------------------------------------------- room blocks

    async def list_blocks(
        self, tenant_id: uuid.UUID, room_id: uuid.UUID
    ) -> list[RoomBlock]:
        stmt = (
            select(RoomBlock)
            .where(RoomBlock.tenant_id == tenant_id, RoomBlock.room_id == room_id)
            .order_by(RoomBlock.starts_at)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_block(
        self, tenant_id: uuid.UUID, block_id: uuid.UUID
    ) -> RoomBlock | None:
        stmt = select(RoomBlock).where(
            RoomBlock.id == block_id, RoomBlock.tenant_id == tenant_id
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def overlapping_blocks(
        self, tenant_id: uuid.UUID, room_id: uuid.UUID, starts_at: Any, ends_at: Any
    ) -> list[RoomBlock]:
        stmt = select(RoomBlock).where(
            RoomBlock.tenant_id == tenant_id,
            RoomBlock.room_id == room_id,
            RoomBlock.starts_at < ends_at,
            RoomBlock.ends_at > starts_at,
        )
        return list((await self.db.execute(stmt)).scalars().all())
