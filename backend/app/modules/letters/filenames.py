"""Penamaan berkas PDF surat.

Format nama berkas mengikuti nomor surat yang dicetak pada surat:

    ``{{SEQ}}.Lab-FST.{{DOC_CODE}}.{{ROMAN_MONTH}}.{{YEAR}}-Nama_Pemohon.pdf``

mis. ``001.Lab-FST.PMK.XII.2026-Umar_Abdul_Aziz.pdf``. Separator nomor surat
yang aslinya ``/`` diganti titik supaya berkas aman dipakai di object
storage maupun di browser, dan nama pemohon ditulis dengan spasi diganti
underscore.
"""

from __future__ import annotations

import re

#: Karakter yang boleh tersisa pada nama berkas.
_UNSAFE = re.compile(r"[^A-Za-z0-9._-]+")
#: Spasiruns pada nama pemohon diubah menjadi underscore.
_SPACES = re.compile(r"\s+")

#: Nama berkas cadangan bila surat tidak punya nomor.
FALLBACK_STEM = "surat"


def _clean(part: str) -> str:
    """Bersihkan satu bagian nama berkas."""
    return _UNSAFE.sub("-", part or "").strip("-.")


def _name_slug(name: str) -> str:
    """``Umar Abdul Aziz`` → ``Umar_Abdul_Aziz``."""
    collapsed = _SPACES.sub("_", (name or "").strip())
    return _UNSAFE.sub("", collapsed).strip("_")


def build_letter_filename(
    letter_no: str | None,
    *,
    applicant_name: str | None = None,
    slug: str | None = None,
) -> str:
    """Susun nama berkas PDF surat.

    ``slug`` dipakai untuk lampiran (mis. ``daftar-alat``) sehingga nama
    berkasnya tetap berbeda dari surat utamanya.
    """
    stem = _clean((letter_no or "").replace("/", ".").replace("\\", "."))
    parts: list[str] = [stem or FALLBACK_STEM]
    name = _name_slug(applicant_name or "")
    if name:
        parts.append(name)
    if slug:
        cleaned_slug = _clean(slug.replace("/", "-"))
        if cleaned_slug:
            parts.append(cleaned_slug)
    return "-".join(parts) + ".pdf"


__all__ = ["FALLBACK_STEM", "build_letter_filename"]
