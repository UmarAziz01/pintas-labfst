"""Cek kolom baru acara praktikum: kelas, jam mulai, unit lab, dan ruang lab."""

import asyncio
import uuid

from app.core.database import async_session_maker
from app.modules.practicums.service import PracticumService

TENANT = uuid.UUID("c821ab1d-96dc-47a9-8502-de001bd78bca")


async def main() -> None:
    async with async_session_maker() as db:
        svc = PracticumService(db)

        classes = await svc.list_class_options(TENANT)
        print("class options:", classes)

        units = await svc.list_linkable_org_units(TENANT)
        print(f"org units: {len(units)}")
        unit = units[0]
        unit_id = unit["id"]
        print("  unit:", unit_id, unit["code"], unit["name"], unit["type"])

        rooms = await svc.list_room_candidates(TENANT, org_unit_id=unit_id)
        print(f"rooms of {unit['code']}: {len(rooms)}")
        for room in rooms[:3]:
            print("  ", room)

        programs = await svc.list_study_programs(TENANT, scope="practicum")
        print(f"practicum programs: {len(programs)}")
        if not programs:
            await db.rollback()
            return
        program_id = programs[0]["id"]
        subjects = await svc.list_subjects(TENANT, study_program_id=program_id)
        subject_id = subjects[0]["id"] if subjects else None

        course = await svc.create_course(
            TENANT,
            {
                "study_program_id": program_id,
                "subject_id": subject_id,
                "title": "Uji Kolom Baru Praktikum",
                "class_names": ["A", "B"],
                "start_time": __import__("datetime").time(8, 0),
                "org_unit_id": unit_id,
                "room_ids": [rooms[0]["id"]] if rooms else [],
                "supervisor_user_ids": [],
            },
            _actor(),
        )
        print("created course:")
        for key in (
            "code",
            "title",
            "class_names",
            "class_name",
            "start_time",
            "org_unit_name",
            "rooms",
        ):
            print(f"  {key}: {course[key]}")

        await db.rollback()


def _actor():
    from app.api.deps import CurrentUser

    # Tanpa id user yang valid → created_by diisi NULL.
    return CurrentUser(user_id="")


asyncio.run(main())
