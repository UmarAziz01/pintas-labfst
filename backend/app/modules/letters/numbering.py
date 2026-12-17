"""Engine penomoran variabel (document number formats).

Pola nomor'susai aturan ``document_number_formats`` yang menyimpan pattern
seperti ``{{SEQ}}/{{DOC_CODE}}/{{UNIT_CODE}}/{{TENANT_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}``.

Counter atomiknya **tidak** dibuat di modul ini: pemanggilan counter
didelegasikan ke :class:`app.modules.lettering.service.LetteringService`
(``allocate_scope_number``) sehingga penomoran baku
(``{seq}/{prefix}/{segment}/{year}``) dan penomoran variabel memakai satu
mekanisme penguncian yang sama.
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any

from app.common.exceptions import BadRequestError
from app.common.utils import to_roman_month
from app.modules.letters.models import (
    PATTERN_DOC_CODE,
    PATTERN_MONTH,
    PATTERN_ROMAN_MONTH,
    PATTERN_SEQ,
    PATTERN_TENANT_CODE,
    PATTERN_UNIT_CODE,
    PATTERN_VARIABLES,
    PATTERN_YEAR,
    RESET_ACADEMIC_PERIOD,
    RESET_MONTHLY,
    RESET_NEVER,
)

#: Placeholder ``{{VARIABLE}}`` pada pattern penomoran.
_PLACEHOLDER = re.compile(r"\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}")


def extract_variables(pattern: str) -> set[str]:
    """Kumpulkan nama variabel yang dipakai pada pattern."""
    return {match.group(1) for match in _PLACEHOLDER.finditer(pattern or "")}


def validate_pattern(pattern: str) -> str:
    """Pastikan pattern hanya memakai variabel yang didukung.

    Mengembalikan pattern yang sudah dibersihkan (whitespace di dalam
    placeholder dirapikan).
    """
    cleaned = (pattern or "").strip()
    if not cleaned:
        raise BadRequestError("Pola nomor surat wajib diisi.")
    unknown = sorted(extract_variables(cleaned) - set(PATTERN_VARIABLES))
    if unknown:
        raise BadRequestError(
            "Variabel pola nomor surat tidak dikenal: "
            + ", ".join(f"{{{{{name}}}}}" for name in unknown)
            + ". Variabel yang tersedia: "
            + ", ".join(f"{{{{{name}}}}}" for name in PATTERN_VARIABLES)
        )
    return _PLACEHOLDER.sub(lambda m: "{{%s}}" % m.group(1), cleaned)


def render_pattern(pattern: str, context: dict[str, Any]) -> str:
    """Render pattern memakai nilai dari ``context``.

    Placeholder yang tidak ada di ``context`` dibiarkan apa adanya supaya
    administrator bisa melihat variabel yang belum terisi.
    """

    def _replace(match: re.Match[str]) -> str:
        key = match.group(1)
        if key not in context or context[key] is None:
            return match.group(0)
        return str(context[key])

    return _PLACEHOLDER.sub(_replace, pattern or "")


def _parse_month_day(value: str | None) -> tuple[int, int]:
    """Baca ``reset_at_month_day`` (``"MM-DD"``) dengan default 1 Januari."""
    if not value:
        return (1, 1)
    parts = value.split("-")
    if len(parts) != 2:
        return (1, 1)
    try:
        month = int(parts[0])
        day = int(parts[1])
    except ValueError:
        return (1, 1)
    if not 1 <= month <= 12 or not 1 <= day <= 31:
        return (1, 1)
    return (month, day)


def period_key_for(reset_policy: str, *, today: date | None = None, reset_at_month_day: str | None = None) -> str:
    """Tentukan partisi counter (``period_key``) untuk tanggal tertentu.

    * ``yearly`` — partisi per tahun; bila ``reset_at_month_day`` diisi, tahun
      partisi mengikuti tanggal reset tersebut (mis. reset 01-07 → partisi
      ``2025`` mencakup Juli 2025 sampai Juni 2026).
    * ``monthly`` — partisi per bulan (``2026-12``).
    * ``academic_period`` — partisi per tahun akademik (``2025-2026``).
    * ``never`` — satu partisi selamanya (``all``).
    """
    today = today or date.today()
    month, day = _parse_month_day(reset_at_month_day)

    if reset_policy == RESET_NEVER:
        return "all"

    if reset_policy == RESET_MONTHLY:
        return f"{today.year:04d}-{today.month:02d}"

    if reset_policy == RESET_ACADEMIC_PERIOD:
        # Tahun akademik berjalan Juli -> Juni; awal semester ganjil = Juli.
        start_year = today.year if today.month >= 7 else today.year - 1
        return f"{start_year:04d}-{start_year + 1:04d}"

    # yearly
    if month == 1 and day == 1:
        return f"{today.year:04d}"
    try:
        reset_date = date(today.year, month, day)
    except ValueError:
        reset_date = date(today.year, 1, 1)
    start_year = today.year if today >= reset_date else today.year - 1
    return f"{start_year:04d}"


def build_context(
    *,
    seq: int,
    doc_code: str | None = None,
    unit_code: str | None = None,
    tenant_code: str | None = None,
    on_date: date | None = None,
    sequence_width: int = 3,
) -> dict[str, Any]:
    """Bangun konteks nilai untuk seluruh variabel pattern."""
    on_date = on_date or date.today()
    return {
        PATTERN_SEQ: f"{seq:0{sequence_width}d}",
        PATTERN_DOC_CODE: doc_code or "",
        PATTERN_UNIT_CODE: unit_code or "",
        PATTERN_TENANT_CODE: tenant_code or "",
        PATTERN_ROMAN_MONTH: to_roman_month(on_date.month),
        PATTERN_MONTH: f"{on_date.month:02d}",
        PATTERN_YEAR: f"{on_date.year:04d}",
    }


def scope_key_for(doc_code: str | None, format_name: str | None = None) -> str:
    """Partisi counter untuk satu jenis dokumen.

    Counter dipisah per ``doc_code`` agar dua jenis surat tidak saling
    mengambil nomor; bila ``doc_code`` kosong, nama format dipakai sebagai
    pengganti.
    """
    key = (doc_code or "").strip().upper() or (format_name or "").strip().upper()
    return f"doc:{key}" if key else "doc:DEFAULT"


__all__ = [
    "build_context",
    "extract_variables",
    "period_key_for",
    "render_pattern",
    "scope_key_for",
    "validate_pattern",
]
