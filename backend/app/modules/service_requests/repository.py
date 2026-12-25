"""Tenant-scoped data access for the service requests module."""

import uuid
from datetime import UTC, date, datetime, time

from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.modules.rooms.models import Room, RoomBlock
from app.modules.service_requests.models import (
    APPROVAL_APPROVED,
    APPROVAL_CANCELLED,
    APPROVAL_PENDING,
    APPROVAL_REJECTED,
    LIABILITY_COMPLETE,
    LIABILITY_PENDING,
    PICKUP_NOT_REQUIRED,
    PICKUP_NOT_TAKEN,
    PICKUP_TAKEN,
    RETURN_COMPLETE,
    RETURN_INCOMPLETE,
    RETURN_NOT_RETURNED,
    STATUS_APPROVED,
    STATUS_PICKED_UP,
    ServiceRequest,
    ServiceRequestApprovalToken,
    ServiceRequestAssignee,
    ServiceRequestItem,
    ServiceRequestItemUnit,
    ServiceRequestMember,
    ServiceRequestTimeline,
    ServiceType,
)

#: Kunci hitungan kategori pada badge sidebar.
CATEGORY_KEYS = ("internal", "external")

#: Kunci tab status cepat pada halaman tracing.
VIEW_KEYS = ("ALL", "PENDING", "APPROVED_READY", "ONGOING", "ISSUE", "CLOSED")

#: Kunci filter status alat pada halaman tracing.
TOOL_STATUS_KEYS = (
    "not_taken",
    "taken",
    "not_required",
    "not_returned",
    "returned_incomplete",
    "returned_complete",
    "no_tools",
)

#: Status tiket yang masih "memegang" jadwal ruang lab.
#: Tiket pada status ini membuat pengajuan lain pada ruang & jam yang sama
#: bentrok dan tidak bisa disetujui.
ROOM_HOLDING_STATUSES = (STATUS_APPROVED, STATUS_PICKED_UP)

#: Eksistensi minimal satu item alat pada sebuah tiket.
_HAS_ITEMS = exists().where(
    and_(
        ServiceRequestItem.request_id == ServiceRequest.id,
        ServiceRequestItem.tenant_id == ServiceRequest.tenant_id,
    )
)
#: Tiket tanpa alat sama sekali.
_NO_ITEMS = ~_HAS_ITEMS

#: Minutes in one day — used as the upper bound of an all-day schedule.
_MINUTES_PER_DAY = 24 * 60


def time_bounds(start: time | None, end: time | None) -> tuple[int, int]:
    """Rentang menit dalam satu hari; ``None`` berarti seluruh hari."""
    start_minute = start.hour * 60 + start.minute if start is not None else 0
    end_minute = end.hour * 60 + end.minute if end is not None else _MINUTES_PER_DAY
    if end_minute <= start_minute:
        # Jadwal tanpa jam akhir yang masuk akal diperlakukan seharian.
        start_minute, end_minute = 0, _MINUTES_PER_DAY
    return start_minute, end_minute


def time_ranges_overlap(
    start_a: time | None,
    end_a: time | None,
    start_b: time | None,
    end_b: time | None,
) -> bool:
    """Apakah dua rentang waktu (batas awal ikut, batas akhir tidak) bertabrakan."""
    a_start, a_end = time_bounds(start_a, end_a)
    b_start, b_end = time_bounds(start_b, end_b)
    return a_start < b_end and b_start < a_end


def view_filters(view: str | None) -> list[ColumnElement[bool]]:
    """Kondisi SQL untuk tab status cepat (sama dengan `matchesStatusTab` di desain).

    - ``PENDING``      — masih menunggu verifikasi dosen.
    - ``APPROVED_READY`` — disetujui dan alat belum diambil / praktikum belum selesai.
    - ``ONGOING``      — alat sudah diambil dan belum dikembalikan.
    - ``ISSUE``        — masih ada tanggungan atau pengembalian tidak lengkap.
    - ``CLOSED``       — ditolak, dibatalkan, atau selesai (alat kembali + komplit).
    """
    if not view or view == "ALL":
        return []
    if view == "PENDING":
        return [ServiceRequest.approval_status == APPROVAL_PENDING]
    if view == "APPROVED_READY":
        return [
            ServiceRequest.approval_status == APPROVAL_APPROVED,
            or_(
                and_(ServiceRequest.pickup_status == PICKUP_NOT_TAKEN, _HAS_ITEMS),
                and_(_NO_ITEMS, ServiceRequest.practicum_completed.is_(False)),
                and_(
                    ServiceRequest.pickup_status == PICKUP_NOT_REQUIRED,
                    ServiceRequest.practicum_completed.is_(False),
                ),
            ),
        ]
    if view == "ONGOING":
        return [
            ServiceRequest.approval_status == APPROVAL_APPROVED,
            ServiceRequest.pickup_status == PICKUP_TAKEN,
            ServiceRequest.return_status == RETURN_NOT_RETURNED,
        ]
    if view == "ISSUE":
        return [
            or_(
                ServiceRequest.liability_status == LIABILITY_PENDING,
                ServiceRequest.return_status == RETURN_INCOMPLETE,
            )
        ]
    if view == "CLOSED":
        return [
            or_(
                ServiceRequest.approval_status.in_((APPROVAL_REJECTED, APPROVAL_CANCELLED)),
                and_(
                    ServiceRequest.return_status == RETURN_COMPLETE,
                    ServiceRequest.liability_status == LIABILITY_COMPLETE,
                ),
                and_(_NO_ITEMS, ServiceRequest.practicum_completed.is_(True)),
            )
        ]
    return []


def tool_status_filters(tool_status: str | None) -> list[ColumnElement[bool]]:
    """Kondisi SQL untuk dropdown "Status Alat"."""
    if not tool_status or tool_status == "ALL":
        return []
    if tool_status == "not_taken":
        return [
            and_(ServiceRequest.pickup_status == PICKUP_NOT_TAKEN, _HAS_ITEMS),
        ]
    if tool_status == "taken":
        return [
            and_(ServiceRequest.pickup_status == PICKUP_TAKEN, _HAS_ITEMS),
        ]
    if tool_status == "not_required":
        return [ServiceRequest.pickup_status == PICKUP_NOT_REQUIRED]
    if tool_status == "not_returned":
        return [
            and_(ServiceRequest.return_status == RETURN_NOT_RETURNED, _HAS_ITEMS),
        ]
    if tool_status == "returned_incomplete":
        return [ServiceRequest.return_status == RETURN_INCOMPLETE]
    if tool_status == "returned_complete":
        return [ServiceRequest.return_status == RETURN_COMPLETE]
    if tool_status == "no_tools":
        # "Tanpa alat": tiket tanpa item sama sekali ATAU ditandai "Tanpa Alat".
        return [
            or_(
                _NO_ITEMS,
                ServiceRequest.pickup_status == PICKUP_NOT_REQUIRED,
            )
        ]
    return []


class ServiceRequestRepository:
    """Database access for tickets, items, and their tracing timeline."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # -------------------------------------------------------- service types

    async def list_service_types(
        self,
        tenant_id: uuid.UUID,
        *,
        category: str | None = None,
        is_active: bool | None = True,
    ) -> list[ServiceType]:
        filters = [
            ServiceType.tenant_id == tenant_id,
            ServiceType.deleted_at.is_(None),
        ]
        if category:
            filters.append(ServiceType.category == category)
        if is_active is not None:
            filters.append(ServiceType.is_active == is_active)
        stmt = select(ServiceType).where(*filters).order_by(
            ServiceType.category, ServiceType.code, ServiceType.sub_type
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_service_type(
        self, tenant_id: uuid.UUID, service_type_id: uuid.UUID
    ) -> ServiceType | None:
        stmt = select(ServiceType).where(
            ServiceType.id == service_type_id,
            ServiceType.tenant_id == tenant_id,
            ServiceType.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_service_type_by_code(
        self, tenant_id: uuid.UUID, code: str, sub_type: str | None = None
    ) -> ServiceType | None:
        stmt = select(ServiceType).where(
            ServiceType.tenant_id == tenant_id,
            ServiceType.code == code.strip().upper(),
            ServiceType.deleted_at.is_(None),
        )
        if sub_type:
            stmt = stmt.where(ServiceType.sub_type == sub_type)
        return (await self.db.execute(stmt)).scalars().first()

    # ------------------------------------------------------------- requests

    async def list_requests(
        self,
        tenant_id: uuid.UUID,
        *,
        category: str | None = None,
        status: str | None = None,
        service_code: str | None = None,
        search: str | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
        requester_user_id: uuid.UUID | None = None,
        view: str | None = None,
        tool_status: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[tuple[ServiceRequest, str | None]], int]:
        filters = [
            ServiceRequest.tenant_id == tenant_id,
            ServiceRequest.deleted_at.is_(None),
        ]
        if category:
            filters.append(ServiceRequest.category == category)
        if status:
            filters.append(ServiceRequest.status == status)
        if service_code:
            filters.append(ServiceRequest.service_code == service_code.strip().upper())
        if date_from:
            # Tiket tanpa jadwal (mis. surat bebas tanggungan) tetap ditampilkan.
            filters.append(
                or_(
                    ServiceRequest.scheduled_date.is_(None),
                    ServiceRequest.scheduled_date >= date_from,
                )
            )
        if date_to:
            filters.append(
                or_(
                    ServiceRequest.scheduled_date.is_(None),
                    ServiceRequest.scheduled_date <= date_to,
                )
            )
        if requester_user_id is not None:
            filters.append(ServiceRequest.requester_user_id == requester_user_id)
        if search:
            pattern = f"%{search.lower()}%"
            filters.append(
                func.lower(ServiceRequest.ticket_code).like(pattern)
                | func.lower(ServiceRequest.letter_no).like(pattern)
                | func.lower(ServiceRequest.applicant_name).like(pattern)
                | func.lower(ServiceRequest.applicant_id).like(pattern)
                | func.lower(ServiceRequest.title).like(pattern)
                | func.lower(ServiceRequest.service_label).like(pattern)
            )
        filters.extend(view_filters(view))
        filters.extend(tool_status_filters(tool_status))

        total_stmt = select(func.count()).select_from(ServiceRequest).where(*filters)
        total = int((await self.db.execute(total_stmt)).scalar_one())

        stmt = (
            select(ServiceRequest, Room.name)
            .outerjoin(Room, Room.id == ServiceRequest.room_id)
            .where(*filters)
            .order_by(ServiceRequest.submitted_at.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = list((await self.db.execute(stmt)).all())
        return rows, total

    async def get_request(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> tuple[ServiceRequest, str | None] | None:
        stmt = (
            select(ServiceRequest, Room.name)
            .outerjoin(Room, Room.id == ServiceRequest.room_id)
            .where(
                ServiceRequest.id == request_id,
                ServiceRequest.tenant_id == tenant_id,
                ServiceRequest.deleted_at.is_(None),
            )
        )
        return (await self.db.execute(stmt)).one_or_none()

    async def get_request_by_ticket(
        self, tenant_id: uuid.UUID, ticket_code: str
    ) -> ServiceRequest | None:
        stmt = select(ServiceRequest).where(
            ServiceRequest.tenant_id == tenant_id,
            ServiceRequest.ticket_code == ticket_code.strip().upper(),
            ServiceRequest.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def ticket_code_exists(self, tenant_id: uuid.UUID, ticket_code: str) -> bool:
        """Apakah nomor tiket sudah dipakai pada tenant ini."""
        stmt = select(func.count()).select_from(ServiceRequest).where(
            ServiceRequest.tenant_id == tenant_id,
            ServiceRequest.ticket_code == ticket_code,
        )
        return int((await self.db.execute(stmt)).scalar_one()) > 0

    async def find_room_conflicts(
        self,
        tenant_id: uuid.UUID,
        *,
        room_id: uuid.UUID,
        scheduled_date: date,
        scheduled_start: time | None = None,
        scheduled_end: time | None = None,
        exclude_request_id: uuid.UUID | None = None,
    ) -> list[ServiceRequest]:
        """Tiket lain yang memegang ruang & jam yang sama.

        Hanya tiket berstatus "approved"/"picked_up" yang dianggap memegang
        jadwal ruang — tiket yang masih menunggu verifikasi belum mengunci
        ruang (kunci diberikan saat persetujuan).
        """
        filters = [
            ServiceRequest.tenant_id == tenant_id,
            ServiceRequest.room_id == room_id,
            ServiceRequest.scheduled_date == scheduled_date,
            ServiceRequest.status.in_(ROOM_HOLDING_STATUSES),
            ServiceRequest.deleted_at.is_(None),
        ]
        if exclude_request_id is not None:
            filters.append(ServiceRequest.id != exclude_request_id)
        stmt = select(ServiceRequest).where(*filters)
        rows = list((await self.db.execute(stmt)).scalars().all())
        return [
            row
            for row in rows
            if time_ranges_overlap(
                scheduled_start,
                scheduled_end,
                row.scheduled_start,
                row.scheduled_end,
            )
        ]

    async def find_room_blocks(
        self,
        tenant_id: uuid.UUID,
        *,
        room_id: uuid.UUID,
        scheduled_date: date,
        scheduled_start: time | None = None,
        scheduled_end: time | None = None,
    ) -> list[RoomBlock]:
        """Blokir ruang (libur/perawatan/ujian) yang beririsan dengan jadwal."""
        day_start = datetime.combine(scheduled_date, time.min, tzinfo=UTC)
        day_end = datetime.combine(scheduled_date, time.max, tzinfo=UTC)
        if scheduled_start is not None:
            window_start = datetime.combine(scheduled_date, scheduled_start, tzinfo=UTC)
        else:
            window_start = day_start
        if scheduled_end is not None:
            window_end = datetime.combine(scheduled_date, scheduled_end, tzinfo=UTC)
        else:
            window_end = day_end
        if window_end <= window_start:
            window_start, window_end = day_start, day_end

        stmt = select(RoomBlock).where(
            RoomBlock.tenant_id == tenant_id,
            RoomBlock.room_id == room_id,
            RoomBlock.starts_at < window_end,
            RoomBlock.ends_at > window_start,
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def count_tickets_by_category(
        self,
        tenant_id: uuid.UUID,
        requester_user_id: uuid.UUID | None = None,
    ) -> dict[str, int]:
        filters = [
            ServiceRequest.tenant_id == tenant_id,
            ServiceRequest.deleted_at.is_(None),
        ]
        if requester_user_id is not None:
            filters.append(ServiceRequest.requester_user_id == requester_user_id)
        stmt = (
            select(ServiceRequest.category, func.count())
            .where(*filters)
            .group_by(ServiceRequest.category)
        )
        rows = (await self.db.execute(stmt)).all()
        counts = {CATEGORY_KEYS[0]: 0, CATEGORY_KEYS[1]: 0}
        for category, total in rows:
            if category in counts:
                counts[category] = int(total)
        counts["all"] = sum(counts.values())
        return counts

    async def count_requests_by_status(
        self,
        tenant_id: uuid.UUID,
        requester_user_id: uuid.UUID | None = None,
    ) -> dict[str, int]:
        filters = [
            ServiceRequest.tenant_id == tenant_id,
            ServiceRequest.deleted_at.is_(None),
        ]
        if requester_user_id is not None:
            filters.append(ServiceRequest.requester_user_id == requester_user_id)
        stmt = (
            select(ServiceRequest.status, func.count())
            .where(*filters)
            .group_by(ServiceRequest.status)
        )
        rows = (await self.db.execute(stmt)).all()
        return {status: int(total) for status, total in rows}

    async def count_requests_by_view(
        self,
        tenant_id: uuid.UUID,
        *,
        category: str | None = None,
        requester_user_id: uuid.UUID | None = None,
    ) -> dict[str, int]:
        """Hitungan tiap tab status cepat untuk satu kategori."""
        base = [
            ServiceRequest.tenant_id == tenant_id,
            ServiceRequest.deleted_at.is_(None),
        ]
        if category:
            base.append(ServiceRequest.category == category)
        if requester_user_id is not None:
            base.append(ServiceRequest.requester_user_id == requester_user_id)

        counts: dict[str, int] = {}
        for view in VIEW_KEYS:
            stmt = (
                select(func.count())
                .select_from(ServiceRequest)
                .where(*base, *view_filters(view))
            )
            counts[view] = int((await self.db.execute(stmt)).scalar_one())
        return counts

    # ---------------------------------------------------------------- items

    async def list_items(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> list[ServiceRequestItem]:
        stmt = (
            select(ServiceRequestItem)
            .where(
                ServiceRequestItem.tenant_id == tenant_id,
                ServiceRequestItem.request_id == request_id,
            )
            .order_by(ServiceRequestItem.created_at)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_item(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID, item_id: uuid.UUID
    ) -> ServiceRequestItem | None:
        stmt = select(ServiceRequestItem).where(
            ServiceRequestItem.id == item_id,
            ServiceRequestItem.tenant_id == tenant_id,
            ServiceRequestItem.request_id == request_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_item_units(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> list[ServiceRequestItemUnit]:
        """Unit inventaris yang dikunci oleh sebuah pengajuan."""
        stmt = (
            select(ServiceRequestItemUnit)
            .where(
                ServiceRequestItemUnit.tenant_id == tenant_id,
                ServiceRequestItemUnit.request_id == request_id,
            )
            .order_by(ServiceRequestItemUnit.created_at)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    # ------------------------------------------------------------ assignees

    async def list_assignees(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> list[ServiceRequestAssignee]:
        stmt = (
            select(ServiceRequestAssignee)
            .where(
                ServiceRequestAssignee.tenant_id == tenant_id,
                ServiceRequestAssignee.request_id == request_id,
            )
            .order_by(ServiceRequestAssignee.created_at)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    # ------------------------------------------------------------- members

    async def list_members(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> list[ServiceRequestMember]:
        stmt = (
            select(ServiceRequestMember)
            .where(
                ServiceRequestMember.tenant_id == tenant_id,
                ServiceRequestMember.request_id == request_id,
            )
            .order_by(ServiceRequestMember.created_at)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    # ------------------------------------------------------ approval tokens

    async def add_approval_token(
        self,
        tenant_id: uuid.UUID,
        request_id: uuid.UUID,
        *,
        token: str,
        action: str,
        expires_at: datetime,
    ) -> ServiceRequestApprovalToken:
        """Buat token persetujuan satu-klik untuk satu tiket."""
        row = ServiceRequestApprovalToken(
            tenant_id=tenant_id,
            request_id=request_id,
            token=token,
            action=action,
            expires_at=expires_at,
        )
        self.db.add(row)
        await self.db.flush()
        return row

    async def get_approval_token(
        self, tenant_id: uuid.UUID, token: str
    ) -> ServiceRequestApprovalToken | None:
        stmt = select(ServiceRequestApprovalToken).where(
            ServiceRequestApprovalToken.tenant_id == tenant_id,
            ServiceRequestApprovalToken.token == token.strip(),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    # ------------------------------------------------------------ timeline

    async def list_timeline(
        self,
        tenant_id: uuid.UUID,
        request_id: uuid.UUID,
        *,
        public_only: bool = False,
    ) -> list[ServiceRequestTimeline]:
        stmt = select(ServiceRequestTimeline).where(
            ServiceRequestTimeline.tenant_id == tenant_id,
            ServiceRequestTimeline.request_id == request_id,
        )
        if public_only:
            stmt = stmt.where(ServiceRequestTimeline.visibility == "public")
        stmt = stmt.order_by(ServiceRequestTimeline.created_at)
        return list((await self.db.execute(stmt)).scalars().all())

    async def list_requests_with_items(
        self, tenant_id: uuid.UUID, request_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, list[ServiceRequestItem]]:
        """Ambil item untuk banyak tiket sekaligus (menghindari N+1)."""
        if not request_ids:
            return {}
        stmt = select(ServiceRequestItem).where(
            ServiceRequestItem.tenant_id == tenant_id,
            ServiceRequestItem.request_id.in_(request_ids),
        )
        grouped: dict[uuid.UUID, list[ServiceRequestItem]] = {rid: [] for rid in request_ids}
        for row in (await self.db.execute(stmt)).scalars().all():
            grouped.setdefault(row.request_id, []).append(row)
        return grouped
