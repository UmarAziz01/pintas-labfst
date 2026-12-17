"""Tenant-scoped models for the inventory module (materials & equipment).

Four layers, matching the design in `note/db-schema-v1.dbml`:

``AssetCategory``
    Hierarchical catalogue of *kinds* of goods ("Peralatan Laboratorium").

``AssetItem``
    A catalogue entry — one row per type of material or equipment. This is
    what people mean by "katalog alat".

``AssetUnit``
    A physical, individually tracked unit of an item (serial number, asset
    code, condition, purchase data). Only used when the item's
    ``tracking_mode`` is ``individual``.

``AssetStock`` / ``AssetStockLog``
    Quantity tracked per item per storage location, plus an append-only
    ledger of every mutation. Used for consumables and bulk materials.

``StorageLocation``
    Where goods physically live (a lab, a cabinet, a central warehouse).
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, SoftDeleteMixin, TenantMixin, TimestampMixin, UUIDMixin

#: How an item's physical presence is tracked.
TRACKING_INDIVIDUAL = "individual"
TRACKING_QUANTITY = "quantity"
TRACKING_CONSUMABLE = "consumable"
TRACKING_MODES = (TRACKING_INDIVIDUAL, TRACKING_QUANTITY, TRACKING_CONSUMABLE)

#: Lifecycle of a physical unit.
LIFECYCLE_AVAILABLE = "available"
LIFECYCLE_RESERVED = "reserved"
LIFECYCLE_BORROWED = "borrowed"
LIFECYCLE_IN_REPAIR = "in_repair"
LIFECYCLE_DISPOSED = "disposed"
LIFECYCLE_LOST = "lost"
LIFECYCLE_STATUSES = (
    LIFECYCLE_AVAILABLE,
    LIFECYCLE_RESERVED,
    LIFECYCLE_BORROWED,
    LIFECYCLE_IN_REPAIR,
    LIFECYCLE_DISPOSED,
    LIFECYCLE_LOST,
)

#: Physical condition of a unit — separate from lifecycle on purpose.
CONDITION_GOOD = "good"
CONDITION_LIGHT_DAMAGE = "light_damage"
CONDITION_HEAVY_DAMAGE = "heavy_damage"
#: Unit hilang (tidak kembali sama sekali) — dipakai saat pengembalian alat.
CONDITION_LOST = "lost"
CONDITION_STATUSES = (
    CONDITION_GOOD,
    CONDITION_LIGHT_DAMAGE,
    CONDITION_HEAVY_DAMAGE,
    CONDITION_LOST,
)

#: Stock pool — pemisahan stok antara kebutuhan Praktikum dan Penelitian.
POOL_PRACTICUM = "praktikum"
POOL_RESEARCH = "penelitian"
POOLS = (POOL_PRACTICUM, POOL_RESEARCH)

#: Status barang turunan dari kombinasi stok & unit fisik.
STATUS_AVAILABLE = "available"
STATUS_PARTIALLY_BORROWED = "partially_borrowed"
STATUS_LOW_STOCK = "low_stock"
STATUS_OUT_OF_STOCK = "out_of_stock"
STATUS_HAS_DAMAGED = "has_damaged"
STOCK_STATUSES = (
    STATUS_AVAILABLE,
    STATUS_PARTIALLY_BORROWED,
    STATUS_LOW_STOCK,
    STATUS_OUT_OF_STOCK,
    STATUS_HAS_DAMAGED,
)

#: Stock mutation kinds recorded in the ledger.
CHANGE_STOCK_IN = "stock_in"
CHANGE_STOCK_OUT = "stock_out"
CHANGE_ADJUSTMENT = "adjustment"
CHANGE_TRANSFER_IN = "transfer_in"
CHANGE_TRANSFER_OUT = "transfer_out"
CHANGE_OPNAME = "opname"
CHANGE_LOAN_OUT = "loan_out"
CHANGE_LOAN_RETURN = "loan_return"
CHANGE_TYPES = (
    CHANGE_STOCK_IN,
    CHANGE_STOCK_OUT,
    CHANGE_ADJUSTMENT,
    CHANGE_TRANSFER_IN,
    CHANGE_TRANSFER_OUT,
    CHANGE_OPNAME,
    CHANGE_LOAN_OUT,
    CHANGE_LOAN_RETURN,
)


class AssetCategory(Base, UUIDMixin, TenantMixin, SoftDeleteMixin):
    """Hierarchical category of goods."""

    __tablename__ = "asset_categories"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_asset_categories_tenant_id"),
        Index("ix_asset_categories_tenant_parent", "tenant_id", "parent_id"),
        # Partial so a soft-deleted category releases its code for reuse.
        Index(
            "uq_asset_categories_tenant_code",
            "tenant_id",
            "code",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("asset_categories.id", ondelete="SET NULL"),
        nullable=True,
    )
    code: Mapped[str] = mapped_column(String(30), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)


class StorageLocation(Base, UUIDMixin, TenantMixin, SoftDeleteMixin):
    """A physical place where goods are kept."""

    __tablename__ = "storage_locations"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_storage_locations_tenant_id"),
        Index("ix_storage_locations_tenant_org_unit", "tenant_id", "org_unit_id"),
        Index(
            "uq_storage_locations_tenant_code",
            "tenant_id",
            "code",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    org_unit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("org_units.id", ondelete="RESTRICT"),
        nullable=True,
    )
    room_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("rooms.id", ondelete="SET NULL"),
        nullable=True,
    )
    code: Mapped[str] = mapped_column(String(30), nullable=False)
    name: Mapped[str] = mapped_column(String(150), nullable=False)


class AssetItem(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Catalogue entry: one type of material or equipment."""

    __tablename__ = "asset_items"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_asset_items_tenant_id"),
        Index("ix_asset_items_tenant_category", "tenant_id", "category_id"),
        Index("ix_asset_items_tenant_name", "tenant_id", "name"),
        Index("ix_asset_items_tenant_tracking_mode", "tenant_id", "tracking_mode"),
        Index("ix_asset_items_tenant_pool", "tenant_id", "pool"),
        # Partial so a soft-deleted item releases its code for reuse.
        Index(
            "uq_asset_items_tenant_code",
            "tenant_id",
            "code",
            unique=True,
            postgresql_where=text("code IS NOT NULL AND deleted_at IS NULL"),
        ),
    )

    category_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("asset_categories.id", ondelete="RESTRICT"),
        nullable=False,
    )
    code: Mapped[str | None] = mapped_column(String(60), nullable=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    brand: Mapped[str | None] = mapped_column(String(100), nullable=True)
    model: Mapped[str | None] = mapped_column(String(100), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    tracking_mode: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=TRACKING_INDIVIDUAL,
        server_default=text("'individual'"),
    )
    pool: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=POOL_RESEARCH,
        server_default=text("'penelitian'"),
    )
    unit_name: Mapped[str | None] = mapped_column(String(30), nullable=True)
    min_stock_threshold: Mapped[Decimal | None] = mapped_column(
        Numeric(14, 3), nullable=True
    )
    is_loanable: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    loan_rules: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )


class AssetUnit(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """A physically tracked unit of an ``individual``-tracked item."""

    __tablename__ = "asset_units"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_asset_units_tenant_id"),
        Index("ix_asset_units_tenant_item", "tenant_id", "item_id"),
        Index(
            "ix_asset_units_tenant_location_status",
            "tenant_id",
            "location_id",
            "lifecycle_status",
        ),
        Index("ix_asset_units_tenant_serial", "tenant_id", "serial_number"),
        # Partial: only labelled units compete for the asset code.
        Index(
            "uq_asset_units_tenant_asset_code",
            "tenant_id",
            "asset_code",
            unique=True,
            postgresql_where=text("asset_code IS NOT NULL AND deleted_at IS NULL"),
        ),
    )

    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("asset_items.id", ondelete="RESTRICT"),
        nullable=False,
    )
    location_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("storage_locations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    asset_code: Mapped[str | None] = mapped_column(String(100), nullable=True)
    serial_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    lifecycle_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=LIFECYCLE_AVAILABLE,
        server_default=text("'available'"),
    )
    condition_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=CONDITION_GOOD,
        server_default=text("'good'"),
    )
    purchase_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    purchase_price: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    supplier: Mapped[str | None] = mapped_column(String(150), nullable=True)
    funding_source: Mapped[str | None] = mapped_column(String(100), nullable=True)
    warranty_expires_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    useful_life_years: Mapped[int | None] = mapped_column(Integer, nullable=True)
    disposed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class AssetStock(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Quantity of an item held at one location."""

    __tablename__ = "asset_stocks"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_asset_stocks_tenant_id"),
        Index(
            "uq_stock_item_location",
            "tenant_id",
            "item_id",
            "location_id",
            unique=True,
        ),
    )

    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("asset_items.id", ondelete="RESTRICT"),
        nullable=False,
    )
    location_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("storage_locations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    quantity: Mapped[Decimal] = mapped_column(
        Numeric(14, 3),
        nullable=False,
        default=Decimal("0"),
        server_default=text("0"),
    )


class AssetStockLog(Base, UUIDMixin, TenantMixin):
    """Append-only ledger of every stock mutation."""

    __tablename__ = "asset_stock_logs"
    __table_args__ = (
        Index("ix_asset_stock_logs_tenant_stock_created", "tenant_id", "stock_id", "created_at"),
    )

    stock_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("asset_stocks.id", ondelete="CASCADE"),
        nullable=False,
    )
    #: Pelaku perubahan. Nullable karena mutasi stok yang dipicu sistem
    #: (mis. pengajuan layanan) tidak selalu memiliki	user pemohon.
    actor_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    change_type: Mapped[str] = mapped_column(String(20), nullable=False)
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    quantity_after: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    ref_type: Mapped[str | None] = mapped_column(String(30), nullable=True)
    ref_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

# ------------------------------------------------------------------ serializers


def serialize_category(
    category: AssetCategory, *, parent_name: str | None = None, item_count: int = 0
) -> dict[str, Any]:
    return {
        "id": str(category.id),
        "tenant_id": str(category.tenant_id),
        "parent_id": str(category.parent_id) if category.parent_id else None,
        "parent_name": parent_name,
        "code": category.code,
        "name": category.name,
        "item_count": item_count,
    }


def serialize_location(
    location: StorageLocation,
    *,
    org_unit_name: str | None = None,
    room_name: str | None = None,
    unit_count: int = 0,
) -> dict[str, Any]:
    return {
        "id": str(location.id),
        "tenant_id": str(location.tenant_id),
        "org_unit_id": str(location.org_unit_id) if location.org_unit_id else None,
        "org_unit_name": org_unit_name,
        "room_id": str(location.room_id) if location.room_id else None,
        "room_name": room_name,
        "code": location.code,
        "name": location.name,
        "unit_count": unit_count,
    }


def serialize_item(
    item: AssetItem,
    *,
    category_name: str | None = None,
    unit_count: int = 0,
    stock_quantity: Decimal = Decimal("0"),
    available_qty: Decimal = Decimal("0"),
    borrowed_qty: Decimal = Decimal("0"),
    damaged_qty: Decimal = Decimal("0"),
) -> dict[str, Any]:
    threshold = (
        float(item.min_stock_threshold) if item.min_stock_threshold is not None else None
    )
    available = float(available_qty)
    borrowed = float(borrowed_qty)
    damaged = float(damaged_qty)

    if damaged > 0:
        status = STATUS_HAS_DAMAGED
    elif available <= 0 and borrowed > 0:
        status = STATUS_OUT_OF_STOCK
    elif borrowed > 0:
        status = STATUS_PARTIALLY_BORROWED
    elif threshold is not None and available < threshold:
        status = STATUS_LOW_STOCK
    else:
        status = STATUS_AVAILABLE

    return {
        "id": str(item.id),
        "tenant_id": str(item.tenant_id),
        "category_id": str(item.category_id),
        "category_name": category_name,
        "code": item.code,
        "name": item.name,
        "brand": item.brand,
        "model": item.model,
        "description": item.description,
        "tracking_mode": item.tracking_mode,
        "pool": item.pool,
        "unit_name": item.unit_name,
        "min_stock_threshold": threshold,
        "is_loanable": item.is_loanable,
        "loan_rules": item.loan_rules or {},
        "is_active": item.is_active,
        "unit_count": unit_count,
        "stock_quantity": float(stock_quantity),
        "available_qty": available,
        "borrowed_qty": borrowed,
        "damaged_qty": damaged,
        "stock_status": status,
        "created_at": item.created_at.isoformat() if item.created_at else None,
        "updated_at": item.updated_at.isoformat() if item.updated_at else None,
    }


def serialize_unit(
    unit: AssetUnit,
    *,
    item_name: str | None = None,
    location_name: str | None = None,
) -> dict[str, Any]:
    return {
        "id": str(unit.id),
        "tenant_id": str(unit.tenant_id),
        "item_id": str(unit.item_id),
        "item_name": item_name,
        "location_id": str(unit.location_id),
        "location_name": location_name,
        "asset_code": unit.asset_code,
        "serial_number": unit.serial_number,
        "lifecycle_status": unit.lifecycle_status,
        "condition_status": unit.condition_status,
        "purchase_date": unit.purchase_date.isoformat() if unit.purchase_date else None,
        "purchase_price": float(unit.purchase_price) if unit.purchase_price is not None else None,
        "supplier": unit.supplier,
        "funding_source": unit.funding_source,
        "warranty_expires_at": (
            unit.warranty_expires_at.isoformat() if unit.warranty_expires_at else None
        ),
        "useful_life_years": unit.useful_life_years,
        "notes": unit.notes,
        "created_at": unit.created_at.isoformat() if unit.created_at else None,
        "updated_at": unit.updated_at.isoformat() if unit.updated_at else None,
    }


def serialize_stock(
    stock: AssetStock,
    *,
    item_name: str | None = None,
    unit_name: str | None = None,
    location_name: str | None = None,
    min_stock_threshold: Decimal | None = None,
) -> dict[str, Any]:
    threshold = float(min_stock_threshold) if min_stock_threshold is not None else None
    quantity = float(stock.quantity)
    return {
        "id": str(stock.id),
        "tenant_id": str(stock.tenant_id),
        "item_id": str(stock.item_id),
        "item_name": item_name,
        "unit_name": unit_name,
        "location_id": str(stock.location_id),
        "location_name": location_name,
        "quantity": quantity,
        "min_stock_threshold": threshold,
        "is_below_threshold": threshold is not None and quantity < threshold,
        "updated_at": stock.updated_at.isoformat() if stock.updated_at else None,
    }


def serialize_stock_log(log: AssetStockLog) -> dict[str, Any]:
    return {
        "id": str(log.id),
        "stock_id": str(log.stock_id),
        "actor_id": str(log.actor_id) if log.actor_id else None,
        "change_type": log.change_type,
        "quantity": float(log.quantity),
        "quantity_after": float(log.quantity_after),
        "ref_type": log.ref_type,
        "ref_id": str(log.ref_id) if log.ref_id else None,
        "notes": log.notes,
        "created_at": log.created_at.isoformat() if log.created_at else None,
    }
