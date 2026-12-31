"""Cek endpoint publik daftar mata kuliah praktikum."""

import asyncio
import uuid

from app.core.database import async_session_maker
from app.modules.practicums.service import PracticumService

TENANT_ID = uuid.UUID("c821ab1d-96dc-47a9-8502-de001bd78bca")


async def main() -> None:
    async with async_session_maker() as db:
        svc = PracticumService(db)
        subjects = await svc.list_subjects(TENANT_ID, is_active=True)
        print("--- semua mata kuliah ---")
        for row in subjects:
            print(
                f"{row['id']} | {row.get('code')} | {row.get('name')} | "
                f"prodi: {row.get('study_program_name')} | "
                f"acara: {row.get('course_count')}"
            )

        print("--- filter per prodi ---")
        programs = await svc.list_study_programs(TENANT_ID)
        for prog in programs:
            rows = await svc.list_subjects(
                TENANT_ID, study_program_id=uuid.UUID(str(prog["id"])), is_active=True
            )
            print(f"{prog.get('name')}: {[(r['code'], r['name']) for r in rows]}")


if __name__ == "__main__":
    asyncio.run(main())
