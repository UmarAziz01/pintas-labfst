"""Render contoh surat ke PDF lalu PNG untuk memeriksa tata letak.

Skrip ini membuat surat contoh dengan logo, watermark, dan QR buatan
sendiri — tidak menyentuh database — lalu menyimpan PDF-nya sebagai PNG
supaya ukuran logo kop, QR tanda tangan, watermark, dan tata letak blok
tanda tangan bisa diperiksa langsung.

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

from app.core.config import settings  # noqa: E402
from app.modules.letters.letter_images import (  # noqa: E402
    WATERMARK_DPI,
    WATERMARK_HEIGHT,
    WATERMARK_WIDTH,
)
from app.modules.letters.pdf_renderer import qr_png_bytes, render_html  # noqa: E402
from app.modules.letters.tte import TteSlot, layout_from_mappings  # noqa: E402
from app.modules.letters.weasy_pdf import render_html_to_pdf  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

OUTPUT_DIR = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/tmp/letter-sample")

#: Nama dan NIP contoh untuk tiap slot penandatangan.
SIGNATURES = {
    "pembimbing": ("Dr. Budi Santoso, M.T.", "NIP. 198001122005011001"),
    "kalab": ("Yuanita Rachmawati, M.Sc.", "NIP. 198808192019032009"),
    "dekan": ("Prof. Dr. H. Abdul Mujib, M.Ag.", "NIP. 196805121994031001"),
    "laboran": ("Siti Aminah, S.Pd.", "NIP. 199003122015032001"),
    "aslab": ("Rizky Pratama, S.T.", "NIP. 199508182020011001"),
}


def fake_logo(text: str, size: int = 400) -> str:
    """Logo contoh: kotak berwarna dengan label di tengah."""
    image = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    draw = ImageDraw.Draw(image)
    draw.ellipse((10, 10, size - 10, size - 10), fill=(30, 90, 160, 255))
    draw.text((size // 3, size // 2 - 6), text, fill=(255, 255, 255, 255))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")

    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode()


def fake_watermark() -> str:
    """Watermark contoh: logo di tengah kanvas satu halaman A4."""
    logo = Image.open(io.BytesIO(base64.b64decode(fake_logo("WM").split(",", 1)[1])))
    target_width = int(WATERMARK_WIDTH * settings.LETTER_WATERMARK_SCALE)
    ratio = target_width / logo.width
    logo = logo.resize((target_width, int(logo.height * ratio)), Image.LANCZOS)
    canvas = Image.new("RGB", (WATERMARK_WIDTH, WATERMARK_HEIGHT), (255, 255, 255))
    canvas.paste(
        logo,
        (
            (WATERMARK_WIDTH - target_width) // 2,
            (WATERMARK_HEIGHT - logo.height) // 2,
        ),
    )
    faded = Image.blend(
        canvas,
        Image.new("RGB", canvas.size, (255, 255, 255)),
        1 - settings.LETTER_WATERMARK_OPACITY,
    )
    buffer = io.BytesIO()
    faded.save(buffer, format="PNG", dpi=(WATERMARK_DPI, WATERMARK_DPI))
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode()


def build_slots(slot_names: list[str]) -> list[TteSlot]:
    """Slot tanda tangan contoh untuk beberapa approver."""
    slots = []
    for slot in slot_names:
        name, identifier = SIGNATURES.get(slot, (slot, ""))
        slots.append(
            TteSlot(
                slot=slot,
                role={
                    "pembimbing": "Dosen Pembimbing",
                    "kalab": "Kepala Laboratorium",
                    "dekan": "Dekan / Kaprodi",
                    "laboran": "PLP / Laboran",
                    "aslab": "Asisten Laboratorium",
                }.get(slot, slot),
                name=name,
                identifier=identifier,
                label="Diajukan" if slot == "pembimbing" else "Disetujui",
                place="Surabaya",
                date="23 Des 2026",
                qr_png=qr_png_bytes(f"https://pintas.sinflab.my.id/verify/abc#{slot}"),
                anchor=slot,
                verify_url="https://pintas.sinflab.my.id/verify/abc",
            )
        )
    return slots


def build_html(
    slots: list[TteSlot], layout: dict, logo: str, watermark: str | None
) -> str:
    """HTML surat contoh lengkap dengan kop, isi, dan blok tanda tangan."""
    template = (
        "<!--letterhead-->\n<!--doc-control-->\n"
        "<p style=\"text-align:center\">Nomor: <u>{{ letter_no or '-' }}</u></p>"
        "<p>Kepada Yth. {{ applicant_name or '-' }}</p>"
        "<p>Sehubungan dengan {{ title or '-' }} pada {{ scheduled_date or '-' }}, "
        "mohon izin penggunaan laboratorium.</p>"
        "<table class=\"field\"><tr><td class=\"field-label\">Nama</td>"
        "<td>{{ applicant_name or '-' }}</td></tr>"
        "<tr><td class=\"field-label\">NIM</td>"
        "<td>{{ applicant_id or '-' }}</td></tr></table>"
        "<p>Bidang实的</p>"
        "<!--tte-->\n<!--footer-->"
    )
    return render_html(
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
        tte_layout=layout_from_mappings({"tte": layout}),
        letterhead_html=(
            '<table class="kop" width="100%" cellspacing="0" cellpadding="0"><tr>'
            '<td class="kop-logo" style="width:90px" align="left"><img src="{logo}" '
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
        background_data_uri=watermark,
    )


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    logo = fake_logo("LOGO")
    watermark = fake_watermark()

    # Kasus: dua tanda tangan (sejajar), tiga (Kalab sendirian di baris
    # kedua), dan lima tanda tangan.
    cases = {
        "2tte": (["pembimbing", "kalab"], {"display": "grid", "columns": 2}),
        "3tte": (
            ["pembimbing", "kalab", "dekan"],
            {"display": "grid", "columns": 2},
        ),
        "5tte": (
            ["pembimbing", "kalab", "laboran", "aslab", "dekan"],
            {"display": "grid", "columns": 2},
        ),
    }
    for name, (slot_names, layout) in cases.items():
        slots = build_slots(slot_names)
        html = build_html(slots, layout, logo, watermark)
        pdf = asyncio.run(render_html_to_pdf(html))
        if pdf is None:
            raise SystemExit("WeasyPrint gagal merender.")
        pdf_path = OUTPUT_DIR / f"surat-{name}.pdf"
        pdf_path.write_bytes(pdf)
        subprocess.run(
            ["pdftoppm", "-png", "-r", "110", str(pdf_path), str(OUTPUT_DIR / f"surat-{name}")],
            check=True,
        )
        print(f"PDF: {pdf_path}")
        for item in sorted(OUTPUT_DIR.glob(f"surat-{name}-*.png")):
            print(f"PNG: {item}")


if __name__ == "__main__":
    main()
