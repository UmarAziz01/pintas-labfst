"""Uji validasi konfigurasi pertanyaan & jawaban pengajuan.

Menjalankan:
    cd backend && ./.venv/bin/python scripts/test_answers.py
"""

from app.modules.service_requests.form_fields import (
    InvalidAnswersError,
    InvalidFieldSettingsError,
    custom_field_definitions,
    required_custom_fields,
    required_payload_paths,
    sanitize_rich_text,
    validate_custom_answers,
    validate_field_settings,
)

print("=== 1. Konfigurasi tersimpan ===")
settings = validate_field_settings(
    [
        {"key": "applicant_email", "visible": False},
        {
            "key": "custom:kode-proyek",
            "label": "<b>Kode Proyek</b>",
            "type": "text",
            "required": True,
            "validation": {"min_length": 3, "max_length": 20, "pattern": "^[A-Z0-9-]+$"},
        },
        {
            "key": "custom:metode",
            "label": "Metode",
            "type": "multi",
            "options": ["Survei", "Wawancara"],
            "validation": {"max_choices": 1},
        },
        {
            "key": "custom:lampiran",
            "label": "Lampiran",
            "type": "file",
            "required": True,
            "validation": {"max_files": 2, "allowed_mime": ["pdf", "png"]},
        },
    ]
)
for item in settings:
    print(" -", item)
print("customs:", [item["key"] for item in custom_field_definitions(settings)])
print("required custom:", [item["key"] for item in required_custom_fields(settings)])
print("required payload:", required_payload_paths(settings))

print()
print("=== 2. Sanitize rich text ===")
print(repr(sanitize_rich_text('<b>Tebal</b> <script>alert(1)</script> <img src=x onerror=1>')))

print()
print("=== 3. Jawaban yang diterima ===")
ok_answers = {
    "custom:kode-proyek": "ABC-123",
    "custom:metode": ["Survei"],
    "custom:lampiran": [
        {"object_id": "11111111-1111-1111-1111-111111111111", "filename": "a.pdf"}
    ],
}
validate_custom_answers(settings, ok_answers)
print("diterima:", ok_answers)

print()
print("=== 4. Jawaban yang ditolak ===")
bad_cases = [
    ({"custom:kode-proyek": ""}, "kosong padahal wajib"),
    ({"custom:kode-proyek": "ab"}, "terlalu pendek"),
    ({"custom:kode-proyek": "a" * 30}, "terlalu panjang"),
    ({"custom:kode-proyek": "bukan kapital"}, "pola tidak sesuai"),
    ({"custom:metode": ["Survei", "Wawancara"]}, "pilihan melebihi batas"),
    ({"custom:metode": ["Tidak Ada"]}, "pilihan tidak tersedia"),
    ({"custom:lampiran": []}, "berkas wajib kosong"),
    (
        {
            "custom:lampiran": [
                {"object_id": "11111111-1111-1111-1111-111111111111"},
                {"object_id": "22222222-2222-2222-2222-222222222222"},
                {"object_id": "33333333-3333-3333-3333-333333333333"},
            ]
        },
        "berkas melebihi batas",
    ),
    (
        {"custom:lampiran": [{"object_id": "bukan-uuid"}]},
        "id berkas tidak valid",
    ),
]
for answers, note in bad_cases:
    try:
        validate_custom_answers(settings, answers)
        print("TIDAK DITOLAK:", note, answers)
    except InvalidAnswersError as exc:
        print("ditolak:", exc)

print()
print("=== 5. Konfigurasi tidak valid ===")
for bad in (
    [{"key": "custom:BAD KEY", "label": "x"}],
    [{"key": "custom:x"}],
    [{"key": "applicant_id", "visible": False}],
    [{"key": "custom:x", "label": "x", "type": "bogus"}],
    [{"key": "custom:x", "label": "x", "options": ["A", "A"]}],
    [{"key": "custom:x", "label": "x", "validation": {"min_length": -1}}],
    [{"key": "custom:x", "label": "x", "validation": {"pattern": "["}}],
    [{"key": "custom:x", "label": "x", "validation": {"allowed_mime": ["exe"]}}],
    [
        {
            "key": "custom:x",
            "label": "x",
            "validation": {"min_length": 10, "max_length": 5},
        }
    ],
):
    try:
        validate_field_settings(bad)
        print("TIDAK DITOLAK", bad)
    except InvalidFieldSettingsError as exc:
        print("ditolak:", exc)
