"""Katalog setting aplikasi yang dikelola lewat antarmuka web.

Katalog ini adalah sumber kebenaran untuk apa saja yang boleh diubah admin:

- branding publik (nama, versi, deskripsi, favicon, logo, OG image, warna),
- gambar galeri halaman login & logo marquee,
- konfigurasi SSO, logging, CORS, dan SMTP,
- seluruh env backend (`Settings`) dan env frontend (`VITE_*`).

Precedence nilai effective::

    default (env / konstanta)  <  override platform  <  override tenant

Override tenant hanya berlaku untuk setting bertanda ``tenant_overridable``;
tenant tidak boleh mengubah infrastruktur global seperti database atau JWT.
"""

from __future__ import annotations

import copy
from dataclasses import dataclass
from typing import Any, get_origin

from app.core.config import Settings, settings
from app.modules.landing.defaults import DEFAULT_LANDING

# --------------------------------------------------------------------------
# Tipe field yang dipahami frontend
# --------------------------------------------------------------------------

TYPE_STRING = "string"
TYPE_TEXT = "text"
TYPE_BOOL = "bool"
TYPE_INT = "int"
TYPE_URL = "url"
TYPE_ASSET = "asset"
TYPE_COLOR = "color"
TYPE_PASSWORD = "password"
TYPE_SELECT = "select"
TYPE_LIST = "list"
TYPE_STRING_LIST = "string_list"

# --------------------------------------------------------------------------
# Group
# --------------------------------------------------------------------------

GROUP_APP = "Aplikasi"
GROUP_LANDING = "Halaman Landing"
GROUP_LAB_SERVICES = "Layanan Laboratorium"
GROUP_LOGIN = "Halaman Login"
GROUP_SSO = "Single Sign-On"
GROUP_LOGGING = "Logging"
GROUP_CORS = "CORS"
GROUP_SMTP = "SMTP"
GROUP_FRONTEND_ENV = "Env Frontend"
GROUP_BACKEND_ENV = "Env Backend"

GROUP_ORDER: tuple[str, ...] = (
    GROUP_APP,
    GROUP_LANDING,
    GROUP_LAB_SERVICES,
    GROUP_LOGIN,
    GROUP_SSO,
    GROUP_LOGGING,
    GROUP_CORS,
    GROUP_SMTP,
    GROUP_FRONTEND_ENV,
    GROUP_BACKEND_ENV,
)

GROUP_LABELS: dict[str, str] = {
    GROUP_APP: "Identitas Aplikasi",
    GROUP_LANDING: "Konten Halaman Landing",
    GROUP_LAB_SERVICES: "Layanan Laboratorium",
    GROUP_LOGIN: "Halaman Login",
    GROUP_SSO: "Single Sign-On",
    GROUP_LOGGING: "Logging",
    GROUP_CORS: "CORS",
    GROUP_SMTP: "SMTP",
    GROUP_FRONTEND_ENV: "Env Frontend (VITE_*)",
    GROUP_BACKEND_ENV: "Env Backend",
}


@dataclass(frozen=True)
class ItemField:
    """Satu kolom di dalam item list (mis. `src` untuk sebuah slide galeri)."""

    key: str
    label: str
    type: str = TYPE_STRING
    required: bool = False
    placeholder: str = ""


@dataclass(frozen=True)
class SettingSpec:
    """Definisi satu setting yang dapat dioverride."""

    key: str
    label: str
    group: str
    type: str = TYPE_STRING
    #: True bila tenant boleh mengoverride nilai ini di tenant-nya sendiri.
    tenant_overridable: bool = False
    #: True bila perubahan berlaku tanpa restart backend.
    live: bool = False
    #: True bila nilainya tidak pernah dikirim balik ke klien (write-only).
    secret: bool = False
    description: str = ""
    options: tuple[str, ...] = ()
    item_fields: tuple[ItemField, ...] = ()
    #: Nama variabel env backend yang dioverride (bila ada).
    env: str | None = None
    #: Nilai konstanta default (bila tidak dipetakan ke env backend).
    default: Any = None


# --------------------------------------------------------------------------
# Default bawaan (memirror nilai hardcoded di frontend)
# --------------------------------------------------------------------------

DEFAULT_GALLERY_SLIDES: list[dict[str, Any]] = [
    {"src": "https://azizlab.my.id/public/walpaper/simetris.jpg", "alt": ".", "caption": "."},
    {"src": "https://azizlab.my.id/public/walpaper/simetris.jpg", "alt": ".", "caption": "."},
    {"src": "https://azizlab.my.id/public/walpaper/bunga.jpg", "alt": ".", "caption": "."},
    {"src": "https://azizlab.my.id/public/walpaper/awan.jpg", "alt": ".", "caption": "."},
    {"src": "https://azizlab.my.id/public/walpaper/simetris.jpg", "alt": ".", "caption": "."},
    {"src": "https://azizlab.my.id/public/walpaper/bunga.jpg", "alt": ".", "caption": "."},
    {"src": "https://azizlab.my.id/public/walpaper/awan.jpg", "alt": ".", "caption": "."},
    {"src": "https://azizlab.my.id/public/walpaper/simetris.jpg", "alt": ".", "caption": "."},
    {"src": "https://azizlab.my.id/public/walpaper/bunga.jpg", "alt": ".", "caption": "."},
    {"src": "https://azizlab.my.id/public/walpaper/awan.jpg", "alt": ".", "caption": "."},
]

DEFAULT_LOGO_MARQUEE: list[dict[str, Any]] = [
    {"src": "https://arsippintar.sinflab.my.id/favicon.svg", "alt": ""},
    {
        "src": "https://uinsa.ac.id/wp-content/uploads/2022/01/Universitas-Islam-negeri-UIN-Sunan-Ampel-Logo-4.png",
        "alt": "UIN Sunan Ampel Surabaya",
    },
    {"src": "https://arsippintar.sinflab.my.id/favicon.svg", "alt": ""},
    {
        "src": "https://uinsa.ac.id/wp-content/uploads/2025/11/sinf-high-resolution-logo-color-on-transparent-background.png",
        "alt": "Laboratorium FST UINSA",
    },
    {"src": "https://arsippintar.sinflab.my.id/favicon.svg", "alt": ""},
    {
        "src": "https://uinsa.ac.id/wp-content/uploads/2025/11/sinf-high-resolution-logo-color-on-transparent-background.png",
        "alt": "Sistem Informasi UINSA",
    },
]

DEFAULT_LOGO_MARQUEE_DURATION = 28


# --------------------------------------------------------------------------
# Env frontend (build-time). Nilai ini jadi fallback; branding runtime diambil
# dari endpoint publik `/public/app-config`.
# --------------------------------------------------------------------------

FRONTEND_ENV: tuple[tuple[str, str], ...] = (
    ("VITE_APP_NAME", "Nama Aplikasi (build-time)"),
    ("VITE_APP_DESCRIPTION", "Deskripsi Aplikasi (build-time)"),
    ("VITE_APP_URL", "URL Aplikasi (build-time)"),
    ("VITE_FAVICON_URL", "URL Favicon (build-time)"),
    ("VITE_OG_IMAGE", "URL OG Image (build-time)"),
    ("VITE_API_BASE_URL", "Base URL API"),
    ("VITE_WS_BASE_URL", "Base URL WebSocket"),
    ("VITE_ROOT_DOMAIN", "Domain Root"),
    ("VITE_DEFAULT_TENANT_SLUG", "Slug Tenant Default"),
    ("VITE_DEFAULT_LANGUAGE", "Bahasa Default"),
    ("VITE_DEFAULT_THEME", "Tema Default"),
    ("VITE_DEFAULT_MODE", "Mode Default"),
    ("VITE_ENABLE_PC_CONTROL", "Aktifkan PC Control"),
    ("VITE_ENABLE_PORTAL_LAUNCHER", "Aktifkan Portal Launcher"),
)

#: Env backend yang tidak boleh diubah lewat UI (butuh restart &-touch infra).
LOCKED_BACKEND_ENV: frozenset[str] = frozenset(
    {
        "DATABASE_URL",
        "DATABASE_SYNC_URL",
        "REDIS_URL",
        "HOST",
        "PORT",
        "API_V1_PREFIX",
    }
)

def _is_secret_env(name: str) -> bool:
    upper = name.upper()
    if upper in {"DATABASE_URL", "DATABASE_SYNC_URL", "REDIS_URL"}:
        return True
    if "SECRET" in upper or "PASSWORD" in upper or "API_KEY" in upper:
        return True
    return upper.endswith(("_TOKEN", "_KEY"))


def _env_type(annotation: Any, name: str) -> str:
    if get_origin(annotation) is list:
        return TYPE_STRING_LIST
    if annotation is bool:
        return TYPE_BOOL
    if annotation is int:
        return TYPE_INT
    if name.upper().endswith(("_URL", "_URI")):
        return TYPE_URL
    return TYPE_STRING


def _humanize(name: str) -> str:
    return name.replace("_", " ").title()


def _build_registry() -> dict[str, SettingSpec]:
    registry: dict[str, SettingSpec] = {}

    def add(spec: SettingSpec) -> None:
        registry[spec.key] = spec

    # ---------------------------------------------------------- Aplikasi
    add(
        SettingSpec(
            key="app.name",
            label="Nama Aplikasi",
            group=GROUP_APP,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            env="APP_NAME",
            description="Ditampilkan pada title tab, halaman login, dan metadata API.",
        )
    )
    add(
        SettingSpec(
            key="app.version",
            label="Versi Aplikasi",
            group=GROUP_APP,
            type=TYPE_STRING,
            live=True,
            env="APP_VERSION",
            description="Nomor versi yang ditampilkan pada halaman login.",
        )
    )
    add(
        SettingSpec(
            key="app.description",
            label="Deskripsi Aplikasi",
            group=GROUP_APP,
            type=TYPE_TEXT,
            tenant_overridable=True,
            live=True,
            description="Teks deskripsi untuk meta tag dan halaman login.",
        )
    )
    add(
        SettingSpec(
            key="app.favicon_url",
            label="URL Favicon",
            group=GROUP_APP,
            type=TYPE_URL,
            tenant_overridable=True,
            live=True,
            default="/favicon.svg",
            description="Ikon kecil pada tab browser.",
        )
    )
    add(
        SettingSpec(
            key="app.logo_url",
            label="URL Logo",
            group=GROUP_APP,
            type=TYPE_URL,
            tenant_overridable=True,
            live=True,
            description="Logo utama aplikasi (header halaman login).",
        )
    )
    add(
        SettingSpec(
            key="app.og_image",
            label="URL OG Image",
            group=GROUP_APP,
            type=TYPE_URL,
            tenant_overridable=True,
            live=True,
            description="Gambar preview saat tautan aplikasi dibagikan.",
        )
    )
    add(
        SettingSpec(
            key="app.primary_color",
            label="Warna Utama",
            group=GROUP_APP,
            type=TYPE_COLOR,
            tenant_overridable=True,
            live=True,
            description="Warna brand aplikasi (format hex, mis. #2563EB).",
        )
    )
    add(
        SettingSpec(
            key="app.url",
            label="URL Aplikasi",
            group=GROUP_APP,
            type=TYPE_URL,
            tenant_overridable=True,
            live=True,
            env="FRONTEND_BASE_URL",
            description="URL publik frontend yang dipakai untuk tautan & redirect.",
        )
    )
    add(
        SettingSpec(
            key="app.debug",
            label="Mode Debug",
            group=GROUP_APP,
            type=TYPE_BOOL,
            live=False,
            env="DEBUG",
            description="Mengaktifkan traceback & dokumentasi API. Perubahan butuh restart.",
        )
    )

    # ------------------------------------------------- Halaman Landing
    add(
        SettingSpec(
            key="landing.brand.name",
            label="Brand - Nama",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.brand.name"],
            description="Nama portal yang tampil di header.",
        )
    )
    add(
        SettingSpec(
            key="landing.brand.subtitle",
            label="Brand - Subjudul",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.brand.subtitle"],
            description="Kalimat kecil di bawah nama portal.",
        )
    )
    add(
        SettingSpec(
            key="landing.brand.logo",
            label="Brand - Logo",
            group=GROUP_LANDING,
            type=TYPE_ASSET,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.brand.logo"],
            description="URL logo publik dari folder Aset Web.",
        )
    )
    add(
        SettingSpec(
            key="landing.hero.eyebrow",
            label="Hero - Label",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.hero.eyebrow"],
            description="Label kecil di atas judul hero.",
        )
    )
    add(
        SettingSpec(
            key="landing.hero.title",
            label="Hero - Judul",
            group=GROUP_LANDING,
            type=TYPE_TEXT,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.hero.title"],
            description="Judul besar pada section hero.",
        )
    )
    add(
        SettingSpec(
            key="landing.hero.highlight",
            label="Hero - Kata Disorot",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.hero.highlight"],
            description="Potongan kata pada judul hero yang diberi warna gradien.",
        )
    )
    add(
        SettingSpec(
            key="landing.hero.subtitle",
            label="Hero - Deskripsi",
            group=GROUP_LANDING,
            type=TYPE_TEXT,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.hero.subtitle"],
            description="Paragraf pendukung di bawah judul hero.",
        )
    )
    add(
        SettingSpec(
            key="landing.hero.cta_label",
            label="Hero - Label Tombol",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.hero.cta_label"],
            description="Teks tombol utama pada hero.",
        )
    )
    add(
        SettingSpec(
            key="landing.hero.cta_url",
            label="Hero - Tautan Tombol",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.hero.cta_url"],
            description="Tujuan tombol utama (path internal seperti /forms).",
        )
    )
    add(
        SettingSpec(
            key="landing.vision.title",
            label="Visi - Judul",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.vision.title"],
        )
    )
    add(
        SettingSpec(
            key="landing.vision.text",
            label="Visi - Teks",
            group=GROUP_LANDING,
            type=TYPE_TEXT,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.vision.text"],
        )
    )
    add(
        SettingSpec(
            key="landing.mission.title",
            label="Misi - Judul",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.mission.title"],
        )
    )
    add(
        SettingSpec(
            key="landing.mission.items",
            label="Misi - Butir",
            group=GROUP_LANDING,
            type=TYPE_STRING_LIST,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.mission.items"],
            description="Daftar butir misi laboratorium.",
        )
    )
    add(
        SettingSpec(
            key="landing.kalab.name",
            label="Kalab - Nama",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.kalab.name"],
        )
    )
    add(
        SettingSpec(
            key="landing.kalab.role",
            label="Kalab - Jabatan",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.kalab.role"],
        )
    )
    add(
        SettingSpec(
            key="landing.kalab.faculty",
            label="Kalab - Fakultas",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.kalab.faculty"],
        )
    )
    add(
        SettingSpec(
            key="landing.kalab.photo",
            label="Kalab - Foto",
            group=GROUP_LANDING,
            type=TYPE_ASSET,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.kalab.photo"],
            description="URL foto publik dari folder Aset Web.",
        )
    )
    add(
        SettingSpec(
            key="landing.kalab.greeting",
            label="Kalab - Sapaan",
            group=GROUP_LANDING,
            type=TYPE_STRING_LIST,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.kalab.greeting"],
            description="Paragraf sapaan kepala laboratorium.",
        )
    )
    add(
        SettingSpec(
            key="landing.stats.items",
            label="Statistik - Butir",
            group=GROUP_LANDING,
            type=TYPE_LIST,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.stats.items"],
            item_fields=(
                ItemField(key="label", label="Label", required=True),
                ItemField(key="value", label="Nilai", required=True),
            ),
            description="Kartu statistik pada hero (label + nilai).",
        )
    )
    add(
        SettingSpec(
            key="landing.partners.title",
            label="Mitra - Judul",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.partners.title"],
        )
    )
    add(
        SettingSpec(
            key="landing.partners.items",
            label="Mitra - Daftar",
            group=GROUP_LANDING,
            type=TYPE_LIST,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.partners.items"],
            item_fields=(
                ItemField(key="name", label="Nama Mitra", required=True),
                ItemField(key="logo", label="Logo", type=TYPE_ASSET),
            ),
            description="Mitra kerja sama; logo dipilih dari folder Aset Web.",
        )
    )
    add(
        SettingSpec(
            key="landing.facilities.title",
            label="Struktur Lab - Judul",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.facilities.title"],
        )
    )
    add(
        SettingSpec(
            key="landing.facilities.subtitle",
            label="Struktur Lab - Deskripsi",
            group=GROUP_LANDING,
            type=TYPE_TEXT,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.facilities.subtitle"],
        )
    )
    add(
        SettingSpec(
            key="landing.contact.address",
            label="Kontak - Alamat",
            group=GROUP_LANDING,
            type=TYPE_TEXT,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.contact.address"],
        )
    )
    add(
        SettingSpec(
            key="landing.contact.phone",
            label="Kontak - Telepon",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.contact.phone"],
        )
    )
    add(
        SettingSpec(
            key="landing.contact.email",
            label="Kontak - Email",
            group=GROUP_LANDING,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.contact.email"],
        )
    )
    add(
        SettingSpec(
            key="landing.contact.map_embed",
            label="Kontak - Peta Embed",
            group=GROUP_LANDING,
            type=TYPE_URL,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.contact.map_embed"],
            description="URL embed Google Maps untuk section kontak.",
        )
    )
    add(
        SettingSpec(
            key="landing.contact.map_link",
            label="Kontak - Tautan Peta",
            group=GROUP_LANDING,
            type=TYPE_URL,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.contact.map_link"],
        )
    )
    add(
        SettingSpec(
            key="landing.social_links",
            label="Tautan Sosial",
            group=GROUP_LANDING,
            type=TYPE_LIST,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LANDING["landing.social_links"],
            item_fields=(
                ItemField(key="key", label="Kode", required=True),
                ItemField(key="label", label="Label", required=True),
                ItemField(key="href", label="Tautan", required=True),
                ItemField(key="handle", label="Handle"),
            ),
        )
    )

    # ----------------------------------------------- Layanan Laboratorium
    add(
        SettingSpec(
            key="lab.additional.enabled",
            label="Alur Tambahan Alat/Bahan",
            group=GROUP_LAB_SERVICES,
            type=TYPE_BOOL,
            tenant_overridable=True,
            live=True,
            default=True,
            description=(
                "Mengaktifkan formulir penambahan alat/bahan pasca pengajuan disetujui. "
                "Bila nonaktif, tautan tambahan tidak dikirim pada email persetujuan."
            ),
        )
    )
    add(
        SettingSpec(
            key="lab.additional.max_items",
            label="Maks. Item Tambahan per Tiket",
            group=GROUP_LAB_SERVICES,
            type=TYPE_INT,
            tenant_overridable=True,
            live=True,
            default=10,
            description="Jumlah maksimum baris alat/bahan tambahan dalam satu pengajuan tambahan.",
        )
    )
    add(
        SettingSpec(
            key="lab.additional.max_revisions",
            label="Maks. Revisi Tambahan",
            group=GROUP_LAB_SERVICES,
            type=TYPE_INT,
            tenant_overridable=True,
            live=True,
            default=5,
            description="Jumlah maksimum kali penambahan alat/bahan pada satu tiket.",
        )
    )
    add(
        SettingSpec(
            key="lab.additional.require_stock",
            label="Periksa Stok",
            group=GROUP_LAB_SERVICES,
            type=TYPE_BOOL,
            tenant_overridable=True,
            live=True,
            default=True,
            description=(
                "Bila aktif, penambahan yang stoknya habis ditolak otomatis dan tiket "
                "tetap terbuka untuk konfirmasi ulang oleh staf."
            ),
        )
    )
    add(
        SettingSpec(
            key="lab.additional.notify_roles",
            label="Peran yang Diberitahu",
            group=GROUP_LAB_SERVICES,
            type=TYPE_STRING_LIST,
            tenant_overridable=True,
            live=True,
            default=["staff_lab", "aslab"],
            description=(
                "Peran yang menerima pemberitahuan saat penambahan ditolak karena stok habis."
            ),
        )
    )
    add(
        SettingSpec(
            key="lab.additional.deadline_hours",
            label="Batas Waktu Tambahan (jam)",
            group=GROUP_LAB_SERVICES,
            type=TYPE_INT,
            tenant_overridable=True,
            live=True,
            default=72,
            description=(
                "Penambahan alat/bahan hanya boleh diajukan paling lambat combien jam "
                "sebelum jadwal penggunaan. 0 berarti tanpa batas."
            ),
        )
    )
    add(
        SettingSpec(
            key="lab.additional.max_upload_mb",
            label="Maks. Lampiran Tambahan (MB)",
            group=GROUP_LAB_SERVICES,
            type=TYPE_INT,
            tenant_overridable=True,
            live=True,
            default=10,
            description="Batas ukuran berkas yang dilampirkan pada formulir tambahan.",
        )
    )

    # ----------------------------------------------------- Halaman Login
    add(
        SettingSpec(
            key="auth.gallery_slides",
            label="Galeri Login",
            group=GROUP_LOGIN,
            type=TYPE_LIST,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_GALLERY_SLIDES,
            item_fields=(
                ItemField("src", "URL Gambar", TYPE_ASSET, required=True),
                ItemField("alt", "Teks Alternatif", TYPE_STRING),
                ItemField("caption", "Caption", TYPE_STRING),
            ),
            description="Gambar yang berputar di sisi kiri halaman login.",
        )
    )
    add(
        SettingSpec(
            key="auth.logo_marquee",
            label="Logo Marquee",
            group=GROUP_LOGIN,
            type=TYPE_LIST,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LOGO_MARQUEE,
            item_fields=(
                ItemField("src", "URL Logo", TYPE_ASSET, required=True),
                ItemField("alt", "Nama Logo", TYPE_STRING),
            ),
            description="Logo mitra yang berjalan di bawah form login.",
        )
    )
    add(
        SettingSpec(
            key="auth.logo_marquee_duration",
            label="Durasi Marquee (detik)",
            group=GROUP_LOGIN,
            type=TYPE_INT,
            tenant_overridable=True,
            live=True,
            default=DEFAULT_LOGO_MARQUEE_DURATION,
            description="Lama satu putaran penuh logo marquee.",
        )
    )

    # -------------------------------------------------------------- SSO
    add(
        SettingSpec(
            key="sso.provider",
            label="Nama Provider",
            group=GROUP_SSO,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            env="OIDC_PROVIDER_NAME",
            description="Label provider SSO default (mis. keycloak).",
        )
    )
    add(
        SettingSpec(
            key="sso.issuer_url",
            label="Issuer URL",
            group=GROUP_SSO,
            type=TYPE_URL,
            tenant_overridable=True,
            live=True,
            env="OIDC_ISSUER_URL",
        )
    )
    add(
        SettingSpec(
            key="sso.client_id",
            label="Client ID",
            group=GROUP_SSO,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            env="OIDC_CLIENT_ID",
        )
    )
    add(
        SettingSpec(
            key="sso.client_secret",
            label="Client Secret",
            group=GROUP_SSO,
            type=TYPE_PASSWORD,
            tenant_overridable=True,
            live=True,
            secret=True,
            env="OIDC_CLIENT_SECRET",
            description="Disimpan terenkripsi; tidak pernah dikirim balik ke browser.",
        )
    )
    add(
        SettingSpec(
            key="sso.scopes",
            label="Scopes",
            group=GROUP_SSO,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            env="OIDC_SCOPES",
        )
    )
    add(
        SettingSpec(
            key="sso.redirect_uri",
            label="Redirect URI",
            group=GROUP_SSO,
            type=TYPE_URL,
            tenant_overridable=True,
            live=True,
            env="SSO_REDIRECT_URI",
        )
    )

    # ---------------------------------------------------------- Logging
    add(
        SettingSpec(
            key="logging.level",
            label="Level Log",
            group=GROUP_LOGGING,
            type=TYPE_SELECT,
            live=True,
            options=("DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"),
            env="LOG_LEVEL",
        )
    )
    add(
        SettingSpec(
            key="logging.format",
            label="Format Log",
            group=GROUP_LOGGING,
            type=TYPE_SELECT,
            live=True,
            options=("plain", "json"),
            env="LOG_FORMAT",
        )
    )

    # ------------------------------------------------------------- CORS
    add(
        SettingSpec(
            key="cors.origins",
            label="Origin yang Diizinkan",
            group=GROUP_CORS,
            type=TYPE_STRING_LIST,
            live=False,
            env="CORS_ORIGINS",
            description="Daftar origin frontend yang boleh memanggil API. Perubahan butuh restart.",
        )
    )

    # ------------------------------------------------------------- SMTP
    add(
        SettingSpec(
            key="smtp.host",
            label="SMTP Host",
            group=GROUP_SMTP,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            env="SMTP_HOST",
        )
    )
    add(
        SettingSpec(
            key="smtp.port",
            label="SMTP Port",
            group=GROUP_SMTP,
            type=TYPE_INT,
            tenant_overridable=True,
            live=True,
            env="SMTP_PORT",
        )
    )
    add(
        SettingSpec(
            key="smtp.user",
            label="SMTP User",
            group=GROUP_SMTP,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            env="SMTP_USER",
        )
    )
    add(
        SettingSpec(
            key="smtp.pass",
            label="SMTP Password",
            group=GROUP_SMTP,
            type=TYPE_PASSWORD,
            tenant_overridable=True,
            live=True,
            secret=True,
            env="SMTP_PASSWORD",
            description="Disimpan terenkripsi; tidak pernah dikirim balik ke browser.",
        )
    )
    add(
        SettingSpec(
            key="smtp.secure",
            label="Gunakan TLS/SSL",
            group=GROUP_SMTP,
            type=TYPE_BOOL,
            tenant_overridable=True,
            live=True,
            env="SMTP_TLS",
        )
    )
    add(
        SettingSpec(
            key="smtp.from_name",
            label="Nama Pengirim",
            group=GROUP_SMTP,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            env="SMTP_FROM_NAME",
        )
    )
    add(
        SettingSpec(
            key="smtp.from_email",
            label="Email Pengirim",
            group=GROUP_SMTP,
            type=TYPE_URL,
            tenant_overridable=True,
            live=True,
            env="SMTP_FROM_EMAIL",
        )
    )
    add(
        SettingSpec(
            key="smtp.reply_to_name",
            label="Nama Reply-To",
            group=GROUP_SMTP,
            type=TYPE_STRING,
            tenant_overridable=True,
            live=True,
            description="Nama yang tampil pada kolom Reply-To email.",
        )
    )

    # ------------------------------------------------- Env frontend (VITE)
    for env_name, label in FRONTEND_ENV:
        add(
            SettingSpec(
                key=env_name,
                label=label,
                group=GROUP_FRONTEND_ENV,
                type=TYPE_STRING,
                live=False,
                env=None,
                description=(
                    f"Nilai build-time untuk {env_name}. Diperlukan build ulang frontend "
                    "agar perubahan terlihat."
                ),
            )
        )

    # ---------------------------------------------------- Env backend
    curated_env = {spec.env for spec in registry.values() if spec.env}
    for env_name, field in Settings.model_fields.items():
        if env_name in curated_env or env_name in LOCKED_BACKEND_ENV:
            continue
        add(
            SettingSpec(
                key=env_name,
                label=_humanize(env_name),
                group=GROUP_BACKEND_ENV,
                type=_env_type(field.annotation, env_name),
                live=False,
                secret=_is_secret_env(env_name),
                env=env_name,
                description=(
                    f"Override untuk environment variable {env_name}. "
                    "Berlaku setelah backend di-restart."
                ),
            )
        )

    return registry


REGISTRY: dict[str, SettingSpec] = _build_registry()

#: Snapshot nilai env backend saat aplikasi mulai. Dipakai sebagai "default"
#: di UI (tombol reset) dan sebagai dasar override yang diterapkan runtime.
ENV_DEFAULTS: dict[str, Any] = {
    name: copy.deepcopy(getattr(settings, name, None)) for name in Settings.model_fields
}


def get_spec(key: str) -> SettingSpec | None:
    """Ambil definisi setting berdasarkan key."""
    return REGISTRY.get(key)


def default_value(spec: SettingSpec) -> Any:
    """Nilai bawaan setting: dari env backend (snapshot awal) bila dipetakan."""
    if spec.env:
        base = ENV_DEFAULTS.get(spec.env)
        if base is not None:
            return copy.deepcopy(base)
    return copy.deepcopy(spec.default)


def groups() -> list[dict[str, Any]]:
    """Daftar group beserta setting di dalamnya, sesuai urutan tampil."""
    out: list[dict[str, Any]] = []
    for group_id in GROUP_ORDER:
        specs = [spec for spec in REGISTRY.values() if spec.group == group_id]
        if not specs:
            continue
        out.append(
            {
                "id": group_id,
                "label": GROUP_LABELS.get(group_id, group_id),
                "settings": [spec.key for spec in specs],
            }
        )
    return out
