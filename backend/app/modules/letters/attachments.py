"""Lampiran surat yang dirender sebagai dokumen terpisah dengan TTE.

Setiap lampiran (daftar alat, daftar anggota, tabel verifikasi, surat
pernyataan) adalah dokumen tersendiri: punya kop, header 3 kotak, tanda
tangan elektronik berupa QR Code dengan anchor berbeda, disclaimer wajib,
dan sidik jari SHA-256 seperti surat utamanya.

Lampiran dibangun dari data pengajuan asal surat sehingga isinya selalu
konsisten dengan surat yang memuatnya.
"""

from __future__ import annotations

import html
from dataclasses import dataclass
from typing import Any

from app.modules.letters.tte import TTE_DISCLAIMER

#: Lebar kolom label pada lampiran.
_LABEL_WIDTH = "32%"

#: Slot tanda tangan pada lampiran — mengikuti urutan alur persetujuan.
ATTACHMENT_SIGNATURE_LABELS: dict[str, str] = {
    "pembimbing": "Dosen Pembimbing",
    "kalab": "Kepala Laboratorium",
    "dekan": "Dekan / Kaprodi",
    "laboran": "PLP / Laboran",
    "aslab": "Asisten Laboratorium",
}


@dataclass(frozen=True, slots=True)
class AttachmentSpec:
    """Definisi satu jenis lampiran.

    ``slug`` dipakai sebagai anchor QR dan sebagai nama berkas, sehingga
    harus unik dan stabil.
    """

    slug: str
    title: str
    doc_code: str
    kind: str


#: Lampiran per kode layanan.
#:
#: Kode layanan mengikuti spec §3: ``P``, ``PM``, ``PMK``, ``PD``, ``PAL``,
#: ``K``, ``L``, ``LK``, ``BL``.
SERVICE_ATTACHMENTS: dict[str, tuple[AttachmentSpec, ...]] = {
    "P": (
        AttachmentSpec(
            slug="daftar-alat",
            title="LAMPIRAN DAFTAR ALAT DAN BAHAN",
            doc_code="F-05/LAB/FST",
            kind="items",
        ),
    ),
    "PM": (
        AttachmentSpec(
            slug="daftar-alat",
            title="LAMPIRAN DAFTAR ALAT DAN BAHAN",
            doc_code="F-05/LAB/FST",
            kind="items",
        ),
    ),
    "PMK": (
        AttachmentSpec(
            slug="daftar-anggota",
            title="LAMPIRAN DAFTAR ANGGOTA KELOMPOK",
            doc_code="F-06/LAB/FST",
            kind="members",
        ),
        AttachmentSpec(
            slug="daftar-alat",
            title="LAMPIRAN DAFTAR ALAT DAN BAHAN",
            doc_code="F-05/LAB/FST",
            kind="items",
        ),
    ),
    "PD": (
        AttachmentSpec(
            slug="daftar-alat",
            title="LAMPIRAN DAFTAR ALAT DAN BAHAN",
            doc_code="F-05/LAB/FST",
            kind="items",
        ),
    ),
    "PAL": (
        AttachmentSpec(
            slug="daftar-alat",
            title="LAMPIRAN DAFTAR ALAT DAN BAHAN",
            doc_code="F-05/LAB/FST",
            kind="items",
        ),
        AttachmentSpec(
            slug="tabel-verifikasi",
            title="LAMPIRAN TABEL VERIFIKASI PEMINJAMAN ALAT",
            doc_code="F-07/LAB/FST",
            kind="verification",
        ),
    ),
    "LK": (
        AttachmentSpec(
            slug="daftar-anggota",
            title="LAMPIRAN DAFTAR ANGGOTA TIM LEMBUR",
            doc_code="F-06/LAB/FST",
            kind="members",
        ),
    ),
    "BL": (
        AttachmentSpec(
            slug="surat-pernyataan",
            title="LAMPIRAN SURAT PERNYATAAN PENGEMBALIAN ALAT",
            doc_code="F-08/LAB/FST",
            kind="statement",
        ),
    ),
}


def attachments_for_service(service_code: str | None) -> tuple[AttachmentSpec, ...]:
    """Daftar lampiran yang wajib menyertai sebuah kode layanan."""
    if not service_code:
        return ()
    return SERVICE_ATTACHMENTS.get(service_code.strip().upper(), ())


def _rows(pairs: list[tuple[str, str]]) -> str:
    """Baris isian: label di kiri, titik dua, lalu nilai."""
    return "".join(
        "<tr>"
        f'<td width="{_LABEL_WIDTH}"><p style="margin:0">{html.escape(label)}</p></td>'
        f'<td><p style="margin:0">: {html.escape(value)}</p></td>'
        "</tr>"
        for label, value in pairs
    )


def _header_box(title: str, doc_code: str, issued_date: str, revision: str) -> str:
    """Header 3 kotak: judul formulir, data kendali, dan kotak kosong."""
    return (
        '<table class="box" border="1" cellspacing="0" cellpadding="4" width="100%">'
        "<tr>"
        '<td class="box-title" width="38%" align="center"><strong>FORMULIR</strong></td>'
        '<td class="box-meta" width="34%" rowspan="2">'
        f"No. Dok. : {doc_code}<br />"
        f"Berlaku sejak : {issued_date}<br />"
        f"Revisi : {revision}<br />"
        "Halaman : 1 dari 1"
        "</td>"
        '<td class="box-empty" width="28%" rowspan="2"></td>'
        "</tr>"
        "<tr>"
        f'<td class="box-title" align="center"><strong>{title}</strong></td>'
        "</tr>"
        "</table>"
    )


def _cell(value: str, width: str = "") -> str:
    """Sel tabel bergaris."""
    style = f"border:1px solid #000;padding:2px 5px;{width}"
    return f'<td style="{style}">{html.escape(value)}</td>'


def _items_table(items: list[dict[str, Any]]) -> str:
    """Tabel daftar alat dan bahan."""
    if not items:
        return (
            '<p style="text-align:center"><em>Tidak ada alat dan bahan '
            "yang diminta.</em></p>"
        )
    rows = ""
    for index, item in enumerate(items, start=1):
        rows += (
            "<tr>"
            + _cell(str(index), "width:8%;")
            + _cell(str(item.get("name") or "-"))
            + _cell(str(item.get("quantity") or "-"), "width:15%;")
            + _cell(str(item.get("unit") or "-"), "width:15%;")
            + "</tr>"
        )
    header = (
        "<tr>"
        + _cell("No", "width:8%;")
        + _cell("Nama Alat / Bahan")
        + _cell("Jumlah", "width:15%;")
        + _cell("Satuan", "width:15%;")
        + "</tr>"
    )
    return (
        '<table class="data" width="100%" cellspacing="0" cellpadding="0">'
        f"{header}{rows}</table>"
    )


def _members_table(members: list[dict[str, Any]]) -> str:
    """Tabel daftar anggota tim."""
    if not members:
        return '<p style="text-align:center"><em>Tidak ada anggota tim.</em></p>'
    rows = ""
    for index, member in enumerate(members, start=1):
        leader = "Ketua" if member.get("is_leader") else ""
        rows += (
            "<tr>"
            + _cell(str(index), "width:8%;")
            + _cell(str(member.get("name") or "-"))
            + _cell(str(member.get("member_id") or "-"), "width:25%;")
            + _cell(leader, "width:20%;")
            + "</tr>"
        )
    header = (
        "<tr>"
        + _cell("No", "width:8%;")
        + _cell("Nama")
        + _cell("NIM / NIP")
        + _cell("Jabatan")
        + "</tr>"
    )
    return (
        '<table class="data" width="100%" cellspacing="0" cellpadding="0">'
        f"{header}{rows}</table>"
    )


def _verification_table() -> str:
    """Tabel verifikasi peminjaman alat: tanggal ambil dan rencana kembali."""
    header = (
        "<tr>"
        + _cell("No", "width:8%;")
        + _cell("Nama Alat")
        + _cell("Tgl Ambil", "width:18%;")
        + _cell("Rencana Kembali", "width:18%;")
        + _cell("Realisasi Kembali", "width:18%;")
        + _cell("Kondisi", "width:16%;")
        + "</tr>"
    )
    body = (
        "<tr>"
        + _cell("1", "width:8%;")
        + _cell("-")
        + _cell("-", "width:18%;")
        + _cell("-", "width:18%;")
        + _cell("-", "width:18%;")
        + _cell("-", "width:16%;")
        + "</tr>"
    )
    return (
        '<table class="data" width="100%" cellspacing="0" cellpadding="0">'
        f"{header}{body}</table>"
    )


def _statement_text(body: dict[str, Any]) -> str:
    """Teks surat pernyataan pengembalian alat."""
    applicant = body.get("applicant_name") or "-"
    return (
        "<p>Yang bertanda tangan di bawah ini menyatakan dengan sebenarnya "
        "bahwa alat dan bahan laboratorium yang dipinjam telah dikembalikan "
        "dalam keadaan baik dan tidak rusak, serta tidak ada barang yang "
        "hilang atau rusak selama masa peminjaman.</p>"
        f"<p>Peminjam: <strong>{applicant}</strong></p>"
    )


def build_attachment_body(
    spec: AttachmentSpec,
    *,
    body: dict[str, Any],
    items: list[dict[str, Any]],
    members: list[dict[str, Any]],
) -> str:
    """Susun isi lampiran (tanpa kop dan footer)."""
    identity = _rows(
        [
            ("Nomor Surat", body.get("letter_no") or "-"),
            ("Nama Pemohon", body.get("applicant_name") or "-"),
            ("NIM / NIP", body.get("applicant_id") or "-"),
            ("Program Studi / Instansi", body.get("applicant_org") or "-"),
            ("Tanggal", body.get("issued_date") or "-"),
        ]
    )
    if spec.kind == "items":
        content = _items_table(items)
    elif spec.kind == "members":
        content = _members_table(members)
    elif spec.kind == "verification":
        content = _verification_table()
    else:
        content = _statement_text(body)
    return (
        _header_box(
            spec.title,
            spec.doc_code,
            body.get("issued_date") or "-",
            body.get("revision") or "1",
        )
        + f'<h2 style="text-align:center">{spec.title}</h2>'
        + '<table class="field" width="100%" cellspacing="0" cellpadding="0">'
        + identity
        + "</table>"
        + content
    )


def build_attachment_signatures(
    slots: list[str],
    *,
    qr_by_slot: dict[str, str],
) -> str:
    """Blok tanda tangan lampiran: jabatan, QR, nama, dan identitas.

    ``qr_by_slot`` berisi HTML QR siap pakai untuk tiap slot. Slot tanpa
    QR dilewati supaya lampiran tidak memuat kotak kosong.
    """
    usable = [slot for slot in slots if qr_by_slot.get(slot)]
    if not usable:
        return ""
    width = 100 // len(usable)
    cells = ""
    for slot in usable:
        label = ATTACHMENT_SIGNATURE_LABELS.get(slot, slot)
        cells += (
            f'<td align="center" width="{width}%">'
            f"<strong>{label}</strong>"
            f"<br />{qr_by_slot[slot]}"
            f"<br /><strong>{{{{{slot}_name}}}}</strong>"
            f"<br />{{{{{slot}_identifier}}}}"
            "<br /></td>"
        )
    return (
        '<table class="sig" width="100%" cellspacing="0" cellpadding="0" '
        'style="page-break-inside: avoid;"><tr>'
        f"{cells}</tr></table>"
    )


def attachment_disclaimer(verify_url: str) -> str:
    """Disclaimer wajib pada lampiran."""
    return TTE_DISCLAIMER.format(verify_url=verify_url or "-")


__all__ = [
    "AttachmentSpec",
    "SERVICE_ATTACHMENTS",
    "attachment_disclaimer",
    "attachments_for_service",
    "build_attachment_body",
    "build_attachment_signatures",
]
