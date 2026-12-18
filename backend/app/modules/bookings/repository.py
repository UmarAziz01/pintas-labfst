"""Query layer untuk modul bookings (peminjaman ruang & alat)."""

import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.assets.models import AssetItem, AssetStock, AssetUnit
from app.modules.bookings.models import (
    BOOKING_HOLDING_STATUSES,
    Booking,
    BookingResource,
    BookingResourceRevision,
)
from app.modules.org_units.models import OrgUnit
from app.modules.rooms.models import Room, RoomBlock


class BookingRepository:
    """Pembacaan data peminjaman: daftar, detail, dan deteksi bentrok."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # ------------------------------------------------------------- daftar

    async def list_bookings(
        self,
        tenant_id: uuid.UUID,
        *,
        status: str | None = None,
        handover_status: str | None = None,
        return_status: str | None = None,
        liability_status: str | None = None,
        room_id: uuid.UUID | None = None,
        org_unit_id: uuid.UUID | None = None,
        requester_user_id: uuid.UUID | None = None,
        search: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[tuple[Booking, str | None, str | None]], int]:
        """Daftar tiket peminjaman beserta nama ruang dan unit organisasi."""
        filters = [
            Booking.tenant_id == tenant_id,
            Booking.deleted_at.is_(None),
        ]
        if status:
            filters.append(Booking.status == status)
        if handover_status:
            filters.append(Booking.handover_status == handover_status)
        if return_status:
            filters.append(Booking.return_status == return_status)
        if liability_status:
            filters.append(Booking.liability_status == liability_status)
        if room_id is not None:
            filters.append(Booking.room_id == room_id)
        if org_unit_id is not None:
            filters.append(Booking.org_unit_id == org_unit_id)
        if requester_user_id is not None:
            filters.append(Booking.requester_user_id == requester_user_id)
        if date_from is not None:
            filters.append(Booking.scheduled_end >= date_from)
        if date_to is not None:
            filters.append(Booking.scheduled_start <= date_to)
        if search:
            pattern = f"%{search.strip().lower()}%"
            filters.append(
                func.lower(Booking.code).like(pattern)
                | func.lower(Booking.title).like(pattern)
                | func.lower(Booking.applicant_name).like(pattern)
                | func.lower(Booking.applicant_id).like(pattern)
            )

        total_stmt = select(func.count()).select_from(Booking).where(*filters)
        total = int((await self.db.execute(total_stmt)).scalar_one())

        stmt = (
            select(Booking, Room.name, OrgUnit.name)
            .outerjoin(Room, Room.id == Booking.room_id)
            .outerjoin(OrgUnit, OrgUnit.id == Booking.org_unit_id)
            .where(*filters)
            .order_by(Booking.scheduled_start.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = list((await self.db.execute(stmt)).all())
        return rows, total

    async def count_by_status(
        self,
        tenant_id: uuid.UUID,
        requester_user_id: uuid.UUID | None = None,
    ) -> dict[str, int]:
        """Jumlah tiket per status (untuk kartu ringkasan di halaman)."""
        filters = [
            Booking.tenant_id == tenant_id,
            Booking.deleted_at.is_(None),
        ]
        if requester_user_id is not None:
            filters.append(Booking.requester_user_id == requester_user_id)

        stmt = select(Booking.status, func.count()).where(*filters).group_by(Booking.status)
        rows = (await self.db.execute(stmt)).all()
        return {status: int(count) for status, count in rows}

    async def count_by_liability(
        self,
        tenant_id: uuid.UUID,
        requester_user_id: uuid.UUID | None = None,
    ) -> dict[str, int]:
        """Jumlah tiket per status tanggungan."""
        filters = [
            Booking.tenant_id == tenant_id,
            Booking.deleted_at.is_(None),
        ]
        if requester_user_id is not None:
            filters.append(Booking.requester_user_id == requester_user_id)

        stmt = (
            select(Booking.liability_status, func.count())
            .where(*filters)
            .group_by(Booking.liability_status)
        )
        rows = (await self.db.execute(stmt)).all()
        return {status: int(count) for status, count in rows}

    # ------------------------------------------------------------- detail

    async def get_booking(
        self, tenant_id: uuid.UUID, booking_id: uuid.UUID
    ) -> tuple[Booking, str | None, str | None] | None:
        """Tiket + nama ruang + nama unit organisasi."""
        stmt = (
            select(Booking, Room.name, OrgUnit.name)
            .outerjoin(Room, Room.id == Booking.room_id)
            .outerjoin(OrgUnit, OrgUnit.id == Booking.org_unit_id)
            .where(
                Booking.id == booking_id,
                Booking.tenant_id == tenant_id,
                Booking.deleted_at.is_(None),
            )
        )
        row = (await self.db.execute(stmt)).first()
        if row is None:
            return None
        return row[0], row[1], row[2]

    async def list_resources(
        self, tenant_id: uuid.UUID, booking_id: uuid.UUID
    ) -> list[BookingResource]:
        """Baris sumber daya milik sebuah tiket."""
        stmt = (
            select(BookingResource)
            .where(
                BookingResource.tenant_id == tenant_id,
                BookingResource.booking_id == booking_id,
            )
            .order_by(BookingResource.created_at.asc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def list_revisions(
        self, tenant_id: uuid.UUID, booking_id: uuid.UUID
    ) -> list[BookingResourceRevision]:
        """Riwayat revisi sumber daya sebuah tiket."""
        stmt = (
            select(BookingResourceRevision)
            .where(
                BookingResourceRevision.tenant_id == tenant_id,
                BookingResourceRevision.booking_id == booking_id,
            )
            .order_by(BookingResourceRevision.created_at.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    # ---------------------------------------------------------- bentrok

    async def find_room_conflicts(
        self,
        tenant_id: uuid.UUID,
        *,
        room_id: uuid.UUID,
        window_start: datetime,
        window_end: datetime,
        exclude_booking_id: uuid.UUID | None = None,
    ) -> list[Booking]:
        """Tiket lain yang memegang ruang & rentang waktu yang sama."""
        filters = [
            Booking.tenant_id == tenant_id,
            Booking.room_id == room_id,
            Booking.status.in_(BOOKING_HOLDING_STATUSES),
            Booking.deleted_at.is_(None),
            Booking.scheduled_start < window_end,
            Booking.scheduled_end > window_start,
        ]
        if exclude_booking_id is not None:
            filters.append(Booking.id != exclude_booking_id)
        stmt = select(Booking).where(*filters)
        return list((await self.db.execute(stmt)).scalars().all())

    async def find_unit_conflicts(
        self,
        tenant_id: uuid.UUID,
        *,
        asset_unit_id: uuid.UUID,
        window_start: datetime,
        window_end: datetime,
        exclude_booking_id: uuid.UUID | None = None,
    ) -> list[Booking]:
        """Tiket lain yang sedang memegang unit alat yang sama."""
        stmt = (
            select(Booking)
            .join(BookingResource, BookingResource.booking_id == Booking.id)
            .where(
                Booking.tenant_id == tenant_id,
                BookingResource.asset_unit_id == asset_unit_id,
                BookingResource.status == "held",
                Booking.status.in_(BOOKING_HOLDING_STATUSES),
                Booking.deleted_at.is_(None),
                BookingResource.starts_at < window_end,
                BookingResource.ends_at > window_start,
            )
        )
        if exclude_booking_id is not None:
            stmt = stmt.where(Booking.id != exclude_booking_id)
        return list((await self.db.execute(stmt)).scalars().all())

    async def find_room_blocks(
        self,
        tenant_id: uuid.UUID,
        *,
        room_id: uuid.UUID,
        window_start: datetime,
        window_end: datetime,
    ) -> list[RoomBlock]:
        """Blokir ruang (libur/perawatan/ujian) yang beririsan dengan jadwal."""
        stmt = select(RoomBlock).where(
            RoomBlock.tenant_id == tenant_id,
            RoomBlock.room_id == room_id,
            RoomBlock.starts_at < window_end,
            RoomBlock.ends_at > window_start,
        )
        return list((await self.db.execute(stmt)).scalars().all())

    # ------------------------------------------------------ data acuan

    async def get_rooms(
        self, tenant_id: uuid.UUID, room_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, Room]:
        if not room_ids:
            return {}
        stmt = select(Room).where(
            Room.tenant_id == tenant_id,
            Room.id.in_(room_ids),
            Room.deleted_at.is_(None),
        )
        return {row.id: row for row in (await self.db.execute(stmt)).scalars().all()}

    async def get_asset_units(
        self, tenant_id: uuid.UUID, unit_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, tuple[AssetUnit, str | None, str | None]]:
        """Unit alat → (unit, nama item, kode item)."""
        if not unit_ids:
            return {}
        stmt = (
            select(AssetUnit, AssetItem.name, AssetItem.code)
            .outerjoin(AssetItem, AssetItem.id == AssetUnit.item_id)
            .where(
                AssetUnit.tenant_id == tenant_id,
                AssetUnit.id.in_(unit_ids),
                AssetUnit.deleted_at.is_(None),
            )
        )
        return {row[0].id: (row[0], row[1], row[2]) for row in (await self.db.execute(stmt)).all()}

    async def get_asset_items(
        self, tenant_id: uuid.UUID, item_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, AssetItem]:
        if not item_ids:
            return {}
        stmt = select(AssetItem).where(
            AssetItem.tenant_id == tenant_id,
            AssetItem.id.in_(item_ids),
            AssetItem.deleted_at.is_(None),
        )
        return {row.id: row for row in (await self.db.execute(stmt)).scalars().all()}

    async def get_asset_stocks(
        self, tenant_id: uuid.UUID, stock_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, AssetStock]:
        if not stock_ids:
            return {}
        stmt = select(AssetStock).where(
            AssetStock.tenant_id == tenant_id,
            AssetStock.id.in_(stock_ids),
        )
        return {row.id: row for row in (await self.db.execute(stmt)).scalars().all()}

    async def ticket_code_exists(self, tenant_id: uuid.UUID, code: str) -> bool:
        stmt = (
            select(func.count())
            .select_from(Booking)
            .where(
                Booking.tenant_id == tenant_id,
                Booking.code == code,
            )
        )
        return int((await self.db.execute(stmt)).scalar_one()) > 0
