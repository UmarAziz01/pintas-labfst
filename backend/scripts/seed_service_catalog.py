"""Seed ulang katalog jenis layanan dan alur persetujuan untuk semua tenant.

Dipakai setelah daftar kode jenis layanan berubah supaya tiap tenant punya
katalog dan alur yang sama dengan definisi di kode.
"""

import asyncio
import sys
from pathlib import Path

from dotenv import load_dotenv

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
load_dotenv("/data/project/pintas-labfst/backend/.env")

import app.modules.approvals.models  # noqa: E402,F401
import app.modules.letters.models  # noqa: E402,F401
from app.core.config import settings  # noqa: E402
from app.modules.service_requests.service import ServiceRequestService  # noqa: E402
from app.modules.tenants.models import Tenant  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine  # noqa: E402


async def main() -> None:
    engine = create_async_engine(settings.DATABASE_URL)
    session = async_sessionmaker(engine, expire_on_commit=False)
    async with session() as db:
        tenants = (await db.execute(select(Tenant.id, Tenant.code))).all()
        service = ServiceRequestService(db)
        for tenant_id, code in tenants:
            await service.ensure_default_service_types(tenant_id)
            await service.ensure_default_approval_flows(tenant_id)
            print(f"seeded {code}")
        await db.commit()
    await engine.dispose()


asyncio.run(main())
