"""Tambah baris Laboratorium & Asisten Praktikum pada template surat praktikum.

Template bawaan sudah disunting admin (sidik jarinya berbeda), jadi
penyegaran otomatis tidak berlaku. Script ini menyisipkan dua baris isian
pada versi template yang aktif di DB tanpa mengubah baris lain.
"""

import asyncio
import uuid

from app.core.database import async_session_maker
from app.modules.letters.models import LetterType, LetterTypeVersion
from sqlalchemy import select

TENANT = uuid.UUID("c821ab1d-96dc-47a9-8502-de001bd78bca")
CODE = "SURAT_PRAKTIKUM_FST"

ROW_LABORATORY = (
    '<tr><td width="32%"><p style="margin:0">Laboratorium</p></td>'
    "<td><p style=\"margin:0\">: {{ laboratory or '-' }}</p></td></tr>"
)
ROW_ASPRAK = (
    '<tr><td width="32%"><p style="margin:0">Asisten Praktikum</p></td>'
    "<td><p style=\"margin:0\">: {{ asprak_names or '-' }}</p></td></tr>"
)
ROW_ROOM_MARKER = (
    '<tr><td width="32%"><p style="margin:0">Ruang Laboratorium</p></td>'
    "<td><p style=\"margin:0\">: {{ room_name or '-' }}</p></td></tr>"
)


async def main() -> None:
    async with async_session_maker() as db:
        letter_type = (
            await db.execute(
                select(LetterType).where(
                    LetterType.tenant_id == TENANT,
                    LetterType.code == CODE,
                )
            )
        ).scalars().first()
        if letter_type is None:
            print("Jenis surat", CODE, "tidak ada")
            return
        version = (
            await db.execute(
                select(LetterTypeVersion)
                .where(LetterTypeVersion.letter_type_id == letter_type.id)
                .order_by(LetterTypeVersion.version.desc())
            )
        ).scalars().first()
        html = version.html_template or ""
        changed = False
        if "{{ laboratory" not in html:
            html = html.replace(ROW_ROOM_MARKER, ROW_LABORATORY + ROW_ROOM_MARKER, 1)
            changed = True
        if "{{ asprak_names" not in html:
            html = html.replace(ROW_ROOM_MARKER, ROW_ROOM_MARKER + ROW_ASPRAK, 1)
            changed = True
        if changed:
            version.html_template = html
            schema = dict(version.form_schema or {})
            properties = dict(schema.get("properties") or {})
            properties.setdefault(
                "laboratory", {"type": "string", "title": "Laboratorium"}
            )
            properties.setdefault(
                "asprak_names", {"type": "string", "title": "Asisten Praktikum"}
            )
            schema["properties"] = properties
            version.form_schema = schema
            await db.commit()
            print("Template diperbarui.")
        else:
            print("Template sudah memuat kedua baris.")
        await db.close()


asyncio.run(main())
