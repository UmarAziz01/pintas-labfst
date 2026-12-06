"""Tenant-scoped models for laboratory rooms and their blocking calendar."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, SoftDeleteMixin, TenantMixin, TimestampMixin, UUIDMixin

#: Room kinds. `laboratory` is the default for teaching labs.
ROOM_TYPE_LABORATORY = "laboratory"
ROOM_TYPE_CLASSROOM = "classroom"
ROOM_TYPE_MEETING = "meeting"
ROOM_TYPE_OTHER = "other"
ROOM_TYPES = (ROOM_TYPE_LABORATORY, ROOM_TYPE_CLASSROOM, ROOM_TYPE_MEETING, ROOM_TYPE_OTHER)


class Room(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """A bookable space owned by one organizational unit.

    `org_unit_id` is what scopes the room: it decides whose approver signs off on
    a booking and which department tree the room shows up under.
    """

    __tablename__ = "rooms"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_rooms_tenant_id"),
        Index("ix_rooms_tenant_org_unit", "tenant_id", "org_unit_id"),
        Index("ix_rooms_tenant_room_type", "tenant_id", "room_type"),
        # Partial so a soft-deleted room releases its code for reuse.
        Index(
            "uq_rooms_tenant_code",
            "tenant_id",
            "code",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    org_unit_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("org_units.id", ondelete="RESTRICT"),
        nullable=False,
    )
    code: Mapped[str] = mapped_column(String(30), nullable=False)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    room_type: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default=ROOM_TYPE_LABORATORY,
        server_default=text("'laboratory'"),
    )
    location: Mapped[str | None] = mapped_column(String(150), nullable=True)
    capacity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    facilities: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    is_bookable: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    approval_flow_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    required_letter_type_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    booking_rules: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )


class RoomBlock(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """A window where the room cannot be booked (holiday, maintenance, exam)."""

    __tablename__ = "room_blocks"
    __table_args__ = (
        Index("ix_room_blocks_tenant_room", "tenant_id", "room_id"),
        Index("ix_room_blocks_room_starts", "room_id", "starts_at"),
    )

    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )


def serialize_room(room: Room, *, org_unit_name: str | None = None) -> dict[str, Any]:
    """Serialize a room row for API responses."""
    return {
        "id": str(room.id),
        "tenant_id": str(room.tenant_id),
        "org_unit_id": str(room.org_unit_id),
        "org_unit_name": org_unit_name,
        "code": room.code,
        "name": room.name,
        "room_type": room.room_type,
        "location": room.location,
        "capacity": room.capacity,
        "facilities": room.facilities or {},
        "is_bookable": room.is_bookable,
        "approval_flow_id": str(room.approval_flow_id) if room.approval_flow_id else None,
        "required_letter_type_id": (
            str(room.required_letter_type_id) if room.required_letter_type_id else None
        ),
        "booking_rules": room.booking_rules or {},
        "is_active": room.is_active,
        "created_at": room.created_at.isoformat() if room.created_at else None,
        "updated_at": room.updated_at.isoformat() if room.updated_at else None,
    }


def serialize_room_block(block: RoomBlock) -> dict[str, Any]:
    """Serialize a room block row for API responses."""
    return {
        "id": str(block.id),
        "room_id": str(block.room_id),
        "starts_at": block.starts_at.isoformat(),
        "ends_at": block.ends_at.isoformat(),
        "reason": block.reason,
        "notes": block.notes,
        "created_at": block.created_at.isoformat() if block.created_at else None,
    }
