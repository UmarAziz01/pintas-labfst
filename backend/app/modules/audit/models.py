"""Model jejak audit (append-only).

Setiap baris merekam satu perubahan penting: siapa yang melakukan, apa yang
diubah (before/after), dan dari mana aksi itu dilakukan.

APPEND-ONLY: baris audit tidak boleh diubah maupun dihapus._repository_ pada
modul ini hanya mengekspos ``insert`` dan ``read`` — tidak ada ``update`` atau
``delete``. Pengaman di level database (trigger / rule yang menolak UPDATE dan
DELETE) akan lebih kuat lagi, namun itu berada di luar lingkup implementasi
saat ini; Until then, append-only dijaga oleh lapisan repository dan oleh
kebijakan tidak adanya endpoint untuk memodifikasi audit log.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, event, func, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, TenantMixin, UUIDMixin

#: Panjang maksimum nilai ``entity_id`` (UUID atau id komposit).
ENTITY_ID_MAX_LENGTH = 120


class AuditLogAppendOnlyError(RuntimeError):
    """Dilempar ketika ada upaya mengubah atau menghapus entri audit."""


class AuditLog(Base, UUIDMixin, TenantMixin):
    """Satu entri jejak audit — tidak pernah diubah, tidak pernah dihapus."""

    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_logs_tenant_entity", "tenant_id", "entity_type", "entity_id"),
        Index("ix_audit_logs_tenant_created", "tenant_id", "created_at"),
    )

    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    actor_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    actor_role: Mapped[str | None] = mapped_column(String(80), nullable=True)
    action: Mapped[str] = mapped_column(String(120), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(60), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(ENTITY_ID_MAX_LENGTH), nullable=False)
    before_data: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    after_data: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    request_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


def serialize_audit_log(row: AuditLog) -> dict[str, Any]:
    """Serialisasi entri audit untuk respons API."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "actor_user_id": str(row.actor_user_id) if row.actor_user_id else None,
        "actor_name": row.actor_name,
        "actor_role": row.actor_role,
        "action": row.action,
        "entity_type": row.entity_type,
        "entity_id": row.entity_id,
        "before_data": row.before_data,
        "after_data": row.after_data,
        "ip_address": row.ip_address,
        "request_id": row.request_id,
        "user_agent": row.user_agent,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


#: Nilai ``server_default`` yang konsisten dengan ``TimestampMixin``/base model.
DEFAULT_CREATED_AT = text("now()")


# ---------------------------------------------------------------------------
# Penjaga append-only di level ORM.
#
# Repository memang tidak menyediakan operasi update/delete, namun ORM masih
# memungkinkan ``session.delete(row)`` atau ``row.action = ...``. Event mapper
# di bawah menutup jalur tersebut. Pengaman paling kuat tetap aturan level
# database (trigger / REVOKE), namun itu berada di luar lingkup modul ini.
# ---------------------------------------------------------------------------


@event.listens_for(AuditLog, "before_update")
def _block_audit_update(mapper, connection, target) -> None:  # noqa: ANN001
    """Tolak setiap upaya memperbarui entri audit."""
    raise AuditLogAppendOnlyError(
        "Entri audit bersifat append-only dan tidak dapat diperbarui."
    )


@event.listens_for(AuditLog, "before_delete")
def _block_audit_delete(mapper, connection, target) -> None:  # noqa: ANN001
    """Tolak setiap upaya menghapus entri audit."""
    raise AuditLogAppendOnlyError(
        "Entri audit bersifat append-only dan tidak dapat dihapus."
    )

