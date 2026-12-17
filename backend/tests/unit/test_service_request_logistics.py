"""Unit test logika logistik pengajuan layanan.

Cakupan: tanggungan pemohon (liabilitas) yang memperhitungkan kondisi fisik
alat, pengembalian sebagian, pencatatan ke inventaris, anti-bentrok ruang,
reservasi & pelepasan stok/unit, aksi mandiri pemohon, serta validasi jenis
layanan.
"""

import uuid
from datetime import UTC, date, datetime, time
from decimal import Decimal
from unittest.mock import AsyncMock, MagicMock

import pytest
from app.common.exceptions import BadRequestError, ConflictError, NotFoundError
from app.modules.assets.models import (
    LIFECYCLE_AVAILABLE,
    LIFECYCLE_IN_REPAIR,
    LIFECYCLE_RESERVED,
    AssetItem,
    AssetStock,
    AssetUnit,
)
from app.modules.assets.repository import AVAILABLE_LIFECYCLE_STATUSES, AssetRepository
from app.modules.assets.service import AssetService
from app.modules.service_requests import service as service_module
from app.modules.service_requests.models import (
    APPROVAL_APPROVED,
    APPROVAL_PENDING,
    ITEM_RELEASED,
    ITEM_RETURNED,
    LIABILITY_COMPLETE,
    LIABILITY_PENDING,
    PICKUP_NOT_REQUIRED,
    PICKUP_TAKEN,
    RETURN_COMPLETE,
    RETURN_INCOMPLETE,
    STATUS_APPROVED,
    STATUS_CANCELLED,
    STATUS_CLOSED,
    STATUS_PENDING_APPROVAL,
    STATUS_PICKED_UP,
    ServiceRequest,
    ServiceRequestItem,
    ServiceType,
)
from app.modules.service_requests.service import ServiceRequestService

TENANT_ID = uuid.uuid4()
ROOM_ID = uuid.uuid4()
TRACKING_TOKEN = "token-pelacakan-1234567890"


# ------------------------------------------------------------------ tiruan


class FakeDb:
    """Session tiruan yang hanya mencatat objek yang ditambahkan."""

    def __init__(self) -> None:
        self.added: list[object] = []
        self.deleted: list[object] = []
        self.statements: list[object] = []

    def add(self, obj: object) -> None:
        self.added.append(obj)

    async def delete(self, obj: object) -> None:
        self.deleted.append(obj)

    async def flush(self) -> None:
        return None

    async def execute(self, stmt: object) -> MagicMock:
        self.statements.append(stmt)
        result = MagicMock()
        result.all.return_value = []
        result.scalars.return_value.all.return_value = []
        result.scalar_one.return_value = None
        result.scalar_one_or_none.return_value = None
        return result

    def requests(self) -> list[ServiceRequest]:
        return [obj for obj in self.added if isinstance(obj, ServiceRequest)]


class FakeRequestRepo:
    """Repository tiket tiruan — cukup untuk alur yang diuji."""

    def __init__(
        self,
        *,
        request: ServiceRequest | None = None,
        items: list[ServiceRequestItem] | None = None,
        service_type: ServiceType | None = None,
        conflicts: list[ServiceRequest] | None = None,
        blocks: list[object] | None = None,
        ticket_exists: bool = False,
    ) -> None:
        self.request = request
        self.items = items or []
        self.service_type = service_type
        self.conflicts = conflicts or []
        self.blocks = blocks or []
        self.ticket_exists = ticket_exists
        self.timeline: list[object] = []

    async def get_request(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> tuple[ServiceRequest, str | None] | None:
        if self.request is not None and self.request.id == request_id:
            return self.request, "Lab Fisika"
        return None

    async def get_request_by_ticket(
        self, tenant_id: uuid.UUID, ticket_code: str
    ) -> ServiceRequest | None:
        if self.request is not None and self.request.ticket_code == ticket_code:
            return self.request
        return None

    async def list_items(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> list[ServiceRequestItem]:
        return list(self.items)

    async def list_assignees(self, tenant_id: uuid.UUID, request_id: uuid.UUID) -> list[object]:
        return []

    async def list_members(self, tenant_id: uuid.UUID, request_id: uuid.UUID) -> list[object]:
        return []

    async def list_timeline(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID, *, public_only: bool = False
    ) -> list[object]:
        return list(self.timeline)

    async def get_service_type(
        self, tenant_id: uuid.UUID, service_type_id: uuid.UUID
    ) -> ServiceType | None:
        if self.service_type is not None and self.service_type.id == service_type_id:
            return self.service_type
        return None

    async def ticket_code_exists(self, tenant_id: uuid.UUID, ticket_code: str) -> bool:
        return self.ticket_exists

    async def find_room_conflicts(self, tenant_id: uuid.UUID, **kwargs: object) -> list[ServiceRequest]:
        return list(self.conflicts)

    async def find_room_blocks(self, tenant_id: uuid.UUID, **kwargs: object) -> list[object]:
        return list(self.blocks)

    async def add_approval_token(self, tenant_id: uuid.UUID, request_id: uuid.UUID, **kwargs: object):
        return None


class FakeLettering:
    """Penomoran surat tiruan — satu angka urut per segmen."""

    def __init__(self) -> None:
        self.segments: dict[str, int] = {}

    async def allocate_next_number(
        self, tenant_id: uuid.UUID, segment: str, year: int
    ) -> tuple[int, str]:
        number = self.segments.get(segment, 0) + 1
        self.segments[segment] = number
        return number, f"{number:03d}/Lab-FST/{segment}/{year}"

    async def allocate_next(self, tenant_id: uuid.UUID, segment: str, year: int) -> str:
        _, letter_no = await self.allocate_next_number(tenant_id, segment, year)
        return letter_no


class FakeNotifications:
    """Modul notifikasi tiruan — email tidak pernah jadi fatal."""

    def __init__(self) -> None:
        self.sent: list[str] = []

    async def send_status_update(self, tenant_id: uuid.UUID, **kwargs: object) -> bool:
        self.sent.append(str(kwargs.get("recipient")))
        return True

    async def send_approval_request(self, tenant_id: uuid.UUID, **kwargs: object) -> bool:
        return True

    async def send_ticket_issued(self, tenant_id: uuid.UUID, **kwargs: object) -> bool:
        return True


class FakeAssetRepo:
    """Repository inventaris tiruan (unit, stok, dan item katalog)."""

    def __init__(
        self,
        *,
        units: dict[uuid.UUID, AssetUnit] | None = None,
        stocks: dict[uuid.UUID, AssetStock] | None = None,
        items: dict[uuid.UUID, AssetItem] | None = None,
    ) -> None:
        self.units = units or {}
        self.stocks = stocks or {}
        self.items = items or {}
        self.logs: list[object] = []

    async def get_unit(self, tenant_id: uuid.UUID, unit_id: uuid.UUID) -> AssetUnit | None:
        return self.units.get(unit_id)

    async def list_units(self, tenant_id: uuid.UUID, **kwargs: object):
        return [(unit, "Mikroskop", "Lab Fisika") for unit in self.units.values()], len(self.units)

    async def list_available_units(
        self, tenant_id: uuid.UUID, *, item_id: uuid.UUID | None = None, limit: int = 100
    ):
        return [
            (unit, "Mikroskop", "Lab Fisika")
            for unit in self.units.values()
            if unit.lifecycle_status == LIFECYCLE_AVAILABLE
            and unit.condition_status != "heavy_damage"
            and (item_id is None or unit.item_id == item_id)
        ]

    async def get_stock(self, tenant_id: uuid.UUID, stock_id: uuid.UUID) -> AssetStock | None:
        return self.stocks.get(stock_id)

    async def list_stocks(
        self,
        tenant_id: uuid.UUID,
        *,
        item_id: uuid.UUID | None = None,
        location_id: uuid.UUID | None = None,
        below_threshold_only: bool = False,
        limit: int = 50,
        offset: int = 0,
    ):
        rows = [
            (stock, "Bahan KIMIA", "botol", "Lab Kimia", None)
            for stock in self.stocks.values()
            if item_id is None or stock.item_id == item_id
        ]
        return rows, len(rows)

    async def get_item(self, tenant_id: uuid.UUID, item_id: uuid.UUID) -> AssetItem | None:
        return self.items.get(item_id)

    async def add_stock_log(self, log: object) -> None:
        self.logs.append(log)

    async def get_item_name(self, tenant_id: uuid.UUID, item_id: uuid.UUID) -> str | None:
        return "Bahan KIMIA"

    async def get_location(self, tenant_id: uuid.UUID, location_id: uuid.UUID):
        return None

    async def get_category_name(self, tenant_id: uuid.UUID, category_id: uuid.UUID) -> str | None:
        return "Peralatan"


# -------------------------------------------------------------- factory


def _service_type(**overrides: object) -> ServiceType:
    defaults: dict[str, object] = {
        "id": uuid.uuid4(),
        "tenant_id": TENANT_ID,
        "category": "internal",
        "code": "P",
        "sub_type": None,
        "label": "Praktikum",
        "pool": "praktikum",
        "needs_approval": True,
        "requires_tools": True,
        "requires_room": True,
        "requires_members": False,
        "is_active": True,
    }
    defaults.update(overrides)
    return ServiceType(**defaults)  # type: ignore[arg-type]


def _request(**overrides: object) -> ServiceRequest:
    defaults: dict[str, object] = {
        "id": uuid.uuid4(),
        "tenant_id": TENANT_ID,
        "ticket_code": "REQ-2026-081",
        "letter_no": "081/Lab-FST/P/2026",
        "letter_year": 2026,
        "service_type_id": uuid.uuid4(),
        "category": "internal",
        "service_code": "P",
        "service_label": "Praktikum",
        "title": "Praktikum Fisika",
        "applicant_name": "Budi Santoso",
        "applicant_id": "2210112345",
        "scheduled_date": date(2026, 12, 20),
        "scheduled_start": time(9, 0),
        "scheduled_end": time(11, 0),
        "approval_status": APPROVAL_PENDING,
        "pickup_status": "not_taken",
        "return_status": "not_returned",
        "liability_status": "none",
        "is_practicum": True,
        "status": STATUS_PENDING_APPROVAL,
        "tracking_token": TRACKING_TOKEN,
        "submitted_at": datetime(2026, 12, 1, tzinfo=UTC),
    }
    defaults.update(overrides)
    return ServiceRequest(**defaults)  # type: ignore[arg-type]


def _item(request: ServiceRequest, **overrides: object) -> ServiceRequestItem:
    defaults: dict[str, object] = {
        "id": uuid.uuid4(),
        "tenant_id": TENANT_ID,
        "request_id": request.id,
        "item_name": "Mikroskop",
        "item_type": "Alat",
        "pool": "praktikum",
        "quantity": Decimal("1"),
        "unit": "unit",
        "released_qty": Decimal("0"),
        "returned_qty": Decimal("0"),
        "condition_required": "good",
        "unit_condition": None,
        "status": "requested",
    }
    defaults.update(overrides)
    return ServiceRequestItem(**defaults)  # type: ignore[arg-type]


def _unit(**overrides: object) -> AssetUnit:
    defaults: dict[str, object] = {
        "id": uuid.uuid4(),
        "tenant_id": TENANT_ID,
        "item_id": uuid.uuid4(),
        "location_id": uuid.uuid4(),
        "lifecycle_status": LIFECYCLE_AVAILABLE,
        "condition_status": "good",
    }
    defaults.update(overrides)
    return AssetUnit(**defaults)  # type: ignore[arg-type]


def _stock(item_id: uuid.UUID, quantity: str = "10", **overrides: object) -> AssetStock:
    defaults: dict[str, object] = {
        "id": uuid.uuid4(),
        "tenant_id": TENANT_ID,
        "item_id": item_id,
        "location_id": uuid.uuid4(),
        "quantity": Decimal(quantity),
    }
    defaults.update(overrides)
    return AssetStock(**defaults)  # type: ignore[arg-type]


def _service(
    repo: FakeRequestRepo,
    db: FakeDb,
    *,
    asset_repo: FakeAssetRepo | None = None,
) -> ServiceRequestService:
    service = ServiceRequestService(db)  # type: ignore[arg-type]
    service.repo = repo  # type: ignore[assignment]
    service.lettering = FakeLettering()  # type: ignore[assignment]
    service.notifications = FakeNotifications()  # type: ignore[assignment]
    service.assets = AssetService(db)  # type: ignore[arg-type]
    service.assets.repo = asset_repo or FakeAssetRepo()  # type: ignore[assignment]
    return service


@pytest.fixture(autouse=True)
def _public_base_url(monkeypatch: pytest.MonkeyPatch) -> None:
    """URL email tiruan — tidak menyentuh database."""

    async def _base_url(tenant_id: object | None = None) -> str:
        return "https://lab.test"

    monkeypatch.setattr(service_module, "public_base_url", _base_url)


# ------------------------------------------------------------- pengembalian


@pytest.mark.asyncio
async def test_liability_stays_pending_when_item_returned_heavy_damage() -> None:
    """Alat yang kembali rusak berat membuat tanggungan tetap tidak komplit."""
    request = _request(
        status=STATUS_PICKED_UP, pickup_status=PICKUP_TAKEN, approval_status=APPROVAL_APPROVED
    )
    good_item = _item(request, quantity=Decimal("2"))
    broken_item = _item(request, item_name="Kamera", quantity=Decimal("1"))
    db = FakeDb()
    repo = FakeRequestRepo(request=request, items=[good_item, broken_item])
    service = _service(repo, db)

    await service.return_request(
        TENANT_ID,
        request.id,
        {
            "completeness": RETURN_COMPLETE,
            "condition": "good",
            "items": [
                {"item_id": str(good_item.id), "returned_qty": 2, "condition": "good"},
                {"item_id": str(broken_item.id), "returned_qty": 1, "condition": "heavy_damage"},
            ],
        },
    )

    assert request.return_status == RETURN_COMPLETE
    assert request.liability_status == LIABILITY_PENDING
    assert broken_item.unit_condition == "heavy_damage"


@pytest.mark.asyncio
async def test_liability_complete_only_when_all_conditions_good() -> None:
    """Tanggungan komplit hanya bila seluruh alat kembali dalam kondisi baik."""
    request = _request(
        status=STATUS_PICKED_UP, pickup_status=PICKUP_TAKEN, approval_status=APPROVAL_APPROVED
    )
    first = _item(request, quantity=Decimal("1"))
    second = _item(request, item_name="Kamera", quantity=Decimal("1"))
    db = FakeDb()
    repo = FakeRequestRepo(request=request, items=[first, second])
    service = _service(repo, db)

    await service.return_request(
        TENANT_ID,
        request.id,
        {
            "completeness": RETURN_COMPLETE,
            "condition": "good",
            "items": [
                {"item_id": str(first.id), "returned_qty": 1, "condition": "good"},
                {"item_id": str(second.id), "returned_qty": 1, "condition": "good"},
            ],
        },
    )

    assert request.liability_status == LIABILITY_COMPLETE


@pytest.mark.asyncio
async def test_partial_return_records_real_quantity_and_is_incomplete() -> None:
    """Pengembalian sebagian menyimpan jumlah sebenarnya dan jadi tidak lengkap."""
    request = _request(
        status=STATUS_PICKED_UP, pickup_status=PICKUP_TAKEN, approval_status=APPROVAL_APPROVED
    )
    item = _item(request, quantity=Decimal("3"))
    db = FakeDb()
    repo = FakeRequestRepo(request=request, items=[item])
    service = _service(repo, db)

    await service.return_request(
        TENANT_ID,
        request.id,
        {
            "completeness": RETURN_INCOMPLETE,
            "condition": "good",
            "items": [{"item_id": str(item.id), "returned_qty": 1, "condition": "good"}],
        },
    )

    assert item.returned_qty == Decimal("1")
    assert request.return_status == RETURN_INCOMPLETE
    assert request.liability_status == LIABILITY_PENDING


@pytest.mark.asyncio
async def test_claimed_complete_contradicted_by_numbers_is_rejected() -> None:
    """Klaim "dikembalikan lengkap" yang bertentangan dengan angka ditolak."""
    request = _request(
        status=STATUS_PICKED_UP, pickup_status=PICKUP_TAKEN, approval_status=APPROVAL_APPROVED
    )
    item = _item(request, quantity=Decimal("3"))
    db = FakeDb()
    repo = FakeRequestRepo(request=request, items=[item])
    service = _service(repo, db)

    with pytest.raises(BadRequestError):
        await service.return_request(
            TENANT_ID,
            request.id,
            {
                "completeness": RETURN_COMPLETE,
                "condition": "good",
                "items": [{"item_id": str(item.id), "returned_qty": 1, "condition": "good"}],
            },
        )


# --------------------------------------------------------------- inventaris


@pytest.mark.asyncio
async def test_heavy_damage_unit_moves_to_in_repair_and_leaves_available_stock() -> None:
    """Unit rusak berat terkunci di perbaikan dan tidak lagi tersedia."""
    unit = _unit(lifecycle_status="borrowed", condition_status="good")
    db = FakeDb()
    asset_repo = FakeAssetRepo(units={unit.id: unit})
    assets = AssetService(db)  # type: ignore[arg-type]
    assets.repo = asset_repo  # type: ignore[assignment]

    await assets.apply_returned_condition(TENANT_ID, unit.id, "heavy_damage")

    assert unit.condition_status == "heavy_damage"
    assert unit.lifecycle_status == LIFECYCLE_IN_REPAIR

    # Unit terkunci tidak boleh masuk hitungan "tersedia".
    assert LIFECYCLE_RESERVED not in AVAILABLE_LIFECYCLE_STATUSES
    assert LIFECYCLE_AVAILABLE in AVAILABLE_LIFECYCLE_STATUSES


@pytest.mark.asyncio
async def test_available_units_query_excludes_reserved_and_in_repair() -> None:
    """Query unit tersedia hanya memuat unit berstatus available."""
    db = FakeDb()
    repository = AssetRepository(db)  # type: ignore[arg-type]

    await repository.list_available_units(TENANT_ID)

    stmt = db.statements[-1]
    sql = str(stmt.compile(compile_kwargs={"literal_binds": True}))
    assert "'available'" in sql
    assert "'reserved'" not in sql
    assert "'in_repair'" not in sql


@pytest.mark.asyncio
async def test_return_writes_back_condition_to_asset_unit() -> None:
    """Pengembalian menulis kondisi fisik ke unit inventaris."""
    unit = _unit(lifecycle_status="borrowed", condition_status="good")
    request = _request(
        status=STATUS_PICKED_UP, pickup_status=PICKUP_TAKEN, approval_status=APPROVAL_APPROVED
    )
    item = _item(request, asset_unit_id=unit.id, quantity=Decimal("1"))
    db = FakeDb()
    repo = FakeRequestRepo(request=request, items=[item])
    asset_repo = FakeAssetRepo(units={unit.id: unit})
    service = _service(repo, db, asset_repo=asset_repo)

    await service.return_request(
        TENANT_ID,
        request.id,
        {
            "completeness": RETURN_COMPLETE,
            "condition": "good",
            "items": [{"item_id": str(item.id), "returned_qty": 1, "condition": "heavy_damage"}],
        },
    )

    assert unit.condition_status == "heavy_damage"
    assert unit.lifecycle_status == LIFECYCLE_IN_REPAIR
    assert item.status == ITEM_RETURNED


# ------------------------------------------------------------- anti-bentrok


@pytest.mark.asyncio
async def test_overlapping_room_request_is_rejected_on_create() -> None:
    """Ruang & jam yang bentrok dengan tiket yang sudah disetujui ditolak."""
    service_type = _service_type()
    other = _request(status=STATUS_APPROVED, approval_status=APPROVAL_APPROVED)
    db = FakeDb()
    repo = FakeRequestRepo(
        request=other, service_type=service_type, conflicts=[other]
    )
    service = _service(repo, db)

    with pytest.raises(ConflictError):
        await service.create_request(
            TENANT_ID,
            {
                "service_type_id": service_type.id,
                "title": "Praktikum",
                "applicant_name": "Budi Santoso",
                "applicant_id": "2210112345",
                "scheduled_date": date(2026, 12, 20),
                "scheduled_start": time(9, 0),
                "scheduled_end": time(11, 0),
                "room_id": ROOM_ID,
            },
        )


@pytest.mark.asyncio
async def test_room_block_is_rejected_on_create() -> None:
    """Ruang yang sedang diblokir (libur/perawatan) tidak bisa dipesan."""
    service_type = _service_type()
    db = FakeDb()
    block = MagicMock()
    block.reason = "Perawatan laboratorium"
    repo = FakeRequestRepo(service_type=service_type, blocks=[block])
    service = _service(repo, db)

    with pytest.raises(ConflictError):
        await service.create_request(
            TENANT_ID,
            {
                "service_type_id": service_type.id,
                "title": "Praktikum",
                "applicant_name": "Budi Santoso",
                "applicant_id": "2210112345",
                "scheduled_date": date(2026, 12, 20),
                "scheduled_start": time(9, 0),
                "scheduled_end": time(11, 0),
                "room_id": ROOM_ID,
            },
        )


@pytest.mark.asyncio
async def test_approve_rechecks_room_conflict() -> None:
    """Persetujuan memeriksa ulang bentrok ruang sebelum mengunci jadwal."""
    request = _request(
        status=STATUS_PENDING_APPROVAL,
        approval_status=APPROVAL_PENDING,
        room_id=ROOM_ID,
    )
    other = _request(status=STATUS_APPROVED, approval_status=APPROVAL_APPROVED, room_id=ROOM_ID)
    db = FakeDb()
    repo = FakeRequestRepo(request=request, conflicts=[other])
    service = _service(repo, db)

    with pytest.raises(ConflictError):
        await service.approve_request(TENANT_ID, request.id)

    assert request.approval_status == APPROVAL_PENDING


# ---------------------------------------------------------- reservasi & stok


@pytest.mark.asyncio
async def test_approve_reserves_unit_and_cancel_releases_it() -> None:
    """Persetujuan mengunci unit; pembatalan melepas kuncinya."""
    unit = _unit()
    request = _request(status=STATUS_PENDING_APPROVAL, approval_status=APPROVAL_PENDING)
    item = _item(request, asset_unit_id=unit.id)
    db = FakeDb()
    repo = FakeRequestRepo(request=request, items=[item])
    service = _service(repo, db, asset_repo=FakeAssetRepo(units={unit.id: unit}))

    await service.approve_request(TENANT_ID, request.id)

    assert request.status == STATUS_APPROVED
    assert unit.lifecycle_status == LIFECYCLE_RESERVED

    await service.cancel_request(TENANT_ID, request.id, "Bentrok jadwal")

    assert request.status == STATUS_CANCELLED
    assert unit.lifecycle_status == LIFECYCLE_AVAILABLE


@pytest.mark.asyncio
async def test_approve_reserves_stock_and_cancel_returns_it() -> None:
    """Persetujuan mengunci stok bahan; pembatalan mengembalikannya."""
    asset_item_id = uuid.uuid4()
    asset_item = AssetItem(
        id=asset_item_id,
        tenant_id=TENANT_ID,
        category_id=uuid.uuid4(),
        name="Bahan KIMIA",
        tracking_mode="quantity",
    )
    stock = _stock(asset_item_id, "10")
    request = _request(status=STATUS_PENDING_APPROVAL, approval_status=APPROVAL_PENDING)
    item = _item(request, asset_item_id=asset_item_id, quantity=Decimal("4"))
    db = FakeDb()
    repo = FakeRequestRepo(request=request, items=[item])
    asset_repo = FakeAssetRepo(
        units={}, stocks={stock.id: stock}, items={asset_item_id: asset_item}
    )
    service = _service(repo, db, asset_repo=asset_repo)

    await service.approve_request(TENANT_ID, request.id)

    assert stock.quantity == Decimal("6")
    assert item.asset_stock_id == stock.id

    await service.cancel_request(TENANT_ID, request.id, "Bentrok jadwal")

    assert stock.quantity == Decimal("10")
    assert item.asset_stock_id is None


@pytest.mark.asyncio
async def test_reject_sets_rejected_at() -> None:
    """Penolakan mengisi waktu penolakan."""
    request = _request(status=STATUS_PENDING_APPROVAL, approval_status=APPROVAL_PENDING)
    db = FakeDb()
    repo = FakeRequestRepo(request=request)
    service = _service(repo, db)

    await service.reject_request(TENANT_ID, request.id, "Beban jam laboratorium penuh.")

    assert request.status == "rejected"
    assert request.rejected_at is not None


# ------------------------------------------------------------ aksi mandiri


@pytest.mark.asyncio
async def test_public_cancel_releases_reservations() -> None:
    """Pembatalan oleh pemohon melepas unit yang sedang dikunci."""
    unit = _unit()
    request = _request(status=STATUS_PENDING_APPROVAL, approval_status=APPROVAL_PENDING)
    item = _item(request, asset_unit_id=unit.id)
    db = FakeDb()
    repo = FakeRequestRepo(request=request, items=[item])
    service = _service(repo, db, asset_repo=FakeAssetRepo(units={unit.id: unit}))

    await service.approve_request(TENANT_ID, request.id)
    assert unit.lifecycle_status == LIFECYCLE_RESERVED

    data = await service.cancel_public(
        TENANT_ID,
        ticket_code=request.ticket_code,
        tracking_token=TRACKING_TOKEN,
        applicant_id=request.applicant_id,
    )

    assert data["status"] == STATUS_CANCELLED
    assert unit.lifecycle_status == LIFECYCLE_AVAILABLE


@pytest.mark.asyncio
async def test_public_cancel_rejects_wrong_tracking_token() -> None:
    """Token pelacakan yang salah tidak boleh membatalkan tiket orang lain."""
    request = _request(status=STATUS_APPROVED, approval_status=APPROVAL_APPROVED)
    db = FakeDb()
    repo = FakeRequestRepo(request=request)
    service = _service(repo, db)

    with pytest.raises(NotFoundError):
        await service.cancel_public(
            TENANT_ID,
            ticket_code=request.ticket_code,
            tracking_token="token-salah-123456789",
            applicant_id=request.applicant_id,
        )


@pytest.mark.asyncio
async def test_public_practicum_complete_clears_liability() -> None:
    """Praktikum tanpa alat yang dikonfirmasi selesai melepas tanggungan."""
    service_type = _service_type(requires_tools=False)
    request = _request(
        service_type_id=service_type.id,
        is_practicum=True,
        liability_status=LIABILITY_PENDING,
        status=STATUS_APPROVED,
        approval_status=APPROVAL_APPROVED,
    )
    db = FakeDb()
    repo = FakeRequestRepo(request=request, service_type=service_type)
    service = _service(repo, db)

    data = await service.practicum_complete_public(
        TENANT_ID,
        ticket_code=request.ticket_code,
        tracking_token=TRACKING_TOKEN,
        applicant_id=request.applicant_id,
    )

    assert data["practicum_completed"] is True
    assert request.liability_status == LIABILITY_COMPLETE
    assert request.status == STATUS_CLOSED


# -------------------------------------------------------------- validasi


@pytest.mark.asyncio
async def test_mismatched_pool_is_rejected() -> None:
    """Alokasi stok item harus sesuai jenis layanan."""
    service_type = _service_type(pool="praktikum")
    db = FakeDb()
    repo = FakeRequestRepo(service_type=service_type)
    service = _service(repo, db)

    with pytest.raises(BadRequestError):
        await service.create_request(
            TENANT_ID,
            {
                "service_type_id": service_type.id,
                "title": "Praktikum",
                "applicant_name": "Budi Santoso",
                "applicant_id": "2210112345",
                "scheduled_date": date(2026, 12, 20),
                "items": [
                    {
                        "item_name": "Mikroskop",
                        "pool": "penelitian",
                        "quantity": 1,
                    }
                ],
            },
        )


@pytest.mark.asyncio
async def test_collective_overtime_without_members_is_rejected() -> None:
    """Izin lembur kolektif wajib menyertakan anggota tim."""
    service_type = _service_type(code="L", sub_type="Kolektif", pool=None, requires_members=True)
    db = FakeDb()
    repo = FakeRequestRepo(service_type=service_type)
    service = _service(repo, db)

    with pytest.raises(BadRequestError):
        await service.create_request(
            TENANT_ID,
            {
                "service_type_id": service_type.id,
                "title": "Izin lembur",
                "applicant_name": "Budi Santoso",
                "applicant_id": "2210112345",
                "scheduled_date": date(2026, 12, 20),
            },
        )


@pytest.mark.asyncio
async def test_is_practicum_true_for_external_practicum() -> None:
    """Kode praktikum eksternal (P-EKS) ikut ditandai sebagai praktikum."""
    service_type = _service_type(category="external", code="P-EKS", label="Praktikum Eksternal")
    db = FakeDb()
    repo = FakeRequestRepo(service_type=service_type)
    service = _service(repo, db)

    await service.create_request(
        TENANT_ID,
        {
            "service_type_id": service_type.id,
            "title": "Praktikum Eksternal",
            "applicant_name": "Budi Santoso",
            "applicant_id": "2210112345",
            "scheduled_date": date(2026, 12, 20),
        },
    )

    created = db.requests()[-1]
    assert created.is_practicum is True


@pytest.mark.asyncio
async def test_ticket_and_letter_share_one_number() -> None:
    """Nomor tiket dan nomor surat berasal dari satu angka urut yang sama."""
    service_type = _service_type()
    db = FakeDb()
    repo = FakeRequestRepo(service_type=service_type)
    service = _service(repo, db)

    await service.create_request(
        TENANT_ID,
        {
            "service_type_id": service_type.id,
            "title": "Praktikum",
            "applicant_name": "Budi Santoso",
            "applicant_id": "2210112345",
            "scheduled_date": date(2026, 12, 20),
        },
    )

    created = db.requests()[-1]
    assert created.ticket_code == "REQ-2026-001"
    assert created.letter_no == "001/Lab-FST/P/2026"


@pytest.mark.asyncio
async def test_request_without_tools_is_marked_not_required() -> None:
    """Pengajuan tanpa alat langsung berstatus "Tanpa Alat"."""
    service_type = _service_type(code="K", label="Peminjaman Ruang", requires_tools=False)
    db = FakeDb()
    repo = FakeRequestRepo(service_type=service_type)
    service = _service(repo, db)

    await service.create_request(
        TENANT_ID,
        {
            "service_type_id": service_type.id,
            "title": "Peminjaman ruang",
            "applicant_name": "Budi Santoso",
            "applicant_id": "2210112345",
            "scheduled_date": date(2026, 12, 20),
        },
    )

    created = db.requests()[-1]
    assert created.pickup_status == PICKUP_NOT_REQUIRED


@pytest.mark.asyncio
async def test_staff_can_mark_pickup_as_not_required() -> None:
    """Petugas boleh menandai pengajuan sebagai "Tanpa Alat" saat serah terima."""
    request = _request(status=STATUS_APPROVED, approval_status=APPROVAL_APPROVED)
    db = FakeDb()
    repo = FakeRequestRepo(request=request)
    service = _service(repo, db)

    await service.pickup_request(
        TENANT_ID, request.id, {"note": "Tidak ada alat", "pickup_status": PICKUP_NOT_REQUIRED}
    )

    assert request.pickup_status == PICKUP_NOT_REQUIRED
    assert request.status == STATUS_APPROVED


@pytest.mark.asyncio
async def test_pickup_marks_units_borrowed() -> None:
    """Serah terima memindahkan unit dari terkunci menjadi dipinjam."""
    unit = _unit(lifecycle_status=LIFECYCLE_RESERVED)
    request = _request(status=STATUS_APPROVED, approval_status=APPROVAL_APPROVED)
    item = _item(request, asset_unit_id=unit.id)
    db = FakeDb()
    repo = FakeRequestRepo(request=request, items=[item])
    service = _service(repo, db, asset_repo=FakeAssetRepo(units={unit.id: unit}))

    await service.pickup_request(TENANT_ID, request.id, {"note": "Alat diserahkan"})

    assert request.pickup_status == PICKUP_TAKEN
    assert request.status == STATUS_PICKED_UP
    assert unit.lifecycle_status == "borrowed"
    assert item.status == ITEM_RELEASED
