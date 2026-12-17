"""Layanan jejak audit — append-only helper untuk semua modul.

Modul lain cukup mengimpor satu fungsi::

    from app.modules.audit.service import record_audit

    await record_audit(
        db,
        tenant_id=tenant_id,
        action="service_request.approve",
        entity_type="service_request",
        entity_id=request.id,
        actor=current_user,
        before={"status": "pending"},
        after={"status": "approved"},
    )

Data aktor, IP, request id, dan user agent diambil otomatis dari request
context yang sudah dibuat ``app.core.middleware.RequestContextMiddleware``
(``audit_context_ctx``), sehingga pemanggil tidak perlu meneruskan request id
dan IP secara manual.
"""

import logging
import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.middleware import audit_context_ctx
from app.modules.audit.repository import AuditRepository

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class AuditActor:
    """Identitas pelaku aksi — hasil normalisasi dari berbagai sumber."""

    user_id: uuid.UUID | None = None
    name: str | None = None
    role: str | None = None


def _normalize_actor(actor: Any) -> AuditActor:
    """Normalisasi aktor dari ``CurrentUser``, mapping, atau objek apa pun.

    Didukung:
    - ``None`` -> aktor anonim (mis. proses background/worker).
    - ``CurrentUser`` (punya ``user_id``, ``email``, ``grants``).
    - objek apa pun dengan atribut ``user_id``/``full_name``/``name``/``role``.
    - mapping dengan kunci ``user_id``/``name``/``role``.
    """
    if actor is None:
        return AuditActor()

    if isinstance(actor, AuditActor):
        return actor

    if isinstance(actor, dict):
        raw_user_id = actor.get("user_id")
        name = actor.get("name") or actor.get("full_name") or actor.get("email")
        role = actor.get("role")
    else:
        raw_user_id = getattr(actor, "user_id", None)
        name = (
            getattr(actor, "full_name", None)
            or getattr(actor, "name", None)
            or getattr(actor, "email", None)
        )
        role = getattr(actor, "role", None)

    user_id: uuid.UUID | None = None
    if raw_user_id:
        try:
            user_id = uuid.UUID(str(raw_user_id))
        except (ValueError, AttributeError, TypeError):
            user_id = None

    return AuditActor(
        user_id=user_id,
        name=str(name) if name else None,
        role=str(role) if role else None,
    )


def _request_context() -> dict[str, Any]:
    """Konteks request aktif (request id, IP, user agent) atau dict kosong."""
    return audit_context_ctx.get() or {}


async def record_audit(
    db: AsyncSession,
    *,
    tenant_id: uuid.UUID,
    action: str,
    entity_type: str,
    entity_id: Any,
    actor: Any = None,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
) -> Any:
    """Catat satu entri audit dan kembalikan baris yang dibuat.

    Kegagalan pencatatan tidak boleh menggagalkan transaksi bisnis: error
    ditelanjurkan sebagai log warning, bukan exception.
    """
    context = _request_context()
    normalized = _normalize_actor(actor)
    try:
        return await AuditRepository(db).insert(
            tenant_id=tenant_id,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id),
            actor_user_id=normalized.user_id,
            actor_name=normalized.name,
            actor_role=normalized.role,
            before=before,
            after=after,
            ip_address=context.get("ip_address"),
            request_id=context.get("request_id"),
            user_agent=context.get("user_agent"),
        )
    except Exception:  # noqa: BLE001 - audit tidak boleh memblokir transaksi
        logger.warning("Gagal mencatat audit %s/%s", action, entity_type, exc_info=True)
        return None


async def record_audit_safe(
    db: AsyncSession,
    *,
    tenant_id: uuid.UUID,
    action: str,
    entity_type: str,
    entity_id: Any,
    actor: Any = None,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
) -> Any:
    """Alias eksplisit untuk ``record_audit`` (dipakai worker tanpa HTTP context)."""
    return await record_audit(
        db,
        tenant_id=tenant_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        actor=actor,
        before=before,
        after=after,
    )
