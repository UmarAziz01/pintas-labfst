"""Cek konfigurasi jenis layanan praktikum: lead time, jadwal, dan label."""

import asyncio

from app.core.database import async_session_maker
from app.modules.service_requests.models import ServiceType
from sqlalchemy import select

TENANT = "c821ab1d-96dc-47a9-8502-de001bd78bca"


async def main() -> None:
    async with async_session_maker() as db:
        rows = (
            await db.execute(
                select(ServiceType).where(
                    ServiceType.tenant_id == TENANT,
                    ServiceType.deleted_at.is_(None),
                )
            )
        ).scalars().all()
        for row in rows:
            print(
                row.code,
                "| name:", row.label,
                "| min_days_before:", row.min_days_before,
                "| max_days_after:", row.max_days_before,
                "| requires_schedule:", row.requires_schedule,
                "| pool:", row.pool,
                "| field_order:", row.field_order,
            )
        await db.rollback()


asyncio.run(main())
