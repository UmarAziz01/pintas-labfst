"""Pemetaan placeholder DOCX ke field formulir.

Template DOCX internal memakai placeholder ``<<Nama Field>>``. Karena nama
placeholder itu sudah deskriptif (contoh: ``<<Nama Lengkap>>``), sistem dapat
menurunkan skema formulir secara otomatis: nama placeholder menjadi *key*
field dan label form.

Beberapa placeholder adalah nilai sistem, bukan input pemohon — misalnya
nomor surat, tanggal terbit, dan cap tanda tangan. Placeholder seperti itu
dikenal dari namanya dan ditandai supaya terisi otomatis saat surat terbit.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import date, timedelta
from typing import Any

from app.common.utils import format_date_id

#: Placeholder yang isinya diisi sistem, bukan oleh pemohon.
SYSTEM_PLACEHOLDERS: dict[str, str] = {
    "nomor surat": "letter_no",
    "no. surat": "letter_no",
    "nomor": "letter_no",
    "timestamp": "timestamp",
    "today": "date",
    "tanggal submit": "date",
    "tanggal approval lab": "date",
    "tanggal terbit": "date",
}

#: Placeholder yang isinya sebuah tanda tangan (gambar atau QR).
SIGNATURE_PLACEHOLDERS: dict[str, str] = {
    "ttd dosen": "dosen",
    "ttd kalab": "kalab",
    "ttd dosen pembimbing": "dosen",
    "ttd kepala lab": "kalab",
}

#: Placeholder yang tidak boleh muncul di form (dipakai otomatis).
_AUTO_KEYS = {
    "letter_no",
    "timestamp",
    "date",
}

_SLUG_STRIP = re.compile(r"[^a-z0-9]+")


def slugify_key(name: str) -> str:
    """Ubah nama placeholder menjadi key field yang stabil.

    ``"Nama Lengkap & NIM"`` menjadi ``"nama_lengkap_nim"``.
    """
    normalized = unicodedata.normalize("NFKD", name)
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii").lower()
    slug = _SLUG_STRIP.sub("_", ascii_text).strip("_")
    return slug or "field"


def classify_placeholder(name: str) -> str:
    """Klasifikasikan sebuah placeholder.

    Returns:
        ``"system"``, ``"signature"``, atau ``"input"``.
    """
    key = name.strip().lower()
    if key in SYSTEM_PLACEHOLDERS:
        return "system"
    if key in SIGNATURE_PLACEHOLDERS:
        return "signature"
    return "input"


def auto_detect_mappings(placeholders: list[str]) -> dict[str, Any]:
    """Bangun pemetaan awal dari daftar placeholder yang ditemukan.

    Placeholder yang muncul berkali-kali tetap menghasilkan satu field —
    satu isian mengisi seluruh kemunculannya.
    """
    fields: list[dict[str, Any]] = []
    seen: set[str] = set()
    system: dict[str, str] = {}
    signatures: dict[str, str] = {}

    for name in placeholders:
        kind = classify_placeholder(name)
        if kind == "system":
            system[name] = SYSTEM_PLACEHOLDERS[name.strip().lower()]
            continue
        if kind == "signature":
            signatures[name] = SIGNATURE_PLACEHOLDERS[name.strip().lower()]
            continue
        key = slugify_key(name)
        if key in seen or key in _AUTO_KEYS:
            continue
        seen.add(key)
        fields.append(
            {
                "key": key,
                "label": name.strip(),
                "placeholder": name,
                "type": "string",
                "required": True,
            }
        )

    return {
        "fields": fields,
        "system": system,
        "signatures": signatures,
    }


def build_form_schema(mappings: dict[str, Any]) -> dict[str, Any]:
    """Turunkan JSON Schema formulir dari pemetaan placeholder.

    Field bertanda ``required`` hanya perubahan yang perlu disimpan sebagai
    array; sisanya ikut dikembalikan agar frontend bisa menandai wajib.
    """
    fields = mappings.get("fields") or []
    properties: dict[str, Any] = {}
    required: list[str] = []
    for item in fields:
        key = item.get("key")
        if not key:
            continue
        properties[key] = {
            "type": item.get("type") or "string",
            "title": item.get("label") or key,
        }
        if item.get("required", True):
            required.append(key)
    return {
        "type": "object",
        "required": required,
        "properties": properties,
    }


def values_for_placeholders(
    mappings: dict[str, Any],
    *,
    body_data: dict[str, Any],
    system_values: dict[str, str],
) -> dict[str, str]:
    """Rakit peta placeholder → nilai untuk substitusi DOCX.

    Args:
        mappings: pemetaan hasil ``auto_detect_mappings`` (atau hasil suntingan
            admin).
        body_data: isian formulir dari pemohon.
        system_values: nilai otomatis (nomor surat, tanggal, cap waktu).
    """
    values: dict[str, str] = {}
    for item in mappings.get("fields") or []:
        placeholder = item.get("placeholder") or item.get("label")
        key = item.get("key")
        if not placeholder or not key:
            continue
        raw = body_data.get(key)
        values[placeholder] = "" if raw is None else str(raw)

    for placeholder, system_key in (mappings.get("system") or {}).items():
        if system_key in system_values:
            values[placeholder] = str(system_values[system_key])

    return values


#: Contoh isi untuk label placeholder yang umum dipakai template surat.
_SAMPLE_BY_LABEL: dict[str, str] = {
    "judul kegiatan": "Analisis Kualitas Air Sungai",
    "jenis kegiatan": "Penelitian",
    "tipe kegiatan": "Praktikum",
    "tempat kegiatan": "Laboratorium Fisika dan Terapan",
    "alat yang dipinjam": "Mikroskop, Osilator, Digital Multimeter",
    "nama mahasiswa": "Ahmad Fauzi, Bella Putri",
    "nama mahasiswa (kelompok)": "Ahmad Fauzi, Bella Putri",
    "dosen pembimbing": "Dr. Budi Santoso, M.Pd.",
    "dosen pembimbing / pembina": "Dr. Budi Santoso, M.Pd.",
    "pembimbing": "Dr. Budi Santoso, M.Pd.",
    "instansi asal": "Universitas Islam Negeri Malang",
    "nama": "Ahmad Fauzi",
    "alamat": "Jl. Merdeka No. 10, Malang",
    "nim": "240101001234",
    "nid": "240101001234",
    "kontak": "081234567890",
    "kontak mahasiswa": "081234567890",
    "email": "ahmad.fauzi@example.com",
    "no hp": "081234567890",
}


def _sample_value(label: str) -> str:
    """Contoh isi untuk satu placeholder."""
    text = label.strip().lower()
    if text in _SAMPLE_BY_LABEL:
        return _SAMPLE_BY_LABEL[text]

    today = date.today()
    if "pengembalian" in text:
        return format_date_id(today + timedelta(days=7))
    if any(word in text for word in ("tanggal", "tgl", "date")):
        return format_date_id(today)
    if any(word in text for word in ("nim", "nid")):
        return "240101001234"
    if any(word in text for word in ("kontak", "telepon", "handphone", "no hp")):
        return "081234567890"
    if "email" in text:
        return "ahmad.fauzi@example.com"
    if "alamat" in text:
        return "Jl. Merdeka No. 10, Malang"
    if "mahasiswa" in text:
        return "Ahmad Fauzi, Bella Putri"
    if any(word in text for word in ("dosen", "pembimbing", "pembina")):
        return "Dr. Budi Santoso, M.Pd."
    if "nama" in text:
        return "Ahmad Fauzi"
    if any(word in text for word in ("instansi", "perusahaan", "lembaga")):
        return "Universitas Islam Negeri Malang"
    if "laboratorium" in text or text.endswith("lab"):
        return "Laboratorium Fisika dan Terapan"
    if "judul" in text:
        return "Analisis Kualitas Air Sungai"
    if "kegiatan" in text:
        return "Penelitian"
    if "alat" in text:
        return "Mikroskop, Osilator, Digital Multimeter"
    if "nomor" in text:
        return "001/LAB/2026"
    return f"Contoh {label.strip()}"


def sample_body_data(fields: list[dict[str, Any]]) -> dict[str, str]:
    """Isian contoh untuk pratinjau template.

    Admin umumnya hanya ingin melihat tata letak template yang terisi, bukan
    dokumen kosong. Nilai di sini hanya dipakai untuk pratinjau; surat yang
    benar-benar terbit tetap memakai isian pemohon.
    """
    data: dict[str, str] = {}
    for item in fields:
        key = item.get("key")
        if not key:
            continue
        label = str(item.get("label") or key)
        data[key] = _sample_value(label)
    return data


__all__ = [
    "SIGNATURE_PLACEHOLDERS",
    "SYSTEM_PLACEHOLDERS",
    "auto_detect_mappings",
    "build_form_schema",
    "classify_placeholder",
    "sample_body_data",
    "slugify_key",
    "values_for_placeholders",
]
