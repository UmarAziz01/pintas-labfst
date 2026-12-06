"""Request & response DTOs for the rooms module."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

RoomType = Literal["laboratory", "classroom", "meeting", "other"]


class RoomCreateRequest(BaseModel):
    """Create a bookable room under an organizational unit."""

    org_unit_id: uuid.UUID
    code: str = Field(min_length=1, max_length=30)
    name: str = Field(min_length=1, max_length=150)
    room_type: RoomType = "laboratory"
    location: str | None = Field(default=None, max_length=150)
    capacity: int | None = Field(default=None, ge=1, le=1000)
    facilities: dict[str, Any] = Field(default_factory=dict)
    is_bookable: bool = True
    approval_flow_id: uuid.UUID | None = None
    required_letter_type_id: uuid.UUID | None = None
    booking_rules: dict[str, Any] = Field(default_factory=dict)
    is_active: bool = True


class RoomUpdateRequest(BaseModel):
    """Update the mutable fields of a room."""

    org_unit_id: uuid.UUID | None = None
    code: str | None = Field(default=None, min_length=1, max_length=30)
    name: str | None = Field(default=None, min_length=1, max_length=150)
    room_type: RoomType | None = None
    location: str | None = Field(default=None, max_length=150)
    capacity: int | None = Field(default=None, ge=1, le=1000)
    facilities: dict[str, Any] | None = None
    is_bookable: bool | None = None
    approval_flow_id: uuid.UUID | None = None
    required_letter_type_id: uuid.UUID | None = None
    booking_rules: dict[str, Any] | None = None
    is_active: bool | None = None


class RoomOut(BaseModel):
    """A single room with its owning unit's name."""

    id: str
    tenant_id: str
    org_unit_id: str
    org_unit_name: str | None = None
    code: str
    name: str
    room_type: RoomType
    location: str | None = None
    capacity: int | None = None
    facilities: dict[str, Any] = Field(default_factory=dict)
    is_bookable: bool = True
    approval_flow_id: str | None = None
    required_letter_type_id: str | None = None
    booking_rules: dict[str, Any] = Field(default_factory=dict)
    is_active: bool = True
    created_at: datetime | None = None
    updated_at: datetime | None = None


class RoomBlockCreateRequest(BaseModel):
    """Block a room for a time window."""

    starts_at: datetime
    ends_at: datetime
    reason: str | None = Field(default=None, max_length=255)
    notes: str | None = None


class RoomBlockOut(BaseModel):
    """A single blocking window."""

    id: str
    room_id: str
    starts_at: datetime
    ends_at: datetime
    reason: str | None = None
    notes: str | None = None
    created_at: datetime | None = None
