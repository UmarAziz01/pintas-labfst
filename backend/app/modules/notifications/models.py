"""Model notifikasi: jejak email terkirim, outbox transaksional, dan in-app.

Tiga tabel dengan peran berbeda:

``email_logs``
    Jejak satu percobaan pengiriman email (sudah ada sebelumnya).

``notification_outbox``
    Antrean transaksional. Pesan ditulis dulu ke tabel ini di dalam transaksi
    bisnis, lalu dikirim oleh worker. ``idempotency_key`` yang unik per tenant
    mencegah pesan terkirim dua kali.

``notifications``
    Notifikasi in-app untuk pengguna (lonceng notifikasi di dashboard).
"""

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
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, TenantMixin, TimestampMixin, UUIDMixin

#: Status percobaan pengiriman.
STATUS_SENT = "sent"
STATUS_FAILED = "failed"
STATUS_SKIPPED = "skipped"
EMAIL_STATUSES = (STATUS_SENT, STATUS_FAILED, STATUS_SKIPPED)

# ------------------------------------------------------- kanal outbox

#: Kanal pengiriman yang didukung outbox.
CHANNEL_EMAIL = "email"
CHANNEL_WHATSAPP = "whatsapp"
CHANNEL_TELEGRAM = "telegram"
CHANNEL_IN_APP = "in_app"
CHANNEL_PUSH = "push"
CHANNELS = (CHANNEL_EMAIL, CHANNEL_WHATSAPP, CHANNEL_TELEGRAM, CHANNEL_IN_APP, CHANNEL_PUSH)

#: Status baris outbox.
OUTBOX_STATUS_PENDING = "pending"
OUTBOX_STATUS_SENT = "sent"
OUTBOX_STATUS_FAILED = "failed"
OUTBOX_STATUS_DEAD = "dead"
OUTBOX_STATUSES = (
    OUTBOX_STATUS_PENDING,
    OUTBOX_STATUS_SENT,
    OUTBOX_STATUS_FAILED,
    OUTBOX_STATUS_DEAD,
)

#: Batas percobaan pengiriman default sebelum baris ditandai ``dead``.
DEFAULT_MAX_ATTEMPTS = 5


class EmailLog(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Jejak satu email yang dikirim (atau gagal dikirim)."""

    __tablename__ = "email_logs"
    __table_args__ = (
        Index("ix_email_logs_tenant_created", "tenant_id", "created_at"),
        Index("ix_email_logs_tenant_recipient", "tenant_id", "recipient"),
    )

    recipient: Mapped[str] = mapped_column(String(200), nullable=False)
    subject: Mapped[str] = mapped_column(String(250), nullable=False)
    template: Mapped[str] = mapped_column(String(60), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default=STATUS_SENT, server_default="sent"
    )
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    payload: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)


class NotificationOutbox(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Antrean pesan transaksional yang dikirim oleh worker.

    ``idempotency_key`` unik per tenant: enqueue dengan key yang sama tidak
    membuat baris kedua dan tidak mengirim ulang pesan.
    """

    __tablename__ = "notification_outbox"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id", "idempotency_key", name="uq_notification_outbox_tenant_key"
        ),
        Index(
            "ix_notification_outbox_tenant_status",
            "tenant_id",
            "status",
            "next_attempt_at",
        ),
        Index("ix_notification_outbox_tenant_created", "tenant_id", "created_at"),
    )

    channel: Mapped[str] = mapped_column(String(20), nullable=False)
    recipient: Mapped[str] = mapped_column(String(200), nullable=False)
    recipient_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    template: Mapped[str] = mapped_column(String(60), nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    idempotency_key: Mapped[str] = mapped_column(String(180), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=OUTBOX_STATUS_PENDING,
        server_default="pending",
    )
    attempts: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    max_attempts: Mapped[int] = mapped_column(
        Integer, nullable=False, default=DEFAULT_MAX_ATTEMPTS, server_default=text("5")
    )
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    next_attempt_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class PushSubscription(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Subscription Web Push milik satu pengguna (browser/perangkat).

    Satu pengguna boleh punya lebih dari satu subscription — misalnya satu
    untuk browser di laptop dan satu untuk PWA di ponsel.
    """

    __tablename__ = "push_subscriptions"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id", "user_id", "endpoint", name="uq_push_subscriptions_user_endpoint"
        ),
        Index("ix_push_subscriptions_tenant_user", "tenant_id", "user_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    endpoint: Mapped[str] = mapped_column(Text, nullable=False)
    p256dh: Mapped[str] = mapped_column(Text, nullable=False)
    auth_secret: Mapped[str] = mapped_column(Text, nullable=False)
    user_agent: Mapped[str | None] = mapped_column(String(400), nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    failure_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)


def serialize_push_subscription(row: PushSubscription) -> dict[str, Any]:
    """Serialisasi subscription push (tanpa membocorkan kunci privat)."""
    return {
        "id": str(row.id),
        "endpoint": row.endpoint,
        "is_active": row.is_active,
        "user_agent": row.user_agent,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


class InAppNotification(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Notifikasi in-app untuk satu pengguna."""

    __tablename__ = "notifications"
    __table_args__ = (
        Index("ix_notifications_tenant_user_read", "tenant_id", "user_id", "is_read"),
        Index("ix_notifications_tenant_created", "tenant_id", "created_at"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(
        String(60), nullable=False, default="general", server_default="general"
    )
    link: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_read: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    read_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


def serialize_email_log(row: EmailLog) -> dict[str, Any]:
    """Serialisasi jejak email."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "recipient": row.recipient,
        "subject": row.subject,
        "template": row.template,
        "status": row.status,
        "error": row.error,
        "payload": row.payload or {},
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def serialize_outbox_row(row: NotificationOutbox) -> dict[str, Any]:
    """Serialisasi baris outbox."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "channel": row.channel,
        "recipient": row.recipient,
        "recipient_user_id": str(row.recipient_user_id) if row.recipient_user_id else None,
        "template": row.template,
        "payload": row.payload or {},
        "idempotency_key": row.idempotency_key,
        "status": row.status,
        "attempts": row.attempts,
        "max_attempts": row.max_attempts,
        "last_error": row.last_error,
        "next_attempt_at": row.next_attempt_at.isoformat() if row.next_attempt_at else None,
        "sent_at": row.sent_at.isoformat() if row.sent_at else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def serialize_in_app_notification(row: InAppNotification) -> dict[str, Any]:
    """Serialisasi notifikasi in-app."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "user_id": str(row.user_id),
        "title": row.title,
        "body": row.body,
        "category": row.category,
        "link": row.link,
        "is_read": row.is_read,
        "read_at": row.read_at.isoformat() if row.read_at else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }
