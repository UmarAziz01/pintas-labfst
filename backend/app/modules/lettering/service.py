"""Business logic for letter numbering.

Admin dapat mengatur nomor mulai untuk setiap segmen surat (mis. penomoran
sudah berjalan sampai 80, lalu ditetapkan mulai dari 81) dan mengembalikannya
ke 1 bila diperlukan. Nomor berikutnya hanya naik ketika ada surat yang
diterbitkan lewat :meth:`allocate_next`.
"""

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.exceptions import BadRequestError, NotFoundError
from app.modules.lettering.models import (
    DEFAULT_FORMAT,
    DEFAULT_PREFIX,
    LetterCounter,
    LetterSequence,
    format_letter_number,
    serialize_sequence,
    validate_number_format,
)


class LetteringService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_sequences(
        self, tenant_id: uuid.UUID, *, year: int | None = None
    ) -> list[dict[str, Any]]:
        stmt = select(LetterSequence).where(
            LetterSequence.tenant_id == tenant_id,
            LetterSequence.deleted_at.is_(None),
        )
        if year is not None:
            stmt = stmt.where(LetterSequence.year == year)
        stmt = stmt.order_by(LetterSequence.year.desc(), LetterSequence.segment)
        rows = list((await self.db.execute(stmt)).scalars().all())
        return [serialize_sequence(row) for row in rows]

    async def get_sequence(
        self, tenant_id: uuid.UUID, segment: str, year: int
    ) -> LetterSequence | None:
        stmt = select(LetterSequence).where(
            LetterSequence.tenant_id == tenant_id,
            LetterSequence.segment == segment.strip().upper(),
            LetterSequence.year == year,
            LetterSequence.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def upsert_sequence(
        self,
        tenant_id: uuid.UUID,
        segment: str,
        year: int,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        """Buat atau ubah sequence, termasuk mengatur nomor mulai."""
        cleaned_segment = segment.strip().upper()
        if not cleaned_segment:
            raise BadRequestError("Kode segmen surat wajib diisi.")

        sequence = await self.get_sequence(tenant_id, cleaned_segment, year)
        if sequence is None:
            sequence = LetterSequence(
                tenant_id=tenant_id,
                segment=cleaned_segment,
                year=year,
                last_number=0,
                prefix=payload.get("prefix") or DEFAULT_PREFIX,
                format=payload.get("format") or DEFAULT_FORMAT,
            )
            self.db.add(sequence)

        if payload.get("prefix"):
            sequence.prefix = payload["prefix"].strip()
        if payload.get("format"):
            try:
                sequence.format = validate_number_format(payload["format"])
            except ValueError as exc:
                raise BadRequestError(str(exc)) from exc
        if payload.get("start_number") is not None:
            start = int(payload["start_number"])
            if start < 1:
                raise BadRequestError("Nomor mulai minimal 1.")
            # Nomor berikutnya yang terbit = start_number.
            sequence.last_number = start - 1

        await self.db.flush()
        return serialize_sequence(sequence)

    async def reset_sequence(
        self, tenant_id: uuid.UUID, segment: str, year: int
    ) -> dict[str, Any]:
        """Kembalikan penomoran segmen ke 1."""
        sequence = await self.get_sequence(tenant_id, segment, year)
        if sequence is None:
            raise NotFoundError("Sequence surat belum pernah dibuat.")
        sequence.last_number = 0
        await self.db.flush()
        return serialize_sequence(sequence)

    async def preview_next(
        self,
        tenant_id: uuid.UUID,
        segment: str,
        year: int,
        *,
        month: int | None = None,
    ) -> dict[str, Any]:
        """Pratinjau nomor berikutnya tanpa mengubah state."""
        sequence = await self.get_sequence(tenant_id, segment, year)
        if sequence is None:
            prefix = DEFAULT_PREFIX
            template = DEFAULT_FORMAT
            last_number = 0
        else:
            prefix = sequence.prefix
            template = sequence.format
            last_number = sequence.last_number
        next_number = last_number + 1
        return {
            "segment": segment.strip().upper(),
            "year": year,
            "last_number": last_number,
            "next_number": next_number,
            "prefix": prefix,
            "format": template,
            "next_letter_no": format_letter_number(
                seq=next_number,
                prefix=prefix,
                segment=segment.strip().upper(),
                year=year,
                template=template,
                month=month,
            ),
        }

    async def allocate_next(
        self, tenant_id: uuid.UUID, segment: str, year: int
    ) -> str:
        """Terbitkan nomor berikutnya untuk segmen dan kembalikan nomor surat lengkap."""
        _, letter_no = await self.allocate_next_number(tenant_id, segment, year)
        return letter_no

    async def allocate_sequence_number(
        self, tenant_id: uuid.UUID, segment: str, year: int
    ) -> int:
        """Terbitkan nomor urut berikutnya untuk segmen tanpa menyusun nomor surat.

        Dipakai untuk nomor tiket, yang cukup berupa angka urut per tenant
        dan tahun tanpa potongan kode layanan.
        """
        cleaned_segment = segment.strip().upper()
        sequence = await self.get_sequence(tenant_id, cleaned_segment, year)
        if sequence is None:
            sequence = LetterSequence(
                tenant_id=tenant_id,
                segment=cleaned_segment,
                year=year,
                last_number=0,
                prefix=DEFAULT_PREFIX,
                format=DEFAULT_FORMAT,
            )
            self.db.add(sequence)
            await self.db.flush()

        locked = await self.db.execute(
            select(LetterSequence)
            .where(LetterSequence.id == sequence.id)
            .with_for_update()
        )
        row = locked.scalar_one()
        row.last_number += 1
        await self.db.flush()
        return row.last_number

    async def allocate_next_number(
        self,
        tenant_id: uuid.UUID,
        segment: str,
        year: int,
        *,
        month: int | None = None,
    ) -> tuple[int, str]:
        """Terbitkan nomor berikutnya dan kembalikan (nomor urut, nomor surat lengkap).

        Nomor urut dipakai juga untuk menyusun nomor tiket, sehingga nomor tiket
        dan nomor surat berasal dari satu alokasi yang sama.
        """
        cleaned_segment = segment.strip().upper()
        sequence = await self.get_sequence(tenant_id, cleaned_segment, year)
        if sequence is None:
            sequence = LetterSequence(
                tenant_id=tenant_id,
                segment=cleaned_segment,
                year=year,
                last_number=0,
                prefix=DEFAULT_PREFIX,
                format=DEFAULT_FORMAT,
            )
            self.db.add(sequence)
            await self.db.flush()

        # Kunci baris agar dua request paralel tidak mendapat nomor sama.
        locked = await self.db.execute(
            select(LetterSequence)
            .where(LetterSequence.id == sequence.id)
            .with_for_update()
        )
        row = locked.scalar_one()
        row.last_number += 1
        await self.db.flush()
        letter_no = format_letter_number(
            seq=row.last_number,
            prefix=row.prefix,
            segment=row.segment,
            year=row.year,
            template=row.format,
            month=month,
        )
        return row.last_number, letter_no

    # --------------------------------------------------- counter variabel

    async def get_scope_counter(
        self, tenant_id: uuid.UUID, scope_key: str, period_key: str
    ) -> LetterCounter | None:
        """Ambil baris counter untuk satu partisi scope/period."""
        stmt = select(LetterCounter).where(
            LetterCounter.tenant_id == tenant_id,
            LetterCounter.scope_key == scope_key,
            LetterCounter.period_key == period_key,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def allocate_scope_number(
        self, tenant_id: uuid.UUID, scope_key: str, period_key: str
    ) -> int:
        """Alokasikan nomor urut berikutnya dari counter variabel.

        Memakai pola yang sama dengan :meth:`allocate_next_number`: baris
        counter dikunci ``SELECT ... FOR UPDATE`` sehingga dua request paralel
        tidak pernah mendapat nomor yang sama. Partisi counter ditentukan
        oleh ``scope_key`` (jenis/format surat) dan ``period_key`` (periode
        reset: ``2026``, ``2026-12``, ``2025-2026``, atau ``all``).
        """
        cleaned_scope = scope_key.strip()
        cleaned_period = period_key.strip()
        if not cleaned_scope or not cleaned_period:
            raise BadRequestError("Scope dan periode counter wajib diisi.")

        counter = await self.get_scope_counter(tenant_id, cleaned_scope, cleaned_period)
        if counter is None:
            counter = LetterCounter(
                tenant_id=tenant_id,
                scope_key=cleaned_scope,
                period_key=cleaned_period,
                last_number=0,
            )
            self.db.add(counter)
            await self.db.flush()

        locked = await self.db.execute(
            select(LetterCounter)
            .where(LetterCounter.id == counter.id)
            .with_for_update()
        )
        row = locked.scalar_one()
        row.last_number += 1
        await self.db.flush()
        return row.last_number

    async def peek_scope_number(
        self, tenant_id: uuid.UUID, scope_key: str, period_key: str
    ) -> int:
        """Pratinjau nomor berikutnya tanpa mengubah state counter."""
        counter = await self.get_scope_counter(tenant_id, scope_key, period_key)
        return (counter.last_number + 1) if counter is not None else 1
