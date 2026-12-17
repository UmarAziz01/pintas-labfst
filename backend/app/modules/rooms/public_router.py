"""Endpoint publik katalog ruang laboratorium.

Form pengajuan publik tidak boleh bergantung pada login, padahal daftar
ruang adalah endpoint admin. Modul ini menyediakan versi publik yang hanya
membocorkan data yang memang dilihat pemohon (nama, tipe, kapasitas).
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import TenantContext, get_db, resolve_public_tenant
from app.common.exceptions import TenantNotFound
from app.common.responses import success_response
from app.modules.rooms.models import Room

public_router = APIRouter(tags=["Public Rooms"])


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise TenantNotFound(
            "Tenant tidak dapat dikenali. Buka halaman lab yang benar untuk melanjutkan."
        )
    return tenant_ctx.tenant_id


@public_router.get("/public/rooms")
async def list_public_rooms(
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    room_type: Annotated[str | None, Query(max_length=30)] = None,
) -> dict:
    """Daftar ruang laboratorium aktif yang bisa dipilih pada form pengajuan."""
    tenant_id = _tenant_id(tenant)
    stmt = select(Room).where(
        Room.tenant_id == tenant_id,
        Room.deleted_at.is_(None),
        Room.is_active.is_(True),
    )
    if room_type:
        stmt = stmt.where(Room.room_type == room_type)
    stmt = stmt.order_by(Room.name)
    rows = (await db.execute(stmt)).scalars().all()
    return success_response(
        data=[
            {
                "id": str(row.id),
                "code": row.code,
                "name": row.name,
                "room_type": row.room_type,
                "capacity": row.capacity,
                "is_bookable": row.is_bookable,
            }
            for row in rows
        ],
        message="Public rooms retrieved.",
    )
