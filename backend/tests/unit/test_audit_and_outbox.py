"""Unit test lapisan operasi platform: jejak audit, outbox, dan notifikasi in-app.

Test ini tidak butuh database sungguhan — ``FakeSession`` meniru perilaku
SQLAlchemy yang dipakai repository (filter WHERE, count, order by, default kolom
sisi-Python) sehingga alur repository bisa diuji secara deterministik.
"""

import uuid
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, patch

import pytest
import sqlalchemy as sa
from sqlalchemy import Column

from app.common.base_model import Base
from app.core.middleware import audit_context_ctx
from app.modules.audit.models import AuditLog, AuditLogAppendOnlyError
from app.modules.audit.repository import AuditRepository
from app.modules.audit.service import record_audit
from app.modules.notifications import dispatcher as dispatcher_mod
from app.modules.notifications.channels import (
    build_whatsapp_deep_link,
    normalize_phone,
)
from app.modules.notifications.models import (
    CHANNEL_EMAIL,
    CHANNEL_IN_APP,
    OUTBOX_STATUS_DEAD,
    OUTBOX_STATUS_FAILED,
)
from app.modules.notifications.repository import (
    InAppNotificationRepository,
    OutboxRepository,
    backoff_delay,
)
from app.modules.notifications.service import NotificationService

TENANT_ID = uuid.uuid4()
OTHER_TENANT_ID = uuid.uuid4()
USER_ID = uuid.uuid4()


# ---------------------------------------------------------------------------
# Session tiruan
# ---------------------------------------------------------------------------


def _model_for_table(table) -> type | None:
    """Cari kelas model untuk sebuah ``Table``."""
    for mapper in Base.registry.mappers:
        if mapper.local_table is table:
            return mapper.class_
    return None


class _FakeResult:
    """Hasil query tiruan."""

    def __init__(self, rows: list) -> None:
        self._rows = list(rows)

    def scalars(self) -> "_FakeResult":
        return self

    def all(self) -> list:
        return list(self._rows)

    def scalar_one_or_none(self):
        return self._rows[0] if self._rows else None

    def scalar_one(self):
        return self._rows[0] if self._rows else 0


def _extract_filters(stmt) -> list[tuple[str, object, str]]:
    """Ambil pasangan (nama_atribut, nilai, operator) dari klausa WHERE."""
    whereclause = stmt.whereclause
    if whereclause is None:
        return []
    found: list[tuple[str, object, str]] = []

    def _walk(clause) -> None:
        if clause is None:
            return
        clauses = getattr(clause, "clauses", None)
        if clauses is not None:
            for child in clauses:
                _walk(child)
            return
        left = getattr(clause, "left", None)
        key = getattr(left, "key", None)
        if key is not None and hasattr(clause, "operator"):
            found.append((key, clause.right, clause.operator))

    _walk(whereclause)
    return found


def _matches(row, filters: list[tuple[str, object, str]]) -> bool:
    """Uji satu baris terhadap daftar filter sederhana."""
    for key, value, operator in filters:
        actual = getattr(row, key, None)
        if operator in ("eq", "eq_"):
            if actual != value:
                return False
        elif operator == "in_":
            if actual not in value:
                return False
        elif operator == "not_in":
            if actual in value:
                return False
        elif operator == "ilike":
            needle = str(value).strip("%").lower()
            if needle not in str(actual or "").lower():
                return False
        elif operator == "is_":
            if value is None and actual is not None:
                return False
            if value is not None and actual is not value:
                return False
        elif operator == "ge":
            if actual is None or actual < value:
                return False
        elif operator == "le":
            if actual is None or actual > value:
                return False
        elif operator == "gt":
            if actual is None or actual <= value:
                return False
        elif operator == "lt":
            if actual is None or actual >= value:
                return False
    return True


def _extract_order(stmt) -> list[tuple[str, bool]]:
    """Ambil (nama_atribut, descending) dari klausa ORDER BY."""
    order: list[tuple[str, bool]] = []
    for clause in stmt._order_by_clauses or ():
        element = clause.element
        key = getattr(element, "key", None)
        if key is None:
            continue
        order.append((key, clause.modifier == "desc"))
    return order


def _apply_defaults(obj) -> None:
    """Terapkan default sisi-Python kolom (id, attempts, status, ...)."""
    state = sa.inspect(obj)
    mapper = state.mapper
    for column in mapper.columns:
        default = column.default
        if default is None or not default.is_scalar:
            continue
        attribute = mapper.get_property_by_column(column).key
        if getattr(obj, attribute, None) is None:
            value = default.arg
            setattr(obj, attribute, value() if callable(value) else value)


class FakeSession:
    """AsyncSession tiruan untuk unit test repository."""

    def __init__(self) -> None:
        self.rows: list = []
        self.added: list = []
        self.committed = False
        self.rolled_back = False

    # ---------------------------------------------------------- API AsyncSession
    def add(self, obj) -> None:
        self.added.append(obj)
        self.rows.append(obj)

    async def flush(self) -> None:
        for obj in self.added:
            _apply_defaults(obj)

    async def commit(self) -> None:
        self.committed = True

    async def rollback(self) -> None:
        self.rolled_back = True

    async def delete(self, obj) -> None:
        if obj in self.rows:
            self.rows.remove(obj)

    async def execute(self, stmt):
        descriptions = stmt.column_descriptions
        is_count = bool(descriptions) and descriptions[0].get("name") == "count"
        model = None
        if descriptions and descriptions[0].get("entity") is not None:
            model = descriptions[0]["entity"]
        elif is_count:
            froms = list(stmt.get_final_froms())
            model = _model_for_table(froms[0]) if froms else None

        filters = _extract_filters(stmt)
        rows = [
            row
            for row in self.rows
            if (model is None or isinstance(row, model)) and _matches(row, filters)
        ]

        if is_count:
            return _FakeResult([len(rows)])

        for key, desc in _extract_order(stmt):
            rows.sort(key=lambda row: getattr(row, key, None) or datetime.min, reverse=desc)
        return _FakeResult(rows)


@pytest.fixture
def db() -> FakeSession:
    return FakeSession()


# ---------------------------------------------------------------------------
# A. Jejak audit
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_audit_insert_and_read_with_filters(db: FakeSession) -> None:
    """Entri audit dapat disisipkan lalu dibaca kembali dengan filter."""
    repo = AuditRepository(db)

    await repo.insert(
        tenant_id=TENANT_ID,
        action="service_request.approve",
        entity_type="service_request",
        entity_id="req-1",
        actor_user_id=USER_ID,
        actor_name="Budi Santoso",
        actor_role="dosen",
        before={"status": "pending"},
        after={"status": "approved"},
        ip_address="10.0.0.1",
        request_id="req-abc",
    )
    await repo.insert(
        tenant_id=TENANT_ID,
        action="service_request.reject",
        entity_type="service_request",
        entity_id="req-2",
        actor_name="Siti Aminah",
    )
    await repo.insert(
        tenant_id=OTHER_TENANT_ID,
        action="service_request.approve",
        entity_type="service_request",
        entity_id="req-3",
        actor_name="Tenant lain",
    )
    await db.flush()

    rows, total = await repo.list_logs(TENANT_ID)
    assert total == 2
    assert {row.entity_id for row in rows} == {"req-1", "req-2"}

    rows, total = await repo.list_logs(TENANT_ID, action="service_request.approve")
    assert total == 1
    assert rows[0].entity_id == "req-1"
    assert rows[0].before_data == {"status": "pending"}
    assert rows[0].after_data == {"status": "approved"}

    rows, total = await repo.list_logs(TENANT_ID, entity_type="service_request", entity_id="req-2")
    assert total == 1
    assert rows[0].actor_name == "Siti Aminah"

    rows, total = await repo.list_logs(TENANT_ID, actor="budi")
    assert total == 1
    assert rows[0].entity_id == "req-1"

    rows, total = await repo.list_logs(TENANT_ID, actor_user_id=USER_ID)
    assert total == 1

    rows, total = await repo.list_logs(TENANT_ID, entity_type="pengajuan")
    assert total == 0


@pytest.mark.asyncio
async def test_audit_read_filters_by_date_range(db: FakeSession) -> None:
    """Filter rentang tanggal membatasi entri yang dikembalikan."""
    repo = AuditRepository(db)

    lama = await repo.insert(
        tenant_id=TENANT_ID,
        action="a.lama",
        entity_type="service_request",
        entity_id="req-lama",
    )
    baru = await repo.insert(
        tenant_id=TENANT_ID,
        action="a.baru",
        entity_type="service_request",
        entity_id="req-baru",
    )
    await db.flush()

    base = datetime(2026, 12, 1, tzinfo=UTC)
    lama.created_at = base
    baru.created_at = base + timedelta(days=10)

    rows, total = await repo.list_logs(
        TENANT_ID, date_from=base + timedelta(days=5), date_to=base + timedelta(days=12)
    )
    assert total == 1
    assert rows[0].entity_id == "req-baru"


@pytest.mark.asyncio
async def test_audit_rows_cannot_be_updated_or_deleted(db: FakeSession) -> None:
    """Repository audit tidak punya operasi update/delete dan ORM menolak keduanya."""
    repo = AuditRepository(db)

    assert not hasattr(repo, "update")
    assert not hasattr(repo, "delete")
    assert not hasattr(repo, "upsert")

    row = await repo.insert(
        tenant_id=TENANT_ID,
        action="service_request.approve",
        entity_type="service_request",
        entity_id="req-1",
    )
    state = sa.inspect(row)

    with pytest.raises(AuditLogAppendOnlyError):
        AuditLog.__mapper__.dispatch.before_update(AuditLog.__mapper__, None, state)

    with pytest.raises(AuditLogAppendOnlyError):
        AuditLog.__mapper__.dispatch.before_delete(AuditLog.__mapper__, None, state)


@pytest.mark.asyncio
async def test_record_audit_fills_request_context(db: FakeSession) -> None:
    """``record_audit`` mengambil request id, IP, dan user agent dari konteks."""
    token = audit_context_ctx.set(
        {
            "request_id": "req-777",
            "ip_address": "192.168.1.10",
            "user_agent": "pytest/1.0",
        }
    )
    try:
        row = await record_audit(
            db,
            tenant_id=TENANT_ID,
            action="notifikasi.kirim",
            entity_type="notification_outbox",
            entity_id="abc",
            actor={"user_id": str(USER_ID), "name": "Budi", "role": "dosen"},
        )
    finally:
        audit_context_ctx.reset(token)

    assert row is not None
    assert row.request_id == "req-777"
    assert row.ip_address == "192.168.1.10"
    assert row.user_agent == "pytest/1.0"
    assert row.actor_user_id == USER_ID
    assert row.actor_name == "Budi"
    assert row.actor_role == "dosen"


# ---------------------------------------------------------------------------
# B. Outbox
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_outbox_enqueue_with_same_key_twice_creates_one_row(db: FakeSession) -> None:
    """Idempotency key yang sama tidak membuat baris kedua."""
    repo = OutboxRepository(db)

    row, created = await repo.enqueue(
        tenant_id=TENANT_ID,
        channel=CHANNEL_EMAIL,
        recipient="budi@example.com",
        template="reminder_h3",
        payload={"subject": "Halo"},
        idempotency_key="req-1:h3-reminder",
    )
    assert created is True

    again, created_again = await repo.enqueue(
        tenant_id=TENANT_ID,
        channel=CHANNEL_EMAIL,
        recipient="budi@example.com",
        template="reminder_h3",
        payload={"subject": "Halo"},
        idempotency_key="req-1:h3-reminder",
    )
    assert created_again is False
    assert again.id == row.id
    assert len(db.rows) == 1

    # Tenant berbeda tetap boleh memakai key yang sama.
    _, created_other = await repo.enqueue(
        tenant_id=OTHER_TENANT_ID,
        channel=CHANNEL_EMAIL,
        recipient="budi@example.com",
        template="reminder_h3",
        payload={"subject": "Halo"},
        idempotency_key="req-1:h3-reminder",
    )
    assert created_other is True
    assert len(db.rows) == 2


@pytest.mark.asyncio
async def test_failed_send_increments_attempts_and_schedules_backoff(db: FakeSession) -> None:
    """Kegagalan pengiriman menambah attempts dan menjadwalkan percobaan ulang."""
    repo = OutboxRepository(db)
    row, _ = await repo.enqueue(
        tenant_id=TENANT_ID,
        channel=CHANNEL_EMAIL,
        recipient="budi@example.com",
        template="ticket_issued",
        payload={"subject": "Bukti Pengajuan", "html_body": "<p>x</p>"},
        idempotency_key="k1",
        max_attempts=5,
    )
    now = datetime.now(UTC)

    async def _boom(**_kwargs):
        raise RuntimeError("SMTP tidak tersedia")

    with patch.object(dispatcher_mod, "send_email_channel", _boom):
        ok = await dispatcher_mod.dispatch_row(db, row, now=now)

    assert ok is False
    assert row.attempts == 1
    assert row.status == OUTBOX_STATUS_FAILED
    assert row.last_error is not None
    assert "SMTP tidak tersedia" in row.last_error
    assert row.next_attempt_at > now
    # Backoff eksponensial: percobaan pertama dijadwalkan ~60 detik ke depan.
    assert timedelta(seconds=30) < row.next_attempt_at - now <= timedelta(seconds=90)


@pytest.mark.asyncio
async def test_send_beyond_max_attempts_is_marked_dead(db: FakeSession) -> None:
    """Setelah ``max_attempts`` tercapai, baris ditandai ``dead``."""
    repo = OutboxRepository(db)
    row, _ = await repo.enqueue(
        tenant_id=TENANT_ID,
        channel=CHANNEL_EMAIL,
        recipient="budi@example.com",
        template="ticket_issued",
        payload={"subject": "Bukti Pengajuan"},
        idempotency_key="k2",
        max_attempts=2,
    )
    now = datetime.now(UTC)

    async def _boom(**_kwargs):
        raise RuntimeError("SMTP tidak tersedia")

    with patch.object(dispatcher_mod, "send_email_channel", _boom):
        await dispatcher_mod.dispatch_row(db, row, now=now)
        assert row.status == OUTBOX_STATUS_FAILED
        assert row.attempts == 1

        await dispatcher_mod.dispatch_row(db, row, now=now)
        assert row.attempts == 2
        assert row.status == OUTBOX_STATUS_DEAD


@pytest.mark.asyncio
async def test_successful_send_marks_row_sent(db: FakeSession) -> None:
    """Pengiriman yang berhasil menandai baris ``sent``."""
    repo = OutboxRepository(db)
    row, _ = await repo.enqueue(
        tenant_id=TENANT_ID,
        channel=CHANNEL_EMAIL,
        recipient="budi@example.com",
        template="ticket_issued",
        payload={"subject": "Bukti Pengajuan"},
        idempotency_key="k3",
    )
    now = datetime.now(UTC)

    async def _ok(**_kwargs):
        return None

    with patch.object(dispatcher_mod, "send_email_channel", _ok):
        ok = await dispatcher_mod.dispatch_row(db, row, now=now)

    assert ok is True
    assert row.status == "sent"
    assert row.sent_at == now
    assert row.attempts == 0


def test_backoff_delay_is_exponential_and_capped() -> None:
    """Jeda percobaan ulang tumbuh eksponensial dan dibatasi maksimum."""
    assert backoff_delay(1, base_seconds=60) == timedelta(seconds=60)
    assert backoff_delay(2, base_seconds=60) == timedelta(seconds=120)
    assert backoff_delay(3, base_seconds=60) == timedelta(seconds=240)
    assert backoff_delay(20, base_seconds=60, max_seconds=3600) == timedelta(seconds=3600)


@pytest.mark.asyncio
async def test_service_enqueue_is_idempotent_and_does_not_resend(db: FakeSession) -> None:
    """``NotificationService.enqueue`` tidak mengirim ulang pesan duplikat."""
    service = NotificationService(db)

    with patch.object(dispatcher_mod, "dispatch_row", AsyncMock(return_value=True)) as dispatch:
        row, created = await service.enqueue(
            tenant_id=TENANT_ID,
            channel=CHANNEL_EMAIL,
            recipient="budi@example.com",
            template="reminder_h3",
            payload={"subject": "Halo"},
            idempotency_key="req-9:h3-reminder",
        )
        assert created is True

        again, created_again = await service.enqueue(
            tenant_id=TENANT_ID,
            channel=CHANNEL_EMAIL,
            recipient="budi@example.com",
            template="reminder_h3",
            payload={"subject": "Halo"},
            idempotency_key="req-9:h3-reminder",
        )
        assert created_again is False
        assert again.id == row.id

    assert dispatch.await_count == 0


# ---------------------------------------------------------------------------
# C. Notifikasi in-app
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_in_app_notification_list_mark_read_and_unread_count(db: FakeSession) -> None:
    """Daftar notifikasi, tandai terbaca, dan hitungan belum terbaca."""
    repo = InAppNotificationRepository(db)

    for index in range(3):
        await repo.create(
            tenant_id=TENANT_ID,
            user_id=USER_ID,
            title=f"Judul {index}",
            body="Isi notifikasi",
            category="service_request",
            link="/services",
        )
    await repo.create(
        tenant_id=OTHER_TENANT_ID,
        user_id=USER_ID,
        title="Milik tenant lain",
        body="x",
    )
    await db.flush()

    rows, total = await repo.list_for_user(TENANT_ID, USER_ID)
    assert total == 3
    assert len(rows) == 3
    assert all(row.is_read is False for row in rows)

    assert await repo.count_unread(TENANT_ID, USER_ID) == 3

    unread_rows, unread_total = await repo.list_for_user(TENANT_ID, USER_ID, only_unread=True)
    assert unread_total == 3
    assert len(unread_rows) == 3

    first = unread_rows[0]
    await repo.mark_read(first, now=datetime.now(UTC))
    assert first.is_read is True
    assert first.read_at is not None
    assert await repo.count_unread(TENANT_ID, USER_ID) == 2

    changed = await repo.mark_all_read(TENANT_ID, USER_ID, now=datetime.now(UTC))
    assert changed == 2
    assert await repo.count_unread(TENANT_ID, USER_ID) == 0


@pytest.mark.asyncio
async def test_in_app_notification_get_is_scoped_to_owner(db: FakeSession) -> None:
    """Notifikasi milik pengguna lain tidak bisa diambil."""
    repo = InAppNotificationRepository(db)
    lain = uuid.uuid4()

    row = await repo.create(
        tenant_id=TENANT_ID,
        user_id=USER_ID,
        title="Rahasia",
        body="x",
    )
    await db.flush()

    assert await repo.get(TENANT_ID, USER_ID, row.id) is not None
    assert await repo.get(TENANT_ID, lain, row.id) is None
    assert await repo.get(OTHER_TENANT_ID, USER_ID, row.id) is None


# ---------------------------------------------------------------------------
# D. Kanal WhatsApp / Telegram
# ---------------------------------------------------------------------------


def test_whatsapp_deep_link_uses_wa_me() -> None:
    """Pembangun tautan dalam menghasilkan URL ``wa.me``."""
    link = build_whatsapp_deep_link("081234567890", "Halo, pengingat H-3")

    assert link.startswith("https://wa.me/")
    assert "text=" in link
    assert link.split("/")[3].split("?")[0] == "6281234567890"
    assert "Halo%2C%20pengingat%20H-3" in link


def test_whatsapp_deep_link_encodes_message() -> None:
    """Pesan berisi spasi/karakter khusus ter-url-encode dengan benar."""
    link = build_whatsapp_deep_link("628123456789", "Halo dunia")

    assert link.startswith("https://wa.me/628123456789?text=")
    assert " " not in link


def test_normalize_phone_converts_local_number() -> None:
    """Nomor lokal ``08xx`` dinormalisasi ke format internasional."""
    assert normalize_phone("0812 3456 7890") == "6281234567890"
    assert normalize_phone("+62 812-3456-789") == "628123456789"
    assert normalize_phone("") == ""
