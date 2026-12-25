"""Business logic for the inventory module (materials & equipment).

The module separates *what a good is* (an item), *where it is* (a location)
and *how it is counted* (a unit for tracked equipment, a quantity for bulk
materials). Every quantity change goes through the ledger so the stock
history stays auditable.
"""

import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.common.exceptions import BadRequestError, ConflictError, NotFoundError
from app.modules.assets.models import (
    CHANGE_LOAN_OUT,
    CHANGE_LOAN_RETURN,
    CONDITION_GOOD,
    CONDITION_HEAVY_DAMAGE,
    CONDITION_LIGHT_DAMAGE,
    CONDITION_LOST,
    LIFECYCLE_AVAILABLE,
    LIFECYCLE_BORROWED,
    LIFECYCLE_IN_REPAIR,
    LIFECYCLE_LOST,
    LIFECYCLE_RESERVED,
    POOL_RESEARCH,
    POOLS,
    AssetCategory,
    AssetItem,
    AssetStock,
    AssetStockLog,
    AssetUnit,
    StorageLocation,
    serialize_category,
    serialize_item,
    serialize_location,
    serialize_stock,
    serialize_stock_log,
    serialize_unit,
)
from app.modules.assets.repository import AssetRepository
from app.modules.org_units.models import OrgUnit
from app.modules.rooms.models import Room

#: Change types that add to the quantity.
INBOUND_CHANGES = ("stock_in", "transfer_in", "loan_return", "opname")
#: Change types that subtract from the quantity.
OUTBOUND_CHANGES = ("stock_out", "transfer_out", "loan_out")


class AssetService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = AssetRepository(db)

    # ------------------------------------------------------------- categories

    async def list_categories(self, tenant_id: uuid.UUID) -> list[dict[str, Any]]:
        rows = await self.repo.list_categories(tenant_id)
        return [
            serialize_category(category, parent_name=parent_name, item_count=count)
            for category, parent_name, count in rows
        ]

    async def create_category(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        code = payload["code"].strip()
        if not code:
            raise BadRequestError("Kode kategori wajib diisi.")
        if await self.repo.get_category_by_code(tenant_id, code) is not None:
            raise ConflictError(f"Kategori dengan kode '{code}' sudah ada.")

        parent_id = payload.get("parent_id")
        if parent_id is not None and await self.repo.get_category(tenant_id, parent_id) is None:
            raise NotFoundError("Kategori induk tidak ditemukan.")

        category = AssetCategory(
            tenant_id=tenant_id,
            parent_id=parent_id,
            code=code,
            name=payload["name"].strip(),
        )
        self.db.add(category)
        await self.db.flush()
        return serialize_category(category, item_count=0)

    async def update_category(
        self, tenant_id: uuid.UUID, category_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        category = await self.repo.get_category(tenant_id, category_id)
        if category is None:
            raise NotFoundError("Kategori tidak ditemukan.")

        if payload.get("code") is not None:
            new_code = payload["code"].strip()
            duplicate = await self.repo.get_category_by_code(tenant_id, new_code)
            if duplicate is not None and duplicate.id != category.id:
                raise ConflictError(f"Kategori dengan kode '{new_code}' sudah ada.")
            category.code = new_code

        if payload.get("name") is not None:
            category.name = payload["name"].strip()

        if "parent_id" in payload:
            parent_id = payload["parent_id"]
            if parent_id is not None:
                if parent_id == category.id:
                    raise BadRequestError("Kategori tidak bisa menjadi induk dirinya sendiri.")
                if await self.repo.get_category(tenant_id, parent_id) is None:
                    raise NotFoundError("Kategori induk tidak ditemukan.")
            category.parent_id = parent_id

        await self.db.flush()
        count = await self.repo.count_items_in_category(tenant_id, category.id)
        parent_name = (
            await self.repo.get_category_name(tenant_id, category.parent_id)
            if category.parent_id
            else None
        )
        return serialize_category(category, parent_name=parent_name, item_count=count)

    async def delete_category(
        self, tenant_id: uuid.UUID, category_id: uuid.UUID
    ) -> dict[str, Any]:
        category = await self.repo.get_category(tenant_id, category_id)
        if category is None:
            raise NotFoundError("Kategori tidak ditemukan.")
        if await self.repo.count_items_in_category(tenant_id, category.id) > 0:
            raise ConflictError("Kategori masih memiliki item. Pindahkan item terlebih dahulu.")

        category.deleted_at = datetime.now(UTC)
        await self.db.flush()
        return {"id": str(category.id), "deleted": True}

    # -------------------------------------------------------------- locations

    async def list_locations(self, tenant_id: uuid.UUID) -> list[dict[str, Any]]:
        rows = await self.repo.list_locations(tenant_id)
        return [
            serialize_location(
                location,
                org_unit_name=org_name,
                room_name=room_name,
                unit_count=count,
            )
            for location, org_name, room_name, count in rows
        ]

    async def create_location(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        code = payload["code"].strip()
        if not code:
            raise BadRequestError("Kode lokasi wajib diisi.")
        if await self.repo.get_location_by_code(tenant_id, code) is not None:
            raise ConflictError(f"Lokasi dengan kode '{code}' sudah ada.")

        org_unit_id = payload.get("org_unit_id")
        room_id = payload.get("room_id")
        if org_unit_id is not None and not await self._org_unit_exists(tenant_id, org_unit_id):
            raise NotFoundError("Unit organisasi tidak ditemukan.")
        if room_id is not None and not await self._room_exists(tenant_id, room_id):
            raise NotFoundError("Ruang tidak ditemukan.")

        location = StorageLocation(
            tenant_id=tenant_id,
            org_unit_id=org_unit_id,
            room_id=room_id,
            code=code,
            name=payload["name"].strip(),
        )
        self.db.add(location)
        await self.db.flush()
        org_name, room_name = await self.repo.get_location_names(tenant_id, location.id)
        return serialize_location(location, org_unit_name=org_name, room_name=room_name)

    async def update_location(
        self, tenant_id: uuid.UUID, location_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        location = await self.repo.get_location(tenant_id, location_id)
        if location is None:
            raise NotFoundError("Lokasi tidak ditemukan.")

        if payload.get("code") is not None:
            new_code = payload["code"].strip()
            duplicate = await self.repo.get_location_by_code(tenant_id, new_code)
            if duplicate is not None and duplicate.id != location.id:
                raise ConflictError(f"Lokasi dengan kode '{new_code}' sudah ada.")
            location.code = new_code

        if payload.get("name") is not None:
            location.name = payload["name"].strip()

        if "org_unit_id" in payload:
            org_unit_id = payload["org_unit_id"]
            if org_unit_id is not None and not await self._org_unit_exists(tenant_id, org_unit_id):
                raise NotFoundError("Unit organisasi tidak ditemukan.")
            location.org_unit_id = org_unit_id

        if "room_id" in payload:
            room_id = payload["room_id"]
            if room_id is not None and not await self._room_exists(tenant_id, room_id):
                raise NotFoundError("Ruang tidak ditemukan.")
            location.room_id = room_id

        await self.db.flush()
        org_name, room_name = await self.repo.get_location_names(tenant_id, location.id)
        count = await self.repo.count_units_in_location(tenant_id, location.id)
        return serialize_location(
            location, org_unit_name=org_name, room_name=room_name, unit_count=count
        )

    async def delete_location(
        self, tenant_id: uuid.UUID, location_id: uuid.UUID
    ) -> dict[str, Any]:
        location = await self.repo.get_location(tenant_id, location_id)
        if location is None:
            raise NotFoundError("Lokasi tidak ditemukan.")
        if await self.repo.count_units_in_location(tenant_id, location.id) > 0:
            raise ConflictError("Lokasi masih menyimpan unit. Pindahkan unit terlebih dahulu.")

        stocks, _ = await self.repo.list_stocks(tenant_id, location_id=location.id, limit=1)
        if stocks:
            raise ConflictError("Lokasi masih memiliki stok. Kosongkan stok terlebih dahulu.")

        location.deleted_at = datetime.now(UTC)
        await self.db.flush()
        return {"id": str(location.id), "deleted": True}

    # ------------------------------------------------------------------ items

    async def list_items(
        self,
        tenant_id: uuid.UUID,
        *,
        category_id: uuid.UUID | None = None,
        tracking_mode: str | None = None,
        is_active: bool | None = None,
        is_loanable: bool | None = None,
        pool: str | None = None,
        search: str | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_items(
            tenant_id,
            category_id=category_id,
            tracking_mode=tracking_mode,
            is_active=is_active,
            is_loanable=is_loanable,
            pool=pool,
            search=search,
            limit=per_page,
            offset=(page - 1) * per_page,
        )
        return [
            serialize_item(
                row["item"],
                category_name=row["category_name"],
                unit_count=row["unit_count"],
                stock_quantity=row["stock_quantity"],
                available_qty=row["available_qty"],
                borrowed_qty=row["borrowed_qty"],
                damaged_qty=row["damaged_qty"],
            )
            for row in rows
        ], total

    async def get_item(self, tenant_id: uuid.UUID, item_id: uuid.UUID) -> dict[str, Any]:
        item = await self.repo.get_item(tenant_id, item_id)
        if item is None:
            raise NotFoundError("Item tidak ditemukan.")
        return serialize_item(
            item,
            category_name=await self.repo.get_category_name(tenant_id, item.category_id),
        )

    async def get_item_tracking_mode(
        self, tenant_id: uuid.UUID, item_id: uuid.UUID
    ) -> str | None:
        """Mode pelacakan suatu barang (individual/quantity/consumable)."""
        item = await self.repo.get_item(tenant_id, item_id)
        return item.tracking_mode if item is not None else None

    async def get_unit(self, tenant_id: uuid.UUID, unit_id: uuid.UUID) -> AssetUnit | None:
        """Satu unit fisik (bisa None bila tidak ada / sudah dihapus)."""
        return await self.repo.get_unit(tenant_id, unit_id)

    async def list_item_borrowers(
        self, tenant_id: uuid.UUID, item_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        """Daftar peminjam aktif untuk satu barang (unit yang sedang dipinjam)."""
        item = await self.repo.get_item(tenant_id, item_id)
        if item is None:
            raise NotFoundError("Item tidak ditemukan.")
        rows = await self.repo.list_borrowers(tenant_id, item_id)
        return [
            {
                **serialize_unit(
                    row["unit"],
                    item_name=item.name,
                    location_name=row["location_name"],
                ),
                "loaned_at": row["unit"].updated_at.isoformat()
                if row["unit"].updated_at
                else None,
            }
            for row in rows
        ]

    async def inventory_summary(self, tenant_id: uuid.UUID) -> dict[str, Any]:
        """Ringkasan KPI inventaris untuk dasbor status barang."""
        return await self.repo.inventory_summary(tenant_id)

    async def next_item_code(self, tenant_id: uuid.UUID, prefix: str) -> str:
        """Saran kode barang berikutnya untuk form inventaris."""
        cleaned = "".join(
            ch for ch in prefix.strip().upper() if ch.isalnum() or ch in "-_"
        )
        if not cleaned:
            raise BadRequestError("Prefix kode barang wajib diisi.")
        return await self.repo.next_item_code(tenant_id, cleaned)

    async def create_item(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        category_id = payload["category_id"]
        if await self.repo.get_category(tenant_id, category_id) is None:
            raise NotFoundError("Kategori tidak ditemukan.")

        tracking_mode = payload.get("tracking_mode") or "individual"
        unit_name = payload.get("unit_name")
        if tracking_mode in ("quantity", "consumable") and not unit_name:
            raise BadRequestError("Satuan wajib diisi untuk mode quantity atau consumable.")

        pool = payload.get("pool") or POOL_RESEARCH
        if pool not in POOLS:
            raise BadRequestError("Alokasi stok harus 'praktikum' atau 'penelitian'.")

        code = payload.get("code")
        if code:
            code = code.strip().upper()
            if await self.repo.count_item_code(tenant_id, code):
                raise ConflictError(f"Kode barang {code} sudah dipakai.")

        item = AssetItem(
            tenant_id=tenant_id,
            category_id=category_id,
            code=code or None,
            name=payload["name"].strip(),
            brand=payload.get("brand") or None,
            model=payload.get("model") or None,
            description=payload.get("description") or None,
            tracking_mode=tracking_mode,
            pool=pool,
            unit_name=unit_name or None,
            min_stock_threshold=payload.get("min_stock_threshold"),
            is_loanable=payload.get("is_loanable", False),
            loan_rules=payload.get("loan_rules") or {},
            is_active=payload.get("is_active", True),
        )
        self.db.add(item)
        await self.db.flush()
        return serialize_item(
            item, category_name=await self.repo.get_category_name(tenant_id, item.category_id)
        )

    async def update_item(
        self, tenant_id: uuid.UUID, item_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        item = await self.repo.get_item(tenant_id, item_id)
        if item is None:
            raise NotFoundError("Item tidak ditemukan.")

        if payload.get("category_id") is not None:
            category_id = payload["category_id"]
            if await self.repo.get_category(tenant_id, category_id) is None:
                raise NotFoundError("Kategori tidak ditemukan.")
            item.category_id = category_id

        if payload.get("name") is not None:
            item.name = payload["name"].strip()
        if "code" in payload:
            code = (payload.get("code") or "").strip().upper()
            if code:
                if await self.repo.count_item_code(tenant_id, code, exclude_id=item.id):
                    raise ConflictError(f"Kode barang {code} sudah dipakai.")
                item.code = code
            else:
                item.code = None
        if payload.get("pool") is not None:
            if payload["pool"] not in POOLS:
                raise BadRequestError("Alokasi stok harus 'praktikum' atau 'penelitian'.")
            item.pool = payload["pool"]
        if "brand" in payload:
            item.brand = payload["brand"] or None
        if "model" in payload:
            item.model = payload["model"] or None
        if "description" in payload:
            item.description = payload["description"] or None
        if payload.get("tracking_mode") is not None:
            item.tracking_mode = payload["tracking_mode"]
        if "unit_name" in payload:
            item.unit_name = payload["unit_name"] or None
        if "min_stock_threshold" in payload:
            item.min_stock_threshold = payload["min_stock_threshold"]
        if payload.get("is_loanable") is not None:
            item.is_loanable = payload["is_loanable"]
        if payload.get("loan_rules") is not None:
            item.loan_rules = payload["loan_rules"]
        if payload.get("is_active") is not None:
            item.is_active = payload["is_active"]

        await self.db.flush()
        return serialize_item(
            item, category_name=await self.repo.get_category_name(tenant_id, item.category_id)
        )

    async def delete_item(
        self, tenant_id: uuid.UUID, item_id: uuid.UUID
    ) -> dict[str, Any]:
        item = await self.repo.get_item(tenant_id, item_id)
        if item is None:
            raise NotFoundError("Item tidak ditemukan.")

        units, _ = await self.repo.list_units(tenant_id, item_id=item.id, limit=1)
        if units:
            raise ConflictError("Item masih memiliki unit fisik. Hapus unit terlebih dahulu.")

        item.deleted_at = datetime.now(UTC)
        item.is_active = False
        await self.db.flush()
        return {"id": str(item.id), "deleted": True}

    # ------------------------------------------------------------------ units

    async def list_units(
        self,
        tenant_id: uuid.UUID,
        *,
        item_id: uuid.UUID | None = None,
        location_id: uuid.UUID | None = None,
        lifecycle_status: str | None = None,
        condition_status: str | None = None,
        search: str | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_units(
            tenant_id,
            item_id=item_id,
            location_id=location_id,
            lifecycle_status=lifecycle_status,
            condition_status=condition_status,
            search=search,
            limit=per_page,
            offset=(page - 1) * per_page,
        )
        return [
            serialize_unit(unit, item_name=item_name, location_name=location_name)
            for unit, item_name, location_name in rows
        ], total

    async def create_unit(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        item_id = payload["item_id"]
        item = await self.repo.get_item(tenant_id, item_id)
        if item is None:
            raise NotFoundError("Item tidak ditemukan.")

        location_id = payload["location_id"]
        if await self.repo.get_location(tenant_id, location_id) is None:
            raise NotFoundError("Lokasi tidak ditemukan.")

        asset_code = (payload.get("asset_code") or "").strip() or None
        if asset_code and await self.repo.get_unit_by_asset_code(tenant_id, asset_code) is not None:
            raise ConflictError(f"Kode aset '{asset_code}' sudah dipakai.")

        condition_status = payload.get("condition_status") or CONDITION_GOOD
        lifecycle_status = payload.get("lifecycle_status") or LIFECYCLE_AVAILABLE
        if condition_status == CONDITION_HEAVY_DAMAGE and lifecycle_status in (
            LIFECYCLE_AVAILABLE,
            LIFECYCLE_RESERVED,
        ):
            lifecycle_status = LIFECYCLE_IN_REPAIR

        unit = AssetUnit(
            tenant_id=tenant_id,
            item_id=item_id,
            location_id=location_id,
            asset_code=asset_code,
            serial_number=(payload.get("serial_number") or "").strip() or None,
            lifecycle_status=lifecycle_status,
            condition_status=condition_status,
            purchase_date=payload.get("purchase_date"),
            purchase_price=payload.get("purchase_price"),
            supplier=payload.get("supplier") or None,
            funding_source=payload.get("funding_source") or None,
            warranty_expires_at=payload.get("warranty_expires_at"),
            useful_life_years=payload.get("useful_life_years"),
            notes=payload.get("notes") or None,
        )
        self.db.add(unit)
        await self.db.flush()
        return serialize_unit(
            unit,
            item_name=item.name,
            location_name=await self._location_name(tenant_id, location_id),
        )

    async def update_unit(
        self, tenant_id: uuid.UUID, unit_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        unit = await self.repo.get_unit(tenant_id, unit_id)
        if unit is None:
            raise NotFoundError("Unit tidak ditemukan.")

        if payload.get("item_id") is not None:
            if await self.repo.get_item(tenant_id, payload["item_id"]) is None:
                raise NotFoundError("Item tidak ditemukan.")
            unit.item_id = payload["item_id"]

        if payload.get("location_id") is not None:
            if await self.repo.get_location(tenant_id, payload["location_id"]) is None:
                raise NotFoundError("Lokasi tidak ditemukan.")
            unit.location_id = payload["location_id"]

        if "asset_code" in payload:
            new_code = (payload["asset_code"] or "").strip() or None
            if new_code:
                duplicate = await self.repo.get_unit_by_asset_code(tenant_id, new_code)
                if duplicate is not None and duplicate.id != unit.id:
                    raise ConflictError(f"Kode aset '{new_code}' sudah dipakai.")
            unit.asset_code = new_code

        if "serial_number" in payload:
            unit.serial_number = (payload["serial_number"] or "").strip() or None
        if payload.get("lifecycle_status") is not None:
            unit.lifecycle_status = payload["lifecycle_status"]
        if payload.get("condition_status") is not None:
            unit.condition_status = payload["condition_status"]
            # Unit rusak berat otomatis dikunci dari daftar stok yang bisa dipinjam.
            if unit.condition_status == CONDITION_HEAVY_DAMAGE:
                if unit.lifecycle_status in (LIFECYCLE_AVAILABLE, LIFECYCLE_RESERVED):
                    unit.lifecycle_status = LIFECYCLE_IN_REPAIR
            elif (
                unit.condition_status == CONDITION_GOOD
                and unit.lifecycle_status == LIFECYCLE_IN_REPAIR
            ):
                unit.lifecycle_status = LIFECYCLE_AVAILABLE
        if "purchase_date" in payload:
            unit.purchase_date = payload["purchase_date"]
        if "purchase_price" in payload:
            unit.purchase_price = payload["purchase_price"]
        if "supplier" in payload:
            unit.supplier = payload["supplier"] or None
        if "funding_source" in payload:
            unit.funding_source = payload["funding_source"] or None
        if "warranty_expires_at" in payload:
            unit.warranty_expires_at = payload["warranty_expires_at"]
        if "useful_life_years" in payload:
            unit.useful_life_years = payload["useful_life_years"]
        if "notes" in payload:
            unit.notes = payload["notes"] or None

        await self.db.flush()
        return serialize_unit(
            unit,
            item_name=await self.repo.get_item_name(tenant_id, unit.item_id),
            location_name=await self._location_name(tenant_id, unit.location_id),
        )

    async def delete_unit(
        self, tenant_id: uuid.UUID, unit_id: uuid.UUID
    ) -> dict[str, Any]:
        unit = await self.repo.get_unit(tenant_id, unit_id)
        if unit is None:
            raise NotFoundError("Unit tidak ditemukan.")
        unit.deleted_at = datetime.now(UTC)
        await self.db.flush()
        return {"id": str(unit.id), "deleted": True}

    # ------------------------------------------- siklus hidup unit & stok
    #
    # Metode di bawah dipakai modul lain (mis. pengajuan layanan) untuk
    # mengunci dan melepas unit/stok tanpa menduplikasi aturan inventaris.

    async def list_available_units(
        self,
        tenant_id: uuid.UUID,
        *,
        item_id: uuid.UUID | None = None,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Unit yang masih boleh dipilih (belum terkunci pengajuan lain)."""
        rows = await self.repo.list_available_units(tenant_id, item_id=item_id, limit=limit)
        return [
            serialize_unit(unit, item_name=item_name, location_name=location_name)
            for unit, item_name, location_name in rows
        ]

    async def reserve_units_for_item(
        self,
        tenant_id: uuid.UUID,
        item_id: uuid.UUID,
        quantity: int,
        *,
        exclude_unit_ids: set[uuid.UUID] | None = None,
    ) -> list[AssetUnit]:
        """Kunci sejumlah unit fisik yang tersedia untuk satu barang katalog.

        Dipakai pengajuan layanan: pengajuan yang menyebut "50 access point"
        mengunci 50 unit yang benar-benar tersedia, sehingga inventaris
        menampilkan barang tersebut terkunci selama pengajuan berjalan.
        """
        need = int(quantity)
        if need <= 0:
            return []
        excluded = exclude_unit_ids or set()
        rows = await self.repo.list_available_units(
            tenant_id, item_id=item_id, limit=max(need + len(excluded), 100)
        )
        units = [unit for unit, _name, _loc in rows if unit.id not in excluded]
        if len(units) < need:
            item = await self.repo.get_item(tenant_id, item_id)
            raise ConflictError(
                f"Unit '{item.name if item else item_id}' tidak mencukupi: "
                f"tersedia {len(units)}, dibutuhkan {need}."
            )
        selected = units[:need]
        for unit in selected:
            unit.lifecycle_status = LIFECYCLE_RESERVED
        await self.db.flush()
        return selected

    async def reserve_unit(self, tenant_id: uuid.UUID, unit_id: uuid.UUID) -> AssetUnit:
        """Kunci satu unit fisik untuk pengajuan yang disetujui."""
        unit = await self.repo.get_unit(tenant_id, unit_id)
        if unit is None:
            raise NotFoundError("Unit tidak ditemukan.")
        if unit.lifecycle_status == LIFECYCLE_RESERVED:
            return unit
        if unit.lifecycle_status != LIFECYCLE_AVAILABLE:
            raise ConflictError("Unit alat sedang tidak tersedia untuk dipinjam.")
        unit.lifecycle_status = LIFECYCLE_RESERVED
        await self.db.flush()
        return unit

    async def release_unit(self, tenant_id: uuid.UUID, unit_id: uuid.UUID) -> AssetUnit:
        """Lepas kunci unit fisik (pengajuan ditolak/dibatalkan)."""
        unit = await self.repo.get_unit(tenant_id, unit_id)
        if unit is None:
            raise NotFoundError("Unit tidak ditemukan.")
        if unit.lifecycle_status == LIFECYCLE_RESERVED:
            unit.lifecycle_status = LIFECYCLE_AVAILABLE
            await self.db.flush()
        return unit

    async def mark_unit_borrowed(self, tenant_id: uuid.UUID, unit_id: uuid.UUID) -> AssetUnit:
        """Tandai unit sudah diserahkan ke pemohon."""
        unit = await self.repo.get_unit(tenant_id, unit_id)
        if unit is None:
            raise NotFoundError("Unit tidak ditemukan.")
        if unit.lifecycle_status in (LIFECYCLE_AVAILABLE, LIFECYCLE_RESERVED):
            unit.lifecycle_status = LIFECYCLE_BORROWED
            await self.db.flush()
        return unit

    async def apply_returned_condition(
        self, tenant_id: uuid.UUID, unit_id: uuid.UUID, condition: str
    ) -> AssetUnit:
        """Terapkan kondisi fisik hasil pemeriksaan pengembalian.

        ``good`` → kembali tersedia, ``light_damage`` → masih tersedia dengan
        catatan rusak ringan, ``heavy_damage`` → terkunci di perbaikan,
        ``lost`` → ditandai hilang.
        """
        unit = await self.repo.get_unit(tenant_id, unit_id)
        if unit is None:
            raise NotFoundError("Unit tidak ditemukan.")
        condition = condition or CONDITION_GOOD
        unit.condition_status = condition
        if condition == CONDITION_HEAVY_DAMAGE:
            unit.lifecycle_status = LIFECYCLE_IN_REPAIR
        elif condition == CONDITION_LOST:
            unit.lifecycle_status = LIFECYCLE_LOST
        elif condition == CONDITION_LIGHT_DAMAGE:
            if unit.lifecycle_status in (LIFECYCLE_BORROWED, LIFECYCLE_RESERVED):
                unit.lifecycle_status = LIFECYCLE_AVAILABLE
        elif condition == CONDITION_GOOD and unit.lifecycle_status in (
            LIFECYCLE_BORROWED,
            LIFECYCLE_RESERVED,
            LIFECYCLE_IN_REPAIR,
        ):
            # Unit yang sudah kembali dengan kondisi baik kembali bisa dipinjam.
            unit.lifecycle_status = LIFECYCLE_AVAILABLE
        await self.db.flush()
        return unit

    async def reserve_item_stock(
        self,
        tenant_id: uuid.UUID,
        item_id: uuid.UUID,
        quantity: Decimal,
        *,
        actor_id: uuid.UUID | None = None,
        ref_id: uuid.UUID | None = None,
        notes: str | None = None,
    ) -> uuid.UUID:
        """Kunci stok (mode kuantitas/consumable) untuk satu pengajuan."""
        amount = Decimal(str(quantity))
        if amount <= 0:
            raise BadRequestError("Jumlah stok yang dikunci harus lebih dari nol.")
        rows, _ = await self.repo.list_stocks(tenant_id, item_id=item_id, limit=50)
        candidates = [stock for stock, *_ in rows if stock.quantity > 0]
        if not candidates:
            raise ConflictError("Stok barang ini sedang kosong.")
        stock = max(candidates, key=lambda row: row.quantity)
        if stock.quantity < amount:
            raise ConflictError("Stok barang tidak mencukupi untuk pengajuan ini.")
        await self._apply_stock_change(
            stock,
            change_type=CHANGE_LOAN_OUT,
            quantity=amount,
            actor_id=actor_id,
            ref_type="service_request",
            ref_id=ref_id,
            notes=notes,
        )
        return stock.id

    async def release_item_stock(
        self,
        tenant_id: uuid.UUID,
        stock_id: uuid.UUID,
        quantity: Decimal,
        *,
        actor_id: uuid.UUID | None = None,
        ref_id: uuid.UUID | None = None,
        notes: str | None = None,
    ) -> None:
        """Kembalikan stok yang sebelumnya dikunci pengajuan."""
        stock = await self.repo.get_stock(tenant_id, stock_id)
        if stock is None:
            return
        amount = Decimal(str(quantity))
        if amount <= 0:
            return
        await self._apply_stock_change(
            stock,
            change_type=CHANGE_LOAN_RETURN,
            quantity=amount,
            actor_id=actor_id,
            ref_type="service_request",
            ref_id=ref_id,
            notes=notes,
        )

    # ----------------------------------------------------------------- stocks

    async def list_stocks(
        self,
        tenant_id: uuid.UUID,
        *,
        item_id: uuid.UUID | None = None,
        location_id: uuid.UUID | None = None,
        below_threshold_only: bool = False,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_stocks(
            tenant_id,
            item_id=item_id,
            location_id=location_id,
            below_threshold_only=below_threshold_only,
            limit=per_page,
            offset=(page - 1) * per_page,
        )
        return [
            serialize_stock(
                stock,
                item_name=item_name,
                unit_name=unit_name,
                location_name=location_name,
                min_stock_threshold=threshold,
            )
            for stock, item_name, unit_name, location_name, threshold in rows
        ], total

    async def create_stock(
        self, tenant_id: uuid.UUID, payload: dict[str, Any], current_user: CurrentUser
    ) -> dict[str, Any]:
        item_id = payload["item_id"]
        item = await self.repo.get_item(tenant_id, item_id)
        if item is None:
            raise NotFoundError("Item tidak ditemukan.")

        location_id = payload["location_id"]
        if await self.repo.get_location(tenant_id, location_id) is None:
            raise NotFoundError("Lokasi tidak ditemukan.")

        existing = await self.repo.get_stock_by_item_location(tenant_id, item_id, location_id)
        if existing is not None:
            raise ConflictError("Stok untuk item dan lokasi ini sudah ada. Gunakan mutasi stok.")

        quantity = Decimal(str(payload.get("quantity") or 0))
        stock = AssetStock(
            tenant_id=tenant_id,
            item_id=item_id,
            location_id=location_id,
            quantity=quantity,
        )
        self.db.add(stock)
        await self.db.flush()

        if quantity != 0:
            log = AssetStockLog(
                tenant_id=tenant_id,
                stock_id=stock.id,
                actor_id=uuid.UUID(current_user.user_id),
                change_type="stock_in",
                quantity=quantity,
                quantity_after=quantity,
                ref_type="manual",
                notes=payload.get("notes"),
            )
            await self.repo.add_stock_log(log)

        return serialize_stock(
            stock,
            item_name=item.name,
            unit_name=item.unit_name,
            location_name=await self._location_name(tenant_id, location_id),
            min_stock_threshold=item.min_stock_threshold,
        )

    async def adjust_stock(
        self,
        tenant_id: uuid.UUID,
        stock_id: uuid.UUID,
        payload: dict[str, Any],
        current_user: CurrentUser,
    ) -> dict[str, Any]:
        """Mutate a stock quantity and append the movement to the ledger."""
        stock = await self.repo.get_stock(tenant_id, stock_id)
        if stock is None:
            raise NotFoundError("Stok tidak ditemukan.")

        change_type = payload.get("change_type") or "adjustment"
        delta = Decimal(str(payload["quantity"]))

        await self._apply_stock_change(
            stock,
            change_type=change_type,
            quantity=delta,
            actor_id=uuid.UUID(current_user.user_id),
            ref_type="manual",
            notes=payload.get("notes"),
        )

        item = await self.repo.get_item(tenant_id, stock.item_id)
        return serialize_stock(
            stock,
            item_name=item.name if item else None,
            unit_name=item.unit_name if item else None,
            location_name=await self._location_name(tenant_id, stock.location_id),
            min_stock_threshold=item.min_stock_threshold if item else None,
        )

    async def _apply_stock_change(
        self,
        stock: AssetStock,
        *,
        change_type: str,
        quantity: Decimal,
        actor_id: uuid.UUID | None,
        ref_type: str | None = "manual",
        ref_id: uuid.UUID | None = None,
        notes: str | None = None,
    ) -> Decimal:
        """Terapkan satu mutasi stok dan catat di ledger.

        Dipakai bersama oleh penyesuaian manual maupun mutasi yang dipicu
        modul lain (mis. pengajuan layanan).
        """
        if change_type in INBOUND_CHANGES:
            effective = abs(quantity)
        elif change_type in OUTBOUND_CHANGES:
            effective = -abs(quantity)
        else:
            # `adjustment` carries the absolute target quantity.
            effective = quantity - stock.quantity

        new_quantity = stock.quantity + effective
        if new_quantity < 0:
            raise BadRequestError("Stok tidak boleh menjadi negatif.")

        stock.quantity = new_quantity
        log = AssetStockLog(
            tenant_id=stock.tenant_id,
            stock_id=stock.id,
            actor_id=actor_id,
            change_type=change_type,
            quantity=effective,
            quantity_after=new_quantity,
            ref_type=ref_type,
            ref_id=ref_id,
            notes=notes,
        )
        await self.repo.add_stock_log(log)
        await self.db.flush()
        return new_quantity

    async def list_stock_logs(
        self, tenant_id: uuid.UUID, stock_id: uuid.UUID, *, limit: int = 50
    ) -> list[dict[str, Any]]:
        stock = await self.repo.get_stock(tenant_id, stock_id)
        if stock is None:
            raise NotFoundError("Stok tidak ditemukan.")
        logs = await self.repo.list_stock_logs(tenant_id, stock_id, limit=limit)
        return [serialize_stock_log(log) for log in logs]

    async def delete_stock(
        self, tenant_id: uuid.UUID, stock_id: uuid.UUID
    ) -> dict[str, Any]:
        stock = await self.repo.get_stock(tenant_id, stock_id)
        if stock is None:
            raise NotFoundError("Stok tidak ditemukan.")
        logs = await self.repo.list_stock_logs(tenant_id, stock_id, limit=1)
        if logs:
            raise ConflictError("Stok memiliki riwayat mutasi dan tidak bisa dihapus.")
        await self.db.delete(stock)
        await self.db.flush()
        return {"id": str(stock_id), "deleted": True}

    # ---------------------------------------------------------------- helpers

    async def _org_unit_exists(self, tenant_id: uuid.UUID, org_unit_id: uuid.UUID) -> bool:
        from sqlalchemy import func, select

        stmt = select(func.count()).select_from(OrgUnit).where(
            OrgUnit.id == org_unit_id,
            OrgUnit.tenant_id == tenant_id,
            OrgUnit.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one()) > 0

    async def _room_exists(self, tenant_id: uuid.UUID, room_id: uuid.UUID) -> bool:
        from sqlalchemy import func, select

        stmt = select(func.count()).select_from(Room).where(
            Room.id == room_id,
            Room.tenant_id == tenant_id,
            Room.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one()) > 0

    async def _location_name(self, tenant_id: uuid.UUID, location_id: uuid.UUID) -> str | None:
        location = await self.repo.get_location(tenant_id, location_id)
        return location.name if location else None
