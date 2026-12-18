"""Service layer untuk modul bookings (peminjaman ruang & alat)."""

import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.common.exceptions import (
    BadRequestError,
    NotFoundError,
    PermissionDenied,
    ScheduleConflict,
)
from app.modules.assets.models import (
    CONDITION_HEAVY_DAMAGE,
    CONDITION_LOST,
    LIFECYCLE_AVAILABLE,
    LIFECYCLE_BORROWED,
    LIFECYCLE_IN_REPAIR,
    LIFECYCLE_LOST,
    LIFECYCLE_RESERVED,
)
from app.modules.bookings.models import (
    BOOKING_ACTIVE,
    BOOKING_CANCELLED,
    BOOKING_COMPLETED,
    BOOKING_RESERVED,
    HANDOVER_NOT_REQUIRED,
    HANDOVER_TAKEN,
    LIABILITY_NONE,
    LIABILITY_PENDING,
    RESOURCE_ROOM,
    RETURN_COMPLETE,
    RETURN_INCOMPLETE,
    RETURN_NOT_RETURNED,
    REVISION_ADDED,
    REVISION_QUANTITY,
    REVISION_REMOVED,
    Booking,
    BookingResource,
    BookingResourceRevision,
)
from app.modules.bookings.repository import BookingRepository
from app.modules.users.models import User


class BookingService:
    """Aturan bisnis peminjaman: anti-bentrok, serah terima, pengembalian."""

    def __init__(self, db: Any) -> None:
        self.db = db
        self.repo = BookingRepository(db)

    # -------------------------------------------------------------- baca

    async def list_bookings(
        self,
        tenant_id: uuid.UUID,
        *,
        page: int = 1,
        per_page: int = 20,
        requester_user_id: uuid.UUID | None = None,
        **filters: Any,
    ) -> tuple[list[dict[str, Any]], int]:
        """Daftar tiket peminjaman; pemohon biasa hanya melihat miliknya."""
        rows, total = await self.repo.list_bookings(
            tenant_id,
            requester_user_id=requester_user_id,
            limit=per_page,
            offset=(page - 1) * per_page,
            **filters,
        )
        items = [
            _serialize_booking(booking, room_name=room_name, org_unit_name=org_name)
            for booking, room_name, org_name in rows
        ]
        return items, total

    async def summary(
        self,
        tenant_id: uuid.UUID,
        requester_user_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        """Ringkasan jumlah tiket per status dan per tanggungan."""
        by_status = await self.repo.count_by_status(tenant_id, requester_user_id)
        by_liability = await self.repo.count_by_liability(tenant_id, requester_user_id)
        return {
            "total": sum(by_status.values()),
            "by_status": by_status,
            "by_liability": by_liability,
        }

    async def get_booking(self, tenant_id: uuid.UUID, booking_id: uuid.UUID) -> dict[str, Any]:
        """Detail tiket beserta sumber daya dan riwayat revisinya."""
        row = await self.repo.get_booking(tenant_id, booking_id)
        if row is None:
            raise NotFoundError("Tiket peminjaman tidak ditemukan.")
        booking, room_name, org_unit_name = row
        resources = await self.repo.list_resources(tenant_id, booking_id)
        revisions = await self.repo.list_revisions(tenant_id, booking_id)
        return {
            **_serialize_booking(booking, room_name=room_name, org_unit_name=org_unit_name),
            "resources": [_serialize_resource(res) for res in resources],
            "revisions": [_serialize_revision(rev) for rev in revisions],
        }

    # ------------------------------------------------------------- buat

    async def create_booking(
        self,
        tenant_id: uuid.UUID,
        payload: dict[str, Any],
        *,
        actor_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        """Buat tiket peminjaman baru dan tahan slot waktu sumber dayanya."""
        window_start: datetime = payload["scheduled_start"]
        window_end: datetime = payload["scheduled_end"]
        if window_end <= window_start:
            raise BadRequestError("Jam selesai harus setelah jam mulai.")

        resources_payload = list(payload.get("resources") or [])
        room_id = payload.get("room_id")
        # Ruang yang dipilih pada form otomatis menjadi baris sumber daya,
        # supaya tetap tertahan oleh exclusion constraint anti-bentrok.
        if room_id is not None and not any(
            item.get("resource_type") == RESOURCE_ROOM for item in resources_payload
        ):
            resources_payload.insert(
                0,
                {
                    "resource_type": RESOURCE_ROOM,
                    "room_id": room_id,
                    "quantity": Decimal("1"),
                },
            )

        prepared = await self._prepare_resources(tenant_id, resources_payload)
        await self._assert_resources_available(
            tenant_id,
            prepared,
            window_start=window_start,
            window_end=window_end,
        )

        code = await self._next_code(tenant_id, window_start)
        booking = Booking(
            tenant_id=tenant_id,
            code=code,
            title=payload["title"].strip(),
            purpose=payload.get("purpose"),
            org_unit_id=payload.get("org_unit_id"),
            room_id=room_id,
            requester_user_id=payload.get("requester_user_id") or actor_id,
            created_by=actor_id,
            applicant_name=payload["applicant_name"].strip(),
            applicant_id=payload.get("applicant_id"),
            applicant_email=payload.get("applicant_email"),
            applicant_phone=payload.get("applicant_phone"),
            scheduled_start=window_start,
            scheduled_end=window_end,
            status=BOOKING_RESERVED,
            practicum_module_id=payload.get("practicum_module_id"),
            notes=payload.get("notes"),
        )
        self.db.add(booking)
        await self.db.flush()

        for item in prepared:
            self.db.add(
                BookingResource(
                    tenant_id=tenant_id,
                    booking_id=booking.id,
                    resource_type=item["resource_type"],
                    room_id=item.get("room_id"),
                    asset_unit_id=item.get("asset_unit_id"),
                    asset_item_id=item.get("asset_item_id"),
                    asset_stock_id=item.get("asset_stock_id"),
                    item_name=item["item_name"],
                    item_code=item.get("item_code"),
                    quantity=item["quantity"],
                    starts_at=window_start,
                    ends_at=window_end,
                    condition_required=item.get("condition_required"),
                    notes=item.get("notes"),
                )
            )
        try:
            await self.db.flush()
        except IntegrityError as exc:
            await self.db.rollback()
            raise ScheduleConflict(
                "Jadwal bentrok dengan peminjaman lain pada sumber daya yang sama."
            ) from exc

        await self._reserve_units(tenant_id, prepared)
        return await self.get_booking(tenant_id, booking.id)

    # --------------------------------------------------------- serah terima

    async def handover(
        self,
        tenant_id: uuid.UUID,
        booking_id: uuid.UUID,
        payload: dict[str, Any],
        *,
        actor_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        """Catat serah terima alat/ruang ke peminjam."""
        booking = await self._get_model(tenant_id, booking_id)
        if booking.status == BOOKING_CANCELLED:
            raise BadRequestError("Tiket yang dibatalkan tidak bisa diserah-terimakan.")
        if booking.status == BOOKING_COMPLETED:
            raise BadRequestError("Tiket sudah selesai.")

        resources = await self.repo.list_resources(tenant_id, booking_id)
        conditions = {item["resource_id"]: item for item in payload.get("items") or []}
        now = datetime.now(UTC)
        for resource in resources:
            detail = conditions.get(resource.id)
            if detail is not None:
                if detail.get("condition"):
                    resource.condition_required = detail["condition"]
                if detail.get("note"):
                    resource.handover_note = detail["note"]
            resource.handover_status = HANDOVER_TAKEN
            resource.handed_over_at = now
            resource.status = "held"

        booking.status = BOOKING_ACTIVE
        booking.handover_status = HANDOVER_TAKEN
        booking.handed_over_at = now
        booking.handover_note = payload.get("note")

        await self._mark_units_borrowed(tenant_id, resources)
        await self.db.flush()
        return await self.get_booking(tenant_id, booking_id)

    # -------------------------------------------------------- pengembalian

    async def return_booking(
        self,
        tenant_id: uuid.UUID,
        booking_id: uuid.UUID,
        payload: dict[str, Any],
        *,
        actor_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        """Catat pengembalian alat/ruang dan status tanggungan."""
        booking = await self._get_model(tenant_id, booking_id)
        if booking.status == BOOKING_CANCELLED:
            raise BadRequestError("Tiket yang dibatalkan tidak punya pengembalian.")
        if booking.status == BOOKING_COMPLETED:
            raise BadRequestError("Pengembalian sudah tercatat.")

        resources = await self.repo.list_resources(tenant_id, booking_id)
        details = {item["resource_id"]: item for item in payload.get("items") or []}
        now = datetime.now(UTC)
        incomplete = False
        for resource in resources:
            detail = details.get(resource.id)
            returned_qty = (
                Decimal(str(detail.get("returned_qty")))
                if detail and detail.get("returned_qty")
                else resource.quantity
            )
            condition = detail.get("condition") if detail else None
            resource.returned_at = now
            resource.returned_qty = returned_qty
            resource.condition_on_return = condition
            if detail and detail.get("note"):
                resource.handover_note = detail["note"]
            if returned_qty < resource.quantity:
                incomplete = True
                resource.return_completeness = RETURN_INCOMPLETE
                resource.status = "returned"
            else:
                resource.return_completeness = RETURN_COMPLETE
                resource.status = "returned"

        await self._mark_units_returned(tenant_id, resources)

        booking.status = BOOKING_COMPLETED
        booking.return_status = RETURN_INCOMPLETE if incomplete else RETURN_COMPLETE
        booking.returned_at = now
        booking.return_note = payload.get("note")

        liability = payload.get("liability_status")
        if liability:
            booking.liability_status = liability
        elif incomplete:
            booking.liability_status = LIABILITY_PENDING
        booking.liability_note = payload.get("liability_note") or booking.liability_note

        await self.db.flush()
        return await self.get_booking(tenant_id, booking_id)

    # -------------------------------------------------------------- batal

    async def cancel_booking(
        self,
        tenant_id: uuid.UUID,
        booking_id: uuid.UUID,
        payload: dict[str, Any],
        *,
        actor_id: uuid.UUID | None = None,
        can_cancel_any: bool = False,
    ) -> dict[str, Any]:
        """Batalkan tiket dan lepaskan slot waktu yang dipegangnya.

        Staf (``booking:cancel_any``) boleh membatalkan tiket siapa pun; selain
        itu hanya pemilik tiket yang boleh membatalkan miliknya sendiri.
        """
        booking = await self._get_model(tenant_id, booking_id)
        if not can_cancel_any and booking.requester_user_id != actor_id:
            raise PermissionDenied("Hanya pemilik tiket atau staf yang dapat membatalkan.")
        if booking.status == BOOKING_COMPLETED:
            raise BadRequestError("Tiket yang sudah selesai tidak bisa dibatalkan.")
        if booking.status == BOOKING_CANCELLED:
            return await self.get_booking(tenant_id, booking_id)

        resources = await self.repo.list_resources(tenant_id, booking_id)
        for resource in resources:
            resource.status = "released"
            resource.return_completeness = RETURN_NOT_RETURNED
        await self._release_units(tenant_id, resources)

        booking.status = BOOKING_CANCELLED
        booking.handover_status = HANDOVER_NOT_REQUIRED
        booking.return_status = RETURN_NOT_RETURNED
        booking.liability_status = LIABILITY_NONE
        reason = payload.get("reason")
        booking.notes = f"{booking.notes or ''}\nDibatalkan: {reason}".strip()

        await self.db.flush()
        return await self.get_booking(tenant_id, booking_id)

    # ------------------------------------------------------------- revisi

    async def revise_resources(
        self,
        tenant_id: uuid.UUID,
        booking_id: uuid.UUID,
        payload: dict[str, Any],
        *,
        actor_id: uuid.UUID | None = None,
        actor_name: str | None = None,
    ) -> dict[str, Any]:
        """Tambah / kurangi / ubah qty sumber daya di tengah praktikum."""
        booking = await self._get_model(tenant_id, booking_id)
        if booking.status in (BOOKING_COMPLETED, BOOKING_CANCELLED):
            raise BadRequestError("Tiket yang sudah ditutup tidak bisa direvisi.")

        if actor_name is None and actor_id is not None:
            actor_name = await self._actor_name(actor_id)

        action = payload.get("action") or REVISION_ADDED
        resources = await self.repo.list_resources(tenant_id, booking_id)
        by_id = {resource.id: resource for resource in resources}

        resource_id = payload.get("resource_id")
        resource = by_id.get(resource_id) if resource_id else None

        if action == REVISION_REMOVED:
            if resource is None:
                raise BadRequestError("Baris sumber daya tidak ditemukan pada tiket ini.")
            resource.status = "released"
            await self._release_units(tenant_id, [resource])
            revision = BookingResourceRevision(
                tenant_id=tenant_id,
                booking_id=booking.id,
                resource_id=resource.id,
                action=REVISION_REMOVED,
                item_name=resource.item_name,
                quantity=resource.quantity,
                note=payload.get("note"),
                created_by=actor_id,
                created_by_name=actor_name,
            )
            self.db.add(revision)
        elif action == REVISION_QUANTITY:
            if resource is None:
                raise BadRequestError("Baris sumber daya tidak ditemukan pada tiket ini.")
            new_qty = Decimal(str(payload.get("quantity") or resource.quantity))
            if new_qty <= 0:
                raise BadRequestError("Jumlah baru harus lebih besar dari nol.")
            resource.quantity = new_qty
            revision = BookingResourceRevision(
                tenant_id=tenant_id,
                booking_id=booking.id,
                resource_id=resource.id,
                action=REVISION_QUANTITY,
                item_name=resource.item_name,
                quantity=new_qty,
                note=payload.get("note"),
                created_by=actor_id,
                created_by_name=actor_name,
            )
            self.db.add(revision)
        else:
            prepared = await self._prepare_resources(
                tenant_id,
                [
                    {
                        "resource_type": "asset_unit",
                        "asset_unit_id": payload.get("asset_unit_id"),
                        "asset_item_id": payload.get("asset_item_id"),
                        "quantity": Decimal(str(payload.get("quantity") or 1)),
                        "item_name": payload.get("item_name"),
                    }
                ],
            )
            await self._assert_resources_available(
                tenant_id,
                prepared,
                window_start=booking.scheduled_start,
                window_end=booking.scheduled_end,
                exclude_booking_id=booking.id,
            )
            item = prepared[0]
            new_resource = BookingResource(
                tenant_id=tenant_id,
                booking_id=booking.id,
                resource_type=item["resource_type"],
                room_id=item.get("room_id"),
                asset_unit_id=item.get("asset_unit_id"),
                asset_item_id=item.get("asset_item_id"),
                asset_stock_id=item.get("asset_stock_id"),
                item_name=item["item_name"],
                item_code=item.get("item_code"),
                quantity=item["quantity"],
                starts_at=booking.scheduled_start,
                ends_at=booking.scheduled_end,
                condition_required=item.get("condition_required"),
                notes=item.get("notes"),
            )
            self.db.add(new_resource)
            revision = BookingResourceRevision(
                tenant_id=tenant_id,
                booking_id=booking.id,
                resource_id=None,
                action=REVISION_ADDED,
                item_name=item["item_name"],
                quantity=item["quantity"],
                note=payload.get("note"),
                created_by=actor_id,
                created_by_name=actor_name,
            )
            self.db.add(revision)

        await self.db.flush()
        return await self.get_booking(tenant_id, booking_id)

    # -------------------------------------------------------------- helper

    async def _get_model(self, tenant_id: uuid.UUID, booking_id: uuid.UUID) -> Booking:
        row = await self.repo.get_booking(tenant_id, booking_id)
        if row is None:
            raise NotFoundError("Tiket peminjaman tidak ditemukan.")
        return row[0]

    async def _actor_name(self, actor_id: uuid.UUID) -> str | None:
        """Nama lengkap pelaku aksi — dipakai pada log revisi sumber daya."""
        stmt = select(User.full_name).where(User.id == actor_id)
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def _next_code(self, tenant_id: uuid.UUID, reference: datetime) -> str:
        """Nomor tiket peminjaman: BKG-<tahun>-<urutan>."""
        year = reference.year
        prefix = f"BKG-{year}-"
        for offset in range(1, 1000):
            code = f"{prefix}{offset:03d}"
            if not await self.repo.ticket_code_exists(tenant_id, code):
                return code
        raise ScheduleConflict("Nomor tiket peminjaman tidak dapat diterbitkan.")

    async def _prepare_resources(
        self,
        tenant_id: uuid.UUID,
        resources_payload: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        """Lengkapi data sumber daya dengan nama/kode dari katalog."""
        room_ids = [
            item["room_id"] for item in resources_payload if item.get("room_id") is not None
        ]
        unit_ids = [
            item["asset_unit_id"]
            for item in resources_payload
            if item.get("asset_unit_id") is not None
        ]
        item_ids = [
            item["asset_item_id"]
            for item in resources_payload
            if item.get("asset_item_id") is not None
        ]
        stock_ids = [
            item["asset_stock_id"]
            for item in resources_payload
            if item.get("asset_stock_id") is not None
        ]

        rooms = await self.repo.get_rooms(tenant_id, room_ids)
        units = await self.repo.get_asset_units(tenant_id, unit_ids)
        items = await self.repo.get_asset_items(tenant_id, item_ids)
        stocks = await self.repo.get_asset_stocks(tenant_id, stock_ids)

        prepared: list[dict[str, Any]] = []
        for item in resources_payload:
            resource_type = item.get("resource_type") or RESOURCE_ROOM
            data = dict(item)
            data["resource_type"] = resource_type
            data["quantity"] = Decimal(str(item.get("quantity") or 1))

            if resource_type == RESOURCE_ROOM:
                room_id = item.get("room_id")
                room = rooms.get(room_id)
                if room is None:
                    raise NotFoundError("Ruang yang dipilih tidak ditemukan.")
                if not room.is_bookable:
                    raise BadRequestError(f"Ruang {room.name} tidak dapat dipinjam.")
                data["item_name"] = item.get("item_name") or room.name
                data["item_code"] = item.get("item_code") or room.code
            elif resource_type == "asset_unit":
                unit_id = item.get("asset_unit_id")
                unit_row = units.get(unit_id)
                if unit_row is None:
                    raise NotFoundError("Unit alat yang dipilih tidak ditemukan.")
                unit, item_name, item_code = unit_row
                data["item_name"] = item.get("item_name") or item_name or "Unit alat"
                data["item_code"] = item.get("item_code") or item_code
                data["asset_item_id"] = unit.item_id
                data["lifecycle_status"] = unit.lifecycle_status
            else:
                stock_id = item.get("asset_stock_id")
                stock = stocks.get(stock_id)
                if stock is None:
                    raise NotFoundError("Stok yang dipilih tidak ditemukan.")
                stock_item = items.get(stock.item_id)
                data["item_name"] = item.get("item_name") or (
                    stock_item.name if stock_item else f"Stok {stock.id}"
                )
                data["item_code"] = item.get("item_code") or (
                    stock_item.code if stock_item else None
                )

            prepared.append(data)
        return prepared

    async def _assert_resources_available(
        self,
        tenant_id: uuid.UUID,
        prepared: list[dict[str, Any]],
        *,
        window_start: datetime,
        window_end: datetime,
        exclude_booking_id: uuid.UUID | None = None,
    ) -> None:
        """Anti-bentrok: ruang terblokir, ruang terpakai, atau unit sedang dipinjam."""
        for item in prepared:
            room_id = item.get("room_id")
            if room_id is not None:
                blocks = await self.repo.find_room_blocks(
                    tenant_id,
                    room_id=room_id,
                    window_start=window_start,
                    window_end=window_end,
                )
                if blocks:
                    reason = blocks[0].reason or "blokir jadwal"
                    raise ScheduleConflict(f"Ruang tersebut diblokir pada jadwal itu ({reason}).")
                conflicts = await self.repo.find_room_conflicts(
                    tenant_id,
                    room_id=room_id,
                    window_start=window_start,
                    window_end=window_end,
                    exclude_booking_id=exclude_booking_id,
                )
                if conflicts:
                    other = conflicts[0]
                    raise ScheduleConflict(
                        f"Ruang sudah dipinjam oleh tiket {other.code} pada jadwal tersebut."
                    )

            unit_id = item.get("asset_unit_id")
            if unit_id is not None:
                lifecycle = item.get("lifecycle_status")
                if lifecycle and lifecycle != LIFECYCLE_AVAILABLE:
                    raise ScheduleConflict(
                        f"Unit alat sedang berstatus {lifecycle} dan tidak bisa dipinjam lagi."
                    )
                conflicts = await self.repo.find_unit_conflicts(
                    tenant_id,
                    asset_unit_id=unit_id,
                    window_start=window_start,
                    window_end=window_end,
                    exclude_booking_id=exclude_booking_id,
                )
                if conflicts:
                    other = conflicts[0]
                    raise ScheduleConflict(
                        f"Unit alat sudah dipakai oleh tiket {other.code} pada jadwal tersebut."
                    )

    async def _reserve_units(self, tenant_id: uuid.UUID, prepared: list[dict[str, Any]]) -> None:
        """Tandai unit alat sebagai tercadangkan saat tiket dibuat."""
        unit_ids = [item["asset_unit_id"] for item in prepared if item.get("asset_unit_id")]
        if not unit_ids:
            return
        for unit in await self._load_units(tenant_id, unit_ids):
            if unit.lifecycle_status == LIFECYCLE_AVAILABLE:
                unit.lifecycle_status = LIFECYCLE_RESERVED

    async def _mark_units_borrowed(
        self, tenant_id: uuid.UUID, resources: list[BookingResource]
    ) -> None:
        unit_ids = [res.asset_unit_id for res in resources if res.asset_unit_id]
        for unit in await self._load_units(tenant_id, unit_ids):
            unit.lifecycle_status = LIFECYCLE_BORROWED

    async def _mark_units_returned(
        self, tenant_id: uuid.UUID, resources: list[BookingResource]
    ) -> None:
        """Pulihkan unit alat: kondisi dicatat, lalu siklus hidup diselaraskan."""
        for resource in resources:
            if not resource.asset_unit_id:
                continue
            for unit in await self._load_units(tenant_id, [resource.asset_unit_id]):
                if resource.condition_on_return:
                    unit.condition_status = resource.condition_on_return
                if unit.condition_status == CONDITION_HEAVY_DAMAGE:
                    unit.lifecycle_status = LIFECYCLE_IN_REPAIR
                elif unit.condition_status == CONDITION_LOST:
                    unit.lifecycle_status = LIFECYCLE_LOST
                else:
                    unit.lifecycle_status = LIFECYCLE_AVAILABLE

    async def _release_units(self, tenant_id: uuid.UUID, resources: list[BookingResource]) -> None:
        unit_ids = [res.asset_unit_id for res in resources if res.asset_unit_id]
        for unit in await self._load_units(tenant_id, unit_ids):
            if unit.lifecycle_status in (LIFECYCLE_RESERVED, LIFECYCLE_BORROWED):
                unit.lifecycle_status = LIFECYCLE_AVAILABLE

    async def _load_units(self, tenant_id: uuid.UUID, unit_ids: list[uuid.UUID]) -> list[Any]:
        if not unit_ids:
            return []
        units = await self.repo.get_asset_units(tenant_id, unit_ids)
        return [row[0] for row in units.values()]


# ------------------------------------------------------------ serializer


def _serialize_booking(
    booking: Booking,
    *,
    room_name: str | None = None,
    org_unit_name: str | None = None,
) -> dict[str, Any]:
    """Serialisasi tiket peminjaman."""
    return {
        "id": str(booking.id),
        "code": booking.code,
        "title": booking.title,
        "purpose": booking.purpose,
        "status": booking.status,
        "room_id": str(booking.room_id) if booking.room_id else None,
        "room_name": room_name,
        "org_unit_id": str(booking.org_unit_id) if booking.org_unit_id else None,
        "org_unit_name": org_unit_name,
        "requester_user_id": str(booking.requester_user_id) if booking.requester_user_id else None,
        "applicant_name": booking.applicant_name,
        "applicant_id": booking.applicant_id,
        "applicant_email": booking.applicant_email,
        "applicant_phone": booking.applicant_phone,
        "scheduled_start": booking.scheduled_start.isoformat() if booking.scheduled_start else None,
        "scheduled_end": booking.scheduled_end.isoformat() if booking.scheduled_end else None,
        "handover_status": booking.handover_status,
        "handed_over_at": booking.handed_over_at.isoformat() if booking.handed_over_at else None,
        "handover_note": booking.handover_note,
        "return_status": booking.return_status,
        "returned_at": booking.returned_at.isoformat() if booking.returned_at else None,
        "return_note": booking.return_note,
        "liability_status": booking.liability_status,
        "liability_note": booking.liability_note,
        "practicum_module_id": (
            str(booking.practicum_module_id) if booking.practicum_module_id else None
        ),
        "auto_description": booking.auto_description,
        "notes": booking.notes,
        "created_at": booking.created_at.isoformat() if booking.created_at else None,
        "updated_at": booking.updated_at.isoformat() if booking.updated_at else None,
    }


def _serialize_resource(resource: BookingResource) -> dict[str, Any]:
    """Serialisasi baris sumber daya pada tiket."""
    return {
        "id": str(resource.id),
        "booking_id": str(resource.booking_id),
        "resource_type": resource.resource_type,
        "room_id": str(resource.room_id) if resource.room_id else None,
        "asset_unit_id": str(resource.asset_unit_id) if resource.asset_unit_id else None,
        "asset_item_id": str(resource.asset_item_id) if resource.asset_item_id else None,
        "asset_stock_id": str(resource.asset_stock_id) if resource.asset_stock_id else None,
        "item_name": resource.item_name,
        "item_code": resource.item_code,
        "quantity": float(resource.quantity) if resource.quantity is not None else None,
        "starts_at": resource.starts_at.isoformat() if resource.starts_at else None,
        "ends_at": resource.ends_at.isoformat() if resource.ends_at else None,
        "status": resource.status,
        "condition_required": resource.condition_required,
        "condition_on_return": resource.condition_on_return,
        "handover_status": resource.handover_status,
        "handover_note": resource.handover_note,
        "handed_over_at": (
            resource.handed_over_at.isoformat() if resource.handed_over_at else None
        ),
        "return_completeness": resource.return_completeness,
        "returned_at": resource.returned_at.isoformat() if resource.returned_at else None,
        "returned_qty": (
            float(resource.returned_qty) if resource.returned_qty is not None else None
        ),
        "notes": resource.notes,
    }


def _serialize_revision(revision: BookingResourceRevision) -> dict[str, Any]:
    """Serialisasi riwayat revisi sumber daya."""
    return {
        "id": str(revision.id),
        "booking_id": str(revision.booking_id),
        "resource_id": str(revision.resource_id) if revision.resource_id else None,
        "action": revision.action,
        "item_name": revision.item_name,
        "quantity": float(revision.quantity) if revision.quantity is not None else None,
        "note": revision.note,
        "created_by": str(revision.created_by) if revision.created_by else None,
        "created_by_name": revision.created_by_name,
        "created_at": revision.created_at.isoformat() if revision.created_at else None,
    }
