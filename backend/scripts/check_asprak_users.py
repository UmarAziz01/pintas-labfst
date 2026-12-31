"""Cek daftar Asprak dari user ber-role Asprak + penugasan ke acara."""

import asyncio
import uuid

from app.core.database import async_session_maker
from app.modules.people.service import PeopleService

TENANT = uuid.UUID("c821ab1d-96dc-47a9-8502-de001bd78bca")


async def main() -> None:
    async with async_session_maker() as db:
        svc = PeopleService(db)
        users = await svc.list_asprak_users(TENANT)
        print(f"Asprak users: {len(users)}")
        for u in users:
            print(" ", u)

        if not users:
            return
        user_id = uuid.UUID(users[0]["user_id"])
        assignment = await svc.create_subject_assignment_for_user(
            TENANT,
            user_id,
            {
                "practicum_course_id": None,
                "subject_code": "SI-101",
                "subject_name": "Jaringan Dasar",
                "academic_period": "2025/2026 Ganjil",
            },
        )
        print("assignment:", assignment)
        await db.rollback()


asyncio.run(main())
