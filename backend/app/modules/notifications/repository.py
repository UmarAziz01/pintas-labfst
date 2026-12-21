"""Akses data outbox notifikasi dan notifikasi in-app."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.utils import WIB
from app.modules.notifications.models import (
    CHANNEL_IN_APP,
    DEFAULT_MAX_ATTEMPTS,
    OUTBOX_STATUS_FAILED,
    OUTBOX_STATUS_PENDING,
    InAppNotification,
    NotificationOutbox,
    PushSubscription,
)

#: Seluruh notifikasi, termasuk yang sudah dibaca.
SCOPE_ALL = "all"
#: Hanya notifikasi yang belum dibaca.
SCOPE_UNREAD = "unread"
#: Hanya notifikasi yang diterima hari ini (WIB).
SCOPE_TODAY = "today"
#: Notifikasi yang belum dibaca ATAU diterima hari ini — dipakai lonceng.
SCOPE_BELL = "bell"
NOTIFICATION_SCOPES = (SCOPE_ALL, SCOPE_UNREAD, SCOPE_TODAY, SCOPE_BELL)


def today_start_utc(now: datetime | None = None) -> datetime:
    """Batas awal hari ini dalam UTC, dihitung dari tengah malam WIB.

    Notifikasi disimpan dengan ``timestamptz`` (UTC), sedangkan "hari ini"
    dimaksudkan menurut waktu Indonesia Barat.
    """
    local = (now or datetime.now(UTC)).astimezone(WIB)
    start_local = local.replace(hour=0, minute=0, second=0, microsecond=0)
    return start_local.astimezone(UTC)



class OutboxRepository:
    """Akses data tabel ``notification_outbox``."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_by_idempotency_key(
        self, tenant_id: uuid.UUID, idempotency_key: str
    ) -> NotificationOutbox | None:
        """Cari baris outbox berdasarkan idempotency key dalam satu tenant."""
        stmt = select(NotificationOutbox).where(
            NotificationOutbox.tenant_id == tenant_id,
            NotificationOutbox.idempotency_key == idempotency_key,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def enqueue(
        self,
        *,
        tenant_id: uuid.UUID,
        channel: str,
        recipient: str,
        template: str,
        payload: dict[str, Any] | None = None,
        idempotency_key: str,
        recipient_user_id: uuid.UUID | None = None,
        max_attempts: int = DEFAULT_MAX_ATTEMPTS,
        next_attempt_at: datetime | None = None,
    ) -> tuple[NotificationOutbox, bool]:
        """Buat baris outbox baru.

        Returns ``(row, created)``. ``created`` False bila baris dengan
        ``idempotency_key`` yang sama sudah ada — kasus itu tidak membuat baris
        baru dan tidak memicu pengiriman ulang.
        """
        existing = await self.get_by_idempotency_key(tenant_id, idempotency_key)
        if existing is not None:
            return existing, False

        row = NotificationOutbox(
            tenant_id=tenant_id,
            channel=channel,
            recipient=recipient,
            recipient_user_id=recipient_user_id,
            template=template,
            payload=payload or {},
            idempotency_key=idempotency_key,
            status=OUTBOX_STATUS_PENDING,
            attempts=0,
            max_attempts=max_attempts,
            next_attempt_at=next_attempt_at or datetime.now(UTC),
        )
        self.db.add(row)
        try:
            await self.db.flush()
        except IntegrityError:
            # Balapan dengan enqueue lain untuk key yang sama — ambil baris yang
            # menang dan jangan kirim ulang.
            await self.db.rollback()
            existing = await self.get_by_idempotency_key(tenant_id, idempotency_key)
            if existing is None:
                raise
            return existing, False
        return row, True

    async def claim_pending(
        self,
        *,
        now: datetime,
        limit: int = 20,
    ) -> list[NotificationOutbox]:
        """Ambil baris yang jatuh tempo untuk diproses.

        Men mencakup status ``pending`` dan ``failed`` (percobaan ulang dengan
        backoff). Baris dikunci dengan ``FOR UPDATE SKIP LOCKED`` sehingga
        beberapa worker bisa berjalan bersamaan tanpa memproses baris yang
        sama.
        """
        stmt = (
            select(NotificationOutbox)
            .where(
                NotificationOutbox.status.in_((OUTBOX_STATUS_PENDING, OUTBOX_STATUS_FAILED)),
                NotificationOutbox.next_attempt_at <= now,
            )
            .order_by(NotificationOutbox.next_attempt_at.asc())
            .limit(limit)
            .with_for_update(skip_locked=True)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def mark_sent(self, row: NotificationOutbox, *, now: datetime) -> None:
        """Tandai baris sebagai terkirim."""
        row.status = "sent"
        row.sent_at = now
        row.last_error = None
        await self.db.flush()

    async def mark_failed(
        self,
        row: NotificationOutbox,
        *,
        error: str,
        next_attempt_at: datetime,
        dead: bool = False,
    ) -> None:
        """Tandai baris gagal; ``dead`` True berarti percobaan habis."""
        row.status = "dead" if dead else "failed"
        row.last_error = error[:2000]
        row.next_attempt_at = next_attempt_at
        await self.db.flush()

    async def count_status(self, tenant_id: uuid.UUID, status: str) -> int:
        """Hitung baris outbox per status dalam satu tenant."""
        stmt = (
            select(func.count())
            .select_from(NotificationOutbox)
            .where(
                NotificationOutbox.tenant_id == tenant_id,
                NotificationOutbox.status == status,
            )
        )
        return int((await self.db.execute(stmt)).scalar_one() or 0)

    async def purge_old(
        self, *, older_than: datetime, statuses: tuple[str, ...] = ("sent", "dead")
    ) -> int:
        """Hapus baris lama yang sudah selesai (digunakan worker cleanup)."""
        stmt = delete(NotificationOutbox).where(
            NotificationOutbox.status.in_(statuses),
            NotificationOutbox.created_at < older_than,
        )
        result = await self.db.execute(stmt)
        await self.db.commit()
        return int(result.rowcount or 0)


class InAppNotificationRepository:
    """Akses data tabel ``notifications`` (notifikasi in-app)."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create(
        self,
        *,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        title: str,
        body: str,
        category: str = "general",
        link: str | None = None,
    ) -> InAppNotification:
        """Buat notifikasi in-app baru."""
        row = InAppNotification(
            tenant_id=tenant_id,
            user_id=user_id,
            title=title,
            body=body,
            category=category,
            link=link,
            is_read=False,
        )
        self.db.add(row)
        await self.db.flush()
        return row

    async def list_for_user(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        *,
        scope: str = SCOPE_ALL,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[InAppNotification], int]:
        """Daftar notifikasi milik satu user beserta totalnya.

        ``scope`` menentukan potongan notifikasi yang dikembalikan:

        * ``all`` — seluruh arsip notifikasi.
        * ``unread`` — yang belum dibaca saja.
        * ``today`` — yang diterima hari ini (WIB).
        * ``bell`` — belum dibaca ATAU diterima hari ini (isi dropdown lonceng).
        """
        filters = [
            InAppNotification.tenant_id == tenant_id,
            InAppNotification.user_id == user_id,
        ]
        if scope == SCOPE_UNREAD:
            filters.append(InAppNotification.is_read.is_(False))
        elif scope == SCOPE_TODAY:
            filters.append(InAppNotification.created_at >= today_start_utc())
        elif scope == SCOPE_BELL:
            filters.append(
                or_(
                    InAppNotification.is_read.is_(False),
                    InAppNotification.created_at >= today_start_utc(),
                )
            )

        count_stmt = select(func.count()).select_from(InAppNotification).where(*filters)
        total = int((await self.db.execute(count_stmt)).scalar_one() or 0)

        stmt = (
            select(InAppNotification)
            .where(*filters)
            .order_by(InAppNotification.created_at.desc())
            .offset(offset)
            .limit(limit)
        )
        rows = list((await self.db.execute(stmt)).scalars().all())
        return rows, total

    async def get(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID, notification_id: uuid.UUID
    ) -> InAppNotification | None:
        """Ambil satu notifikasi milik user."""
        stmt = select(InAppNotification).where(
            InAppNotification.id == notification_id,
            InAppNotification.tenant_id == tenant_id,
            InAppNotification.user_id == user_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def mark_read(
        self,
        row: InAppNotification,
        *,
        now: datetime,
    ) -> InAppNotification:
        """Tandai satu notifikasi sebagai sudah dibaca."""
        row.is_read = True
        row.read_at = now
        await self.db.flush()
        return row

    async def mark_all_read(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        *,
        now: datetime,
    ) -> int:
        """Tandai semua notifikasi milik user sebagai sudah dibaca."""
        rows, _ = await self.list_for_user(
            tenant_id, user_id, scope=SCOPE_UNREAD, limit=1000
        )
        for row in rows:
            row.is_read = True
            row.read_at = now
        await self.db.flush()
        return len(rows)

    async def count_unread(self, tenant_id: uuid.UUID, user_id: uuid.UUID) -> int:
        """Hitung notifikasi belum dibaca milik user."""
        stmt = (
            select(func.count())
            .select_from(InAppNotification)
            .where(
                InAppNotification.tenant_id == tenant_id,
                InAppNotification.user_id == user_id,
                InAppNotification.is_read.is_(False),
            )
        )
        return int((await self.db.execute(stmt)).scalar_one() or 0)

    async def delete_for_user(
        self,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        *,
        notification_ids: list[uuid.UUID] | None = None,
    ) -> int:
        """Hapus notifikasi milik user.

        ``notification_ids`` Kosongkan seluruh arsip notifikasi miliknya;
        isi dengan daftar id untuk menghapus hanya notifikasi tersebut.
        """
        stmt = delete(InAppNotification).where(
            InAppNotification.tenant_id == tenant_id,
            InAppNotification.user_id == user_id,
        )
        if notification_ids is not None:
            stmt = stmt.where(InAppNotification.id.in_(notification_ids))
        result = await self.db.execute(stmt)
        await self.db.flush()
        return int(result.rowcount or 0)

    async def purge_old(self, *, older_than: datetime) -> int:
        """Hapus notifikasi in-app lama (dipakai worker cleanup)."""
        stmt = select(InAppNotification).where(InAppNotification.created_at < older_than)
        rows = list((await self.db.execute(stmt)).scalars().all())
        for row in rows:
            await self.db.delete(row)
        await self.db.flush()
        return len(rows)


class PushSubscriptionRepository:
    """Akses data tabel ``push_subscriptions`` (subscription Web Push)."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def upsert(
        self,
        *,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        endpoint: str,
        p256dh: str,
        auth_secret: str,
        user_agent: str | None = None,
    ) -> PushSubscription:
        """Daftarkan atau segarkan subscription milik seorang pengguna.

        Endpoint yang sama dipoles ulang — ini yang terjadi ketika browser
        membuat subscription baru untuk perangkat yang sama.
        """
        stmt = select(PushSubscription).where(
            PushSubscription.tenant_id == tenant_id,
            PushSubscription.user_id == user_id,
            PushSubscription.endpoint == endpoint,
        )
        row = (await self.db.execute(stmt)).scalar_one_or_none()
        if row is None:
            row = PushSubscription(
                tenant_id=tenant_id,
                user_id=user_id,
                endpoint=endpoint,
                p256dh=p256dh,
                auth_secret=auth_secret,
            )
            self.db.add(row)
        else:
            row.p256dh = p256dh
            row.auth_secret = auth_secret
            row.is_active = True
            row.failure_count = 0
            row.last_error = None
        row.user_agent = user_agent
        await self.db.flush()
        return row

    async def list_for_user(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID, *, only_active: bool = True
    ) -> list[PushSubscription]:
        """Daftar subscription milik seorang pengguna."""
        filters = [
            PushSubscription.tenant_id == tenant_id,
            PushSubscription.user_id == user_id,
        ]
        if only_active:
            filters.append(PushSubscription.is_active.is_(True))
        stmt = select(PushSubscription).where(*filters).order_by(PushSubscription.created_at.desc())
        return list((await self.db.execute(stmt)).scalars().all())

    async def get(self, subscription_id: uuid.UUID) -> PushSubscription | None:
        """Ambil satu subscription berdasarkan id."""
        stmt = select(PushSubscription).where(PushSubscription.id == subscription_id)
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def find_by_endpoint(
        self, tenant_id: uuid.UUID, user_id: uuid.UUID, endpoint: str
    ) -> PushSubscription | None:
        """Cari subscription milik user berdasarkan endpoint."""
        stmt = select(PushSubscription).where(
            PushSubscription.tenant_id == tenant_id,
            PushSubscription.user_id == user_id,
            PushSubscription.endpoint == endpoint,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def deactivate(
        self, subscription_id: uuid.UUID, *, reason: str | None = None
    ) -> None:
        """Matikan subscription (browser mencabut izin atau device hilang)."""
        row = await self.get(subscription_id)
        if row is None:
            return
        row.is_active = False
        row.last_error = reason
        await self.db.flush()

    async def mark_failure(self, subscription_id: uuid.UUID, *, reason: str) -> None:
        """Catat kegagalan kirim push pada subscription."""
        row = await self.get(subscription_id)
        if row is None:
            return
        row.failure_count = (row.failure_count or 0) + 1
        row.last_error = reason[:2000]
        await self.db.flush()


#: Ekspor konstanta kanal agar pemanggil tidak perlu mengimpor dari models.
IN_APP_CHANNEL = CHANNEL_IN_APP

#: Helper backoff eksponensial standar (dipakai worker outbox).
def backoff_delay(attempts: int, base_seconds: int = 60, max_seconds: int = 3600) -> timedelta:
    """Hitung jeda percobaan ulang berikutnya (exponential backoff)."""
    exponent = max(0, min(attempts - 1, 10))
    delay = base_seconds * (2**exponent)
    return timedelta(seconds=min(delay, max_seconds))
