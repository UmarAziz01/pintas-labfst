"""Akses data untuk jejak audit — APPEND-ONLY.

Repository ini sengaja hanya menyediakan dua operasi: ``insert`` (menulis entri
baru) dan query read-only. Tidak ada metode update maupun delete: entri audit
yang sudah tertulis harus tetap dapat dibuktikan keberadaannya.

Pengaman tambahan: event mapper SQLAlchemy (``before_update`` / ``before_delete``)
menolak perubahan maupun penghapusan baris ``audit_logs`` sehingga tidak ada
jalur ORM yang bisa melewatkan repository. Pengaman paling kuat adalah aturan
level database (trigger / REVOKE), namun itu berada di luar lingkup modul ini.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.audit.models import AuditLog


class AuditRepository:
    """Repository read/insert untuk ``audit_logs``."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def insert(
        self,
        *,
        tenant_id: uuid.UUID,
        action: str,
        entity_type: str,
        entity_id: str,
        actor_user_id: uuid.UUID | None = None,
        actor_name: str | None = None,
        actor_role: str | None = None,
        before: dict[str, Any] | None = None,
        after: dict[str, Any] | None = None,
        ip_address: str | None = None,
        request_id: str | None = None,
        user_agent: str | None = None,
    ) -> AuditLog:
        """Tulis satu entri audit baru."""
        row = AuditLog(
            tenant_id=tenant_id,
            actor_user_id=actor_user_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id),
            before_data=before,
            after_data=after,
            ip_address=ip_address,
            request_id=request_id,
            user_agent=user_agent,
        )
        self.db.add(row)
        await self.db.flush()
        return row

    async def list_logs(
        self,
        tenant_id: uuid.UUID,
        *,
        entity_type: str | None = None,
        entity_id: str | None = None,
        action: str | None = None,
        actor_user_id: uuid.UUID | None = None,
        actor: str | None = None,
        date_from: datetime | None = None,
        date_to: datetime | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[AuditLog], int]:
        """Baca entri audit dengan filter dan paginasi. Mengembalikan (rows, total)."""
        filters = [AuditLog.tenant_id == tenant_id]
        if entity_type:
            filters.append(AuditLog.entity_type == entity_type)
        if entity_id:
            filters.append(AuditLog.entity_id == str(entity_id))
        if action:
            filters.append(AuditLog.action == action)
        if actor_user_id:
            filters.append(AuditLog.actor_user_id == actor_user_id)
        if actor:
            filters.append(AuditLog.actor_name.ilike(f"%{actor}%"))
        if date_from:
            filters.append(AuditLog.created_at >= date_from)
        if date_to:
            filters.append(AuditLog.created_at <= date_to)

        count_stmt = select(func.count()).select_from(AuditLog).where(*filters)
        total = int((await self.db.execute(count_stmt)).scalar_one() or 0)

        stmt = (
            select(AuditLog)
            .where(*filters)
            .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            .offset(offset)
            .limit(limit)
        )
        rows = list((await self.db.execute(stmt)).scalars().all())
        return rows, total

    async def get_by_id(self, tenant_id: uuid.UUID, log_id: uuid.UUID) -> AuditLog | None:
        """Ambil satu entri audit berdasarkan id."""
        stmt = select(AuditLog).where(AuditLog.id == log_id, AuditLog.tenant_id == tenant_id)
        return (await self.db.execute(stmt)).scalar_one_or_none()
