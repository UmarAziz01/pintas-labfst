"""Template email transaksional.

Tiap template mengembalikan ``(subject, html, text)`` agar pemanggil bebas
memilih format. Seluruh HTML dibangun dari :mod:`app.modules.notifications.email_layout`
sehingga semua email memakai kerangka yang sama — tidak ada markup yang
ditulis ulang per template.

Tautan aksi (setujui/tolak) selalu menuju halaman publik satu-klik —
approver tidak perlu login.
"""

from typing import Any

from app.modules.notifications.email_layout import (
    PRODUCT_NAME,
    actions,
    detail_table,
    escape,
    paragraph,
    render_email,
)

#: Pasangan label/nilai yang dipakai di semua template pengajuan.
DETAIL_FIELDS: tuple[tuple[str, str], ...] = (
    ("Nomor Tiket", "ticket_code"),
    ("Nomor Surat", "letter_no"),
    ("Jenis Layanan", "service_label"),
    ("Pemohon", "applicant_name"),
    ("NIM / NIP / ID", "applicant_id"),
    ("Instansi", "applicant_org"),
    ("Kegiatan", "title"),
    ("Ruang", "room_name"),
    ("Tanggal", "scheduled_date"),
    ("Waktu", "scheduled_time"),
    ("Alat / Bahan", "items_summary"),
)


def _detail_table(data: dict[str, Any]) -> str:
    """Tabel detail pengajuan."""
    return detail_table([(label, data.get(key)) for label, key in DETAIL_FIELDS])


def _text_detail(data: dict[str, Any]) -> str:
    """Ringkasan detail pengajuan untuk versi teks biasa."""
    lines: list[str] = []
    for label, key in DETAIL_FIELDS:
        value = data.get(key)
        if value in (None, ""):
            continue
        lines.append(f"{label:<13}: {value}")
    return "\n".join(lines)


def approval_request_email(
    data: dict[str, Any], *, approve_url: str, reject_url: str
) -> tuple[str, str, str]:
    """Email permintaan verifikasi pengajuan ke dosen/kalab."""
    ticket = escape(data.get("ticket_code"))
    subject = f"[{ticket}] Verifikasi Pengajuan Layanan Lab-FST — {data.get('service_label')}"

    text_body = (
        f"Hallo {data.get('verifier_name') or 'Dosen/Kalab'},\n\n"
        f"Ada pengajuan layanan laboratorium yang menunggu verifikasi Anda.\n\n"
        f"{_text_detail(data)}\n\n"
        f"Setujui   : {approve_url}\n"
        f"Tolak     : {reject_url}\n\n"
        "Tautan di atas berlaku sekali dan tidak memerlukan login.\n"
        "Bila tidak ditindaklanjuti, pengajuan tetap dapat diverifikasi dari Dasbor Pintas.\n"
    )

    body = (
        paragraph(
            f"Halo <strong>{escape(data.get('verifier_name') or 'Dosen/Kalab')}</strong>,<br />"
            "ada pengajuan layanan laboratorium yang menunggu verifikasi Anda."
        )
        + _detail_table(data)
    )
    html_body = render_email(
        heading="Permintaan Verifikasi Pengajuan",
        subtitle=PRODUCT_NAME,
        body=body,
        action_html=actions(
            [
                ("Setujui Pengajuan", approve_url, "primary"),
                ("Tolak Pengajuan", reject_url, "danger"),
            ]
        ),
        note=(
            "Tautan berlaku sekali dan tidak memerlukan login. Bila tidak "
            "ditindaklanjuti, pengajuan tetap dapat diverifikasi dari Dasbor Pintas."
        ),
    )
    return subject, html_body, text_body


def signature_request_email(data: dict[str, Any], *, sign_url: str) -> tuple[str, str, str]:
    """Email sambutan untuk approver yang belum punya tanda tangan digital.

    Email ini sengaja tanpa tombol setuju/tolak: tautan persetujuan baru
    dikirim pada email berikutnya, setelah tanda tangan selesai dibuat.
    """
    ticket = escape(data.get("ticket_code"))
    subject = f"[{ticket}] Lengkapi Tanda Tangan Digital Anda"

    text_body = (
        f"Hallo {data.get('verifier_name') or 'Dosen/Kalab'},\n\n"
        "Selamat datang di Sistem Manajemen Laboratorium Lab-FST.\n\n"
        "Ada pengajuan yang menunggu persetujuan Anda. Sebelum bisa menyetujui "
        "atau menolak, kami perlu tanda tangan digital Anda.\n\n"
        f"{_text_detail(data)}\n\n"
        f"Isi tanda tangan: {sign_url}\n\n"
        "Tautan tersebut berlaku sekali dan tidak memerlukan login. Setelah "
        "tanda tangan tersimpan, Anda akan menerima email berikutnya berisi "
        "tautan persetujuan.\n"
    )

    body = (
        paragraph(
            f"Halo <strong>{escape(data.get('verifier_name') or 'Dosen/Kalab')}</strong>,<br />"
            "selamat datang. Ada pengajuan yang menunggu persetujuan Anda, dan "
            "kami perlu tanda tangan digital Anda terlebih dahulu."
        )
        + _detail_table(data)
    )
    html_body = render_email(
        heading="Selamat Datang — Tanda Tangan Digital",
        subtitle=PRODUCT_NAME,
        body=body,
        action_html=actions([("Isi Tanda Tangan Digital", sign_url, "info")]),
        accent="info",
        note=(
            "Tautan berlaku sekali dan tidak memerlukan login. Setelah tanda "
            "tangan tersimpan, email berikutnya memuat tautan persetujuan."
        ),
    )
    return subject, html_body, text_body


def ticket_issued_email(data: dict[str, Any], *, track_url: str) -> tuple[str, str, str]:
    """Email bukti pengajuan diterima, dikirim ke pemohon."""
    ticket = escape(data.get("ticket_code"))
    subject = f"[{ticket}] Pengajuan Layanan Lab-FST Diterima"

    text_body = (
        f"Hallo {data.get('applicant_name')},\n\n"
        f"Pengajuan layanan laboratorium Anda sudah kami terima.\n\n"
        f"{_text_detail(data)}\n\n"
        f"Lacak status: {track_url}\n\n"
        "Simpan nomor tiket dan nomor surat tersebut untuk melacak pengajuan.\n"
    )

    body = (
        paragraph(
            f"Halo <strong>{escape(data.get('applicant_name'))}</strong>,<br />"
            "pengajuan layanan laboratorium Anda sudah kami terima."
        )
        + _detail_table(data)
    )
    html_body = render_email(
        heading="Pengajuan Diterima",
        subtitle="Lab-FST · Bukti Pengajuan",
        body=body,
        action_html=actions([("Lacak Status Pengajuan", track_url, "primary")]),
        note=(
            "Simpan nomor tiket dan nomor surat di atas — keduanya diperlukan "
            "untuk melacak pengajuan."
        ),
    )
    return subject, html_body, text_body


def request_status_email(data: dict[str, Any], *, track_url: str) -> tuple[str, str, str]:
    """Email perubahan status pengajuan yang dikirim ke pemohon."""
    ticket = escape(data.get("ticket_code"))
    subject = f"[{ticket}] Status Pengajuan Layanan Lab-FST: {data.get('status_label')}"

    text_body = (
        f"Hallo {data.get('applicant_name')},\n\n"
        f"Status pengajuan layanan Anda berubah menjadi {data.get('status_label')}.\n\n"
        f"Nomor Tiket : {data.get('ticket_code')}\n"
        f"Keterangan : {data.get('note') or '-'}\n\n"
        f"Lacak status: {track_url}\n"
    )

    body = (
        paragraph(
            f"Halo <strong>{escape(data.get('applicant_name'))}</strong>,<br />"
            "status pengajuan layanan Anda berubah menjadi "
            f"<strong>{escape(data.get('status_label'))}</strong>."
        )
        + detail_table(
            [("Nomor Tiket", data.get("ticket_code")), ("Keterangan", data.get("note"))]
        )
    )
    html_body = render_email(
        heading="Status Pengajuan Berubah",
        body=body,
        action_html=actions([("Lacak Status Pengajuan", track_url, "primary")]),
    )
    return subject, html_body, text_body


def approval_success_email(
    data: dict[str, Any],
    *,
    track_url: str,
    download_url: str | None = None,
    additional_url: str | None = None,
) -> tuple[str, str, str]:
    """Email pemberitahuan keberhasilan ke pemohon beserta tautan unduh surat."""
    ticket = escape(data.get("ticket_code"))
    subject = f"[{ticket}] Pengajuan Layanan Lab-FST Disetujui"

    download_line = f"\nUnduh surat     : {download_url}\n" if download_url else ""
    additional_line = (
        f"\nTambah alat/bahan : {additional_url}\n" if additional_url else ""
    )
    text_body = (
        f"Hallo {data.get('applicant_name')},\n\n"
        "Pengajuan layanan laboratorium Anda sudah disetujui.\n\n"
        f"{_text_detail(data)}\n\n"
        f"Lacak status: {track_url}\n"
        f"{download_line}"
        f"{additional_line}"
        "\nSimpan nomor tiket untuk melacak pengajuan.\n"
    )

    body = (
        paragraph(
            f"Halo <strong>{escape(data.get('applicant_name'))}</strong>,<br />"
            "pengajuan layanan laboratorium Anda sudah disetujui."
        )
        + _detail_table(data)
    )
    buttons: list[tuple[str, str, str]] = []
    if download_url:
        buttons.append(("Unduh Surat", download_url, "primary"))
    buttons.append(("Lacak Status Pengajuan", track_url, "outline"))
    if additional_url:
        buttons.append(("Tambah Alat/Bahan", additional_url, "outline"))
    html_body = render_email(
        heading="Pengajuan Disetujui",
        subtitle="Lab-FST · Notifikasi Pemohon",
        body=body,
        action_html=actions(buttons),
    )
    return subject, html_body, text_body


def additional_items_email(
    data: dict[str, Any],
    *,
    track_url: str,
    reason: str | None = None,
    approved: list[dict[str, Any]] | None = None,
    rejected: list[dict[str, Any]] | None = None,
) -> tuple[str, str, str]:
    """Email hasil permintaan penambahan alat/bahan pada tiket yang disetujui."""
    ticket = escape(data.get("ticket_code"))
    subject = f"[{ticket}] Tambahan Alat/Bahan Pengajuan Lab-FST"

    def _fmt(rows: list[dict[str, Any]]) -> str:
        parts = []
        for row in rows:
            quantity = float(row.get("quantity") or 0)
            unit = escape(str(row.get("unit") or ""))
            parts.append(f"{escape(str(row.get('item_name') or ''))} x{quantity:g} {unit}".strip())
        return ", ".join(parts)

    accepted = _fmt(approved or [])
    refused = _fmt(rejected or [])
    reason_line = f"\nAlasan   : {reason}\n" if reason else ""

    text_body = (
        f"Hallo {data.get('applicant_name')},\n\n"
        "Permintaan tambahan alat/bahan untuk pengajuan Anda sudah diproses.\n\n"
        f"{_text_detail(data)}\n\n"
        f"Disetujui  : {accepted or '-'}\n"
        f"Ditolak    : {refused or '-'}\n"
        f"{reason_line}"
        f"\nLacak status: {track_url}\n"
    )

    lines = [paragraph(f"Halo <strong>{escape(data.get('applicant_name'))}</strong>,<br />"
                       "permintaan tambahan alat/bahan untuk pengajuan Anda sudah diproses.")]
    lines.append(_detail_table(data))
    if accepted:
        lines.append(paragraph(f"<strong>Disetujui:</strong> {accepted}"))
    if refused:
        lines.append(paragraph(f"<strong>Ditolak (stok tidak cukup):</strong> {refused}"))
    if reason:
        lines.append(paragraph(f"<strong>Alasan pemohon:</strong> {escape(reason)}"))
    html_body = render_email(
        heading="Tambahan Alat/Bahan",
        subtitle="Lab-FST · Notifikasi Pemohon",
        body="".join(lines),
        action_html=actions([("Lacak Status Pengajuan", track_url, "primary")]),
    )
    return subject, html_body, text_body


def reminder_h3_email(data: dict[str, Any], *, track_url: str) -> tuple[str, str, str]:
    """Email pengingat H-3 (tiga hari sebelum jadwal penggunaan ruang)."""
    ticket = escape(data.get("ticket_code"))
    subject = f"[{ticket}] Pengingat: Pemakaian Lab-FST 3 Hari Lagi"

    text_body = (
        f"Hallo {data.get('applicant_name')},\n\n"
        "Pengajuan layanan laboratorium Anda dijadwalkan 3 hari lagi. "
        "Berikut ringkasan jadwalnya.\n\n"
        f"{_text_detail(data)}\n\n"
        f"Lacak status: {track_url}\n\n"
        "Bila ada perubahan rencana, mohon hubungi Asper Lab sebelum "
        "tanggal pelaksanaan.\n"
    )

    body = (
        paragraph(
            f"Halo <strong>{escape(data.get('applicant_name'))}</strong>,<br />"
            "pengajuan layanan laboratorium Anda dijadwalkan "
            "<strong>3 hari lagi</strong>."
        )
        + _detail_table(data)
    )
    html_body = render_email(
        heading="Pengingat 3 Hari Ke Depan",
        subtitle="Lab-FST · Pengingat Pemakaian Laboratorium",
        body=body,
        action_html=actions([("Lacak Status Pengajuan", track_url, "warning")]),
        accent="warning",
        note=(
            "Bila ada perubahan rencana, mohon hubungi Asper Lab sebelum "
            "tanggal pelaksanaan."
        ),
    )
    return subject, html_body, text_body


def test_email(base_url: str) -> tuple[str, str, str]:
    """Email uji coba SMTP."""
    subject = "Uji Coba Email — Lab-FST"
    text_body = (
        "Uji coba email berhasil. Konfigurasi SMTP tenant ini berfungsi.\n"
        f"{base_url}\n"
    )
    body = (
        paragraph("<strong>Uji coba email berhasil</strong>")
        + paragraph("Konfigurasi SMTP tenant ini berfungsi. Email ini dikirim dari sistem "
                    "manajemen laboratorium Lab-FST.")
    )
    html_body = render_email(
        heading="Uji Coba Email Berhasil",
        subtitle=PRODUCT_NAME,
        body=body,
        footer=base_url,
    )
    return subject, html_body, text_body
