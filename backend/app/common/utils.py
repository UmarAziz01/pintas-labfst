import re
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Any

ROMAN_MONTHS: tuple[str, ...] = (
    "I",
    "II",
    "III",
    "IV",
    "V",
    "VI",
    "VII",
    "VIII",
    "IX",
    "X",
    "XI",
    "XII",
)

#: Nama bulan dalam bahasa Indonesia untuk format tanggal surat.
MONTH_NAMES_ID: tuple[str, ...] = (
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
)

#: Nama hari dalam bahasa Indonesia, dimulai dari Senin.
DAY_NAMES_ID: tuple[str, ...] = (
    "Senin",
    "Selasa",
    "Rabu",
    "Kamis",
    "Jumat",
    "Sabtu",
    "Minggu",
)

#: Zona waktu Indonesia Barat (WIB).
WIB: timezone = timezone(timedelta(hours=7), "WIB")

_TEMPLATE_VAR_PATTERN = re.compile(r"\{\{\s*([A-Za-z0-9_]+)\s*\}\}")


def to_roman_month(month: int) -> str:
    """Convert a 1-based month integer (1..12) to Roman numerals."""
    if not 1 <= month <= 12:
        raise ValueError(f"Month must be between 1 and 12, got {month}")
    return ROMAN_MONTHS[month - 1]


def format_date_id(value: date) -> str:
    """Format tanggal seperti lazim dipakai surat Indonesia.

    Contoh: ``18 Desember 2026``.
    """
    return f"{value.day} {MONTH_NAMES_ID[value.month - 1]} {value.year}"


def format_datetime_id(value: datetime) -> str:
    """Format waktu cetak seperti lazim dipakai di footer surat.

    Waktu selalu ditampilkan dalam zona waktu Indonesia Barat (WIB).

    Contoh: ``Senin, 12 Desember 2026 19:56:08 WIB``.
    """
    local = value.astimezone(WIB)
    return (
        f"{DAY_NAMES_ID[local.weekday()]}, {local.day} "
        f"{MONTH_NAMES_ID[local.month - 1]} {local.year} "
        f"{local:%H:%M:%S} WIB"
    )


def render_template_vars(template: str, variables: dict[str, Any]) -> str:
    """Replace `{{VAR_NAME}}` placeholders in a template string with values."""

    def _replace(match: re.Match[str]) -> str:
        key = match.group(1)
        if key not in variables:
            return match.group(0)
        return str(variables[key])

    return _TEMPLATE_VAR_PATTERN.sub(_replace, template)


def generate_qr_token(nbytes: int = 24) -> str:
    """Generate a URL-safe cryptographic token for QR verification or one-click actions."""
    return secrets.token_urlsafe(nbytes)
