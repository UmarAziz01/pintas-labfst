"""Business logic for laboratory rooms and their blocking calendar.

A room belongs to exactly one organizational unit, which is what scopes it:
who approves a booking, and which department tree it appears under. Rooms are
soft-deleted so historical bookings keep pointing at a meaningful row.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.common.exceptions import BadRequestError, ConflictError, NotFoundError
from app.modules.rooms.models import Room, RoomBlock, serialize_room, serialize_room_block
from app.modules.rooms.repository import RoomRepository


class RoomService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = RoomRepository(db)

    # ---------------------------------------------------------------- rooms

    async def list_rooms(
        self,
        tenant_id: uuid.UUID,
        *,
        org_unit_id: uuid.UUID | None = None,
        room_type: str | None = None,
        is_bookable: bool | None = None,
        is_active: bool | None = True,
        search: str | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_rooms(
            tenant_id,
            org_unit_id=org_unit_id,
            room_type=room_type,
            is_bookable=is_bookable,
            is_active=is_active,
            search=search,
            limit=per_page,
            offset=(page - 1) * per_page,
        )
        return [serialize_room(room, org_unit_name=org_name) for room, org_name in rows], total

    async def get_room(self, tenant_id: uuid.UUID, room_id: uuid.UUID) -> dict[str, Any]:
        row = await self.repo.get_room(tenant_id, room_id)
        if row is None:
            raise NotFoundError("Room not found.")
        room, org_name = row
        return serialize_room(room, org_unit_name=org_name)

    async def create_room(
        self,
        tenant_id: uuid.UUID,
        payload: dict[str, Any],
        current_user: CurrentUser,
    ) -> dict[str, Any]:
        code = payload["code"].strip()
        if not code:
            raise BadRequestError("Kode ruang wajib diisi.")
        if await self.repo.get_room_by_code(tenant_id, code) is not None:
            raise ConflictError(f"Ruang dengan kode '{code}' sudah ada.")

        org_unit_id = payload["org_unit_id"]
        if not await self.repo.org_unit_exists(tenant_id, org_unit_id):
            raise NotFoundError("Unit organisasi tujuan tidak ditemukan.")

        room = Room(
            tenant_id=tenant_id,
            org_unit_id=org_unit_id,
            code=code,
            name=payload["name"].strip(),
            room_type=payload.get("room_type") or "laboratory",
            location=(payload.get("location") or None),
            capacity=payload.get("capacity"),
            facilities=payload.get("facilities") or {},
            is_bookable=payload.get("is_bookable", True),
            approval_flow_id=payload.get("approval_flow_id"),
            required_letter_type_id=payload.get("required_letter_type_id"),
            booking_rules=payload.get("booking_rules") or {},
            is_active=payload.get("is_active", True),
            created_by=uuid.UUID(current_user.user_id),
        )
        self.db.add(room)
        await self.db.flush()
        org_name = await self.repo.get_org_unit_name(tenant_id, org_unit_id)
        return serialize_room(room, org_unit_name=org_name)

    async def update_room(
        self, tenant_id: uuid.UUID, room_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        row = await self.repo.get_room(tenant_id, room_id)
        if row is None:
            raise NotFoundError("Room not found.")
        room, org_name = row

        if payload.get("code") is not None:
            new_code = payload["code"].strip()
            if not new_code:
                raise BadRequestError("Kode ruang wajib diisi.")
            duplicate = await self.repo.get_room_by_code(tenant_id, new_code)
            if duplicate is not None and duplicate.id != room.id:
                raise ConflictError(f"Ruang dengan kode '{new_code}' sudah ada.")
            room.code = new_code

        if payload.get("name") is not None:
            room.name = payload["name"].strip()

        if payload.get("org_unit_id") is not None:
            org_unit_id = payload["org_unit_id"]
            if not await self.repo.org_unit_exists(tenant_id, org_unit_id):
                raise NotFoundError("Unit organisasi tujuan tidak ditemukan.")
            room.org_unit_id = org_unit_id
            org_name = await self.repo.get_org_unit_name(tenant_id, org_unit_id)

        for field in (
            "room_type",
            "location",
            "capacity",
            "facilities",
            "is_bookable",
            "approval_flow_id",
            "required_letter_type_id",
            "booking_rules",
            "is_active",
        ):
            if payload.get(field) is not None:
                setattr(room, field, payload[field])

        await self.db.flush()
        return serialize_room(room, org_unit_name=org_name)

    async def delete_room(self, tenant_id: uuid.UUID, room_id: uuid.UUID) -> dict[str, Any]:
        row = await self.repo.get_room(tenant_id, room_id)
        if row is None:
            raise NotFoundError("Room not found.")
        room, _org_name = row

        blocks = await self.repo.list_blocks(tenant_id, room.id)
        if blocks:
            raise ConflictError(
                "Ruang masih memiliki jadwal blokir. Hapus blokir terlebih dahulu."
            )

        room.deleted_at = datetime.now(UTC)
        room.is_active = False
        await self.db.flush()
        return {"id": str(room.id), "deleted": True}

    # --------------------------------------------------------- room blocks

    async def list_blocks(self, tenant_id: uuid.UUID, room_id: uuid.UUID) -> list[dict[str, Any]]:
        row = await self.repo.get_room(tenant_id, room_id)
        if row is None:
            raise NotFoundError("Room not found.")
        blocks = await self.repo.list_blocks(tenant_id, room_id)
        return [serialize_room_block(b) for b in blocks]

    async def create_block(
        self,
        tenant_id: uuid.UUID,
        room_id: uuid.UUID,
        payload: dict[str, Any],
        current_user: CurrentUser,
    ) -> dict[str, Any]:
        row = await self.repo.get_room(tenant_id, room_id)
        if row is None:
            raise NotFoundError("Room not found.")
        room, _org_name = row

        starts_at = payload["starts_at"]
        ends_at = payload["ends_at"]
        if starts_at.tzinfo is None:
            starts_at = starts_at.replace(tzinfo=UTC)
        if ends_at.tzinfo is None:
            ends_at = ends_at.replace(tzinfo=UTC)
        if ends_at <= starts_at:
            raise BadRequestError("Waktu selesai harus setelah waktu mulai.")

        overlaps = await self.repo.overlapping_blocks(tenant_id, room.id, starts_at, ends_at)
        if overlaps:
            raise ConflictError("Jadwal blokir tumpang tindih dengan blokir yang sudah ada.")

        block = RoomBlock(
            tenant_id=tenant_id,
            room_id=room.id,
            starts_at=starts_at,
            ends_at=ends_at,
            reason=(payload.get("reason") or None),
            notes=(payload.get("notes") or None),
            created_by=uuid.UUID(current_user.user_id),
        )
        self.db.add(block)
        await self.db.flush()
        return serialize_room_block(block)

    async def delete_block(
        self, tenant_id: uuid.UUID, block_id: uuid.UUID
    ) -> dict[str, Any]:
        block = await self.repo.get_block(tenant_id, block_id)
        if block is None:
            raise NotFoundError("Jadwal blokir tidak ditemukan.")
        await self.db.delete(block)
        await self.db.flush()
        return {"id": str(block_id), "deleted": True}
