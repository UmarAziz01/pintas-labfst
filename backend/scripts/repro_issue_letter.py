"""Reproduksi penerbitan surat lewat jalur service_requests (diagnostik)."""

import asyncio

from dotenv import load_dotenv

load_dotenv("/data/project/pintas-labfst/backend/.env")

import app.api.v1.router  # noqa: E402,F401  (memuat seluruh model)
from sqlalchemy import select  # noqa: E402

from app.core.database import async_session_maker  # noqa: E402
from app.modules.service_requests.models import ServiceRequest  # noqa: E402
from app.modules.service_requests.service import ServiceRequestService  # noqa: E402


async def main(ticket_code: str) -> None:
    async with async_session_maker() as session:
        stmt = select(ServiceRequest).where(ServiceRequest.ticket_code == ticket_code)
        request = (await session.execute(stmt)).scalar_one()
        service = ServiceRequestService(session)
        actors = await service._approval_actors(request.tenant_id, request)
        print("ACTORS:", actors)
        issuer = await service._letter_issuer(request.tenant_id, request)
        print("ISSUER:", issuer)
        url = await service._issue_letter_for_request(
            request.tenant_id, request, room_name=None
        )
        print("URL:", url)


if __name__ == "__main__":
    asyncio.run(main("REQ-2026-028"))
