"""Selaraskan nomor surat tersimpan dengan format baku spek.

Format baku: ``{SEQUENCE}/Lab-FST/{KODE_LAYANAN}/{URUT_BULAN_ANGKA_ROMAWI}/
{TAHUN}``, mis. ``008/Lab-FST/P/XII/2026``. Setiap jenis surat (kode layanan)
memakai sequence sendiri yang di-reset setiap tahun.

Yang dikerjakan:

1. Pola penomoran variabel bawaan tenant (``document_number_formats``)
   memakai ``{{SEQ}}/Lab-FST/{{DOC_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}``.
2. Nomor surat pada pengajuan dinomori ulang per kode layanan sesuai urutan
   waktu, lalu disisipkan segmen bulan romawi.
3. Nomor surat pada ``letters`` diselaraskan: surat pengikut pengajuan memakai
   nomor pengajuannya, surat lain memakai counter kode layanannya sendiri.
   Teks nomor pada ``body_data`` dan ``rendered_html`` ikut diperbarui.
4. Counter penomoran (``letter_sequences``) diselaraskan dengan nomor yang
   sudah terbit, termasuk counter tiket pada segmen ``REQ``.

Revision ID: d5c9e2f71a03
Revises: c4a1f7b92e10
"""

from __future__ import annotations

import json
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d5c9e2f71a03"
down_revision: str | None = "c4a1f7b92e10"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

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

OLD_PATTERN = "{{SEQ}}/{{DOC_CODE}}/{{YEAR}}"
NEW_PATTERN = "{{SEQ}}/Lab-FST/{{DOC_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}"

#: Kode jenis surat -> kode layanan. Dipakai untuk surat yang tidak berasal
#: dari pengajuan layanan.
DOC_CODE_TO_SERVICE: dict[str, str] = {
    "SURAT_IZIN_PENELITIAN": "PM",
    "SURAT_IZIN_PENELITIAN_INDIVIDU": "PM",
    "SURAT_PENELITIAN_MAHASISWA_FST": "PM",
    "SURAT_PENELITIAN_MAHASISWA_KOLEKTIF_FST": "PMK",
    "SURAT_PENELITIAN_DOSEN_FST": "PD",
    "SURAT_PENGANTAR_PRAKTIKUM": "P",
    "SURAT_PRAKTIKUM_FST": "P",
    "SURAT_PEMINJAMAN_RUANG_FST": "K",
    "SURAT_PEMINJAMAN_ALAT_FST": "PAL",
    "SURAT_PEMINJAMAN_ALAT_EKSTERNAL_FST": "Z-PAL-EKS",
    "SURAT_IZIN_LEMBUR_FST": "L",
    "SURAT_IZIN_LEMBUR_KOLEKTIF_FST": "LK",
    "SURAT_BEBAS_TANGGUNGAN_FST": "BL",
    "SURAT_PRAKTIKUM_EKSTERNAL_FST": "Z-P-EKS",
    "SURAT_PENELITIAN_EKSTERNAL_FST": "Z-L-EKS",
    "SURAT_PENGUJIAN_FST": "Z-UJI",
    "SURAT_FORM_F06": "Z-UJI",
}


def _roman(month: int) -> str:
    return ROMAN_MONTHS[month - 1]


def _replace_in_body(body_data: object, replacements: dict[str, str]) -> object:
    """Ganti nomor surat lama pada isi surat dengan nomor yang baru."""
    if isinstance(body_data, str):
        updated = body_data
        for old, new in replacements.items():
            updated = updated.replace(old, new)
        return updated
    if isinstance(body_data, dict):
        updated = {}
        for key, value in body_data.items():
            if isinstance(value, str):
                text = value
                for old, new in replacements.items():
                    text = text.replace(old, new)
                updated[key] = text
            else:
                updated[key] = value
        return updated
    return body_data


def upgrade() -> None:
    """Samakan nomor tersimpan dengan format baku."""
    connection = op.get_bind()

    connection.execute(
        sa.text("UPDATE document_number_formats SET pattern = :new WHERE pattern = :old"),
        {"new": NEW_PATTERN, "old": OLD_PATTERN},
    )
    op.alter_column(
        "document_number_formats",
        "pattern",
        server_default=sa.text(f"'{NEW_PATTERN}'"),
    )

    # 2. Nomor surat pengajuan: diurutkan per kode layanan, lalu diberi bulan
    #    romawi sesuai bulan pengajuan.
    requests = connection.execute(
        sa.text(
            "SELECT id, tenant_id, letter_no, service_code, created_at "
            "FROM service_requests WHERE deleted_at IS NULL ORDER BY created_at"
        )
    ).fetchall()

    request_numbers: dict[str, str] = {}
    old_request_numbers: dict[str, str] = {}
    request_segments: dict[str, str] = {}
    request_counters: dict[tuple[str, str, int], int] = {}
    for request_id, tenant_id, letter_no, service_code, created_at in requests:
        segment = (service_code or "P").strip().upper()
        request_segments[str(request_id)] = segment
        key = (str(tenant_id), segment, created_at.year)
        seq = request_counters.get(key, 0) + 1
        request_counters[key] = seq
        new_no = (
            f"{seq:03d}/Lab-FST/{segment}/{_roman(created_at.month)}/{created_at.year}"
        )
        request_numbers[str(request_id)] = new_no
        if letter_no:
            old_request_numbers[str(request_id)] = letter_no
        if letter_no != new_no:
            connection.execute(
                sa.text(
                    "UPDATE service_requests SET letter_no = :new, updated_at = NOW() "
                    "WHERE id = :id"
                ),
                {"new": new_no, "id": request_id},
            )

    # 3. Nomor surat pada surat.
    letters = connection.execute(
        sa.text(
            """
            SELECT l.id, l.tenant_id, l.letter_no, l.doc_code, l.created_at,
                   l.body_data, l.rendered_html, l.source_service_request_id
            FROM letters l
            WHERE l.deleted_at IS NULL
            ORDER BY l.created_at
            """
        )
    ).fetchall()

    used: dict[str, set[str]] = {}
    letter_counters: dict[tuple[str, str, int], int] = {}

    for (
        letter_id,
        tenant_id,
        letter_no,
        doc_code,
        created_at,
        body_data,
        rendered_html,
        source_request_id,
    ) in letters:
        tenant_key = str(tenant_id)
        tenant_used = used.setdefault(tenant_key, set())
        segment = DOC_CODE_TO_SERVICE.get((doc_code or "").upper())
        if segment is None:
            segment = request_segments.get(str(source_request_id))
        if segment is None:
            segment = (doc_code or "SURAT").strip().upper()
        key = (tenant_key, segment, created_at.year)

        candidate = (
            request_numbers.get(str(source_request_id)) if source_request_id else None
        )
        if candidate is None or candidate in tenant_used:
            seq = letter_counters.get(key, request_counters.get(key, 0))
            while True:
                seq += 1
                candidate = (
                    f"{seq:03d}/Lab-FST/{segment}"
                    f"/{_roman(created_at.month)}/{created_at.year}"
                )
                if candidate not in tenant_used:
                    break
            letter_counters[key] = seq
        tenant_used.add(candidate)

        replacements: dict[str, str] = {}
        if letter_no and letter_no != candidate:
            replacements[letter_no] = candidate
        old_request_no = (
            old_request_numbers.get(str(source_request_id))
            if source_request_id
            else None
        )
        if old_request_no and old_request_no != candidate:
            replacements[old_request_no] = candidate

        updated_body = _replace_in_body(body_data, replacements)
        if updated_body is None:
            updated_body = "{}"
        updated_html = rendered_html
        if isinstance(rendered_html, str):
            for old, new in replacements.items():
                updated_html = updated_html.replace(old, new)

        connection.execute(
            sa.text(
                "UPDATE letters SET letter_no = :no, body_data = CAST(:body AS jsonb), "
                "rendered_html = :html, updated_at = NOW() WHERE id = :id"
            ),
            {
                "no": candidate,
                "body": json.dumps(updated_body),
                "html": updated_html,
                "id": letter_id,
            },
        )

    # 4. Counter penomoran: sequence terakhir mengikuti nomor yang terbit.
    sequences = connection.execute(
        sa.text(
            "SELECT id, tenant_id, segment, year, last_number FROM letter_sequences "
            "WHERE deleted_at IS NULL"
        )
    ).fetchall()
    for sequence_id, tenant_id, segment, year, last_number in sequences:
        if segment == "REQ":
            max_seq = connection.execute(
                sa.text(
                    "SELECT MAX(SUBSTRING(ticket_code FROM 10 FOR 3))::int "
                    "FROM service_requests WHERE tenant_id = :tenant "
                    "AND ticket_code LIKE :prefix"
                ),
                {"tenant": tenant_id, "prefix": f"REQ-{year}-%"},
            ).scalar()
            new_last = max(int(max_seq or 0), int(last_number or 0))
        else:
            key = (str(tenant_id), segment, year)
            issued = max(
                request_counters.get(key, 0),
                letter_counters.get(key, 0),
            )
            new_last = issued if issued else int(last_number or 0)
        if new_last != int(last_number or 0):
            connection.execute(
                sa.text(
                    "UPDATE letter_sequences SET last_number = :last, updated_at = NOW() "
                    "WHERE id = :id"
                ),
                {"last": new_last, "id": sequence_id},
            )


def downgrade() -> None:
    """Kembalikan pola bawaan penomoran variabel."""
    connection = op.get_bind()
    connection.execute(
        sa.text("UPDATE document_number_formats SET pattern = :old WHERE pattern = :new"),
        {"new": NEW_PATTERN, "old": OLD_PATTERN},
    )
    op.alter_column(
        "document_number_formats",
        "pattern",
        server_default=sa.text(f"'{OLD_PATTERN}'"),
    )
