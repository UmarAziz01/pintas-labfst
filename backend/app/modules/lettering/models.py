"""Tenant-scoped model for letter numbering sequences.

Satu baris = satu segmen surat untuk satu tahun, mis. ``P`` (Praktikum) atau
``REQ`` (nomor tiket). ``last_number`` menyimpan nomor terakhir yang
terbit; nomor berikutnya adalah ``last_number + 1`` kecuali admin menetapkan
mulai penomoran lain lewat halaman pengaturan.
"""

from __future__ import annotations

import string
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import Index, Integer, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, SoftDeleteMixin, TenantMixin, TimestampMixin, UUIDMixin
from app.common.utils import to_roman_month

#: Format baku nomor surat:
#: `{seq}/{prefix}/{segment}/{month}/{year}` — bulan ditulis dengan angka
#: romawi, mis. ``081/Lab-FST/P/XII/2026``.
DEFAULT_FORMAT = "{seq}/{prefix}/{segment}/{month}/{year}"
#: Prefix baku, default "Lab-FST".
DEFAULT_PREFIX = "Lab-FST"
#: Lebar nomor urut yang dipadatkan nol (mis. 081).
SEQUENCE_WIDTH = 3


class LetterSequence(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Nomor urut surat per segmen dan per tahun."""

    __tablename__ = "letter_sequences"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id", "segment", "year", name="uq_letter_sequences_tenant_segment_year"
        ),
        Index("ix_letter_sequences_tenant_segment_year", "tenant_id", "segment", "year"),
    )

    segment: Mapped[str] = mapped_column(String(20), nullable=False)
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    last_number: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    prefix: Mapped[str] = mapped_column(
        String(40), nullable=False, default=DEFAULT_PREFIX, server_default=text("'Lab-FST'")
    )
    format: Mapped[str] = mapped_column(
        String(120),
        nullable=False,
        default=DEFAULT_FORMAT,
        server_default=text(f"'{DEFAULT_FORMAT}'"),
    )


class LetterCounter(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Counter atomik umum untuk penomoran variabel (modul ``letters``).

    Satu baris = satu partisi counter, diidentifikasi oleh ``scope_key`` (mis.
    ``doc:SURAT_IZIN_PENELITIAN``) dan ``period_key`` (mis. ``2026``,
    ``2026-12``, ``2025-2026``, atau ``all`` untuk policy ``never``).

    Counter ini dipakai engine penomoran variabel yang membaca
    ``document_number_formats``; ``LetterSequence`` di atas tetap dipakai
    penomoran baku ``{seq}/{prefix}/{segment}/{year}`` dan tidak berubah.
    """

    __tablename__ = "letter_counters"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id", "scope_key", "period_key", name="uq_letter_counters_scope_period"
        ),
        Index("ix_letter_counters_tenant_scope", "tenant_id", "scope_key"),
    )

    scope_key: Mapped[str] = mapped_column(String(120), nullable=False)
    period_key: Mapped[str] = mapped_column(String(40), nullable=False)
    last_number: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )


#: Placeholder yang boleh dipakai pada format nomor surat.
NUMBER_PLACEHOLDERS: frozenset[str] = frozenset(
    {"seq", "prefix", "segment", "month", "year"}
)


def validate_number_format(template: str) -> str:
    """Pastikan format nomor surat hanya memakai placeholder yang dikenal."""
    cleaned = (template or "").strip()
    if not cleaned:
        raise ValueError("Format nomor surat wajib diisi.")
    fields = {
        field for _, field, _, _ in string.Formatter().parse(cleaned) if field
    }
    unknown = sorted(fields - NUMBER_PLACEHOLDERS)
    if unknown:
        raise ValueError(
            "Placeholder format nomor surat tidak dikenal: "
            + ", ".join(sorted(unknown))
            + ". Placeholder yang tersedia: "
            + ", ".join(sorted(NUMBER_PLACEHOLDERS))
        )
    return cleaned


def format_letter_number(
    *,
    seq: int,
    prefix: str,
    segment: str,
    year: int,
    template: str = DEFAULT_FORMAT,
    month: int | None = None,
) -> str:
    """Rakit nomor surat dari template, mis. ``081/Lab-FST/P/XII/2026``.

    ``month`` boleh diisi untuk mengunci bulan pada nomor tertentu; tanpa
    itu bulan saat pemanggilan dipakai.
    """
    if month is None:
        month = datetime.now(UTC).month
    return template.format(
        seq=f"{seq:0{SEQUENCE_WIDTH}d}",
        prefix=prefix,
        segment=segment,
        month=to_roman_month(month),
        year=year,
    )


def serialize_sequence(sequence: LetterSequence, *, month: int | None = None) -> dict[str, Any]:
    """Serialisasi baris sequence termasuk nomor berikutnya."""
    next_number = sequence.last_number + 1
    return {
        "id": str(sequence.id),
        "tenant_id": str(sequence.tenant_id),
        "segment": sequence.segment,
        "year": sequence.year,
        "last_number": sequence.last_number,
        "next_number": next_number,
        "prefix": sequence.prefix,
        "format": sequence.format,
        "next_letter_no": format_letter_number(
            seq=next_number,
            prefix=sequence.prefix,
            segment=sequence.segment,
            year=sequence.year,
            template=sequence.format,
            month=month,
        ),
        "created_at": sequence.created_at.isoformat() if sequence.created_at else None,
        "updated_at": sequence.updated_at.isoformat() if sequence.updated_at else None,
    }
