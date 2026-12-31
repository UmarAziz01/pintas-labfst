"""Cek template surat praktikum yang tersimpan di DB."""

import asyncio

from app.core.database import async_session_maker
from app.modules.letters.models import LetterType, LetterTypeVersion
from sqlalchemy import select

TENANT = "c821ab1d-96dc-47a9-8502-de001bd78bca"


async def main() -> None:
    async with async_session_maker() as db:
        rows = (
            await db.execute(
                select(LetterType).where(
                    LetterType.tenant_id == TENANT,
                    LetterType.deleted_at.is_(None),
                )
            )
        ).scalars().all()
        for row in rows:
            versions = (
                await db.execute(
                    select(LetterTypeVersion).where(
                        LetterTypeVersion.letter_type_id == row.id
                    )
                )
            ).scalars().all()
            print("---")
            print(
                "code:", row.code,
                "| name:", row.name,
                "| category:", row.category,
                "| service_code:", row.service_code,
            )
            for version in versions:
                print("  version:", version.version, "| published:", version.is_published)
                print("  mappings:", version.template_mappings)
                print("  html:", (version.html_template or "")[:600].replace("\n", " "))
        await db.rollback()


asyncio.run(main())
