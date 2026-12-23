"""Kebijakan TTE (tanda tangan elektronik) untuk surat dan lampiran.

Semua surat dan lampiran wajib memakai TTE — tidak ada tanda tangan basah
maupun gambar tanda tangan statis. Setiap entitas tanda tangan memiliki QR
Code sendiri yang mengarah ke halaman verifikasi publik dengan *anchor*
berbeda, sehingga pemindai QR dapat menelusuri posisi penandatangan pada
dokumen.

Blok tanda tangan memakai CSS *grid* atau *flexbox* supaya tata letaknya
bisa berbeda antar surat: satu baris (dua penandatangan), dua baris, atau
penandatangan bertumpuk. Isi satu slot mengikuti format surat resmi:

* **label** — ``Disetujui`` atau ``Diajukan``,
* **tempat** — kota penandatanganan,
* **tanggal** — tanggal penandatanganan,
* **jabatan** — jabatan penandatangan,
* **nama** dan **NIP** — identitas penandatangan,
* **QR Code** — tanda tangan elektronik, menggantikan gambar tanda tangan.

Pengaturan tata letak disimpan pada ``template_mappings["tte"]`` sehingga
tiap jenis surat bisa memakai tata letak berbeda.

Berisi ini juga menyediakan:

* kalimat disclaimer wajib yang dicetak sekali di footer surat,
* ukuran QR minimal 2,5 cm (spesifikasi ``note/tugas-2.md`` §7),
* pembantu hashing SHA-256 berkas PDF untuk verifikasi keaslian.

Rujukan: ``note/tugas-2.md`` §7 "TTE & Verifikasi".
"""

from __future__ import annotations

import base64
import hashlib
import re
from collections.abc import Callable
from dataclasses import dataclass, field

#: Sisi QR tanda tangan dalam piksel. 96 px = 1 inci = 72 pt = 2,54 cm.
QR_SIZE_PX = 96
#: Sisi QR tanda tangan dalam poin (2,54 cm).
QR_SIZE_PT = 72

#: Kalimat disclaimer wajib — kalimat ini tidak boleh diubah.
TTE_DISCLAIMER = (
    "Dokumen ini telah ditandatangani secara elektronik melalui Sistem "
    "Persuratan Lab FST UINSA - PINTAS. Keaslian dokumen dapat diverifikasi "
    "dengan memindai QR Code di samping atau melalui tautan {verify_url}."
)

#: Label pembuka blok tanda tangan.
TTE_LABEL_DISETUJUI = "Disetujui"
TTE_LABEL_DIAJUKAN = "Diajukan"

#: Jabatan penandatangan per slot approver.
SIGNATURE_ROLES: dict[str, str] = {
    "pembimbing": "Dosen Pembimbing",
    "kalab": "Kepala Laboratorium",
    "dekan": "Dekan / Kaprodi",
    "laboran": "PLP / Laboran",
    "aslab": "Asisten Laboratorium",
}

#: Label pembuka bawaan per slot.
#:
#: Pada surat pengajuan, pembimbing menandatangani lebih dulu sehingga
#: slot pembimbing memakai label ``Diajukan`` dan slot lain ``Disetujui``.
TTE_LABEL_DEFAULTS: dict[str, str] = {
    "pembimbing": TTE_LABEL_DIAJUKAN,
}

_SLUG_RE = re.compile(r"[^a-z0-9]+")


def tte_anchor(slot: str) -> str:
    """Anchor unik untuk satu entitas tanda tangan.

    Anchor dipakai sebagai bagian akhir URL verifikasi sehingga QR dua
    penandatangan berbeda tidak pernah menunjuk ke alamat yang sama.
    """
    slug = _SLUG_RE.sub("-", str(slot or "").strip().lower()).strip("-")
    return f"ttd-{slug or 'signature'}"


def tte_qr_payload(verify_url: str, anchor: str) -> str:
    """Isi QR tanda tangan: URL verifikasi surat + anchor penandatangan."""
    base = (verify_url or "").split("#", 1)[0]
    return f"{base}#{anchor}"


def tte_disclaimer(verify_url: str) -> str:
    """Disclaimer wajib yang dicetak di footer surat."""
    return TTE_DISCLAIMER.format(verify_url=verify_url or "-")


def sha256_hex(data: bytes) -> str:
    """Sidik jari SHA-256 berkas (huruf kecil heksadesimal)."""
    return hashlib.sha256(data).hexdigest()


def signature_role(slot: str) -> str:
    """Jabatan baku untuk sebuah slot approver."""
    return SIGNATURE_ROLES.get(slot, str(slot).replace("_", " ").title())


def slot_label(slot: str, labels: dict[str, str] | None = None) -> str:
    """Label pembuka untuk satu slot.

    Label khusus pada ``template_mappings["tte"]["labels"]`` menang; bila
    tidak ada, dipakai label bawaan per slot.
    """
    if labels and slot in labels and str(labels[slot]).strip():
        return str(labels[slot]).strip()
    return TTE_LABEL_DEFAULTS.get(slot, TTE_LABEL_DISETUJUI)


@dataclass(frozen=True, slots=True)
class TteSlot:
    """Satu penandatangan dalam blok tanda tangan."""

    #: Slot approver, mis. ``pembimbing``.
    slot: str
    #: Jabatan penandatangan.
    role: str = ""
    #: Nama lengkap.
    name: str = ""
    #: NIP / NID.
    identifier: str = ""
    #: Label pembuka: ``Disetujui`` atau ``Diajukan``.
    label: str = TTE_LABEL_DISETUJUI
    #: Tempat penandatanganan.
    place: str = ""
    #: Tanggal penandatanganan.
    date: str = ""
    #: QR Code tanda tangan (PNG).
    qr_png: bytes = b""
    #: Anchor pada URL verifikasi.
    anchor: str = ""
    #: URL verifikasi dokumen.
    verify_url: str = ""

    @property
    def where(self) -> str:
        """Tempat dan tanggal penandatanganan dalam satu baris."""
        pieces = [piece for piece in (self.place, self.date) if piece]
        return ", ".join(pieces)


@dataclass(frozen=True, slots=True)
class TteLayout:
    """Pengaturan tata letak blok tanda tangan sebuah template.

    Disimpan pada ``template_mappings["tte"]`` sehingga tiap jenis surat
    bisa memakai tata letak berbeda — ada yang satu baris, ada yang dua
    baris.
    """

    #: ``grid`` (CSS grid) atau ``flex`` (CSS flexbox).
    display: str = "grid"
    #: Jumlah kolom per baris bila ``display`` berupa ``grid``.
    columns: int = 2
    #: Jumlah penandatangan per baris bila ``display`` berupa ``flex``.
    per_row: int = 2
    #: Slot penandatangan yang dipakai, berurutan.
    slots: tuple[str, ...] = ()
    #: Label pembuka per slot, mis. ``{"pembimbing": "Diajukan"}``.
    labels: dict[str, str] = field(default_factory=dict)
    #: Tempat penandatanganan.
    place: str = ""
    #: Tanggal penandatangani.
    date: str = ""

    def label_for(self, slot: str) -> str:
        """Label pembuka untuk sebuah slot."""
        return slot_label(slot, self.labels)

    def columns_for(self, count: int) -> int:
        """Jumlah kolom efektif untuk ``count`` penandatangan."""
        if count <= 1:
            return 1
        value = self.columns if self.columns > 0 else 2
        return min(value, count)


def layout_from_mappings(mappings: dict | None) -> TteLayout:
    """Baca pengaturan tata letak TTE dari ``template_mappings``."""
    raw = (mappings or {}).get("tte") or {}
    if not isinstance(raw, dict):
        raw = {}
    display = str(raw.get("display") or raw.get("layout") or "grid").strip().lower()
    if display == "row" or display == "column":
        display = "grid"
    if display not in ("grid", "flex"):
        display = "grid"

    def _int(key: str, fallback: int) -> int:
        try:
            return int(raw.get(key) or fallback)
        except (TypeError, ValueError):
            return fallback

    slots = raw.get("slots")
    if not isinstance(slots, list):
        slots = []
    labels = raw.get("labels") if isinstance(raw.get("labels"), dict) else {}
    return TteLayout(
        display=display,
        columns=max(1, _int("columns", 2)),
        per_row=max(1, _int("per_row", 2)),
        slots=tuple(str(slot) for slot in slots),
        labels={str(k): str(v) for k, v in (labels or {}).items()},
        place=str(raw.get("place") or ""),
        date=str(raw.get("date") or ""),
    )


def _qr_data_url(qr_png: bytes) -> str:
    return "data:image/png;base64," + base64.b64encode(qr_png).decode("ascii")


def _qr_tag(qr_png: bytes, slot: str) -> str:
    if not qr_png:
        return ""
    # Ukuran ditulis sebagai gaya CSS, bukan atribut ``width``/``height``.
    # WeasyPrint mengabaikan atribut presentasional itu dan memakai ukuran
    # asli gambar — QR punyaku sendiri jauh lebih besar dari 2,5 cm.
    return (
        f'<img class="tte-qr" data-pdf-img="qr_{slot}" '
        f'alt="QR tanda tangan {slot}" '
        f'style="width:{QR_SIZE_PX}px;height:{QR_SIZE_PX}px" '
        f'src="{_qr_data_url(qr_png)}" />'
    )


def signature_cell_html(slot: TteSlot) -> str:
    """Satu sel blok tanda tangan.

    Urutan isi mengikuti surat resmi: label (``Disetujui`` / ``Diajukan``),
    tempat dan tanggal, jabatan, QR tanda tangan, nama, lalu NIP.
    """
    where = slot.where
    where_line = f'<div class="tte-where">di {where}</div>' if where else ""
    name = f'<div class="tte-name">{slot.name}</div>' if slot.name else ""
    identifier = (
        f'<div class="tte-nip">{slot.identifier}</div>' if slot.identifier else ""
    )
    return (
        '<div class="tte-cell">'
        f'<div class="tte-label">{slot.label}</div>'
        f"{where_line}"
        f'<div class="tte-role">{slot.role}</div>'
        f'<div class="tte-sign">{_qr_tag(slot.qr_png, slot.slot)}</div>'
        f"{name}{identifier}"
        "</div>"
    )


def signature_block_html(
    slots: list[TteSlot],
    *,
    layout: TteLayout | None = None,
) -> str:
    """Blok tanda tangan elektronik sebagai CSS grid atau flexbox.

    ``layout.display`` menentukan mekanisme tata letak:

    * ``grid`` — jumlah kolom mengikuti ``layout.columns``,
    * ``flex`` — tiap sel diberi lebar tetap sesuai ``layout.per_row``.

    Bila jumlah penandatangan melebihi kapasitas satu baris, sisanya
    otomatis turun ke baris berikutnya.
    """
    if not slots:
        return ""
    layout = layout or TteLayout()
    count = len(slots)

    if layout.display == "flex":
        width = 100.0 / max(1, layout.per_row)
        style = (
            "display:flex;flex-wrap:wrap;justify-content:center;"
            f"--tte-cell-width:{width:.4f}%;"
        )
        cell_style = f"flex:0 0 calc({width:.4f}% - 8pt);"
        cells = "".join(
            signature_cell_html(slot).replace(
                '<div class="tte-cell">',
                f'<div class="tte-cell" style="{cell_style}">',
            )
            for slot in slots
        )
        return f'<div class="tte-block tte-flex" style="{style}">{cells}</div>'

    cols = layout.columns_for(count)
    cells = "".join(signature_cell_html(slot) for slot in slots)
    style = f"grid-template-columns:repeat({cols},minmax(0,1fr));"
    return f'<div class="tte-block tte-grid" style="{style}">{cells}</div>'


def tte_signature_html(
    qr_png: bytes,
    *,
    slot: str,
    label: str = "",
) -> str:
    """Blok HTML tanda tangan elektronik: QR.

    Dipakai pada lampiran yang belum memakai blok grid. Kalimat disclaimer
    hanya dicetak sekali di footer surat.
    """
    data_url = _qr_data_url(qr_png)
    caption = f'<div class="tte-label">{label}</div>' if label else ""
    return (
        '<div class="tte-signature">'
        f'<img data-pdf-img="qr_{slot}" alt="QR tanda tangan {slot}" '
        f'style="width:{QR_SIZE_PX}px;height:{QR_SIZE_PX}px" src="{data_url}" />'
        f"{caption}"
        "</div>"
    )


#: Token slot tanda tangan di dalam template, mis. ``{{tte_pembimbing}}``.
_SLOT_TOKEN_RE = re.compile(
    r"\{\{\s*(?:tte|ttd)_([a-z0-9_]+)\s*\}\}", re.IGNORECASE
)


def render_tte_region(
    region_html: str,
    slots: list[TteSlot],
    *,
    layout: TteLayout | None = None,
    render: Callable[[str], str] | None = None,
) -> str:
    """Isi blok tanda tangan pada sebuah template.

    Aturannya:

    * **region kosong** — server memakai blok grid/flexbox otomatis sesuai
      ``layout``,
    * **region bertanda ``data-layout="auto"``** — blok otomatis juga,
      dipakai template bawaan,
    * **region lain** — token ``{{tte_x}}`` diganti dengan isi slot di
      tempatnya sehingga admin bebas mengatur tata letak (grid/flexbox)
      sendiri lewat editor.

    ``render`` dipakai untuk merender variabel Jinja pada markup admin;
    token tanda tangan dilindungi supaya tidak ikut hilang saat di-render.
    """
    region = region_html or ""
    by_slot = {slot.slot: signature_cell_html(slot) for slot in slots}

    if _AUTO_LAYOUT_RE.search(region):
        return signature_block_html(slots, layout=layout)

    if not _SLOT_TOKEN_RE.search(region):
        if _strip_tokens(region):
            return render(region) if render else region
        return signature_block_html(slots, layout=layout)

    # Markup admin sendiri → token diganti di tempatnya.
    protected = _SLOT_TOKEN_RE.sub(
        lambda match: f"\x00TTE\x00{match.group(1)}\x00", region
    )
    rendered = render(protected) if render else protected
    return _PROTECTED_RE.sub(
        lambda match: by_slot.get(match.group(1).lower(), ""), rendered
    )


#: Penanda region yang memakai blok tanda tangan otomatis.
_AUTO_LAYOUT_RE = re.compile(r'data-layout\s*=\s*["\']auto["\']', re.IGNORECASE)

#: Token yang dilindungi saat markup admin di-render.
_PROTECTED_RE = re.compile(r"\x00TTE\x00([a-z0-9_]+)\x00", re.IGNORECASE)


def _strip_tokens(region: str) -> str:
    """Sisa isi region setelah token dan tag HTML dibuang."""
    without_tokens = _SLOT_TOKEN_RE.sub("", region)
    without_tags = re.sub(r"<[^>]+>", "", without_tokens)
    return without_tags.strip()


__all__ = [
    "QR_SIZE_PT",
    "QR_SIZE_PX",
    "SIGNATURE_ROLES",
    "TTE_DISCLAIMER",
    "TTE_LABEL_DEFAULTS",
    "TTE_LABEL_DIAJUKAN",
    "TTE_LABEL_DISETUJUI",
    "TteLayout",
    "TteSlot",
    "layout_from_mappings",
    "render_tte_region",
    "sha256_hex",
    "signature_block_html",
    "signature_cell_html",
    "signature_role",
    "slot_label",
    "tte_anchor",
    "tte_disclaimer",
    "tte_qr_payload",
    "tte_signature_html",
]
