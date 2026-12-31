"""Cek profil layanan: kelompok, data surat, dan veggies API publik."""

import asyncio
import sys
import uuid
from pathlib import Path

from dotenv import load_dotenv

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
load_dotenv("/data/project/pintas-labfst/backend/.env")

from sqlalchemy import select  # noqa: E402

from app.core.database import async_session_maker  # noqa: E402
from app.modules.service_requests.models import (  # noqa: E402
    ServiceRequest,
    ServiceType,
    serialize_service_type,
)
from app.modules.service_requests.service_profiles import (  # noqa: E402
    SERVICE_PROFILES,
    profile_for,
)

TENANT_ID = uuid.UUID("c821ab1d-96dc-47a9-8502-de001bd78bca")


async def main() -> None:
    print("== profil bawaan")
    for profile in SERVICE_PROFILES:
        print(
            f"   {profile.code:<10} group={profile.group:<12} "
            f"lapangan={profile.allows_field_location} surat={profile.letter_body_kind}"
        )

    async with async_session_maker() as db:
        rows = (
            await db.execute(select(ServiceType).where(ServiceType.tenant_id == TENANT_ID))
        ).scalars().all()
        print("== baris service_types tenant")
        for row in sorted(rows, key=lambda r: r.code):
            data = serialize_service_type(row)
            print(
                f"   {row.code:<10} group={data['group']} "
                f"lapangan={data['allows_field_location']} "
                f"label={row.label}"
            )

        requests = (
            await db.execute(
                select(ServiceRequest)
                .where(ServiceRequest.tenant_id == TENANT_ID)
                .limit(5)
            )
        ).scalars().all()
        print("== tiket")
        for request in requests:
            profile = profile_for(request.service_code)
            print(f"   {request.ticket_code} {request.service_code} group={profile.group}")


asyncio.run(main())
