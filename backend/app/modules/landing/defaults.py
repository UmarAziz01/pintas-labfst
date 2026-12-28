"""Nilai bawaan konten halaman landing.

Konten ini Resident di backend: admin bisa menyuntingnya lewat menu
Pengaturan → "Konten Halaman Landing", dan halaman publik membacanya dari
database sehingga tidak lagi hardcoded di frontend.

Gambar (foto kalab, logo mitra, dsb.) tetap berasal dari folder "Aset Web"
di object storage; nilai di bawah hanya nyantumi URL publik bila admin sudah
memilih aset melalui pemilih aset.
"""

from typing import Any

#: Teks sapaan kepala laboratorium.
DEFAULT_KALAB_GREETING: list[str] = [
    "Kami berkomitmen untuk menghadirkan layanan laboratorium yang profesional, berkualitas, "
    "dan mudah diakses guna mendukung kegiatan pendidikan, penelitian, serta pengabdian "
    "kepada masyarakat.",
    "Melalui website ini, kami menyediakan berbagai informasi dan layanan, mulai dari "
    "perizinan, peminjaman fasilitas dan peralatan, pengujian dan analisis sampel, hingga "
    "administrasi laboratorium.",
    "Kami berharap kehadiran website ini dapat meningkatkan efektivitas pelayanan serta "
    "memperluas kolaborasi dengan berbagai pihak dalam mendukung pengembangan ilmu "
    "pengetahuan dan teknologi.",
]

#: Misi laboratorium.
DEFAULT_MISSION: list[str] = [
    "Mendukung penyelenggaraan dan pengelolaan laboratorium pendidikan di bidang sains dan "
    "teknologi yang unggu dan kompetitif, serta terintegrasi dengan ilmu-ilmu keislaman.",
    "Mendukung penelitian berbasis laboratorium di bidang sains dan teknologi yang relevan "
    "dengan kebutuhan masyarakat.",
    "Mendukung pelaksanaan pemberdayaan masyarakat berbasis penelitian laboratorium di "
    "bidang sains dan teknologi.",
]

#: Mitra kerja sama (logo diambil dari Aset Web bila tersedia).
DEFAULT_PARTNERS: list[dict[str, str]] = [
    {"name": "Mitra Kerja Sama 1", "logo": ""},
    {"name": "Mitra Kerja Sama 2", "logo": ""},
    {"name": "Mitra Kerja Sama 3", "logo": ""},
    {"name": "AKFAR", "logo": ""},
]

#: Statistik ringkas pada hero.
DEFAULT_STATS: list[dict[str, Any]] = [
    {"label": "Unit Laboratorium", "value": "0"},
    {"label": "Sub-Laboratorium", "value": "0"},
    {"label": "Tenaga Laboratorium", "value": "0"},
    {"label": "Jenis Layanan", "value": "0"},
]

#: Tautan sosial yang tampil di section kontak.
DEFAULT_SOCIAL_LINKS: list[dict[str, str]] = [
    {
        "key": "whatsapp",
        "label": "WhatsApp",
        "href": "https://wa.me/+6282140762545",
        "handle": "+62 821-4076-2545",
    },
    {
        "key": "instagram",
        "label": "Instagram",
        "href": "https://www.instagram.com/labfst.uinsa",
        "handle": "@labfst.uinsa",
    },
    {
        "key": "youtube",
        "label": "YouTube",
        "href": "https://www.youtube.com/@LabFSTUINSunanAmpelSurabaya",
        "handle": "Lab FST UINSA",
    },
]

#: Peta key -> nilai bawaan untuk konten landing.
DEFAULT_LANDING: dict[str, Any] = {
    # identitas brand di header
    "landing.brand.name": "Pintas Lab FST",
    "landing.brand.subtitle": "Portal Perizinan dan Administrasi",
    "landing.brand.logo": "",
    # hero
    "landing.hero.eyebrow": (
        "Laboratorium Fakultas Sains dan Teknologi — UIN Sunan Ampel Surabaya"
    ),
    "landing.hero.title": (
        "Layanan Laboratorium Terpadu untuk Pendidikan, Penelitian, dan Pengabdian"
    ),
    "landing.hero.highlight": "Terpadu",
    "landing.hero.subtitle": (
        "Satu portal untuk pengajuan izin, peminjaman ruang dan peralatan, pengujian sampel, "
        "hingga jadwal laboratorium — memberikan layanan yang profesional, berkualitas, dan "
        "mudah diakses."
    ),
    "landing.hero.cta_label": "Ajukan Pengajuan",
    "landing.hero.cta_url": "/forms",
    # visi & misi
    "landing.vision.title": "Visi",
    "landing.vision.text": (
        "Mewujudkan laboratorium yang siap membawa Fakultas Sains dan Teknologi menuju "
        "keunggulan, berdaya saing, dan bertaraf Internasional dengan berlandaskan nilai-nilai "
        "Islam."
    ),
    "landing.mission.title": "Misi",
    "landing.mission.items": DEFAULT_MISSION,
    # kepala laboratorium
    "landing.kalab.name": "Yuanita Rachmawati, M.Sc.",
    "landing.kalab.role": "Kepala Laboratorium",
    "landing.kalab.faculty": "Fakultas Sains dan Teknologi",
    "landing.kalab.photo": "",
    "landing.kalab.greeting": DEFAULT_KALAB_GREETING,
    # statistik & mitra
    "landing.stats.items": DEFAULT_STATS,
    "landing.partners.title": "Mitra Kerja Sama",
    "landing.partners.items": DEFAULT_PARTNERS,
    # struktur laboratorium
    "landing.facilities.title": "Struktur Laboratorium",
    "landing.facilities.subtitle": (
        "Telusuri unit, sub-laboratorium, dan tenaga laboratory yang tersedia di lingkungan "
        "Fakultas Sains dan Teknologi."
    ),
    # kontak
    "landing.contact.address": (
        "Fakultas Sains dan Teknologi, UIN Sunan Ampel Surabaya, Surabaya, Jawa Timur"
    ),
    "landing.contact.phone": "",
    "landing.contact.email": "",
    "landing.contact.map_embed": (
        "https://www.google.com/maps?q=Gedung+Fakultas+Sains+dan+Teknologi+UIN+Sunan+Ampel+"
        "Surabaya&z=16&output=embed"
    ),
    "landing.contact.map_link": ("https://maps.google.com/?cid=16154635874183861501"),
    "landing.social_links": DEFAULT_SOCIAL_LINKS,
}
