"""Halaman HTML publik untuk verifikasi tanda tangan digital.

Halaman ini dibuka ketika pemindai QR tanda tangan diarahkan ke sistem.
Tampilannya: gambar tanda tangan dengan watermark identitas (nama, NIP/NIM,
id gambar, URL copyright), plus status keaslian token.

Halaman dirender di server supaya tautan QR tetap berfungsi meski frontend
belum memuat.
"""

from __future__ import annotations

import html
from typing import Any

_STYLE = """
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 2rem 1rem;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto,
    "Helvetica Neue", Arial, sans-serif;
  background: #f8fafc;
  color: #0f172a;
  display: flex;
  justify-content: center;
}
.wrap { width: 100%; max-width: 34rem; }
.card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 0.75rem;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
}
.card-head {
  padding: 1.5rem 1.5rem 1.25rem;
  border-bottom: 1px solid #e2e8f0;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #64748b;
}
h1 { margin: 0.6rem 0 0; font-size: 1.25rem; line-height: 1.4; }
.badge {
  margin-top: 0.9rem;
  padding: 0.35rem 0.75rem;
  border-radius: 9999px;
  font-size: 0.8rem;
  font-weight: 600;
  display: inline-block;
}
.badge.valid { color: #047857; background: #ecfdf5; box-shadow: inset 0 0 0 1px #a7f3d0; }
.badge.invalid { color: #b91c1c; background: #fef2f2; box-shadow: inset 0 0 0 1px #fecaca; }
.body { padding: 1.25rem 1.5rem 1.5rem; }
.message { margin: 0 0 1.25rem; font-size: 0.95rem; line-height: 1.6; color: #334155; }
.signature {
  margin: 0 0 1.25rem;
  padding: 1rem;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 0.5rem;
  text-align: center;
}
.signature img { max-width: 100%; height: auto; }
.signature .missing { color: #94a3b8; font-size: 0.85rem; }
dl { margin: 0; display: grid; grid-template-columns: 11rem 1fr; gap: 0.6rem 1rem; }
dt { font-size: 0.8rem; color: #64748b; }
dd { margin: 0; font-size: 0.9rem; word-break: break-word; }
dd.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.foot {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid #e2e8f0;
  font-size: 0.75rem;
  color: #94a3b8;
  line-height: 1.6;
}
@media (max-width: 30rem) {
  dl { grid-template-columns: 1fr; gap: 0.15rem 0; }
  dd { margin-bottom: 0.6rem; }
}
"""


def _esc(value: Any) -> str:
    """Escape nilai untuk disisipkan ke HTML."""
    if value is None or value == "":
        return "—"
    return html.escape(str(value))


def render_signature_verify_page(
    data: dict[str, Any], *, image_data_url: str | None = None
) -> str:
    """Susun halaman verifikasi tanda tangan.

    Args:
        data: payload dari :meth:`SignaturesService.verify_by_token`.
        image_data_url: gambar tanda tangan sebagai data URL, bila tersedia.
    """
    found = bool(data.get("found"))
    valid = bool(data.get("valid"))

    rows: list[tuple[str, str, bool]] = [
        ("Nama Penanda Tangan", _esc(data.get("signer_name")), False),
        ("NIP / NIM", _esc(data.get("signer_identifier")), False),
        ("ID Tanda Tangan", _esc(data.get("watermark_token")), True),
        ("Token Verifikasi", _esc(data.get("token")), True),
    ]
    dl = "\n".join(
        f'      <dt>{label}</dt>\n'
        f'      <dd class="{"mono" if mono else ""}">{value}</dd>'
        for label, value, mono in rows
    )

    if image_data_url:
        signature_block = (
            '<div class="signature">'
            f'<img src="{html.escape(image_data_url)}" alt="Tanda tangan digital" />'
            "</div>"
        )
    elif found:
        signature_block = (
            '<div class="signature"><p class="missing">'
            "Gambar tanda tangan tidak tersedia."
            "</p></div>"
        )
    else:
        signature_block = ""

    message = _esc(data.get("message") or "Verifikasi selesai.")
    badge_class = "valid" if valid else "invalid"
    badge_text = "Tanda Tangan Sah" if valid else "Tidak Sah"

    return f"""<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Verifikasi Tanda Tangan — Pintas Lab</title>
<style>{_STYLE}</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="card-head">
        <span class="brand">Pintas · Verifikasi Tanda Tangan</span>
        <h1>Tanda Tangan Digital</h1>
        <span class="badge {badge_class}">{badge_text}</span>
      </div>
      <div class="body">
        <p class="message">{message}</p>
{signature_block}
        <dl>
{dl}
        </dl>
        <p class="foot">
          Watermark pada gambar tanda tangan memuat nama, NIP/NIM, id tanda
          tangan, dan URL copyright resmi. Hasil ini dihasilkan otomatis dari
          QR pada dokumen.
        </p>
      </div>
    </div>
  </div>
</body>
</html>
"""


__all__ = ["render_signature_verify_page"]
