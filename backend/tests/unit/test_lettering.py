"""Unit test penomoran surat: mulai nomor, reset ke 1, dan alokasi berikutnya."""

import uuid
from unittest.mock import AsyncMock, MagicMock

import pytest
from app.common.exceptions import BadRequestError
from app.modules.lettering.models import LetterSequence
from app.modules.lettering.service import LetteringService

TENANT_ID = uuid.uuid4()


def _sequence(last_number: int, segment: str = "P", year: int = 2026) -> LetterSequence:
    return LetterSequence(
        id=uuid.uuid4(),
        tenant_id=TENANT_ID,
        segment=segment,
        year=year,
        last_number=last_number,
        prefix="Lab-FST",
        format="{seq}/{prefix}/{segment}/{year}",
    )


def _service(existing: LetterSequence | None) -> tuple[LetteringService, MagicMock]:
    """Buat service dengan session tiruan yang mengembalikan `existing`."""
    db = MagicMock()
    db.add = MagicMock()
    db.flush = AsyncMock()

    result = MagicMock()
    result.scalar_one_or_none.return_value = existing
    result.scalar_one.return_value = existing
    db.execute = AsyncMock(return_value=result)
    return LetteringService(db), db


@pytest.mark.asyncio
async def test_upsert_sets_start_number_as_next_issued() -> None:
    """Nomor mulai = nomor berikutnya yang terbit (mis. penomoran sudah ke 80)."""
    existing = _sequence(last_number=80)
    service, _ = _service(existing)

    data = await service.upsert_sequence(
        TENANT_ID, "p", 2026, {"start_number": 81}
    )

    assert existing.last_number == 80
    assert data["next_number"] == 81
    assert data["next_letter_no"] == "081/Lab-FST/P/2026"


@pytest.mark.asyncio
async def test_upsert_creates_sequence_when_missing() -> None:
    """Sequence yang belum pernah dibuat tetap bisa ditetapkan nomor mulanya."""
    service, db = _service(None)

    await service.upsert_sequence(TENANT_ID, "PM", 2026, {"start_number": 5})

    assert db.add.call_count == 1
    created: LetterSequence = db.add.call_args.args[0]
    assert created.segment == "PM"
    assert created.last_number == 4


@pytest.mark.asyncio
async def test_upsert_rejects_start_number_below_one() -> None:
    service, _ = _service(_sequence(last_number=10))

    with pytest.raises(BadRequestError):
        await service.upsert_sequence(TENANT_ID, "P", 2026, {"start_number": 0})


@pytest.mark.asyncio
async def test_reset_returns_numbering_to_one() -> None:
    existing = _sequence(last_number=42)
    service, _ = _service(existing)

    data = await service.reset_sequence(TENANT_ID, "P", 2026)

    assert existing.last_number == 0
    assert data["next_number"] == 1
    assert data["next_letter_no"] == "001/Lab-FST/P/2026"


@pytest.mark.asyncio
async def test_preview_does_not_consume_number() -> None:
    existing = _sequence(last_number=12)
    service, _ = _service(existing)

    data = await service.preview_next(TENANT_ID, "P", 2026)

    assert existing.last_number == 12
    assert data["next_number"] == 13
    assert data["next_letter_no"] == "013/Lab-FST/P/2026"


@pytest.mark.asyncio
async def test_allocate_next_increments_number() -> None:
    existing = _sequence(last_number=80)
    service, _ = _service(existing)

    letter_no = await service.allocate_next(TENANT_ID, "P", 2026)

    assert existing.last_number == 81
    assert letter_no == "081/Lab-FST/P/2026"
