"""Render contoh surat ke PDF lalu PNG untuk memeriksa tata letak.

Skrip ini membuat surat contoh dengan logo dan QR buatan sendiri — tidak
menyentuh database — lalu menyimpan PDF-nya sebagai PNG supaya ukuran logo
kop, QR tanda tangan, dan watermark bisa diperiksa langsung.

Pemakaian::

    .venv/bin/python scripts/render_sample_letter.py [folder_keluaran]
"""

from __future__ import annotations

import asyncio
import base64
import io
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.modules.letters.pdf_renderer import qr_png_bytes, render_html  # noqa: E402
from app.modules.letters.tte import TteSlot, layout_from_mappings  # noqa: E402
from app.modules.letters.weasy_pdf import render_html_to_pdf  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

OUTPUT_DIR = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/tmp/letter-sample")


def fake_logo(text: str, size: int = 400) -> str:
    """Logo contoh: kotak berwarna dengan label di tengah."""
    image = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    draw = ImageDraw.Draw(image)
    draw.ellipse((10, 10, size - 10, size - 10), fill=(30, 90, 160, 255))
    draw.text((size // 3, size // 2 - 6), text, fill=(255, 255, 255, 255))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")

    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode()


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    logo = fake_logo("LOGO")

    slots = [
        TteSlot(
            slot="pembimbing",
            role="Dosen Pembimbing",
            name="Dr. Budi Santoso, M.T.",
            identifier="NIP. 198001122005011001",
            label="Diajukan",
            place="Surabaya",
            date="23 Des 2026",
            qr_png=qr_png_bytes("https://pintas.sinflab.my.id/verify/abc#pembimbing"),
            anchor="pembimbing",
            verify_url="https://pintas.sinflab.my.id/verify/abc",
        ),
        TteSlot(
            slot="kalab",
            role="Kepala Laboratorium",
            name="Yuanita Rachmawati, M.Sc.",
            identifier="NIP. 198808192019032009",
            label="Disetujui",
            place="Surabaya",
            date="23 Des 2026",
            qr_png=qr_png_bytes("https://pintas.sinflab.my.id/verify/abc#kalab"),
            anchor="kalab",
            verify_url="https://pintas.sinflab.my.id/verify/abc",
        ),
    ]
    layout = layout_from_mappings(
        {
            "tte": {
                "display": "grid",
                "columns": 2,
                "slots": ["pembimbing", "kalab"],
                "place": "Surabaya",
            }
        }
    )

    template = (
        "<!--letterhead-->\n<!--doc-control-->\n"
        "<p style=\"text-align:center\">Nomor: <u>{{ letter_no or '-' }}</u></p>"
        "<p>Kepada Yth. {{ applicant_name or '-' }}</p>"
        "<p>Sehubungan dengan {{ title or '-' }} pada {{ scheduled_date or '-' }}, "
        "mohon izin penggunaan laboratorium.</p>"
        "<table class=\"field\"><tr><td class=\"field-label\">Nama</td>"
        "<td>{{ applicant_name or '-' }}</td></tr>"
        "<tr><td class=\"field-label\">NIM</td><td>{{ applicant_id or '-' }}</td></tr></table>"
        "<p>Bidang实的</p>"
        "<!--tte-->\n<!--footer-->"
    )

    html = render_html(
        template,
        {
            "letter_no": "001/LAB-FST/2026",
            "applicant_name": "Ahmad Fauzi",
            "applicant_id": "221110123456",
            "title": "Praktikum Kimia Analitik",
            "scheduled_date": "2026-01-15",
        },
        letter_no="001/LAB-FST/2026",
        tte_slots=slots,
        tte_layout=layout,
        letterhead_html=(
            '<table class="kop" width="100%" cellspacing="0" cellpadding="0"><tr>'
            f'<td class="kop-logo" style="width:90px" align="left"><img src="{logo}" '
            'style="width:80px;height:80px" alt="Logo kiri" /></td>'
            '<td class="kop-text" align="center"><strong>KEMENTERIAN AGAMA</strong><br />'
            "<strong>UNIVERSITAS ISLAM NEGERI SUNAN AMPEL SURABAYA</strong><br />"
            "<strong>FAKULTAS SAINS DAN TEKNOLOGI</strong><br />"
            "<strong>LABORATORIUM</strong><br />"
            "Kampus II UIN Sunan Ampel, Jl. Dr. Ir. H. Soekarno No. 682 Surabaya 60294"
            "</td>"
            f'<td class="kop-logo" style="width:90px" align="right"><img src="{logo}" '
            'style="width:80px;height:80px" alt="Logo kanan" /></td>'
            "</tr></table><hr />"
        ),
        doc_control_html=(
            '<table class="box" width="100%"><tr>'
            '<td class="box-title" width="42%">FORMULIR</td>'
            '<td class="box-meta">No. Dok. : FM-001<br />Revisi : 1</td>'
            '<td class="box-empty" width="28%"></td>'
            "</tr></table>"
        ),
        verify_url="https://pintas.sinflab.my.id/verify/abc",
        qr_data_url=(
            "data:image/png;base64,"
            + base64.b64encode(
                qr_png_bytes("https://pintas.sinflab.my.id/verify/abc")
            ).decode("ascii")
        ),
    )

    pdf = asyncio.run(render_html_to_pdf(html))
    if pdf is None:
        raise SystemExit("WeasyPrint gagal merender.")
    pdf_path = OUTPUT_DIR / "surat.pdf"
    pdf_path.write_bytes(pdf)
    subprocess.run(
        ["pdftoppm", "-png", "-r", "110", str(pdf_path), str(OUTPUT_DIR / "surat")],
        check=True,
    )
    print(f"PDF: {pdf_path}")
    for item in sorted(OUTPUT_DIR.glob("surat-*.png")):
        print(f"PNG: {item}")


if __name__ == "__main__":
    main()
