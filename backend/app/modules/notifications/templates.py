"""Template email transaksional.

Tiap template mengembalikan ``(subject, html, text)`` agar pemanggil bebas
memilih format. Tautan aksi (setujui/tolak) selalu menuju halaman publik
satu-klik — approver tidak perlu login.
"""
from typing import Any

#: Gaya dasar inline — sebagian mail client menyaring blok <style>,
#: sehingga semua format ditulis sebagai atribut style pada elemen.
_BASE_STYLE = (
    "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;"
    "background:#f4f5f7;padding:24px;"
)
_CARD_STYLE = (
    "max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;"
    "border:1px solid #e5e7eb;overflow:hidden;"
)
_BUTTON = (
    "display:inline-block;padding:11px 22px;border-radius:8px;font-weight:600;"
    "font-size:14px;text-decoration:none;"
)


def _escape(value: Any) -> str:
    """Loloskan nilai yang berasal dari input pengguna sebelum masuk HTML."""
    text = "" if value is None else str(value)
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def _row(label: str, value: Any) -> str:
    """Satu baris label/nilai pada detail pengajuan."""
    if value in (None, ""):
        return ""
    return (
        '<tr>'
        '<td style="padding:6px 16px;color:#6b7280;font-size:13px;width:130px;" valign="top">'
        f"{_escape(label)}</td>"
        '<td style="padding:6px 16px;color:#111827;font-size:13px;font-weight:600;">'
        f"{_escape(value)}</td>"
        "</tr>"
    )


def _detail_rows(data: dict[str, Any]) -> str:
    """Baris detail pengajuan yang dipakai di semua template."""
    rows = [
        ("Nomor Tiket", data.get("ticket_code")),
        ("Nomor Surat", data.get("letter_no")),
        ("Jenis Layanan", data.get("service_label")),
        ("Pemohon", data.get("applicant_name")),
        ("NIM / NIP / ID", data.get("applicant_id")),
        ("Instansi", data.get("applicant_org")),
        ("Kegiatan", data.get("title")),
        ("Ruang", data.get("room_name")),
        ("Tanggal", data.get("scheduled_date")),
        ("Waktu", data.get("scheduled_time")),
        ("Alat / Bahan", data.get("items_summary")),
    ]
    return "".join(_row(label, value) for label, value in rows if value not in (None, ""))


def approval_request_email(
    data: dict[str, Any], *, approve_url: str, reject_url: str
) -> tuple[str, str, str]:
    """Email permintaan verifikasi pengajuan ke dosen/kalab."""
    ticket = _escape(data.get("ticket_code"))
    subject = f"[{ticket}] Verifikasi Pengajuan Layanan Lab-FST — {data.get('service_label')}"

    text_body = (
        f"Hallo {data.get('verifier_name') or 'Dosen/Kalab'},\n\n"
        f"Ada pengajuan layanan laboratorium yang menunggu verifikasi Anda.\n\n"
        f"Nomor Tiket   : {data.get('ticket_code')}\n"
        f"Nomor Surat   : {data.get('letter_no')}\n"
        f"Jenis Layanan : {data.get('service_label')}\n"
        f"Pemohon       : {data.get('applicant_name')}\n"
        f"Kegiatan      : {data.get('title')}\n"
        f"Jadwal        : {data.get('scheduled_date')} {data.get('scheduled_time') or ''}\n\n"
        f"Setujui   : {approve_url}\n"
        f"Tolak     : {reject_url}\n\n"
        "Tautan di atas berlaku sekali dan tidak memerlukan login.\n"
        "Bila tidak ditindaklanjuti, pengajuan tetap dapat diverifikasi dari Dasbor Pintas.\n"
    )

    html_body = f"""
    <div style="{_BASE_STYLE}">
      <div style="{_CARD_STYLE}">
        <div style="background:#0f766e;padding:18px 24px;">
          <div style="color:#ffffff;font-size:15px;font-weight:700;">
            Permintaan Verifikasi Pengajuan
          </div>
          <div style="color:#ccfbf1;font-size:12px;margin-top:2px;">
            Lab-FST · Sistem Manajemen Laboratorium
          </div>
        </div>
        <div style="padding:22px 24px;color:#111827;font-size:14px;line-height:1.6;">
          <p style="margin:0 0 14px;">
            Halo <strong>{_escape(data.get('verifier_name') or 'Dosen/Kalab')}</strong>,<br />
            ada pengajuan layanan laboratorium yang menunggu verifikasi Anda.
          </p>
          <table style="width:100%;border-collapse:collapse;margin:0 0 18px;">
            {_detail_rows(data)}
          </table>
          <div style="text-align:center;margin:22px 0 6px;">
            <a href="{_escape(approve_url)}" style="{_BUTTON}background:#0f766e;color:#ffffff;">
              Setujui Pengajuan
            </a>
            <a href="{_escape(reject_url)}"
               style="{_BUTTON}background:#ffffff;color:#b91c1c;border:1px solid #fecaca;">
              Tolak Pengajuan
            </a>
          </div>
          <p style="margin:16px 0 0;color:#6b7280;font-size:12px;">
            Tautan berlaku sekali dan tidak memerlukan login. Bila tidak ditindaklanjuti,
            pengajuan tetap dapat diverifikasi dari Dasbor Pintas.
          </p>
        </div>
      </div>
    </div>
    """
    return subject, html_body, text_body


def ticket_issued_email(data: dict[str, Any], *, track_url: str) -> tuple[str, str, str]:
    """Email bukti pengajuan diterima, dikirim ke pemohon."""
    ticket = _escape(data.get("ticket_code"))
    subject = f"[{ticket}] Pengajuan Layanan Lab-FST Diterima"

    text_body = (
        f"Hallo {data.get('applicant_name')},\n\n"
        f"Pengajuan layanan laboratorium Anda sudah kami terima.\n\n"
        f"Nomor Tiket : {data.get('ticket_code')}\n"
        f"Nomor Surat : {data.get('letter_no')}\n"
        f"Jenis Layanan: {data.get('service_label')}\n"
        f"Jadwal     : {data.get('scheduled_date')} {data.get('scheduled_time') or ''}\n\n"
        f"Lacak status: {track_url}\n\n"
        "Simpan nomor tiket dan nomor surat tersebut untuk melacak pengajuan.\n"
    )

    html_body = f"""
    <div style="{_BASE_STYLE}">
      <div style="{_CARD_STYLE}">
        <div style="background:#0f766e;padding:18px 24px;">
          <div style="color:#ffffff;font-size:15px;font-weight:700;">Pengajuan Diterima</div>
          <div style="color:#ccfbf1;font-size:12px;margin-top:2px;">Lab-FST · Bukti Pengajuan</div>
        </div>
        <div style="padding:22px 24px;color:#111827;font-size:14px;line-height:1.6;">
          <p style="margin:0 0 14px;">
            Halo <strong>{_escape(data.get('applicant_name'))}</strong>,<br />
            pengajuan layanan laboratorium Anda sudah kami terima.
          </p>
          <table style="width:100%;border-collapse:collapse;margin:0 0 18px;">
            {_detail_rows(data)}
          </table>
          <div style="text-align:center;margin:18px 0 4px;">
            <a href="{_escape(track_url)}" style="{_BUTTON}background:#0f766e;color:#ffffff;">
              Lacak Status Pengajuan
            </a>
          </div>
          <p style="margin:16px 0 0;color:#6b7280;font-size:12px;">
            Simpan nomor tiket dan nomor surat di atas — keduanya diperlukan
            untuk melacak pengajuan.
          </p>
        </div>
      </div>
    </div>
    """
    return subject, html_body, text_body


def request_status_email(data: dict[str, Any], *, track_url: str) -> tuple[str, str, str]:
    """Email perubahan status pengajuan yang dikirim ke pemohon."""
    ticket = _escape(data.get("ticket_code"))
    subject = f"[{ticket}] Status Pengajuan Layanan Lab-FST: {data.get('status_label')}"

    text_body = (
        f"Hallo {data.get('applicant_name')},\n\n"
        f"Status pengajuan layanan Anda berubah.\n\n"
        f"Nomor Tiket : {data.get('ticket_code')}\n"
        f"Status     : {data.get('status_label')}\n"
        f"Keterangan : {data.get('note') or '-'}\n\n"
        f"Lacak status: {track_url}\n"
    )

    html_body = f"""
    <div style="{_BASE_STYLE}">
      <div style="{_CARD_STYLE}">
        <div style="background:#0f766e;padding:18px 24px;">
          <div style="color:#ffffff;font-size:15px;font-weight:700;">Status Pengajuan Berubah</div>
        </div>
        <div style="padding:22px 24px;color:#111827;font-size:14px;line-height:1.6;">
          <p style="margin:0 0 14px;">
            Halo <strong>{_escape(data.get('applicant_name'))}</strong>,<br />
            status pengajuan layanan Anda berubah menjadi
            <strong>{_escape(data.get('status_label'))}</strong>.
          </p>
          <table style="width:100%;border-collapse:collapse;margin:0 0 18px;">
            {_row("Nomor Tiket", data.get("ticket_code"))}
            {_row("Keterangan", data.get("note"))}
          </table>
          <div style="text-align:center;margin:18px 0 4px;">
            <a href="{_escape(track_url)}" style="{_BUTTON}background:#0f766e;color:#ffffff;">
              Lacak Status Pengajuan
            </a>
          </div>
        </div>
      </div>
    </div>
    """
    return subject, html_body, text_body


def reminder_h3_email(data: dict[str, Any], *, track_url: str) -> tuple[str, str, str]:
    """Email pengingat H-3 (tiga hari sebelum jadwal penggunaan ruang)."""
    ticket = _escape(data.get("ticket_code"))
    subject = f"[{ticket}] Pengingat: Pemakaian Lab-FST 3 Hari Lagi"

    text_body = (
        f"Hallo {data.get('applicant_name')},\n\n"
        "Pengajuan layanan laboratorium Anda dijadwalkan 3 hari lagi. "
        "Berikut ringkasan jadwalnya.\n\n"
        f"Nomor Tiket : {data.get('ticket_code')}\n"
        f"Nomor Surat : {data.get('letter_no')}\n"
        f"Jenis Layanan: {data.get('service_label')}\n"
        f"Tanggal     : {data.get('scheduled_date')}\n"
        f"Waktu       : {data.get('scheduled_time') or '-'}\n\n"
        f"Lacak status: {track_url}\n\n"
        "Bila ada perubahan rencana, mohon hubungi Asper Lab sebelum "
        "tanggal pelaksanaan.\n"
    )

    html_body = f"""
    <div style="{_BASE_STYLE}">
      <div style="{_CARD_STYLE}">
        <div style="background:#b45309;padding:18px 24px;">
          <div style="color:#ffffff;font-size:15px;font-weight:700;">
            Pengingat 3 Hari Ke Depan
          </div>
          <div style="color:#fde68a;font-size:12px;margin-top:2px;">
            Lab-FST · Pengingat Pemakaian Laboratorium
          </div>
        </div>
        <div style="padding:22px 24px;color:#111827;font-size:14px;line-height:1.6;">
          <p style="margin:0 0 14px;">
            Halo <strong>{_escape(data.get('applicant_name'))}</strong>,<br />
            pengajuan layanan laboratorium Anda dijadwalkan
            <strong>3 hari lagi</strong>.
          </p>
          <table style="width:100%;border-collapse:collapse;margin:0 0 18px;">
            {_row("Nomor Tiket", data.get("ticket_code"))}
            {_row("Nomor Surat", data.get("letter_no"))}
            {_row("Jenis Layanan", data.get("service_label"))}
            {_row("Tanggal", data.get("scheduled_date"))}
            {_row("Waktu", data.get("scheduled_time"))}
          </table>
          <div style="text-align:center;margin:18px 0 4px;">
            <a href="{_escape(track_url)}" style="{_BUTTON}background:#b45309;color:#ffffff;">
              Lacak Status Pengajuan
            </a>
          </div>
          <p style="margin:16px 0 0;color:#6b7280;font-size:12px;">
            Bila ada perubahan rencana, mohon hubungi Asper Lab sebelum tanggal pelaksanaan.
          </p>
        </div>
      </div>
    </div>
    """
    return subject, html_body, text_body
