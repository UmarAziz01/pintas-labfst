import re
import secrets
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

_TEMPLATE_VAR_PATTERN = re.compile(r"\{\{\s*([A-Za-z0-9_]+)\s*\}\}")


def to_roman_month(month: int) -> str:
    """Convert a 1-based month integer (1..12) to Roman numerals."""
    if not 1 <= month <= 12:
        raise ValueError(f"Month must be between 1 and 12, got {month}")
    return ROMAN_MONTHS[month - 1]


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
