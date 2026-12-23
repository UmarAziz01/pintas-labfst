"""Kebijakan TTE (tanda tangan elektronik) untuk surat dan lampiran.

Semua surat dan lampiran wajib memakai TTE — tidak ada tanda tangan basah
maupun gambar tanda tangan statis. Setiap entitas tanda tangan memiliki QR
Code sendiri yang mengarah ke halaman verifikasi publik dengan *anchor*
berbeda, sehingga pemindai QR dapat menelusuri posisi penandatangan pada
dokumen.

Berisi ini juga menyediakan:

* kalimat disclaimer wajib yang dicetak di bawah setiap QR tanda tangan,
* ukuran QR minimal 2,5 cm (spesifikasi ``note/tugas-2.md`` §7),
* pembantu hashing SHA-256 berkas PDF untuk verifikasi keaslian.

Rujukan: ``note/tugas-2.md`` §7 "TTE & Verifikasi".
"""

from __future__ import annotations

import base64
import hashlib
import re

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
    """Disclaimer wajib yang dicetak di bawah QR tanda tangan."""
    return TTE_DISCLAIMER.format(verify_url=verify_url or "-")


def sha256_hex(data: bytes) -> str:
    """Sidik jari SHA-256 berkas (huruf kecil heksadesimal)."""
    return hashlib.sha256(data).hexdigest()


def tte_signature_html(
    qr_png: bytes,
    *,
    slot: str,
    verify_url: str,
    label: str = "",
) -> str:
    """Blok HTML tanda tangan elektronik: QR + disclaimer wajib.

    ``data-pdf-img`` dipakai supaya penyusun PDF internal bisa menaruh QR
    pada posisi yang tepat saat LibreOffice tidak tersedia.
    """
    data_url = "data:image/png;base64," + base64.b64encode(qr_png).decode("ascii")
    disclaimer = tte_disclaimer(verify_url)
    caption = f'<div style="font-size:7pt;">{label}</div>' if label else ""
    return (
        '<div style="text-align:center;">'
        f'<img data-pdf-img="qr_{slot}" alt="QR tanda tangan {slot}" '
        f'width="{QR_SIZE_PX}" height="{QR_SIZE_PX}" src="{data_url}" />'
        f"{caption}"
        f'<div style="font-size:6pt;line-height:1.2;margin-top:1pt;">{disclaimer}</div>'
        "</div>"
    )


__all__ = [
    "QR_SIZE_PT",
    "QR_SIZE_PX",
    "TTE_DISCLAIMER",
    "sha256_hex",
    "tte_anchor",
    "tte_disclaimer",
    "tte_qr_payload",
    "tte_signature_html",
]
