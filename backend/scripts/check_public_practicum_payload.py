"""Cek payload publik acara praktikum: kelas, jam, unit lab, dan ruang."""

import asyncio
import uuid

from app.modules.practicums.service import PracticumService

TENANT = uuid.UUID("c821ab1d-96dc-47a9-8502-de001bd78bca")


async def main() -> None:
    async with async_session_maker() as db:
        svc = PracticumService(db)
        rows, _total = await svc.list_courses(
            TENANT, scope="practicum", is_active=True, page=1, per_page=3
        )
        for row in rows:
            print(
                row["code"],
                "| class_names:", row["class_names"],
                "| start:", row["start_time"],
                "| unit:", row["org_unit_name"],
                "| rooms:", [r["code"] for r in row["rooms"]],
            )
        await db.rollback()


from app.core.database import async_session_maker  # noqa: E402

asyncio.run(main())
