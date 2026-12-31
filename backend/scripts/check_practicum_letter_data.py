"""Cek data acara praktikum yang dipakai surat: unit, kelas, asprak."""

import asyncio
import uuid
from types import SimpleNamespace

from app.core.database import async_session_maker
from app.modules.letters.models import LetterType, LetterTypeVersion
from app.modules.letters.service import LettersService
from app.modules.practicums.service import PracticumService
from sqlalchemy import select

TENANT = uuid.UUID("c821ab1d-96dc-47a9-8502-de001bd78bca")


async def main() -> None:
    async with async_session_maker() as db:
        svc = PracticumService(db)
        rows, _total = await svc.list_courses(
            TENANT, scope="practicum", is_active=True, page=1, per_page=5
        )
        course = next((row for row in rows if row["org_unit_name"]), None)
        for row in rows:
            print(
                row["code"],
                "| mata kuliah:", row["subject_name"],
                "| unit:", row["org_unit_name"],
                "| kelas:", row["class_names"],
                "| asprak:", [a["full_name"] for a in row["asprak"]],
            )

        letters = LettersService(db)
        request = SimpleNamespace(
            tenant_id=TENANT,
            service_code="P",
            form_data={
                "praktikum_acara_id": course["id"],
                "kelas_praktikum": (course["class_names"] or ["A"])[0],
                "asprak_praktikum": [
                    a["full_name"] for a in (course["asprak"] or [])[:1]
                ],
            },
            scheduled_date=None,
        )
        data = await letters._extra_body_data(request, "08:00 - 10:00")
        print("body data surat:", data)

        letter_type = (
            await db.execute(
                select(LetterType).where(
                    LetterType.tenant_id == TENANT,
                    LetterType.code == "SURAT_PRAKTIKUM_FST",
                )
            )
        ).scalars().first()
        version = (
            await db.execute(
                select(LetterTypeVersion).where(
                    LetterTypeVersion.letter_type_id == letter_type.id
                )
            )
        ).scalars().first()
        html = version.html_template or ""
        print(
            "template:",
            "{{ laboratory" in html,
            "{{ asprak_names" in html,
            "{{ course" in html,
            "{{ class_name" in html,
        )
        await db.rollback()


asyncio.run(main())
