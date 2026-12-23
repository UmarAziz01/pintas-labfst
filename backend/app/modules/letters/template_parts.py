"""Pemisahan template surat menjadi bagian yang bisa dan tidak bisa disunting.

Template surat disusun dari lima bagian:

``letterhead``
    Kop surat — **terkunci**. Diisi dari pengaturan kop surat (logo, teks
    instansi, watermark) sehingga setiap jenis surat memakai kop yang sama
    dan tidak bisa diubah dari editor template.
``doc-control``
    Blok kendali dokumen (judul formulir, nomor dokumen, tanggal berlaku,
    revisi, halaman) — **terkunci**. Diisi dari pengaturan kendali dokumen
    pada tiap versi template.
``body``
    Isi surat — **bebas disunting** per template.
``tte``
    Blok tanda tangan elektronik — **bebas disunting** per template. Isi
    sebenarnya (QR, nama, jabatan) diisi server saat surat diterbitkan;
    admin bebas mengatur slot mana saja yang dipakai dan urutannya.
``footer``
    Footer surat — **bebas disunting** per template.

Bagian terkunci disimpan sebagai penanda HTML di dalam template
(``<!--letterhead-->`` dan ``<!--doc-control-->``). Penanda membuat
penyunting tidak bisa menghapus bagian itu, dan server selalu menggantinya
dengan isi dari pengaturan — sehingga koreksi di pengaturan langsung
menyebar ke semua template.

Slot tanda tangan ditulis sebagai token ``{{tte_<slot>}}`` di dalam bagian
``tte``. Token diganti server dengan isi slot yang sudah lengkap: label,
tempat, tanggal, jabatan, QR Code, nama, dan NIP.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

#: Penanda kop surat (terkunci).
LETTERHEAD_ANCHOR = "<!--letterhead-->"
#: Penanda blok kendali dokumen (terkunci).
DOC_CONTROL_ANCHOR = "<!--doc-control-->"
#: Penanda blok tanda tangan elektronik.
TTE_ANCHOR = "<!--tte-->"
#: Penanda footer surat.
FOOTER_ANCHOR = "<!--footer-->"

#: Tabel blok kendali dokumen pada template lama.
_BOX_TABLE_RE = re.compile(
    r"<table[^>]*class=[\"'][^\"']*\bbox\b[^\"']*[\"'][^>]*>.*?</table>",
    re.IGNORECASE | re.DOTALL,
)
#: Tabel blok tanda tangan pada template lama.
_SIG_TABLE_RE = re.compile(
    r"<table[^>]*class=[\"'][^\"']*\bsig\b[^\"']*[\"'][^>]*>.*?</table>",
    re.IGNORECASE | re.DOTALL,
)
#: Placeholder tanda tangan pada template lama, mis. ``{{ttd_pembimbing}}``.
_LEGACY_TTD_RE = re.compile(r"\{\{\s*ttd_[a-z_]+\s*\}\}", re.IGNORECASE)
#: Token slot tanda tangan baru, mis. ``{{tte_pembimbing}}``.
_TTE_SLOT_RE = re.compile(r"\{\{\s*tte_[a-z0-9_]+\s*\}\}", re.IGNORECASE)


@dataclass(slots=True)
class TemplateParts:
    """Bagian-bagian template surat."""

    #: Isi surat — bebas disunting.
    body: str = ""
    #: Blok tanda tangan — bebas disunting.
    tte: str = ""
    #: Footer — bebas disunting.
    footer: str = ""

    def editable_html(self) -> str:
        """Bagian yang boleh disunting editor."""
        return "\n".join(
            part for part in (self.body, self.tte, self.footer) if part.strip()
        )


def tte_slot_token(slot: str) -> str:
    """Token slot tanda tangan, mis. ``{{tte_pembimbing}}``."""
    return "{{tte_" + str(slot or "").strip().lower() + "}}"


def parse_tte_slots(html: str | None) -> list[str]:
    """Slot tanda tangan yang dipakai pada sebuah HTML, berurutan.

    Token baru (``{{tte_x}}``) dibaca lebih dulu; template lama
    (``{{ttd_x}}``) tetap dikenali supaya surat yang sudah terbit tidak
    kehilangan blok tanda tangannya.
    """
    html = html or ""
    slots: list[str] = []
    for match in _TTE_SLOT_RE.finditer(html):
        slot = match.group(0).strip("{} ").lower()
        slot = slot.removeprefix("tte_").strip()
        if slot and slot not in slots:
            slots.append(slot)
    for match in _LEGACY_TTD_RE.finditer(html):
        slot = match.group(0).strip("{} ").lower()
        slot = slot.removeprefix("ttd_").strip()
        if slot and slot not in slots:
            slots.append(slot)
    return slots


def split_template(html_template: str | None) -> TemplateParts:
    """Pecah template menjadi bagian-bagiannya.

    Template lama (yang belum memakai penanda) tetap bisa dibuka: tabel
    kendali dokumen dan tabel tanda tangan dipindahkan ke bagiannya masing-
    masing sehingga format barunya berlaku tanpa kehilangan isi.
    """
    parts = TemplateParts()
    html = html_template or ""

    if TTE_ANCHOR not in html and FOOTER_ANCHOR not in html:
        return _split_legacy(html)

    # --- tanda tangan dan footer ---
    if TTE_ANCHOR in html:
        head, _, tail = html.partition(TTE_ANCHOR)
        if FOOTER_ANCHOR in tail:
            parts.tte, _, parts.footer = tail.partition(FOOTER_ANCHOR)
        else:
            parts.tte = tail
        parts.body = head
    else:
        # Footer tanpa blok tanda tangan — footer dipisah lebih dulu.
        head, _, parts.footer = html.partition(FOOTER_ANCHOR)
        parts.body = head

    # --- kendali dokumen ---
    parts.body = parts.body.replace(DOC_CONTROL_ANCHOR, "")
    parts.body = parts.body.replace(LETTERHEAD_ANCHOR, "")
    return parts


def _split_legacy(html: str) -> TemplateParts:
    """Pecah template lama (tanpa penanda) menjadi bagian-bagiannya."""
    parts = TemplateParts()

    match = _BOX_TABLE_RE.search(html)
    if match:
        html = html[: match.start()] + html[match.end() :]

    match = _SIG_TABLE_RE.search(html)
    if match:
        legacy = match.group(0)
        html = html[: match.start()] + html[match.end() :]
        # Tanda tangan lama (tabel + placeholder ``{{ttd_x}}``) diubah
        # menjadi token slot supaya server bisa menyusunnya sendiri.
        parts.tte = _legacy_tte_region(legacy)

    parts.body = html
    return parts


def _legacy_tte_region(legacy_html: str) -> str:
    """Ubah blok tanda tangan lama menjadi region berisi token slot."""
    slots = parse_tte_slots(legacy_html)
    if not slots:
        return ""
    tokens = "".join(tte_slot_token(slot) for slot in slots)
    return f'<div class="tte-region">{tokens}</div>'


def assemble_template(parts: TemplateParts) -> str:
    """Susun kembali template utuh dari bagian-bagiannya.

    Bagian terkunci disisipkan sebagai penanda supaya penyunting tidak
    bisa mengubahnya, dan server mengisinya dari pengaturan.
    """
    chunks = [LETTERHEAD_ANCHOR, DOC_CONTROL_ANCHOR]
    if parts.body.strip():
        chunks.append(parts.body.strip())
    chunks.append(TTE_ANCHOR)
    if parts.tte.strip():
        chunks.append(parts.tte.strip())
    chunks.append(FOOTER_ANCHOR)
    if parts.footer.strip():
        chunks.append(parts.footer.strip())
    return "\n".join(chunks)


def render_doc_control(
    settings: dict[str, Any] | None,
    *,
    doc_code: str | None = None,
    issued_date: str | None = None,
    revision: str | None = None,
    page_label: str | None = None,
) -> str:
    """Blok kendali dokumen (terkunci).

    Isinya mengikuti format dokumen resmi: judul formulir di kiri, data
    kendali dokumen (nomor dokumen, tanggal berlaku, revisi, halaman) di
    kanan. Nilai statis berasal dari pengaturan tiap versi template; nomor
    dokumen dan tanggal berlaku ikut berubah mengikuti surat yang terbit.
    """
    conf = settings or {}
    title = str(conf.get("title") or "FORMULIR").strip() or "FORMULIR"
    code = str(doc_code or conf.get("doc_code") or "-")
    effective = str(issued_date or conf.get("effective_date") or "-")
    rev = str(revision or conf.get("revision") or "1")
    pages = str(page_label or conf.get("pages") or "1 dari 1")
    return (
        '<table class="box doc-control" border="1" cellspacing="0" '
        'cellpadding="4" width="100%">'
        "<tr>"
        '<td class="box-title" width="38%" align="center"><strong>FORMULIR</strong></td>'
        '<td class="box-meta" width="34%" rowspan="2">'
        f"No. Dok. : {code}<br />"
        f"Berlaku sejak : {effective}<br />"
        f"Revisi : {rev}<br />"
        f"Halaman : {pages}"
        "</td>"
        '<td class="box-empty" width="28%" rowspan="2"></td>'
        "</tr>"
        "<tr>"
        f'<td class="box-title" align="center"><strong>{title}</strong></td>'
        "</tr>"
        "</table>"
    )


def default_doc_control_settings(
    *, doc_code: str, title: str, effective_date: str
) -> dict[str, Any]:
    """Pengaturan kendali dokumen bawaan."""
    return {
        "title": title,
        "doc_code": doc_code,
        "effective_date": effective_date,
        "revision": "1",
        "pages": "1 dari 1",
    }


def legacy_signature_slots(html_template: str | None) -> list[str]:
    """Slot tanda tangan pada template lama, mis. ``["pembimbing", "kalab"]``."""
    return parse_tte_slots(html_template)


def normalize_template(html_template: str | None) -> str:
    """Normalkan template menjadi format bagian yang baku.

    Penanda kop surat dan blok kendali dokumen selalu ada supaya
    penyunting tidak bisa menghapusnya; bagian isi, tanda tangan, dan
    footer mempertahankan isinya masing-masing.

    Template lama (tanpa penanda) dipecah lebih dulu, sehingga tabel
    kendali dokumen dan tabel tanda tangan lamanya dipindah ke bagiannya
    masing-masing.
    """
    parts = split_template(html_template)
    return assemble_template(parts)


__all__ = [
    "DOC_CONTROL_ANCHOR",
    "FOOTER_ANCHOR",
    "LETTERHEAD_ANCHOR",
    "TTE_ANCHOR",
    "TemplateParts",
    "assemble_template",
    "default_doc_control_settings",
    "legacy_signature_slots",
    "normalize_template",
    "parse_tte_slots",
    "render_doc_control",
    "split_template",
    "tte_slot_token",
]
