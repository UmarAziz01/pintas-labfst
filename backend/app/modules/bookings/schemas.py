"""Request DTOs untuk modul bookings (peminjaman ruang & alat)."""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, model_validator

ResourceType = Literal["room", "asset_unit", "stock"]
BookingStatus = Literal["reserved", "active", "completed", "cancelled"]
HandoverStatus = Literal["not_required", "pending", "taken"]
ReturnStatus = Literal["not_returned", "returned_complete", "returned_incomplete"]
LiabilityStatus = Literal["none", "pending", "complete"]
ConditionStatus = Literal["good", "light_damage", "heavy_damage", "lost"]
RevisionAction = Literal["added", "removed", "quantity_changed"]


class BookingResourceInput(BaseModel):
    """Satu sumber daya yang diminta pada tiket peminjaman."""

    resource_type: ResourceType = "room"
    room_id: uuid.UUID | None = None
    asset_unit_id: uuid.UUID | None = None
    asset_item_id: uuid.UUID | None = None
    asset_stock_id: uuid.UUID | None = None
    item_name: str | None = Field(default=None, max_length=200)
    item_code: str | None = Field(default=None, max_length=60)
    quantity: Decimal = Field(default=Decimal("1"), gt=0, le=999999)
    condition_required: ConditionStatus | None = None
    notes: str | None = None

    @model_validator(mode="after")
    def _check_target(self) -> "BookingResourceInput":
        if self.resource_type == "room" and not self.room_id:
            raise ValueError("room_id wajib diisi untuk sumber daya tipe room.")
        if self.resource_type == "asset_unit" and not self.asset_unit_id:
            raise ValueError("asset_unit_id wajib diisi untuk sumber daya tipe asset_unit.")
        if self.resource_type == "stock" and not self.asset_stock_id:
            raise ValueError("asset_stock_id wajib diisi untuk sumber daya tipe stock.")
        return self


class BookingCreateRequest(BaseModel):
    """Buat tiket peminjaman baru."""

    title: str = Field(min_length=1, max_length=200)
    purpose: str | None = None
    org_unit_id: uuid.UUID | None = None
    room_id: uuid.UUID | None = None
    requester_user_id: uuid.UUID | None = None
    applicant_name: str = Field(min_length=1, max_length=150)
    applicant_id: str | None = Field(default=None, max_length=50)
    applicant_email: str | None = Field(default=None, max_length=200)
    applicant_phone: str | None = Field(default=None, max_length=30)
    scheduled_start: datetime
    scheduled_end: datetime
    practicum_module_id: uuid.UUID | None = None
    notes: str | None = None
    resources: list[BookingResourceInput] = Field(default_factory=list)

    @model_validator(mode="after")
    def _check_window(self) -> "BookingCreateRequest":
        if self.scheduled_end <= self.scheduled_start:
            raise ValueError("scheduled_end harus setelah scheduled_start.")
        return self


class BookingHandoverItem(BaseModel):
    """Kondisi satu sumber daya saat serah terima."""

    resource_id: uuid.UUID
    condition: ConditionStatus | None = None
    note: str | None = None


class BookingHandoverRequest(BaseModel):
    """Catat serah terima alat/ruang."""

    note: str | None = None
    items: list[BookingHandoverItem] = Field(default_factory=list)


class BookingReturnItem(BaseModel):
    """Kondisi satu sumber daya saat pengembalian."""

    resource_id: uuid.UUID
    condition: ConditionStatus | None = None
    returned_qty: Decimal | None = Field(default=None, gt=0, le=999999)
    note: str | None = None


class BookingReturnRequest(BaseModel):
    """Catat pengembalian alat/ruang."""

    note: str | None = None
    liability_status: LiabilityStatus | None = None
    liability_note: str | None = None
    items: list[BookingReturnItem] = Field(default_factory=list)


class BookingCancelRequest(BaseModel):
    """Batalkan tiket peminjaman dan lepaskan slot waktu."""

    reason: str | None = None


class BookingRevisionRequest(BaseModel):
    """Revisi sumber daya di tengah praktikum."""

    action: RevisionAction = "added"
    resource_id: uuid.UUID | None = None
    item_name: str | None = Field(default=None, max_length=200)
    asset_unit_id: uuid.UUID | None = None
    asset_item_id: uuid.UUID | None = None
    quantity: Decimal | None = Field(default=None, gt=0, le=999999)
    note: str | None = None
