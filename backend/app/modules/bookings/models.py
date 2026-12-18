"""Tenant-scoped models for the booking module (peminjaman ruang & alat).

Tiga tabel:

``Booking``
    Tiket peminjaman: satu ruang dan/atau sekumpulan unit alat yang dipakai
    pada satu rentang waktu. Tiket ini memegang slot waktu (anti-bentrok) dan
    mencatat alur logistik: serah terima, pengembalian, dan tanggungan.

``BookingResource``
    Baris sumber daya yang dipinjam (ruang, unit alat, atau stok). Rentang
    waktu didenormalisasi ke baris ini supaya PostgreSQL bisa menolak dua
    peminjaman yang tumpang tindih lewat exclusion constraint GiST.

``BookingResourceRevision``
    Log perubahan sumber daya saat praktikum berjalan (alat ditambahkan,
    dikurangi, atau qty-nya direvisi).
"""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, SoftDeleteMixin, TenantMixin, TimestampMixin, UUIDMixin

# Modul model lain yang dirujuk foreign key — diimpor agar tabel target
# selalu terdaftar di metadata saat modul bookings dipakai sendirian.
from app.modules.assets import models as _assets_models  # noqa: F401
from app.modules.letters import models as _letters_models  # noqa: F401
from app.modules.org_units import models as _org_units_models  # noqa: F401
from app.modules.practicums import models as _practicums_models  # noqa: F401
from app.modules.rooms import models as _rooms_models  # noqa: F401
from app.modules.users import models as _users_models  # noqa: F401

# ----------------------------------------------------------- status tiket

#: Tiket dibuat dan slot waktu masih dipegang, belum diserahkan.
BOOKING_RESERVED = "reserved"
#: Alat/ruang sudah diserahkan ke peminjam.
BOOKING_ACTIVE = "active"
#: Semua sumber daya sudah kembali, tiket ditutup.
BOOKING_COMPLETED = "completed"
#: Tiket dibatalkan; slot waktu dilepas.
BOOKING_CANCELLED = "cancelled"
BOOKING_STATUSES = (
    BOOKING_RESERVED,
    BOOKING_ACTIVE,
    BOOKING_COMPLETED,
    BOOKING_CANCELLED,
)

#: Status yang masih memegang slot waktu (belum selesai / belum dibatalkan).
BOOKING_HOLDING_STATUSES = (BOOKING_RESERVED, BOOKING_ACTIVE)

# ------------------------------------------------------- serah terima

HANDOVER_NOT_REQUIRED = "not_required"
HANDOVER_PENDING = "pending"
HANDOVER_TAKEN = "taken"
HANDOVER_STATUSES = (HANDOVER_NOT_REQUIRED, HANDOVER_PENDING, HANDOVER_TAKEN)

# --------------------------------------------------------- pengembalian

RETURN_NOT_RETURNED = "not_returned"
RETURN_COMPLETE = "returned_complete"
RETURN_INCOMPLETE = "returned_incomplete"
RETURN_STATUSES = (RETURN_NOT_RETURNED, RETURN_COMPLETE, RETURN_INCOMPLETE)

# ------------------------------------------------------------ tanggungan

LIABILITY_NONE = "none"
LIABILITY_PENDING = "pending"
LIABILITY_COMPLETE = "complete"
LIABILITY_STATUSES = (LIABILITY_NONE, LIABILITY_PENDING, LIABILITY_COMPLETE)

# ------------------------------------------------------- jenis sumber daya

RESOURCE_ROOM = "room"
RESOURCE_ASSET_UNIT = "asset_unit"
RESOURCE_STOCK = "stock"
RESOURCE_TYPES = (RESOURCE_ROOM, RESOURCE_ASSET_UNIT, RESOURCE_STOCK)

# --------------------------------------------------------------- revisi

REVISION_ADDED = "added"
REVISION_REMOVED = "removed"
REVISION_QUANTITY = "quantity_changed"
REVISION_ACTIONS = (REVISION_ADDED, REVISION_REMOVED, REVISION_QUANTITY)


class Booking(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Satu tiket peminjaman ruang & alat."""

    __tablename__ = "bookings"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_bookings_tenant_id"),
        Index(
            "uq_bookings_tenant_code",
            "tenant_id",
            "code",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index("ix_bookings_tenant_status", "tenant_id", "status"),
        Index("ix_bookings_tenant_requester", "tenant_id", "requester_user_id"),
        Index("ix_bookings_tenant_schedule", "tenant_id", "scheduled_start", "scheduled_end"),
        Index("ix_bookings_tenant_room", "tenant_id", "room_id"),
    )

    code: Mapped[str] = mapped_column(String(30), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    purpose: Mapped[str | None] = mapped_column(Text, nullable=True)

    org_unit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("org_units.id", ondelete="SET NULL"),
        nullable=True,
    )
    room_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("rooms.id", ondelete="SET NULL"),
        nullable=True,
    )
    requester_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    applicant_name: Mapped[str] = mapped_column(String(150), nullable=False)
    applicant_id: Mapped[str | None] = mapped_column(String(50), nullable=True)
    applicant_email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    applicant_phone: Mapped[str | None] = mapped_column(String(30), nullable=True)

    scheduled_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    scheduled_end: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=BOOKING_RESERVED,
        server_default=text("'reserved'"),
    )
    handover_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=HANDOVER_PENDING,
        server_default=text("'pending'"),
    )
    handover_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    handed_over_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    return_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=RETURN_NOT_RETURNED,
        server_default=text("'not_returned'"),
    )
    returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    return_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    liability_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=LIABILITY_NONE,
        server_default=text("'none'"),
    )
    liability_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    #: Modul praktikum sumber (isi tiket diisi otomatis dari modul ini).
    practicum_module_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("practicum_modules.id", ondelete="SET NULL"),
        nullable=True,
    )
    #: Surat yang dibuat otomatis untuk peminjaman di luar jam kerja.
    overtime_letter_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("letters.id", ondelete="SET NULL"),
        nullable=True,
    )
    #: True bila deskripsi diambil otomatis dari modul praktikum.
    auto_description: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class BookingResource(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Satu sumber daya (ruang / unit alat / stok) yang dipegang sebuah tiket."""

    __tablename__ = "booking_resources"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_booking_resources_tenant_id"),
        Index("ix_booking_resources_tenant_booking", "tenant_id", "booking_id"),
        Index("ix_booking_resources_tenant_room", "tenant_id", "room_id"),
        Index("ix_booking_resources_tenant_unit", "tenant_id", "asset_unit_id"),
        Index("ix_booking_resources_tenant_window", "tenant_id", "starts_at", "ends_at"),
    )

    booking_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("bookings.id", ondelete="CASCADE"),
        nullable=False,
    )
    resource_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=RESOURCE_ROOM,
        server_default=text("'room'"),
    )

    room_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=True,
    )
    asset_unit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("asset_units.id", ondelete="CASCADE"),
        nullable=True,
    )
    asset_item_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("asset_items.id", ondelete="SET NULL"),
        nullable=True,
    )
    asset_stock_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("asset_stocks.id", ondelete="SET NULL"),
        nullable=True,
    )

    item_name: Mapped[str] = mapped_column(String(200), nullable=False)
    item_code: Mapped[str | None] = mapped_column(String(60), nullable=True)
    quantity: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        nullable=False,
        default=Decimal("1"),
        server_default=text("1"),
    )

    #: Jendela waktu lokal (denormalisasi dari tiket) — dipakai exclusion constraint.
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    #: ``held`` = masih memegang slot; ``released`` = dilepas; ``returned`` = sudah kembali.
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="held",
        server_default=text("'held'"),
    )
    #: Syarat kondisi saat serah terima.
    condition_required: Mapped[str | None] = mapped_column(String(20), nullable=True)
    #: Kondisi tercatat saat pengembalian.
    condition_on_return: Mapped[str | None] = mapped_column(String(20), nullable=True)

    handover_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=HANDOVER_PENDING,
        server_default=text("'pending'"),
    )
    handover_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    handed_over_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    return_completeness: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=RETURN_NOT_RETURNED,
        server_default=text("'not_returned'"),
    )
    returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    returned_qty: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)

    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class BookingResourceRevision(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Log perubahan sumber daya di tengah praktikum."""

    __tablename__ = "booking_resource_revisions"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_booking_resource_revisions_tenant_id"),
        Index("ix_booking_resource_revisions_tenant_booking", "tenant_id", "booking_id"),
    )

    booking_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("bookings.id", ondelete="CASCADE"),
        nullable=False,
    )
    resource_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("booking_resources.id", ondelete="SET NULL"),
        nullable=True,
    )
    action: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=REVISION_ADDED,
        server_default=text("'added'"),
    )
    item_name: Mapped[str] = mapped_column(String(200), nullable=False)
    quantity: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_by_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
