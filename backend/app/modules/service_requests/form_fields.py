"""Kanonis isian form pengajuan publik.

Setiap jenis layanan punya urutan blok isian sendiri. Admin dapat mengubah
urutannya lewat layar pengaturan jenis layanan; form publik mengikuti urutan
yang tersimpan (blok yang tidak berlaku untuk layanan tersebut dilewati).

Selain urutan, tiap pertanyaan punya metadata yang bisa diatur admin:
kalimat pertanyaan (label), contoh jawaban (placeholder), panduan jawaban
(hint), deskripsi singkat (boleh berisi format sederhana: tebal, miring,
garis bawah), aturan validasi jawaban, dan penanda wajib/opsional.

Blok:
- ``service``   — kategori & jenis layanan (+ pratinjau nomor surat)
- ``identity``  — identitas pemohon (NIM, nama, angkatan, prodi, kontak)
- ``members``   — daftar anggota tim (lembur kolektif)
- ``practicum`` — program studi & judul acara praktikum
- ``clearance`` — keperluan surat bebas tanggungan
- ``activity``  — judul kegiatan & verifikator
- ``schedule``  — ruang, tanggal, dan jam kegiatan
- ``tools``     — alat & bahan yang dipinjam
- ``custom``    — pertanyaan tambahan milik layanan tersebut
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from datetime import date
from typing import Any

#: Awalan kunci pertanyaan tambahan (dibuat admin per jenis layanan).
CUSTOM_KEY_PREFIX = "custom:"

#: Tipe jawaban yang boleh dipakai pertanyaan tambahan.
CUSTOM_FIELD_TYPES: tuple[str, ...] = (
    "text",
    "longtext",
    "number",
    "date",
    "choice",
    "multi",
    "file",
)

#: Tipe yang isinya berupa pilihan ganda (satu atau lebih).
CHOICE_FIELD_TYPES: tuple[str, ...] = ("choice", "multi")

#: Tipe yang isinya berupa berkas.
FILE_FIELD_TYPES: tuple[str, ...] = ("file",)

#: Pola kunci pertanyaan tambahan: ``custom:<slug>``.
CUSTOM_KEY_PATTERN = re.compile(r"^custom:[a-z0-9][a-z0-9-]{0,39}$")

#: Semua kunci blok yang dikenali.
FORM_FIELD_KEYS: tuple[str, ...] = (
    "service",
    "identity",
    "members",
    "practicum",
    "clearance",
    "activity",
    "schedule",
    "tools",
    "custom",
)

#: Urutan bawaan blok form pengajuan.
DEFAULT_FIELD_ORDER: list[str] = list(FORM_FIELD_KEYS)

#: Label blok untuk pesan validasi & dokumentasi.
FIELD_LABELS: dict[str, str] = {
    "service": "Kategori & Jenis Layanan",
    "identity": "Identitas Pemohon",
    "members": "Anggota Tim",
    "practicum": "Praktikum",
    "clearance": "Keperluan Surat",
    "activity": "Kegiatan & Verifikator",
    "schedule": "Ruang & Jadwal",
    "tools": "Alat & Bahan",
    "custom": "Pertanyaan Tambahan",
}

#: Aturan validasi jawaban yang bisa diatur admin per pertanyaan.
VALIDATION_RULE_KEYS: tuple[str, ...] = (
    "min_length",
    "max_length",
    "min",
    "max",
    "pattern",
    "max_files",
    "max_choices",
    "allowed_mime",
)

#: Operator yang bisa dipakai pada syarat kemunculan pertanyaan.
CONDITION_OPERATORS: tuple[str, ...] = (
    "equals",
    "not_equals",
    "contains",
    "answered",
)

#: Ekstensi berkas yang boleh diunggah untuk pertanyaan bertipe berkas.
ALLOWED_UPLOAD_EXTENSIONS: tuple[str, ...] = (
    "pdf",
    "png",
    "jpg",
    "jpeg",
    "webp",
    "doc",
    "docx",
    "xls",
    "xlsx",
    "ppt",
    "pptx",
    "txt",
    "csv",
    "zip",
)

#: Tag HTML yang boleh dipakai pada deskripsi richtext.
ALLOWED_RICH_TEXT_TAGS: frozenset[str] = frozenset(
    {"b", "strong", "i", "em", "u", "br", "ul", "ol", "li", "p"}
)

_TAG_PATTERN = re.compile(r"<\s*(/?)\s*([a-zA-Z0-9]+)([^>]*)>")


class InvalidFieldOrderError(ValueError):
    """Urutan blok isian tidak valid."""


class InvalidFieldSettingsError(ValueError):
    """Konfigurasi pertanyaan tidak valid."""


class InvalidAnswersError(ValueError):
    """Jawaban pemohon tidak sesuai aturan validasi admin."""


@dataclass(frozen=True)
class FieldDefinition:
    """Definisi satu pertanyaan pada form pengajuan.

    ``payload_path`` menunjuk ke kunci payload yang menyimpan jawabannya, jadi
    backend bisa menegakkan aturan wajib/opsional sesuai konfigurasi admin.
    Nilai ``None`` berarti jawabannya tidak tersimpan di payload biasa
    (mis. isian dinamis seperti daftar anggota tim).
    """

    key: str
    block: str
    label: str
    placeholder: str = ""
    hint: str = ""
    description: str = ""
    required: bool = False
    #: Tampilkan pertanyaan ini di form layanan tersebut. Admin boleh
    #: menyembunyikan pertanyaan bawaan yang tidak relevan.
    visible: bool = True
    #: Wajib mutlak — tidak bisa diubah admin karena ditopang aturan server
    #: (kolom ``NOT NULL`` atau aturan bawaan modul).
    required_locked: bool = False
    payload_path: str | None = None
    #: Apakah backend menegakkan aturan wajib untuk isian ini. Hanya isian
    #: yang selalu muncul di setiap pengajuan yang bisa ditegakkan — isian
    #: yang bergantung konteks (mis. ruang & jam hanya saat ada jadwal)
    #: tidak ditegakkan supaya pengajuan sah tidak ditolak.
    enforce_required: bool = False


#: Registry seluruh pertanyaan yang bisa dikonfigurasi admin.
FIELD_DEFINITIONS: tuple[FieldDefinition, ...] = (
    FieldDefinition(
        key="service_category",
        block="service",
        label="Kategori Pemohon",
        description="Menentukan layanan internal (mahasiswa/dosen) atau eksternal (mitra).",
        required=True,
        required_locked=True,
    ),
    FieldDefinition(
        key="service_type",
        block="service",
        label="Jenis Layanan & Kode Surat",
        description="Kode layanan menentukan format nomor surat yang terbit.",
        required=True,
        required_locked=True,
        payload_path="service_type_id",
    ),
    FieldDefinition(
        key="applicant_id",
        block="identity",
        label="NIM / NIP / ID Mitra",
        placeholder="Contoh: 09010623014",
        hint="Isi NIM/NIP lebih dulu — nama, email, no. HP, angkatan, dan program studi terisi otomatis bila data pemohon sudah terdaftar.",
        description="Nomor identitas pemohon sesuai data resmi.",
        required=True,
        required_locked=True,
        payload_path="applicant_id",
    ),
    FieldDefinition(
        key="applicant_name",
        block="identity",
        label="Nama Pemohon",
        placeholder="Nama lengkap...",
        description="Nama lengkap sesuai identitas resmi.",
        required=True,
        required_locked=True,
        payload_path="applicant_name",
    ),
    FieldDefinition(
        key="applicant_batch",
        block="identity",
        label="Angkatan / Instansi",
        placeholder="2023 / PT. Mitra",
        description="Angkatan bagi pemohon internal, nama instansi bagi pemohon eksternal.",
        required=True,
        payload_path="applicant_batch",
        enforce_required=True,
    ),
    FieldDefinition(
        key="applicant_program",
        block="identity",
        label="Program Studi",
        description="Program studi pemohon — hanya untuk pemohon internal.",
        required=True,
        required_locked=True,
    ),
    FieldDefinition(
        key="applicant_org",
        block="identity",
        label="Asal Instansi / Unit Kerja",
        placeholder="PT. Mitra / Instansi Luar",
        description="Asal instansi pemohon — hanya untuk pemohon eksternal.",
        required=True,
        required_locked=True,
        payload_path="applicant_org",
    ),
    FieldDefinition(
        key="applicant_email",
        block="identity",
        label="Email",
        placeholder="nama@contoh.id",
        hint="Untuk anggota yang sudah login, yang tampil hanya email utama. Notifikasi tetap dikirim ke semua alamat yang dicentang di halaman profil.",
        description="Alamat email untuk menerima pemberitahuan status pengajuan.",
        required=False,
        payload_path="applicant_email",
        enforce_required=True,
    ),
    FieldDefinition(
        key="applicant_phone",
        block="identity",
        label="No. HP / Telepon",
        placeholder="08xx-xxxx-xxxx",
        description="Nomor kontak pemohon bila perlu dihubungi.",
        required=False,
        payload_path="applicant_phone",
        enforce_required=True,
    ),
    FieldDefinition(
        key="member_name",
        block="members",
        label="Nama Anggota Tim",
        placeholder="Nama anggota",
        hint="Pemohon adalah ketua tim. Tambahkan anggota lain bila ada.",
        description="Nama anggota tim lembur kolektif.",
        required=True,
    ),
    FieldDefinition(
        key="member_id",
        block="members",
        label="NIM Anggota Tim",
        placeholder="NIM",
        description="NIM anggota tim lembur kolektif.",
        required=False,
    ),
    FieldDefinition(
        key="practicum_program",
        block="practicum",
        label="Program Studi Praktikum",
        description="Program studi yang dipakai untuk praktikum.",
        required=True,
    ),
    FieldDefinition(
        key="practicum_subject",
        block="practicum",
        label="Mata Kuliah Praktikum",
        description="Mata kuliah yang dipakai acara praktikum.",
        required=True,
    ),
    FieldDefinition(
        key="practicum_course",
        block="practicum",
        label="Judul Acara Praktikum",
        description="Judul acara yang memuat modul dan alat/bahan praktikum.",
        required=True,
    ),
    FieldDefinition(
        key="practicum_class",
        block="practicum",
        label="Kelas Praktikum",
        description=(
            "Kelas yang diampu acara tersebut. Pemohon hanya memilih satu kelas "
            "dari kelas yang tersedia di acara itu."
        ),
        required=True,
    ),
    FieldDefinition(
        key="practicum_asprak",
        block="practicum",
        label="Asisten Praktikum (Asprak)",
        description=(
            "Asisten praktikum yang mendampingi acara ini. Pemohon boleh memilih "
            "lebih dari satu asprak dari daftar yang sudah terdaftar di katalog."
        ),
        required=False,
    ),
    FieldDefinition(
        key="clearance_purpose",
        block="clearance",
        label="Keperluan Surat",
        description="Keperluan surat bebas tanggungan yang dimohon.",
        required=True,
    ),
    FieldDefinition(
        key="title",
        block="activity",
        label="Mata Kuliah / Judul Acara / Penelitian",
        placeholder="Judul praktikum, riset, atau kegiatan...",
        description="Judul kegiatan yang dimohon.",
        required=True,
        required_locked=True,
        payload_path="title",
    ),
    FieldDefinition(
        key="verifier",
        block="activity",
        label="Dosen Pengampu / Pembimbing / Kalab",
        description="Verifikator yang akan memproses pengajuan.",
        required=False,
        payload_path="verifier_user_id",
    ),
    FieldDefinition(
        key="room",
        block="schedule",
        label="Ruang Lab / Lokasi",
        description="Ruang yang dipakai untuk kegiatan.",
        required=True,
        payload_path="room_id",
    ),
    FieldDefinition(
        key="date",
        block="schedule",
        label="Tanggal Kegiatan",
        description="Tanggal pelaksanaan kegiatan.",
        required=True,
        required_locked=True,
        payload_path="scheduled_date",
    ),
    FieldDefinition(
        key="time_start",
        block="schedule",
        label="Jam Mulai",
        description="Jam mulai kegiatan.",
        required=True,
        payload_path="scheduled_start",
    ),
    FieldDefinition(
        key="time_end",
        block="schedule",
        label="Jam Selesai",
        description="Jam selesai kegiatan.",
        required=True,
        payload_path="scheduled_end",
    ),
    FieldDefinition(
        key="tool_item",
        block="tools",
        label="Alat / Bahan",
        description="Alat dan bahan yang dipinjam untuk kegiatan.",
        required=False,
    ),
    FieldDefinition(
        key="tool_quantity",
        block="tools",
        label="Jumlah Alat / Bahan",
        description="Jumlah unit per alat yang dipinjam.",
        required=False,
    ),
)

#: Definisi pertanyaan berdasarkan kuncinya.
FIELD_BY_KEY: dict[str, FieldDefinition] = {d.key: d for d in FIELD_DEFINITIONS}

#: Kunci pertanyaan yang boleh diubah admin (tidak terkunci).
EDITABLE_FIELD_KEYS: tuple[str, ...] = tuple(
    d.key for d in FIELD_DEFINITIONS if not d.required_locked
)


# --------------------------------------------------------------------- richtext


def sanitize_rich_text(value: str) -> str:
    """Bersihkan teks berformat: hanya tag yang diizinkan yang dipertahankan.

    Tag lain dibuang seluruhnya (termasuk atributnya), sehingga markup dari
    admin tidak bisa menyisipkan skrip.
    """
    if not value:
        return ""

    def _replace(match: re.Match[str]) -> str:
        closing, name, _attrs = match.group(1), match.group(2).lower(), match.group(3)
        if name not in ALLOWED_RICH_TEXT_TAGS:
            return ""
        if closing:
            return f"</{name}>"
        if name == "br":
            return "<br>"
        return f"<{name}>"

    cleaned = _TAG_PATTERN.sub(_replace, value)
    # Sisa tanda kurung siku yang bukan tag diperlakukan sebagai teks biasa.
    cleaned = cleaned.replace("<", "&lt;").replace(">", "&gt;")
    # Balikin tag yang tadi di-escape.
    cleaned = re.sub(
        r"&lt;(/?)(b|strong|i|em|u|br|ul|ol|li|p)&gt;",
        lambda m: f"<{m.group(1)}{m.group(2)}>",
        cleaned,
    )
    return cleaned.strip()


# ------------------------------------------------------------------ validasi


def plain_text(value: str) -> str:
    """Ubah HTML sederhana menjadi teks polos — dipakai untuk pesan galat."""
    if not value:
        return ""
    text = re.sub(r"<[^>]+>", " ", value)
    text = (
        text.replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", '"')
    )
    return re.sub(r"\s+", " ", text).strip()


def _validate_options(entry: dict[str, Any]) -> list[str]:
    options = entry.get("options")
    if options is None:
        return []
    if not isinstance(options, list) or not all(isinstance(o, str) for o in options):
        raise InvalidFieldSettingsError("Pilihan jawaban harus berupa daftar teks.")
    cleaned = [o.strip() for o in options if o.strip()]
    if len(cleaned) > 30:
        raise InvalidFieldSettingsError("Pilihan jawaban maksimal 30 buah.")
    if len(set(cleaned)) != len(cleaned):
        raise InvalidFieldSettingsError("Pilihan jawaban harus unik.")
    return cleaned


def _validate_validation(entry: dict[str, Any]) -> dict[str, Any]:
    """Validasi aturan validasi jawaban (panjang, rentang, pola, berkas)."""
    rules = entry.get("validation")
    if rules is None:
        return {}
    if not isinstance(rules, dict):
        raise InvalidFieldSettingsError("Aturan validasi harus berupa objek.")

    unknown = set(rules) - set(VALIDATION_RULE_KEYS)
    if unknown:
        raise InvalidFieldSettingsError(
            "Aturan validasi tidak dikenal: " + ", ".join(sorted(unknown))
        )

    cleaned: dict[str, Any] = {}

    for key in ("min_length", "max_length"):
        value = rules.get(key)
        if value is None:
            continue
        if not isinstance(value, int) or isinstance(value, bool) or value < 0:
            raise InvalidFieldSettingsError(f"Aturan {key} harus berupa bilangan bulat nol atau lebih.")
        if value > 5000:
            raise InvalidFieldSettingsError(f"Aturan {key} terlalu besar.")
        cleaned[key] = value

    for key in ("min", "max"):
        value = rules.get(key)
        if value is None:
            continue
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise InvalidFieldSettingsError(f"Aturan {key} harus berupa angka.")
        cleaned[key] = value

    pattern = rules.get("pattern")
    if pattern is not None:
        if not isinstance(pattern, str) or not pattern.strip():
            raise InvalidFieldSettingsError("Aturan pattern harus berupa teks.")
        if len(pattern) > 200:
            raise InvalidFieldSettingsError("Aturan pattern terlalu panjang.")
        try:
            re.compile(pattern)
        except re.error as exc:
            raise InvalidFieldSettingsError(f"Aturan pattern tidak valid: {exc}") from exc
        cleaned["pattern"] = pattern.strip()

    max_files = rules.get("max_files")
    if max_files is not None:
        if not isinstance(max_files, int) or isinstance(max_files, bool) or not 1 <= max_files <= 10:
            raise InvalidFieldSettingsError("Aturan max_files harus antara 1 sampai 10.")
        cleaned["max_files"] = max_files

    max_choices = rules.get("max_choices")
    if max_choices is not None:
        if (
            not isinstance(max_choices, int)
            or isinstance(max_choices, bool)
            or not 1 <= max_choices <= 30
        ):
            raise InvalidFieldSettingsError("Aturan max_choices harus antara 1 sampai 30.")
        cleaned["max_choices"] = max_choices

    allowed_mime = rules.get("allowed_mime")
    if allowed_mime is not None:
        if not isinstance(allowed_mime, list) or not all(
            isinstance(o, str) for o in allowed_mime
        ):
            raise InvalidFieldSettingsError("Aturan allowed_mime harus berupa daftar teks.")
        extensions: list[str] = []
        for item in allowed_mime:
            ext = item.strip().lower().lstrip(".")
            if ext not in ALLOWED_UPLOAD_EXTENSIONS:
                raise InvalidFieldSettingsError(
                    f"Format berkas '{item}' tidak diizinkan untuk unggahan."
                )
            if ext not in extensions:
                extensions.append(ext)
        if extensions:
            cleaned["allowed_mime"] = extensions

    if "min_length" in cleaned and "max_length" in cleaned:
        if cleaned["min_length"] > cleaned["max_length"]:
            raise InvalidFieldSettingsError(
                "Panjang minimum jawaban tidak boleh lebih besar dari panjang maksimum."
            )
    if "min" in cleaned and "max" in cleaned and cleaned["min"] > cleaned["max"]:
        raise InvalidFieldSettingsError(
            "Nilai minimum tidak boleh lebih besar dari nilai maksimum."
        )

    return cleaned


def validate_field_order(order: list[str] | None) -> list[str]:
    """Normalisasi & validasi urutan blok isian.

    Blok yang tidak dikenal ditolak, blok ganda dihapus, dan blok yang tidak
    disebut tetap dipakai pada posisi bawaannya agar tidak ada isian yang
    hilang dari form.
    """
    if order is None:
        return list(DEFAULT_FIELD_ORDER)

    unknown = [key for key in order if key not in FORM_FIELD_KEYS]
    if unknown:
        raise InvalidFieldOrderError(
            "Blok isian tidak dikenal: " + ", ".join(sorted(set(unknown)))
        )

    seen: set[str] = set()
    ordered: list[str] = []
    for key in order:
        if key in seen:
            continue
        seen.add(key)
        ordered.append(key)

    for key in DEFAULT_FIELD_ORDER:
        if key not in seen:
            ordered.append(key)
    return ordered


def validate_field_settings(settings: list[dict] | None) -> list[dict]:
    """Normalisasi & validasi konfigurasi per pertanyaan.

    Hanya nilai yang berbeda dari bawaan yang disimpan, sehingga kolom tetap
    kecil dan perubahan bawaan ikut berlaku pada layanan yang belum diatur.

    Selain metadata pertanyaan bawaan, daftar ini juga memuat:
    - ``visible`` — apakah pertanyaan ditampilkan di form layanan tersebut;
    - ``options`` — daftar nilai yang tersedia untuk jawaban pertanyaan;
    - ``validation`` — aturan validasi jawaban (panjang, rentang, pola);
    - pertanyaan tambahan dengan kunci ``custom:<slug>`` yang dibuat admin
      khusus untuk satu jenis layanan.
    """
    if settings is None:
        return []

    cleaned: list[dict] = []
    seen: set[str] = set()
    for entry in settings:
        if not isinstance(entry, dict):
            raise InvalidFieldSettingsError("Konfigurasi pertanyaan harus berupa objek.")
        key = entry.get("key")
        if not isinstance(key, str) or not key:
            raise InvalidFieldSettingsError("Pertanyaan harus punya kunci.")

        if key.startswith(CUSTOM_KEY_PREFIX):
            item = _validate_custom_field(entry, key)
            if key in seen:
                raise InvalidFieldSettingsError(f"Pertanyaan {key} didaftarkan dua kali.")
            seen.add(key)
            cleaned.append(item)
            continue

        if key not in FIELD_BY_KEY:
            raise InvalidFieldSettingsError(
                f"Pertanyaan tidak dikenal: {key!r}. "
                "Daftar pertanyaan: " + ", ".join(FIELD_BY_KEY)
            )
        if key in seen:
            raise InvalidFieldSettingsError(f"Pertanyaan {key} didaftarkan dua kali.")
        seen.add(key)

        definition = FIELD_BY_KEY[key]
        item: dict[str, object] = {"key": key}

        if entry.get("condition"):
            raise InvalidFieldSettingsError(
                "Syarat kemunculan hanya bisa dipakai pada pertanyaan tambahan "
                "milik layanan ini."
            )

        label = entry.get("label")
        if isinstance(label, str) and label.strip():
            if len(label) > 200:
                raise InvalidFieldSettingsError("Kalimat pertanyaan terlalu panjang.")
            rich = sanitize_rich_text(label)
            if rich != definition.label:
                item["label"] = rich

        # Nilai kosong pun ikut disimpan bila berbeda dari bawaan — dengan
        # begitu admin bisa mengosongkan contoh jawaban, panduan, atau
        # deskripsi bawaan.
        placeholder = entry.get("placeholder")
        if isinstance(placeholder, str):
            if len(placeholder) > 200:
                raise InvalidFieldSettingsError("Contoh jawaban terlalu panjang.")
            if placeholder.strip() != definition.placeholder:
                item["placeholder"] = placeholder.strip()

        hint = entry.get("hint")
        if isinstance(hint, str):
            if len(hint) > 500:
                raise InvalidFieldSettingsError("Panduan jawaban terlalu panjang.")
            if hint.strip() != definition.hint:
                item["hint"] = hint.strip()

        description = entry.get("description")
        if isinstance(description, str):
            if len(description) > 1000:
                raise InvalidFieldSettingsError("Deskripsi terlalu panjang.")
            rich = sanitize_rich_text(description)
            if rich != definition.description:
                item["description"] = rich

        options = _validate_options(entry)
        if options:
            item["options"] = options

        validation = _validate_validation(entry)
        if validation:
            item["validation"] = validation

        visible = entry.get("visible")
        if isinstance(visible, bool):
            if not visible and definition.required_locked:
                raise InvalidFieldSettingsError(
                    f"Pertanyaan {definition.label} selalu dipakai dan tidak bisa disembunyikan."
                )
            if visible != definition.visible:
                item["visible"] = visible

        required = entry.get("required")
        if isinstance(required, bool):
            if definition.required_locked and required != definition.required:
                raise InvalidFieldSettingsError(
                    f"Pertanyaan {definition.label} wajib diisi dan tidak bisa diubah."
                )
            if required != definition.required:
                item["required"] = required

        if len(item) > 1:
            cleaned.append(item)

    _validate_condition_sources(cleaned)

    return cleaned


def _validate_condition_sources(cleaned: list[dict]) -> None:
    """Pastikan sumber syarat kemunculan memang pertanyaan yang ada.

    Sumber harus menunjuk pertanyaan tambahan lain milik layanan yang sama,
    karena jawaban builtin tidak tersimpan di ``custom_answers``.
    """
    known = {
        str(item.get("key"))
        for item in cleaned
        if isinstance(item.get("key"), str) and item["key"].startswith(CUSTOM_KEY_PREFIX)
    }
    for item in cleaned:
        condition = item.get("condition")
        if not isinstance(condition, dict):
            continue
        source = condition.get("source")
        if source not in known:
            raise InvalidFieldSettingsError(
                f"Sumber syarat kemunculan tidak dikenal: {source!r}."
            )


def _validate_custom_field(entry: dict, key: str) -> dict[str, object]:
    """Validasi pertanyaan tambahan milik satu jenis layanan."""
    if not CUSTOM_KEY_PATTERN.match(key):
        raise InvalidFieldSettingsError(
            "Kunci pertanyaan tambahan harus berbentuk custom:<nama>, "
            "hanya huruf kecil, angka, dan tanda hubung."
        )

    label = entry.get("label")
    if not isinstance(label, str) or not label.strip():
        raise InvalidFieldSettingsError("Pertanyaan tambahan wajib punya kalimat pertanyaan.")
    if len(label) > 200:
        raise InvalidFieldSettingsError("Kalimat pertanyaan terlalu panjang.")

    item: dict[str, object] = {
        "key": key,
        "label": sanitize_rich_text(label.strip()),
        "block": "custom",
    }

    placeholder = entry.get("placeholder")
    if isinstance(placeholder, str) and placeholder.strip():
        if len(placeholder) > 200:
            raise InvalidFieldSettingsError("Contoh jawaban terlalu panjang.")
        item["placeholder"] = placeholder.strip()

    hint = entry.get("hint")
    if isinstance(hint, str) and hint.strip():
        if len(hint) > 500:
            raise InvalidFieldSettingsError("Panduan jawaban terlalu panjang.")
        item["hint"] = hint.strip()

    description = entry.get("description")
    if isinstance(description, str) and description.strip():
        if len(description) > 1000:
            raise InvalidFieldSettingsError("Deskripsi terlalu panjang.")
        item["description"] = sanitize_rich_text(description)

    field_type = entry.get("type")
    if isinstance(field_type, str):
        if field_type not in CUSTOM_FIELD_TYPES:
            raise InvalidFieldSettingsError(
                "Tipe jawaban tidak dikenal: " + field_type
            )
        item["type"] = field_type

    options = _validate_options(entry)
    if options:
        item["options"] = options

    validation = _validate_validation(entry)
    if validation:
        item["validation"] = validation

    required = entry.get("required")
    if isinstance(required, bool):
        item["required"] = required

    visible = entry.get("visible")
    if isinstance(visible, bool):
        item["visible"] = visible

    condition = _validate_condition(entry.get("condition"))
    if condition:
        item["condition"] = condition

    return item


def _validate_condition(raw: Any) -> dict[str, Any] | None:
    """Validasi syarat kemunculan sebuah pertanyaan.

    Syarat menunjuk satu pertanyaan lain sebagai sumber, lalu membandingkan
    jawabannya dengan operator yang dipilih.
    """
    if raw in (None, "", {}):
        return None
    if not isinstance(raw, dict):
        raise InvalidFieldSettingsError("Syarat kemunculan harus berupa objek.")

    source = raw.get("source")
    if not isinstance(source, str) or not source.strip():
        raise InvalidFieldSettingsError(
            "Syarat kemunculan harus menunjuk satu pertanyaan sumber."
        )

    operator = raw.get("operator", "equals")
    if not isinstance(operator, str) or operator not in CONDITION_OPERATORS:
        raise InvalidFieldSettingsError(
            "Operasi syarat kemunculan tidak dikenal: " + str(operator)
        )

    condition: dict[str, Any] = {
        "source": source.strip(),
        "operator": operator,
    }

    if operator == "answered":
        return condition

    value = raw.get("value")
    if not isinstance(value, str) or not value.strip():
        raise InvalidFieldSettingsError(
            "Syarat kemunculan harus punya nilai yang dibandingkan."
        )
    if len(value) > 200:
        raise InvalidFieldSettingsError("Nilai syarat kemunculan terlalu panjang.")
    condition["value"] = value.strip()
    return condition


def resolve_field_settings(settings: list[dict] | None) -> dict[str, dict]:
    """Gabungkan konfigurasi tersimpan dengan definisi bawaan."""
    resolved: dict[str, dict] = {
        definition.key: {
            "key": definition.key,
            "block": definition.block,
            "label": definition.label,
            "placeholder": definition.placeholder,
            "hint": definition.hint,
            "description": definition.description,
            "required": definition.required,
            "required_locked": definition.required_locked,
            "visible": definition.visible,
            "options": [],
            "validation": {},
        }
        for definition in FIELD_DEFINITIONS
    }
    for entry in settings or []:
        key = entry.get("key")
        if not isinstance(key, str) or key not in resolved:
            continue
        for prop in ("label", "placeholder", "hint", "description", "required", "visible"):
            if prop in entry:
                resolved[key][prop] = entry[prop]
        if isinstance(entry.get("options"), list):
            resolved[key]["options"] = list(entry["options"])
        if isinstance(entry.get("validation"), dict):
            resolved[key]["validation"] = dict(entry["validation"])
    return resolved


def custom_field_definitions(settings: list[dict] | None) -> list[dict]:
    """Daftar pertanyaan tambahan milik satu jenis layanan."""
    customs: list[dict] = []
    for entry in settings or []:
        key = entry.get("key")
        if not isinstance(key, str) or not key.startswith(CUSTOM_KEY_PREFIX):
            continue
        definition = {
            "key": key,
            "block": "custom",
            "label": entry.get("label") or key,
            "placeholder": entry.get("placeholder") or "",
            "hint": entry.get("hint") or "",
            "description": entry.get("description") or "",
            "required": entry.get("required") is True,
            "required_locked": False,
            "visible": entry.get("visible") is not False,
            "type": entry.get("type") or "text",
            "options": list(entry.get("options") or []),
            "validation": dict(entry.get("validation") or {}),
            "condition": dict(entry.get("condition") or {}) if entry.get("condition") else None,
        }
        customs.append(definition)
    return customs


def required_custom_fields(
    settings: list[dict] | None, answers: dict[str, Any] | None = None
) -> list[dict]:
    """Pertanyaan tambahan yang wajib diisi oleh pemohon.

    Pertanyaan yang syarat kemunculannya belum terpenuhi tidak dihitung —
    pemohon tidak pernah melihatnya, jadi tidak bisa mengisinya.
    """
    return [
        definition
        for definition in visible_custom_questions(settings, answers)
        if definition["required"]
    ]


def required_payload_paths(settings: list[dict] | None) -> dict[str, str]:
    """Pemetaan ``payload_path`` untuk pertanyaan yang wajib diisi.

    Hanya pertanyaan yang jawabannya tersimpan di payload biasa, tidak
    terkunci wajib, dan ditandai wajib secara eksplisit oleh admin. Aturan
    bawaan modul (kolom ``NOT NULL``, jadwal wajib) tetap berlaku apa pun
    konfigurasi admin.
    """
    paths: dict[str, str] = {}
    for entry in settings or []:
        key = entry.get("key")
        if not isinstance(key, str) or key not in FIELD_BY_KEY:
            continue
        if entry.get("required") is not True:
            continue
        if entry.get("visible") is False:
            continue
        definition = FIELD_BY_KEY[key]
        if definition.required_locked or not definition.enforce_required:
            continue
        if definition.payload_path:
            resolved = resolve_field_settings([entry]).get(key)
            label = (resolved or {}).get("label") or definition.label
            paths[definition.payload_path] = plain_text(label)
    return paths


# ------------------------------------------------- syarat kemunculan

def _condition_matches(condition: dict[str, Any] | None, answers: dict[str, Any]) -> bool:
    """Periksa apakah syarat kemunculan sebuah pertanyaan terpenuhi.

    Tanpa syarat, pertanyaan selalu tampil. Dengan syarat, pertanyaan hanya
    tampil bila jawaban pertanyaan sumber cocok.
    """
    if not condition:
        return True

    source = condition.get("source")
    operator = condition.get("operator", "equals")
    expected = condition.get("value")

    raw = answers.get(source) if isinstance(source, str) else None
    if isinstance(raw, (list, tuple)):
        current = [str(item) for item in raw]
    elif raw is None:
        current = []
    else:
        current = [str(raw)]

    if operator == "answered":
        return bool(current)
    if operator == "not_equals":
        return expected not in current
    if operator == "contains":
        target = str(expected or "")
        return any(target in item for item in current)
    # "equals"
    return expected in current


def visible_custom_questions(
    settings: list[dict] | None, answers: dict[str, Any] | None
) -> list[dict]:
    """Pertanyaan tambahan yang boleh tampil untuk jawaban saat ini.

    Syarat yang bergantung pada pertanyaan lain ikut dievaluasi secara
    berantai: begitu sumber suatu syarat disembunyikan, jawabannya ikut
    dibuang sehingga pertanyaan turunannya ikut tersembunyi.
    """
    definitions = custom_field_definitions(settings)
    current: dict[str, Any] = dict(answers or {})
    visible: set[str] = set()

    for _ in range(len(definitions) + 1):
        shown = {
            definition["key"]
            for definition in definitions
            if definition["visible"]
            and _condition_matches(definition.get("condition"), current)
        }
        if shown == visible:
            break
        visible = shown
        current = {
            key: value
            for key, value in current.items()
            if key in visible or not any(d["key"] == key for d in definitions)
        }

    return [definition for definition in definitions if definition["key"] in visible]


# ------------------------------------------------------- validasi jawaban


def _is_empty(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, str):
        return not value.strip()
    if isinstance(value, (list, tuple)):
        return len(value) == 0
    if isinstance(value, dict):
        return not value
    return False


def _validate_file_answer(value: dict[str, Any], label: str) -> None:
    object_id = value.get("object_id") or value.get("id")
    if not isinstance(object_id, str) or not object_id:
        raise InvalidAnswersError(f"Jawaban berkas untuk '{label}' tidak valid.")
    try:
        uuid.UUID(object_id)
    except (ValueError, AttributeError, TypeError) as exc:
        raise InvalidAnswersError(f"Jawaban berkas untuk '{label}' tidak valid.") from exc


def validate_custom_answers(
    settings: list[dict] | None, answers: dict[str, Any] | None
) -> None:
    """Periksa jawaban pertanyaan tambahan terhadap konfigurasi admin.

    raising :class:`InvalidAnswersError` bila ada jawaban yang tidak sesuai
    tipe, pilihan yang tidak tersedia, atau aturan validasi yang dilanggar.
    """
    if not answers:
        return
    if not isinstance(answers, dict):
        raise InvalidAnswersError("Jawaban tambahan harus berupa objek.")

    visible = {item["key"] for item in visible_custom_questions(settings, answers)}
    definitions = {item["key"]: item for item in custom_field_definitions(settings)}
    for key, value in answers.items():
        definition = definitions.get(key)
        if definition is None or not definition["visible"]:
            # Pertanyaan yang dihapus/diubah admin tidak boleh membawa jawaban.
            continue
        if key not in visible:
            # Pertanyaan yang syarat kemunculannya tidak terpenuhi diabaikan.
            continue
        label = plain_text(definition["label"])
        rules = definition["validation"]
        field_type = definition["type"]

        if _is_empty(value):
            if definition["required"]:
                raise InvalidAnswersError(f"{label} wajib diisi.")
            continue

        if field_type in ("text", "longtext"):
            if not isinstance(value, str):
                raise InvalidAnswersError(f"{label} harus berupa teks.")
            length = len(value.strip())
            if "min_length" in rules and length < rules["min_length"]:
                raise InvalidAnswersError(
                    f"{label} minimal sepanjang {rules['min_length']} karakter."
                )
            if "max_length" in rules and length > rules["max_length"]:
                raise InvalidAnswersError(
                    f"{label} maksimal {rules['max_length']} karakter."
                )
            pattern = rules.get("pattern")
            if pattern and not re.match(pattern, value.strip()):
                raise InvalidAnswersError(f"{label} tidak sesuai pola yang diminta.")
        elif field_type == "number":
            if isinstance(value, bool) or not isinstance(value, (int, float, str)):
                raise InvalidAnswersError(f"{label} harus berupa angka.")
            try:
                number = float(value)
            except (TypeError, ValueError) as exc:
                raise InvalidAnswersError(f"{label} harus berupa angka.") from exc
            if "min" in rules and number < rules["min"]:
                raise InvalidAnswersError(
                    f"{label} minimal bernilai {rules['min']}."
                )
            if "max" in rules and number > rules["max"]:
                raise InvalidAnswersError(
                    f"{label} maksimal bernilai {rules['max']}."
                )
        elif field_type == "date":
            if not isinstance(value, str):
                raise InvalidAnswersError(f"{label} harus berupa tanggal.")
            try:
                date.fromisoformat(value.strip()[:10])
            except ValueError as exc:
                raise InvalidAnswersError(f"{label} harus berupa tanggal yang valid.") from exc
        elif field_type == "choice":
            if not isinstance(value, str):
                raise InvalidAnswersError(f"{label} harus berupa salah satu pilihan.")
            options = definition["options"]
            if options and value not in options:
                raise InvalidAnswersError(
                    f"{label} harus berupa salah satu dari: {', '.join(options)}."
                )
        elif field_type == "multi":
            if not isinstance(value, (list, tuple)) or not all(
                isinstance(v, str) for v in value
            ):
                raise InvalidAnswersError(f"{label} harus berupa daftar pilihan.")
            options = definition["options"]
            if options:
                invalid = [v for v in value if v not in options]
                if invalid:
                    raise InvalidAnswersError(
                        f"{label} memiliki pilihan yang tidak tersedia: "
                        + ", ".join(invalid)
                    )
            max_items = rules.get("max_choices")
            if max_items is not None and len(value) > max_items:
                raise InvalidAnswersError(
                    f"{label} maksimal {max_items} pilihan."
                )
        elif field_type == "file":
            items = value if isinstance(value, list) else [value]
            if not all(isinstance(item, dict) for item in items):
                raise InvalidAnswersError(f"{label} harus berupa berkas yang diunggah.")
            max_files = rules.get("max_files", 1)
            if len(items) > max_files:
                raise InvalidAnswersError(
                    f"{label} maksimal {max_files} berkas."
                )
            for item in items:
                _validate_file_answer(item, label)
