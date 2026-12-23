"""Halaman HTML publik untuk verifikasi keaslian surat.

Modul ini menyediakan satu halaman web mandiri (tanpa SPA) yang dibuka ketika
penerima memindai QR pada surat. Halaman dirender di server supaya tautan QR
tetap berfungsi meski frontend belum memuat.

Format respons endpoint ``/public/letters/verify/{qr_token}`` dipilih lewat
content negotiation: browser (``Accept: text/html``) menerima halaman web,
sedangkan pemanggil API (``Accept: application/json``) tetap menerima JSON.
"""

from __future__ import annotations

import html
from typing import Any

#: Palet warna yang dipakai kartu status.
_THEME = {
    "valid": ("#047857", "#ecfdf5", "#a7f3d0"),
    "revoked": ("#b91c1c", "#fef2f2", "#fecaca"),
    "pending": ("#b45309", "#fffbeb", "#fde68a"),
    "missing": ("#b91c1c", "#fef2f2", "#fecaca"),
}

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
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.9rem;
  padding: 0.35rem 0.75rem;
  border-radius: 9999px;
  font-size: 0.8rem;
  font-weight: 600;
}
.dot { width: 0.5rem; height: 0.5rem; border-radius: 9999px; background: currentColor; }
.body { padding: 1.25rem 1.5rem 1.5rem; }
.message { margin: 0 0 1.25rem; font-size: 0.95rem; line-height: 1.6; color: #334155; }
dl { margin: 0; display: grid; grid-template-columns: 11rem 1fr; gap: 0.6rem 1rem; }
dt { font-size: 0.8rem; color: #64748b; }
dd { margin: 0; font-size: 0.9rem; word-break: break-word; }
dd.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.section {
  margin-top: 1.5rem;
  padding-top: 1.25rem;
  border-top: 1px solid #e2e8f0;
}
.section h2 {
  margin: 0 0 0.75rem;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #64748b;
}
.tte-list { margin: 0; padding-left: 1.1rem; font-size: 0.85rem; line-height: 1.6; }
.tte-list li { margin-bottom: 0.35rem; }
.tte-list code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; }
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


def _status_key(data: dict[str, Any]) -> str:
    """Tentukan kartu status mana yang dipakai."""
    if not data.get("found"):
        return "missing"
    if data.get("revoked"):
        return "revoked"
    if data.get("verified"):
        return "valid"
    return "pending"


_STATUS_LABEL = {
    "valid": "Surat Asli & Berlaku",
    "revoked": "Surat Dicabut",
    "pending": "Belum Diterbitkan",
    "missing": "Surat Tidak Ditemukan",
}


def _esc(value: Any) -> str:
    """Escape nilai untuk disisipkan ke HTML."""
    if value is None or value == "":
        return "—"
    return html.escape(str(value))


def _render_service_request(request: dict[str, Any] | None) -> str:
    """Susun blok status pengajuan layanan pada halaman verifikasi.

    Surat yang terbit dari tiket layanan menyertakan status tiketnya, sehingga
    penerima tahu apakah pengajuan yang mendasarinya sudah selesai.
    """
    if not request:
        return ""
    rows = [
        ("Nomor Tiket", _esc(request.get("ticket_code")), True),
        ("Layanan", _esc(request.get("service_label")), False),
        ("Pemohon", _esc(request.get("applicant_name")), False),
        ("Status Pengajuan", _esc(request.get("status_label")), False),
        ("Diajukan", _esc(request.get("submitted_at")), False),
    ]
    if request.get("closed_at"):
        rows.append(("Ditutup", _esc(request.get("closed_at")), False))
    dl = "\n".join(
        f'        <dt>{label}</dt>\n'
        f'        <dd class="{"mono" if mono else ""}">{value}</dd>'
        for label, value, mono in rows
    )
    return f"""
        <div class="section">
          <h2>Status Pengajuan Layanan</h2>
          <dl>
{dl}
          </dl>
        </div>"""


def _render_tte_section(data: dict[str, Any]) -> str:
    """Susun blok sidik jari dokumen dan riwayat penandatangan.

    ``file_hash`` adalah SHA-256 berkas PDF yang terbit; riwayat TTE
    mencantumkan slot tanda tangan, nama, dan anchor QR-nya.
    """
    file_hash = data.get("file_hash")
    signatures = data.get("tte_signatures") or []
    logs = data.get("approval_logs") or []
    attachments = data.get("attachments") or []
    if not file_hash and not signatures and not logs and not attachments:
        return ""

    parts: list[str] = []
    if file_hash:
        parts.append(
            f"""
        <div class="section">
          <h2>Sidik Jari Dokumen (SHA-256)</h2>
          <dl>
            <dt>Hash SHA-256</dt>
            <dd class="mono">{html.escape(str(file_hash))}</dd>
          </dl>
        </div>"""
        )

    if signatures:
        items = "\n".join(
            "            <li><strong>{name}</strong> — {identifier}{anchor}</li>".format(
                name=html.escape(str(item.get("name") or item.get("slot") or "")),
                identifier=html.escape(str(item.get("identifier") or "")),
                anchor=(
                    f" — anchor <code>{html.escape(str(item.get('anchor') or ''))}</code>"
                    if item.get("anchor")
                    else ""
                ),
            )
            for item in signatures
            if isinstance(item, dict)
        )
        parts.append(
            f"""
        <div class="section">
          <h2>Riwayat Tanda Tangan Elektronik</h2>
          <ul class="tte-list">
{items}
          </ul>
        </div>"""
        )

    if logs:
        items = "\n".join(
            "            <li>{action} — <code>{role}</code> ({when}){note}</li>".format(
                action=html.escape(str(item.get("action") or "")),
                role=html.escape(str(item.get("role_level") or "-")),
                when=html.escape(str(item.get("approved_at") or "-")),
                note=(
                    f" — <em>{html.escape(str(item.get('catatan')))}</em>"
                    if item.get("catatan")
                    else ""
                ),
            )
            for item in logs
            if isinstance(item, dict)
        )
        parts.append(
            f"""
        <div class="section">
          <h2>Riwayat Persetujuan</h2>
          <ul class="tte-list">
{items}
          </ul>
        </div>"""
        )

    if attachments:
        items = "\n".join(
            "            <li>{name} — <code>{digest}</code></li>".format(
                name=html.escape(str(item.get("filename") or "")),
                digest=html.escape(str(item.get("file_hash") or "-")),
            )
            for item in attachments
            if isinstance(item, dict)
        )
        parts.append(
            f"""
        <div class="section">
          <h2>Lampiran (Sidik Jari SHA-256)</h2>
          <ul class="tte-list">
{items}
          </ul>
        </div>"""
        )

    return "".join(parts)


def render_verify_page(data: dict[str, Any]) -> str:
    """Susun halaman HTML verifikasi keaslian surat.

    `data` adalah payload dari
    :meth:`app.modules.letters.service.LettersService.verify_by_qr_token`.
    """
    key = _status_key(data)
    fg, bg, ring = _THEME[key]

    rows: list[tuple[str, str, bool]] = [
        ("Nomor Surat", _esc(data.get("letter_no")), True),
        ("Kode Dokumen", _esc(data.get("doc_code")), True),
        ("Jenis Surat", _esc(data.get("letter_type_code")), False),
        ("Judul", _esc(data.get("subject")), False),
        ("Tanggal Terbit", _esc(data.get("issued_date")), False),
        ("Penerbit", _esc(data.get("issuing_organisation")), False),
    ]
    if data.get("revoked"):
        rows.append(("Tanggal Dicabut", _esc(data.get("revoked_at")), False))
        rows.append(("Alasan Dicabut", _esc(data.get("revocation_reason")), False))

    dl = "\n".join(
        f'      <dt>{label}</dt>\n'
        f'      <dd class="{"mono" if mono else ""}">{value}</dd>'
        for label, value, mono in rows
    )

    request_html = _render_service_request(data.get("service_request"))
    tte_html = _render_tte_section(data)

    message = _esc(data.get("message") or "Verifikasi selesai.")
    token = _esc(data.get("qr_token"))

    return f"""<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Verifikasi Surat — Pintas Lab</title>
<style>{_STYLE}</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="card-head">
        <span class="brand">Pintas · Verifikasi QR</span>
        <h1>Verifikasi Keaslian Surat</h1>
        <span class="badge" style="color:{fg};background:{bg};box-shadow:inset 0 0 0 1px {ring};">
          <span class="dot"></span>{_STATUS_LABEL[key]}
        </span>
      </div>
      <div class="body">
        <p class="message">{message}</p>
        <dl>
{dl}
          <dt>Token QR</dt>
          <dd class="mono">{token}</dd>
        </dl>
{request_html}
{tte_html}
        <p class="foot">
          Hasil ini dihasilkan otomatis dari token QR pada surat. Validitas
          dokumen tetap mengikuti keputusan Issuing Organization.
        </p>
      </div>
    </div>
  </div>
</body>
</html>
"""


__all__ = ["render_verify_page"]
