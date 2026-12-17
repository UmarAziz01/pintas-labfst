"""Request & response DTOs for the assets (inventory) module."""

import uuid
from datetime import date
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field

TrackingMode = Literal["individual", "quantity", "consumable"]
LifecycleStatus = Literal[
    "available", "reserved", "borrowed", "in_repair", "disposed", "lost"
]
ConditionStatus = Literal["good", "light_damage", "heavy_damage", "lost"]
StockPool = Literal["praktikum", "penelitian"]
StockStatus = Literal[
    "available", "partially_borrowed", "low_stock", "out_of_stock", "has_damaged"
]
ChangeType = Literal[
    "stock_in",
    "stock_out",
    "adjustment",
    "transfer_in",
    "transfer_out",
    "opname",
    "loan_out",
    "loan_return",
]


# ------------------------------------------------------------------ categories


class CategoryCreateRequest(BaseModel):
    """Create an asset category."""

    code: str = Field(min_length=1, max_length=30)
    name: str = Field(min_length=1, max_length=100)
    parent_id: uuid.UUID | None = None


class CategoryUpdateRequest(BaseModel):
    """Update an asset category."""

    code: str | None = Field(default=None, min_length=1, max_length=30)
    name: str | None = Field(default=None, min_length=1, max_length=100)
    parent_id: uuid.UUID | None = None


class CategoryOut(BaseModel):
    """A category with its parent name and item count."""

    id: str
    tenant_id: str
    parent_id: str | None = None
    parent_name: str | None = None
    code: str
    name: str
    item_count: int = 0


# ------------------------------------------------------------------- locations


class LocationCreateRequest(BaseModel):
    """Create a physical storage location."""

    code: str = Field(min_length=1, max_length=30)
    name: str = Field(min_length=1, max_length=150)
    org_unit_id: uuid.UUID | None = None
    room_id: uuid.UUID | None = None


class LocationUpdateRequest(BaseModel):
    """Update a storage location."""

    code: str | None = Field(default=None, min_length=1, max_length=30)
    name: str | None = Field(default=None, min_length=1, max_length=150)
    org_unit_id: uuid.UUID | None = None
    room_id: uuid.UUID | None = None


class LocationOut(BaseModel):
    """A storage location with owning unit and room names."""

    id: str
    tenant_id: str
    org_unit_id: str | None = None
    org_unit_name: str | None = None
    room_id: str | None = None
    room_name: str | None = None
    code: str
    name: str
    unit_count: int = 0


# ----------------------------------------------------------------------- items


class ItemCreateRequest(BaseModel):
    """Create a catalogue entry."""

    category_id: uuid.UUID
    code: str | None = Field(default=None, max_length=60)
    name: str = Field(min_length=1, max_length=150)
    brand: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=100)
    description: str | None = None
    tracking_mode: TrackingMode = "individual"
    pool: StockPool = "penelitian"
    unit_name: str | None = Field(default=None, max_length=30)
    min_stock_threshold: Decimal | None = Field(default=None, ge=0)
    is_loanable: bool = False
    loan_rules: dict[str, Any] = Field(default_factory=dict)
    is_active: bool = True


class ItemUpdateRequest(BaseModel):
    """Update a catalogue entry."""

    category_id: uuid.UUID | None = None
    code: str | None = Field(default=None, max_length=60)
    name: str | None = Field(default=None, min_length=1, max_length=150)
    brand: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=100)
    description: str | None = None
    tracking_mode: TrackingMode | None = None
    pool: StockPool | None = None
    unit_name: str | None = Field(default=None, max_length=30)
    min_stock_threshold: Decimal | None = Field(default=None, ge=0)
    is_loanable: bool | None = None
    loan_rules: dict[str, Any] | None = None
    is_active: bool | None = None


class ItemOut(BaseModel):
    """A catalogue entry with its category, unit count and total stock."""

    id: str
    tenant_id: str
    category_id: str
    category_name: str | None = None
    code: str | None = None
    name: str
    brand: str | None = None
    model: str | None = None
    description: str | None = None
    tracking_mode: TrackingMode
    pool: StockPool = "penelitian"
    unit_name: str | None = None
    min_stock_threshold: float | None = None
    is_loanable: bool = False
    loan_rules: dict[str, Any] = Field(default_factory=dict)
    is_active: bool = True
    unit_count: int = 0
    stock_quantity: float = 0.0
    available_qty: float = 0.0
    borrowed_qty: float = 0.0
    damaged_qty: float = 0.0
    stock_status: StockStatus = "available"
    created_at: str | None = None
    updated_at: str | None = None


# ----------------------------------------------------------------------- units


class UnitCreateRequest(BaseModel):
    """Create a physically tracked unit."""

    item_id: uuid.UUID
    location_id: uuid.UUID
    asset_code: str | None = Field(default=None, max_length=100)
    serial_number: str | None = Field(default=None, max_length=100)
    lifecycle_status: LifecycleStatus = "available"
    condition_status: ConditionStatus = "good"
    purchase_date: date | None = None
    purchase_price: Decimal | None = Field(default=None, ge=0)
    supplier: str | None = Field(default=None, max_length=150)
    funding_source: str | None = Field(default=None, max_length=100)
    warranty_expires_at: date | None = None
    useful_life_years: int | None = Field(default=None, ge=0, le=100)
    notes: str | None = None


class UnitUpdateRequest(BaseModel):
    """Update a physically tracked unit."""

    item_id: uuid.UUID | None = None
    location_id: uuid.UUID | None = None
    asset_code: str | None = Field(default=None, max_length=100)
    serial_number: str | None = Field(default=None, max_length=100)
    lifecycle_status: LifecycleStatus | None = None
    condition_status: ConditionStatus | None = None
    purchase_date: date | None = None
    purchase_price: Decimal | None = Field(default=None, ge=0)
    supplier: str | None = Field(default=None, max_length=150)
    funding_source: str | None = Field(default=None, max_length=100)
    warranty_expires_at: date | None = None
    useful_life_years: int | None = Field(default=None, ge=0, le=100)
    notes: str | None = None


class UnitOut(BaseModel):
    """A physical unit with item and location names."""

    id: str
    tenant_id: str
    item_id: str
    item_name: str | None = None
    location_id: str
    location_name: str | None = None
    asset_code: str | None = None
    serial_number: str | None = None
    lifecycle_status: LifecycleStatus
    condition_status: ConditionStatus
    purchase_date: str | None = None
    purchase_price: float | None = None
    supplier: str | None = None
    funding_source: str | None = None
    warranty_expires_at: str | None = None
    useful_life_years: int | None = None
    notes: str | None = None
    created_at: str | None = None
    updated_at: str | None = None


# ---------------------------------------------------------------------- stocks


class StockCreateRequest(BaseModel):
    """Create a stock row for an item at a location."""

    item_id: uuid.UUID
    location_id: uuid.UUID
    quantity: Decimal = Field(default=Decimal("0"), ge=0)
    notes: str | None = None


class StockAdjustRequest(BaseModel):
    """Mutate the quantity of a stock row and record it in the ledger."""

    change_type: ChangeType = "adjustment"
    quantity: Decimal
    notes: str | None = None


class StockOut(BaseModel):
    """A stock row with item and location names."""

    id: str
    tenant_id: str
    item_id: str
    item_name: str | None = None
    unit_name: str | None = None
    location_id: str
    location_name: str | None = None
    quantity: float
    min_stock_threshold: float | None = None
    is_below_threshold: bool = False
    updated_at: str | None = None


class StockLogOut(BaseModel):
    """One entry of the append-only stock ledger."""

    id: str
    stock_id: str
    actor_id: str | None
    change_type: ChangeType
    quantity: float
    quantity_after: float
    ref_type: str | None = None
    ref_id: str | None = None
    notes: str | None = None
    created_at: str | None = None
