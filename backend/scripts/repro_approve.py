"""Replay persetujuan tiket untuk menangkap error penerbitan surat."""

import asyncio
import logging

from dotenv import load_dotenv

load_dotenv("/data/project/pintas-labfst/backend/.env")

import app.api.v1.router  # noqa: E402,F401
from sqlalchemy import select  # noqa: E402

from app.core.database import async_session_maker  # noqa: E402
from app.modules.letters.service import LettersService  # noqa: E402
from app.modules.service_requests.models import ServiceRequest  # noqa: E402
from app.modules.service_requests.service import ServiceRequestService  # noqa: E402

logging.basicConfig(level=logging.DEBUG)


async def main(ticket_code: str) -> None:
    async with async_session_maker() as session:
        stmt = select(ServiceRequest).where(ServiceRequest.ticket_code == ticket_code)
        request = (await session.execute(stmt)).scalar_one()
        service = ServiceRequestService(session)
        letters = LettersService(session)
        tenant_id = request.tenant_id
        actors = await service._approval_actors(tenant_id, request)
        try:
            issued = await letters.issue_for_service_request(
                tenant_id,
                request,
                actors=actors,
                tenant_slug=await letters.repo.get_tenant_slug(tenant_id),
                room_name=None,
                current_user=await service._letter_issuer(tenant_id, request),
            )
            print("ISSUED:", issued and issued.get("letter_no"), issued and issued.get("status"))
        except Exception:
            import traceback

            traceback.print_exc()
        await session.rollback()


if __name__ == "__main__":
    asyncio.run(main("REQ-2026-028"))
