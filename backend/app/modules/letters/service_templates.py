"""Template surat siap pakai untuk layanan di halaman landing.

Setiap layanan punya satu jenis surat yang langsung bisa dipakai: kop, nomor
surat, data pemohon, uraian, dan blok tanda tangan digital sudah tertata.
Admin tetap bebas mengubah templatenya lewat antarmuka, tetapi versi bawaan
ini sudah menghasilkan PDF lengkap — nomor surat, data pengajuan, tanda
tangan approver, dan QR keaslian.

Tata letaknya mengikuti formulir resmi laboratorium: kotak judul formulir di
atas, daftar isian dengan label dan nilai yang sejajar, lalu blok tanda
tangan di bawah.

Tanda tangan ditulis sebagai placeholder ``{{ttd_<slot>}}``. Pemetaan
placeholder ke slot approver disimpan pada ``template_mappings["signatures"]``
dengan urutan sama dengan urutan tahap alur persetujuan, sehingga
approver tahap pertama mengisi slot pertama.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any

from app.modules.letters.template_parts import (
    TemplateParts,
    assemble_template,
    tte_slot_token,
)

#: Karakter yang dibuang saat membuat kunci field dari nama bebas.
_SLUG_STRIP = re.compile(r"[^a-z0-9]+")


def slugify_key(name: str) -> str:
    """Ubah nama bebas menjadi kunci field yang stabil.

    ``"Nama Lengkap & NIM"`` menjadi ``"nama_lengkap_nim"``.
    """
    normalized = unicodedata.normalize("NFKD", name)
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii").lower()
    slug = _SLUG_STRIP.sub("_", ascii_text).strip("_")
    return slug or "field"


#: Label jabatan approver per slot tanda tangan.
SIGNATURE_LABELS: dict[str, str] = {
    "pembimbing": "Dosen Pembimbing",
    "kalab": "Kepala Laboratorium",
    "dekan": "Dekan / Kaprodi",
    "laboran": "PLP / Laboran",
    "aslab": "Asisten Laboratorium",
}


@dataclass(frozen=True, slots=True)
class ServiceLetterSpec:
    """Satu jenis surat siap pakai untuk sebuah layanan."""

    #: Kode jenis surat (unik per tenant).
    code: str
    #: Nama jenis surat yang tampil di antarmuka.
    name: str
    #: Kategori surat.
    category: str
    #: Kode layanan asal surat.
    service_code: str
    #: Skema isian formulir surat.
    form_schema: dict[str, Any] = field(default_factory=dict)
    #: Isi surat (Jinja2).
    html_template: str = ""
    #: Slot tanda tangan sesuai urutan tahap alur persetujuan.
    signature_slots: tuple[str, ...] = ()
    #: Judul pada blok kendali dokumen (terkunci).
    doc_title: str = ""
    #: Nomor dokumen pada blok kendali dokumen (terkunci).
    doc_code: str = ""
    #: Tata letak blok tanda tangan: ``grid`` atau ``flex``.
    tte_display: str = "grid"
    #: Jumlah kolom per baris pada tata letak ``grid``.
    tte_columns: int = 2
    #: Jumlah penandatangan per baris pada tata letak ``flex``.
    tte_per_row: int = 2
    #: Tempat penandatanganan.
    tte_place: str = "Surabaya"

    @property
    def signature_mapping(self) -> dict[str, str]:
        """Peta token tanda tangan HTML → slot tanda tangan."""
        return {f"{{{{tte_{slot}}}}}": slot for slot in self.signature_slots}

    @property
    def signature_mappings(self) -> dict[str, Any]:
        """Pemetaan template yang disimpan pada versi template.

        Urutan slot disimpan terpisah sebagai daftar — kolom JSONB tidak
        menjaga urutan kunci objek, jadi urutan tahap persetujuan harus
        ditulis eksplisit. ``builtin_sha256`` menandai isi template bawaan
        supaya pembaruan sistem tidak menimpa template yang sudah diubah
        admin.

        Selain peta tanda tangan, mapping ini memuat tata letak blok
        tanda tangan (grid/flex) dan pengaturan blok kendali dokumen
        yang keduanya terkunci — hanya bisa diubah lewat pengaturan,
        bukan lewat penyunting template.
        """
        return {
            "signatures": self.signature_mapping,
            "signature_slots": list(self.signature_slots),
            "builtin_sha256": self.builtin_sha256,
            "tte": {
                "display": self.tte_display,
                "columns": self.tte_columns,
                "per_row": self.tte_per_row,
                "slots": list(self.signature_slots),
                "labels": {},
                "place": self.tte_place,
            },
            "doc_control": {
                "title": self.doc_title or "FORMULIR",
                "doc_code": self.doc_code,
                "revision": "1",
                "pages": "1 dari 1",
            },
        }

    @property
    def builtin_sha256(self) -> str:
        """Sidik jari isi template bawaan."""
        return hashlib.sha256(self.html_template.encode("utf-8")).hexdigest()


# ------------------------------------------------------------------ pembantu


def _field_rows(pairs: list[tuple[str, str]]) -> str:
    """Baris isian formulir: label di kiri, titik dua, lalu nilai.

    Label memakai kolom sel yang lebarnya tetap sehingga titik dua semua
    berdiri sejajar, seperti formulir resmi laboratorium. Sel dibungkus
    paragraf tanpa jarak supaya baris isian rapat, bukan berjeda lebar.
    """
    return "".join(
        "<tr>"
        f'<td width="32%"><p style="margin:0">{label}</p></td>'
        f'<td><p style="margin:0">: {value}</p></td>'
        "</tr>"
        for label, value in pairs
    )


def _section_row(title: str) -> str:
    """Baris judul kelompok isian (mis. "Pengguna Internal")."""
    return (
        '<tr><td colspan="2">'
        f'<p style="margin:8pt 0 2pt 0"><strong><em>{title}</em></strong></p>'
        "</td></tr>"
    )


def _signature_block(slots: tuple[str, ...]) -> str:
    """Blok tanda tangan: satu token per slot tanda tangan.

    Isi slot diganti server saat surat terbit: label, tempat dan tanggal,
    jabatan, QR Code, nama, dan NIP. Tata letaknya memakai CSS grid atau
    flexbox sesuai ``template_mappings["tte"]`` sehingga tiap jenis surat
    bisa memakai tata letak berbeda.
    """
    if not slots:
        return ""
    tokens = "".join(tte_slot_token(slot) for slot in slots)
    return f'<div class="tte-region" data-layout="auto">{tokens}</div>'


def _heading(title: str) -> str:
    return f'<h2 style="text-align:center">{title}</h2>'


def _numbering() -> str:
    return '<p class="letter-no">No. {{ letter_no or "-" }}</p>'


def _closing() -> str:
    return (
        "<p>Demikian surat ini dibuat agar dapat dipergunakan sebagaimana "
        "mestinya.</p>"
    )


def _letter(
    *,
    heading: str,
    sections: list[tuple[str, list[tuple[str, str]]]],
    closing: str,
    slots: tuple[str, ...],
) -> str:
    """Susun isi surat: judul, isian, dan blok tanda tangan.

    All isian diletakkan dalam satu tabel agar titik dua pada setiap
    baris berdiri sejajar, meskipun baris isiannya berbeda kelompok.
    Kelompok isian tanpa judul dipakai untuk bagian yang tidak memakai
    subjudul, seperti daftar kegiatan pada formulir resmi.

    Template ini memakai penanda bagian: kop surat dan blok kendali
    dokumen dikunci server (diisi dari pengaturan), sedangkan isi, blok
    tanda tangan, dan footer bebas disunting admin.
    """
    body = _heading(heading) + _numbering()
    rows = ""
    for title, pairs in sections:
        if title:
            rows += _section_row(title)
        rows += _field_rows(pairs)
    body += (
        '<table class="field" width="100%" cellspacing="0" cellpadding="0">'
        f"{rows}</table>"
    )
    body += closing
    parts = TemplateParts(body=body, tte=_signature_block(slots))
    return assemble_template(parts)


#: Nilai contoh untuk pratinjau template HTML di panel editor.
#:
#: Admin biasanya ingin melihat tata letak template yang terisi, bukan
#: dokumen kosong. Isi di sini hanya dipakai untuk pratinjau — surat yang
#: benar-benar terbit tetap memakai data pemohon.
HTML_PREVIEW_SAMPLE_DATA: dict[str, str] = {
    "issued_date": "20 Desember 2026",
    "doc_code": "F-05/LAB/FST",
    "title": "Judul Kegiatan Praktikum",
    "ticket_code": "REQ-2026-000",
    "applicant_name": "Ahmad Fauzi Ramadhan",
    "applicant_id": "2081101410007",
    "applicant_org": "Teknik Elektro - FST",
    "applicant_email": "ahmad.fauzi@uinsa.ac.id",
    "applicant_phone": "081234567890",
    "verifier_name": "Dr. Budi Santoso, M.T.",
    "room_name": "Lab. Elektronika Mikroskop",
    "course": "Elektronika Analog",
    "class_name": "B",
    "scheduled_date": "12 Januari 2027",
    "scheduled_time": "08.00 - 16.00",
    "items_summary": "Mikroskop elektron 1 unit, kamera CCD 1 unit",
    "return_date": "19 Januari 2027",
    "members": "Ahmad Fauzi Ramadhan, Siti Aminah",
    "statement": "Seluruh kewajiban terkait penggunaan laboratorium telah dipenuhi.",
    "pembimbing_name": "Dr. Budi Santoso, M.T.",
    "pembimbing_identifier": "NIP. 198001122005011001",
    "kalab_name": "Yuanita Rachmawati, M.Sc.",
    "kalab_identifier": "NIP. 198808192019032009",
    "dekan_name": "Prof. Dr. H. Abdul Mujib, M.Ag.",
    "dekan_identifier": "NIP. 196805121994031001",
    "laboran_name": "Siti Aminah, S.Pd.",
    "laboran_identifier": "NIP. 199003122015032001",
    "aslab_name": "Rizky Pratama, S.T.",
    "aslab_identifier": "NIP. 199508182020011001",
}


# ------------------------------------------------------------- katalog surat


SERVICE_LETTER_SPECS: tuple[ServiceLetterSpec, ...] = (
    ServiceLetterSpec(
        code="SURAT_PRAKTIKUM_FST",
        name="Surat Izin Praktikum (Siap Pakai)",
        category="praktikum",
        service_code="P",
        signature_slots=("pembimbing", "kalab"),
        form_schema={
            "type": "object",
            "required": ["applicant_name", "course"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Mahasiswa"},
                "applicant_id": {"type": "string", "title": "NIM"},
                "applicant_org": {"type": "string", "title": "Program Studi"},
                "course": {"type": "string", "title": "Mata Kuliah"},
                "class_name": {"type": "string", "title": "Kelas"},
                "laboratory": {"type": "string", "title": "Laboratorium"},
                "room_name": {"type": "string", "title": "Ruang Laboratorium"},
                "asprak_names": {"type": "string", "title": "Asisten Praktikum"},
                "scheduled_date": {"type": "string", "title": "Tanggal Praktikum"},
                "scheduled_time": {"type": "string", "title": "Jam Praktikum"},
            },
        },
        doc_title="PRAKTIKUM LABORATORIUM",
        html_template=_letter(
            heading="SURAT IZIN PRAKTIKUM",
            sections=[
                (
                    "",
                    [
                        ("Judul Kegiatan", "{{ title or '-' }}"),
                        ("Mata Kuliah", "{{ course or '-' }}"),
                        ("Kelas", "{{ class_name or '-' }}"),
                        ("Laboratorium", "{{ laboratory or '-' }}"),
                        ("Ruang Laboratorium", "{{ room_name or '-' }}"),
                        ("Asisten Praktikum", "{{ asprak_names or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Internal",
                    [
                        ("Nama Mahasiswa", "{{ applicant_name or '-' }}"),
                        ("NIM / NID", "{{ applicant_id or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                        ("Dosen Pembimbing", "{{ verifier_name or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Eksternal",
                    [
                        ("Nama", "{{ applicant_name or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                        ("Institusi", "{{ applicant_org or '-' }}"),
                    ],
                ),
                (
                    "",
                    [
                        ("Tanggal Praktikum", "{{ scheduled_date or '-' }}"),
                        ("Jam", "{{ scheduled_time or '-' }}"),
                        ("Alat dan Bahan", "{{ items_summary or '-' }}"),
                    ],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, pemohon mendapat izin melaksanakan "
                "kegiatan praktikum di laboratorium. Peserta wajib mengikuti "
                "ketentuan kegiatan laboratorium, menjaga kebersihan ruang, dan "
                "mengembalikan alat dalam keadaan baik.</p>" + _closing()
            ),
            slots=("pembimbing", "kalab"),
        ),
    ),
    ServiceLetterSpec(
        code="SURAT_PENELITIAN_MAHASISWA_FST",
        name="Surat Izin Penelitian Mahasiswa (Siap Pakai)",
        category="penelitian",
        service_code="PM",
        signature_slots=("pembimbing", "kalab"),
        form_schema={
            "type": "object",
            "required": ["applicant_name", "research_title"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Mahasiswa"},
                "applicant_id": {"type": "string", "title": "NIM"},
                "applicant_org": {"type": "string", "title": "Program Studi"},
                "research_title": {"type": "string", "title": "Judul Penelitian"},
                "laboratory": {"type": "string", "title": "Laboratorium"},
                "start_date": {"type": "string", "title": "Mulai Penelitian"},
                "end_date": {"type": "string", "title": "Selesai Penelitian"},
            },
        },
        doc_title="PENELITIAN MAHASISWA",
        html_template=_letter(
            heading="SURAT IZIN PENELITIAN MAHASISWA",
            sections=[
                (
                    "",
                    [
                        ("Judul Penelitian", "{{ title or '-' }}"),
                        ("Laboratorium", "{{ room_name or '-' }}"),
                        ("Tanggal", "{{ scheduled_date or '-' }}"),
                        ("Jam", "{{ scheduled_time or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Internal",
                    [
                        ("Nama Mahasiswa", "{{ applicant_name or '-' }}"),
                        ("NIM / NID", "{{ applicant_id or '-' }}"),
                        ("Program Studi / Unit", "{{ applicant_org or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                        ("Dosen Pembimbing", "{{ verifier_name or '-' }}"),
                    ],
                ),
                (
                    "",
                    [("Alat dan Bahan", "{{ items_summary or '-' }}")],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, pemohon mendapat izin melakukan "
                "kegiatan penelitian di laboratorium. Pemohon wajib menjaga "
                "keutuhan alat dan bahan serta menyerahkan kembali seluruh sarana "
                "yang dipinjam dalam keadaan baik.</p>" + _closing()
            ),
            slots=("pembimbing", "kalab"),
        ),
    ),
    ServiceLetterSpec(
        code="SURAT_PENELITIAN_MAHASISWA_KOLEKTIF_FST",
        name="Surat Izin Penelitian Mahasiswa Kolektif (Siap Pakai)",
        category="penelitian",
        service_code="PMK",
        signature_slots=("pembimbing", "kalab"),
        form_schema={
            "type": "object",
            "required": ["applicant_name", "research_title"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Ketua / PJ Kelompok"},
                "applicant_id": {"type": "string", "title": "NIM"},
                "applicant_org": {"type": "string", "title": "Program Studi"},
                "research_title": {"type": "string", "title": "Judul Penelitian"},
                "laboratory": {"type": "string", "title": "Laboratorium"},
                "start_date": {"type": "string", "title": "Mulai Penelitian"},
                "end_date": {"type": "string", "title": "Selesai Penelitian"},
                "members": {"type": "string", "title": "Daftar Anggota Kelompok"},
            },
        },
        doc_title="PENELITIAN MAHASISWA KOLEKTIF",
        html_template=_letter(
            heading="SURAT IZIN PENELITIAN MAHASISWA KOLEKTIF",
            sections=[
                (
                    "",
                    [
                        ("Judul Penelitian", "{{ title or '-' }}"),
                        ("Laboratorium", "{{ room_name or '-' }}"),
                        ("Tanggal", "{{ scheduled_date or '-' }}"),
                        ("Jam", "{{ scheduled_time or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Internal",
                    [
                        ("Ketua / PJ Kelompok", "{{ applicant_name or '-' }}"),
                        ("NIM / NID", "{{ applicant_id or '-' }}"),
                        ("Program Studi / Unit", "{{ applicant_org or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                        ("Dosen Pembimbing", "{{ verifier_name or '-' }}"),
                    ],
                ),
                (
                    "",
                    [
                        ("Anggota Kelompok", "{{ members or '-' }}"),
                        ("Alat dan Bahan", "{{ items_summary or '-' }}"),
                    ],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, ketua kelompok mendapat izin melakukan "
                "kegiatan penelitian di laboratorium beserta anggota "
                "kelompoknya. Semua anggota bertanggung jawab atas penggunaan "
                "alat dan bahan serta wajib mengembalikan seluruh sarana yang "
                "dipinjam dalam keadaan baik.</p>" + _closing()
            ),
            slots=("pembimbing", "kalab"),
        ),
    ),
    ServiceLetterSpec(
        code="SURAT_PENELITIAN_DOSEN_FST",
        name="Surat Izin Penelitian Dosen (Siap Pakai)",
        category="penelitian",
        service_code="PD",
        signature_slots=("kalab",),
        form_schema={
            "type": "object",
            "required": ["applicant_name", "research_title"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Dosen"},
                "applicant_id": {"type": "string", "title": "NID"},
                "applicant_org": {"type": "string", "title": "Program Studi / Unit"},
                "research_title": {"type": "string", "title": "Judul Penelitian"},
                "laboratory": {"type": "string", "title": "Laboratorium"},
                "start_date": {"type": "string", "title": "Mulai Penelitian"},
                "end_date": {"type": "string", "title": "Selesai Penelitian"},
            },
        },
        doc_title="PENELITIAN DOSEN",
        html_template=_letter(
            heading="SURAT IZIN PENELITIAN DOSEN",
            sections=[
                (
                    "",
                    [
                        ("Judul Penelitian", "{{ title or '-' }}"),
                        ("Laboratorium", "{{ room_name or '-' }}"),
                        ("Tanggal", "{{ scheduled_date or '-' }}"),
                        ("Jam", "{{ scheduled_time or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Internal",
                    [
                        ("Nama Dosen", "{{ applicant_name or '-' }}"),
                        ("NID", "{{ applicant_id or '-' }}"),
                        ("Program Studi / Unit", "{{ applicant_org or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                    ],
                ),
                (
                    "",
                    [("Alat dan Bahan", "{{ items_summary or '-' }}")],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, pemohon mendapat izin melakukan "
                "kegiatan penelitian di laboratorium. Selama penelitian "
                "berlangsung, pemohon bertanggung jawab atas kondisi alat dan "
                "bahan yang digunakan serta menjaga kebersihan laboratorium."
                "</p>" + _closing()
            ),
            slots=("kalab",),
        ),
    ),
    ServiceLetterSpec(
        code="SURAT_PEMINJAMAN_RUANG_FST",
        name="Surat Peminjaman Ruang Laboratorium (Siap Pakai)",
        category="peminjaman",
        service_code="K",
        signature_slots=("pembimbing", "kalab"),
        form_schema={
            "type": "object",
            "required": ["applicant_name"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Pemohon"},
                "applicant_id": {"type": "string", "title": "NIM / NID"},
                "applicant_org": {"type": "string", "title": "Unit Pengaju"},
                "room_name": {"type": "string", "title": "Ruang Dipinjam"},
                "scheduled_date": {"type": "string", "title": "Tanggal Peminjaman"},
                "scheduled_time": {"type": "string", "title": "Jam Peminjaman"},
            },
        },
        doc_title="PEMINJAMAN RUANG LABORATORIUM",
        html_template=_letter(
            heading="SURAT PEMINJAMAN RUANG LABORATORIUM",
            sections=[
                (
                    "",
                    [
                        ("Ruang", "{{ room_name or '-' }}"),
                        ("Kegiatan", "{{ title or '-' }}"),
                        ("Tanggal", "{{ scheduled_date or '-' }}"),
                        ("Jam", "{{ scheduled_time or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Internal",
                    [
                        ("Nama", "{{ applicant_name or '-' }}"),
                        ("NIM / NID", "{{ applicant_id or '-' }}"),
                        ("Unit Pengaju", "{{ applicant_org or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                    ],
                ),
                (
                    "",
                    [("Sarana yang Dipinjam", "{{ items_summary or '-' }}")],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, pemohon mendapat izin memakai ruang "
                "laboratorium tersebut untuk kegiatan yang disebutkan. Pemohon "
                "bertanggung jawab menjaga kebersihan ruang dan mengembalikan "
                "ruangan dalam keadaan semula.</p>" + _closing()
            ),
            slots=("pembimbing", "kalab"),
        ),
    ),
    ServiceLetterSpec(
        code="SURAT_PEMINJAMAN_ALAT_FST",
        name="Surat Peminjaman Alat ke Lapangan (Siap Pakai)",
        category="peminjaman",
        service_code="PAL",
        signature_slots=("pembimbing", "laboran", "kalab"),
        form_schema={
            "type": "object",
            "required": ["applicant_name"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Pemohon"},
                "applicant_id": {"type": "string", "title": "NIM / NID"},
                "applicant_org": {"type": "string", "title": "Instansi / Unit"},
                "activity": {"type": "string", "title": "Jenis Kegiatan"},
                "tools": {"type": "string", "title": "Alat yang Dipinjam"},
                "return_date": {"type": "string", "title": "Rencana Pengembalian"},
            },
        },
        doc_title="PEMINJAMAN ALAT LABORATORIUM KE LAPANGAN",
        html_template=_letter(
            heading="SURAT PEMINJAMAN ALAT LABORATORIUM KE LAPANGAN",
            sections=[
                (
                    "",
                    [
                        ("Judul Kegiatan", "{{ title or '-' }}"),
                        ("Jenis Kegiatan", "{{ title or '-' }}"),
                        ("Tempat Kegiatan", "{{ room_name or '-' }}"),
                        ("Tanggal Pengambilan", "{{ scheduled_date or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Internal",
                    [
                        ("Nama Mahasiswa", "{{ applicant_name or '-' }}"),
                        ("NIM / NID", "{{ applicant_id or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                        ("Dosen Pembimbing / pembina", "{{ verifier_name or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Eksternal",
                    [
                        ("Nama", "{{ applicant_name or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                        ("Institusi", "{{ applicant_org or '-' }}"),
                    ],
                ),
                (
                    "",
                    [
                        ("Daftar Alat yang Dipinjam", "{{ items_summary or '-' }}"),
                        ("Tanggal Pengembalian", "{{ scheduled_date or '-' }}"),
                        ("Rencana Pengembalian", "{{ return_date or '-' }}"),
                        ("Realisasi Pengembalian", "{{ return_date or '-' }}"),
                    ],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, pemohon mendapat izin membawa dan "
                "menggunakan alat laboratorium di luar kampus untuk kegiatan "
                "tersebut. Alat yang dipinjam wajib dikembalikan paling lambat "
                "pada tanggal yang disepakati dalam keadaan semula.</p>"
                + _closing()
            ),
            slots=("pembimbing", "laboran", "kalab"),
        ),
    ),
    ServiceLetterSpec(
        code="SURAT_IZIN_LEMBUR_FST",
        name="Surat Izin Lembur Laboratory (Siap Pakai)",
        category="lembur",
        service_code="L",
        signature_slots=("pembimbing", "kalab", "dekan"),
        form_schema={
            "type": "object",
            "required": ["applicant_name", "purpose"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Pemohon"},
                "applicant_id": {"type": "string", "title": "NIM / NID"},
                "applicant_org": {"type": "string", "title": "Unit Pengaju"},
                "purpose": {"type": "string", "title": "Keperluan Lembur"},
                "scheduled_date": {"type": "string", "title": "Tanggal Lembur"},
                "scheduled_time": {"type": "string", "title": "Jam Lembur"},
                "members": {"type": "string", "title": "Anggota Tim"},
            },
        },
        doc_title="IZIN LEMBUR LABORATORIUM",
        html_template=_letter(
            heading="SURAT IZIN LEMBUR LABORATORIUM",
            sections=[
                (
                    "",
                    [
                        ("Jenis Kegiatan", "{{ title or '-' }}"),
                        ("Tempat Kegiatan", "{{ room_name or '-' }}"),
                        ("Tanggal", "{{ scheduled_date or '-' }}"),
                        ("Jam", "{{ scheduled_time or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Internal",
                    [
                        ("Nama", "{{ applicant_name or '-' }}"),
                        ("NIM / NID", "{{ applicant_id or '-' }}"),
                        ("Unit Pengaju", "{{ applicant_org or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                        ("Dosen Pembimbing", "{{ verifier_name or '-' }}"),
                    ],
                ),
                (
                    "",
                    [
                        ("Alat yang Digunakan", "{{ items_summary or '-' }}"),
                        ("Anggota Tim", "{{ members or '-' }}"),
                    ],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, pemohon mendapat izin untuk bekerja "
                "lembur di laboratorium pada tanggal dan jam tersebut. Selama "
                "kegiatan berlangsung, ketentuan keselamatan kerja dan penggunaan "
                "ruang laboratorium tetap berlaku.</p>" + _closing()
            ),
            slots=("pembimbing", "kalab", "dekan"),
        ),
    ),
    ServiceLetterSpec(
        code="SURAT_IZIN_LEMBUR_KOLEKTIF_FST",
        name="Surat Izin Lembur Laboratory Kolektif (Siap Pakai)",
        category="lembur",
        service_code="LK",
        signature_slots=("kalab", "dekan"),
        form_schema={
            "type": "object",
            "required": ["applicant_name", "purpose"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Dosen Penanggung Jawab"},
                "applicant_id": {"type": "string", "title": "NIP"},
                "applicant_org": {"type": "string", "title": "Unit Pengaju"},
                "purpose": {"type": "string", "title": "Keperluan Lembur"},
                "scheduled_date": {"type": "string", "title": "Tanggal Lembur"},
                "scheduled_time": {"type": "string", "title": "Jam Lembur"},
                "members": {"type": "string", "title": "Nama & NIM Mahasiswa"},
            },
        },
        doc_title="IZIN LEMBUR LABORATORIUM KOLEKTIF",
        html_template=_letter(
            heading="SURAT IZIN LEMBUR LABORATORIUM KOLEKTIF",
            sections=[
                (
                    "",
                    [
                        ("Jenis Kegiatan", "{{ title or '-' }}"),
                        ("Tempat Kegiatan", "{{ room_name or '-' }}"),
                        ("Tanggal", "{{ scheduled_date or '-' }}"),
                        ("Jam", "{{ scheduled_time or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Internal",
                    [
                        ("Dosen Penanggung Jawab", "{{ applicant_name or '-' }}"),
                        ("NIP", "{{ applicant_id or '-' }}"),
                        ("Unit Pengaju", "{{ applicant_org or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                    ],
                ),
                (
                    "",
                    [
                        ("Anggota Tim", "{{ members or '-' }}"),
                        ("Alat yang Digunakan", "{{ items_summary or '-' }}"),
                    ],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, penanggung jawab tim mendapat izin "
                "untuk bekerja lembur di laboratorium pada tanggal dan jam "
                "tersebut. Selama kegiatan berlangsung, ketentuan keselamatan "
                "kerja dan penggunaan ruang laboratorium tetap berlaku.</p>"
                + _closing()
            ),
            slots=("kalab", "dekan"),
        ),
    ),
    ServiceLetterSpec(
        code="SURAT_BEBAS_TANGGUNGAN_FST",
        name="Surat Keterangan Bebas Tanggungan Lab (Siap Pakai)",
        category="ketanggungjawaban",
        service_code="BL",
        signature_slots=("aslab", "laboran", "kalab"),
        form_schema={
            "type": "object",
            "required": ["applicant_name"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Pemohon"},
                "applicant_id": {"type": "string", "title": "NIM / NID"},
                "applicant_org": {"type": "string", "title": "Program Studi / Unit"},
                "statement": {"type": "string", "title": "Pernyataan"},
            },
        },
        doc_title="SURAT KETERANGAN BEBAS TANGGUNGAN",
        html_template=_letter(
            heading="SURAT KETERANGAN BEBAS TANGGUNGAN LABORATORIUM",
            sections=[
                (
                    "Pengguna Internal",
                    [
                        ("Nama", "{{ applicant_name or '-' }}"),
                        ("NIM / NID", "{{ applicant_id or '-' }}"),
                        ("Program Studi / Unit", "{{ applicant_org or '-' }}"),
                        ("Nomor Tiket", "{{ ticket_code or '-' }}"),
                    ],
                ),
                (
                    "",
                    [("Pernyataan", "{{ statement or '-' }}")],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, pemohon menyatakan dengan ini bahwa "
                "seluruh kewajiban terkait penggunaan laboratorium telah "
                "dipenuhi dan tidak ada tanggunggan yang tersisa, baik berupa "
                "kerusakan alat, keterlambatan pengembalian, maupun "
                "administrasi.</p>" + _closing()
            ),
            slots=("aslab", "laboran", "kalab"),
        ),
    ),
    ServiceLetterSpec(
        code="SURAT_PRAKTIKUM_EKSTERNAL_FST",
        name="Surat Izin Praktikum Eksternal (Siap Pakai)",
        category="praktikum",
        service_code="Z-P-EKS",
        signature_slots=("kalab", "dekan"),
        form_schema={
            "type": "object",
            "required": ["applicant_name", "activity"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Penanggung Jawab"},
                "applicant_id": {"type": "string", "title": "NIP / NIM"},
                "applicant_org": {"type": "string", "title": "Instansi Asal"},
                "activity": {"type": "string", "title": "Nama Kegiatan"},
                "room_name": {"type": "string", "title": "Ruang Laboratorium"},
                "scheduled_date": {"type": "string", "title": "Tanggal"},
            },
        },
        doc_title="PRAKTIKUM LABORATORIUM",
        html_template=_letter(
            heading="SURAT IZIN PRAKTIKUM EKSTERNAL",
            sections=[
                (
                    "",
                    [
                        ("Judul Kegiatan", "{{ title or '-' }}"),
                        ("Ruang Laboratorium", "{{ room_name or '-' }}"),
                        ("Tanggal", "{{ scheduled_date or '-' }}"),
                        ("Jam", "{{ scheduled_time or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Eksternal",
                    [
                        ("Nama", "{{ applicant_name or '-' }}"),
                        ("NIP / NIM", "{{ applicant_id or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                        ("Institusi", "{{ applicant_org or '-' }}"),
                    ],
                ),
                (
                    "",
                    [("Alat dan Bahan", "{{ items_summary or '-' }}")],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, pemohon mendapat izin melaksanakan "
                "kegiatan praktikum di laboratorium. Pemohon bertanggung jawab atas "
                "keselamatan peserta, kebersihan ruang, serta pengembalian seluruh "
                "sarana yang dipinjam dalam keadaan baik.</p>" + _closing()
            ),
            slots=("kalab", "dekan"),
        ),
    ),
    ServiceLetterSpec(
        code="SURAT_PENELITIAN_EKSTERNAL_FST",
        name="Surat Izin Penelitian Eksternal (Siap Pakai)",
        category="penelitian",
        service_code="Z-L-EKS",
        signature_slots=("kalab", "dekan"),
        form_schema={
            "type": "object",
            "required": ["applicant_name", "research_title"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Penanggung Jawab"},
                "applicant_id": {"type": "string", "title": "NIP"},
                "applicant_org": {"type": "string", "title": "Instansi Asal"},
                "research_title": {"type": "string", "title": "Judul Penelitian"},
                "laboratory": {"type": "string", "title": "Laboratorium"},
                "start_date": {"type": "string", "title": "Mulai Penelitian"},
            },
        },
        doc_title="PENELITIAN EKSTERNAL",
        html_template=_letter(
            heading="SURAT IZIN PENELITIAN EKSTERNAL",
            sections=[
                (
                    "",
                    [
                        ("Judul Penelitian", "{{ title or '-' }}"),
                        ("Laboratorium", "{{ room_name or '-' }}"),
                        ("Tanggal", "{{ scheduled_date or '-' }}"),
                        ("Jam", "{{ scheduled_time or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Eksternal",
                    [
                        ("Nama", "{{ applicant_name or '-' }}"),
                        ("NIP", "{{ applicant_id or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                        ("Institusi", "{{ applicant_org or '-' }}"),
                    ],
                ),
                (
                    "",
                    [("Alat dan Bahan", "{{ items_summary or '-' }}")],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, pemohon mendapat izin melakukan "
                "kegiatan penelitian di laboratorium. Pemohon menyatakan kesediaan "
                "mengikuti ketentuan penelitian, menjaga keutuhan alat dan bahan, "
                "serta menyerahkan kembali seluruh sarana yang dipinjam dalam "
                "keadaan baik.</p>" + _closing()
            ),
            slots=("kalab", "dekan"),
        ),
    ),
    ServiceLetterSpec(
        code="SURAT_PENGUJIAN_FST",
        name="Surat Izin Pengujian Laboratorium (Siap Pakai)",
        category="pengujian",
        service_code="Z-UJI",
        signature_slots=("kalab", "dekan"),
        form_schema={
            "type": "object",
            "required": ["applicant_name", "activity"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Pemohon"},
                "applicant_id": {"type": "string", "title": "NIP / NIM"},
                "applicant_org": {"type": "string", "title": "Instansi Asal"},
                "activity": {"type": "string", "title": "Jenis Pengujian"},
                "sample": {"type": "string", "title": "Sampel"},
                "scheduled_date": {"type": "string", "title": "Tanggal Pengujian"},
            },
        },
        doc_title="PENGUJIAN LABORATORIUM",
        html_template=_letter(
            heading="SURAT IZIN PENGUJIAN LABORATORIUM",
            sections=[
                (
                    "",
                    [
                        ("Jenis Pengujian", "{{ title or '-' }}"),
                        ("Tempat Kegiatan", "{{ room_name or '-' }}"),
                        ("Tanggal", "{{ scheduled_date or '-' }}"),
                        ("Jam", "{{ scheduled_time or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Eksternal",
                    [
                        ("Nama", "{{ applicant_name or '-' }}"),
                        ("NIP / NIM", "{{ applicant_id or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                        ("Institusi", "{{ applicant_org or '-' }}"),
                    ],
                ),
                (
                    "",
                    [("Sampel yang Diuji", "{{ items_summary or '-' }}")],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, pemohon mendapat izin melakukan "
                "kegiatan pengujian di laboratorium. Pemohon bertanggung jawab atas "
                "kelengkapan sampel, keselamatan selama pengujian, serta "
                "kebersihan ruang laboratorium setelah kegiatan selesai.</p>"
                + _closing()
            ),
            slots=("kalab", "dekan"),
        ),
    ),
    ServiceLetterSpec(
        code="SURAT_PEMINJAMAN_ALAT_EKSTERNAL_FST",
        name="Surat Peminjaman Alat Eksternal (Siap Pakai)",
        category="peminjaman",
        service_code="Z-PAL-EKS",
        signature_slots=("kalab", "dekan"),
        form_schema={
            "type": "object",
            "required": ["applicant_name"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Pemohon"},
                "applicant_id": {"type": "string", "title": "NIP / NIM"},
                "applicant_org": {"type": "string", "title": "Instansi Asal"},
                "activity": {"type": "string", "title": "Jenis Kegiatan"},
                "tools": {"type": "string", "title": "Alat yang Dipinjam"},
                "return_date": {"type": "string", "title": "Rencana Pengembalian"},
            },
        },
        doc_title="PEMINJAMAN ALAT LABORATORIUM KE LAPANGAN",
        html_template=_letter(
            heading="SURAT PEMINJAMAN ALAT LABORATORIUM KE LAPANGAN",
            sections=[
                (
                    "",
                    [
                        ("Judul Kegiatan", "{{ title or '-' }}"),
                        ("Jenis Kegiatan", "{{ title or '-' }}"),
                        ("Tempat Kegiatan", "{{ room_name or '-' }}"),
                        ("Tanggal Pengambilan", "{{ scheduled_date or '-' }}"),
                    ],
                ),
                (
                    "Pengguna Eksternal",
                    [
                        ("Nama", "{{ applicant_name or '-' }}"),
                        ("NIP / NIM", "{{ applicant_id or '-' }}"),
                        ("Kontak", "{{ applicant_phone or '-' }}"),
                        ("Institusi", "{{ applicant_org or '-' }}"),
                    ],
                ),
                (
                    "",
                    [
                        ("Daftar Alat yang Dipinjam", "{{ items_summary or '-' }}"),
                        ("Tanggal Pengembalian", "{{ scheduled_date or '-' }}"),
                        ("Rencana Pengembalian", "{{ return_date or '-' }}"),
                    ],
                ),
            ],
            closing=(
                "<p>Berdasarkan isian di atas, pemohon mendapat izin membawa dan "
                "menggunakan alat laboratorium di luar kampus untuk kegiatan "
                "tersebut. Alat yang dipinjam wajib dikembalikan paling lambat "
                "pada tanggal yang disepakati dalam keadaan semula.</p>"
                + _closing()
            ),
            slots=("kalab", "dekan"),
        ),
    ),
)
