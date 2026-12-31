"""Data tambahan surat per kelompok jenis layanan.

Beberapa layanan punya data khusus yang hanya tersedia di modul lain — mis.
acara praktikum yang memuat mata kuliah, unit laboratorium, dan daftar
asisten praktikum. Builder di sini menerjemahkan data itu menjadi placeholder
surat. Daftar builder dipilih lewat ``letter_body_kind`` pada profil layanan,
jadi modul surat tidak perlu memeriksa kode layanan satu per satu.
"""

from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable
from typing import Any

from app.common.exceptions import NotFoundError
from app.modules.service_requests.service_profiles import (
    LETTER_BODY_KIND_PRACTICUM,
)

#: Tanda tangan builder — menerima modul surat, pengajuan, dan jadwal.
LetterBodyBuilder = Callable[[Any, Any, str], Awaitable[dict[str, Any]]]


async def build_practicum_body_data(
    service: Any, request: Any, scheduled_time: str
) -> dict[str, Any]:
    """Data acara praktikum yang mengisi placeholder surat.

    Pengajuan praktikum menyimpan id acara, kelas, dan daftar asprak
    pilihan pemohon pada ``form_data``. Dari situ surat diisi dengan mata
    kuliah, unit laboratorium, dan nama asprak yang mendampingi.
    """
    form_data = getattr(request, "form_data", None) or {}
    course_id = form_data.get("praktikum_acara_id")
    if not course_id:
        return {}
    try:
        from app.modules.practicums.service import PracticumService

        course = await PracticumService(service.db).get_course(
            request.tenant_id, uuid.UUID(str(course_id))
        )
    except (ValueError, NotFoundError):
        return {}

    asprak = course.get("asprak") or []
    chosen = form_data.get("asprak_praktikum") or []
    chosen_names = [str(name) for name in chosen if str(name).strip()]
    if not chosen_names:
        chosen_names = [str(item.get("full_name")) for item in asprak]

    schedule = ""
    if request.scheduled_date:
        schedule = request.scheduled_date.isoformat()
        if scheduled_time:
            schedule = f"{schedule}, {scheduled_time}"

    return {
        #: Mata kuliah — nama mapel yang dipakai acara ini.
        "course": course.get("subject_name") or course.get("title"),
        #: Kelas yang dipilih pemohon.
        "class_name": form_data.get("kelas_praktikum"),
        #: Nama unit laboratorium (mis. "Sistem Informasi Laboratory").
        "laboratory": course.get("org_unit_name"),
        #: Nama ruang yang dipakai acara ini.
        "practicum_room": course.get("rooms")[0].get("name")
        if course.get("rooms")
        else None,
        #: Asisten praktikum yang mendampingi acara.
        "asprak_names": ", ".join(chosen_names) or None,
        #: Jadwal lengkap praktikum — tanggal dan jam.
        "schedule": schedule or None,
    }


#: Kunci kelompok layanan → builder data suratnya.
LETTER_BODY_BUILDERS: dict[str, LetterBodyBuilder] = {
    LETTER_BODY_KIND_PRACTICUM: build_practicum_body_data,
}
