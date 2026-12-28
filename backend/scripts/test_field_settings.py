"""Uji validasi konfigurasi pertanyaan per jenis layanan."""

from app.modules.service_requests.form_fields import (
    InvalidFieldSettingsError,
    custom_field_definitions,
    required_custom_fields,
    required_payload_paths,
    validate_field_settings,
    visible_custom_questions,
)

settings = validate_field_settings(
    [
        {"key": "applicant_email", "visible": False},
        {
            "key": "custom:kode-proyek",
            "label": "Kode Proyek",
            "type": "text",
            "required": True,
        },
        {
            "key": "custom:metode",
            "label": "Metode",
            "type": "choice",
            "options": ["A", "B"],
        },
    ]
)
print("cleaned:", settings)
print("customs:", custom_field_definitions(settings))
print("required custom:", required_custom_fields(settings))
print("required payload:", required_payload_paths(settings))

for bad in (
    [{"key": "custom:BAD KEY", "label": "x"}],
    [{"key": "custom:x"}],
    [{"key": "applicant_id", "visible": False}],
    [{"key": "custom:x", "label": "x", "type": "bogus"}],
    [{"key": "custom:x", "label": "x", "condition": {"source": "custom:unknown"}}],
    [{"key": "custom:x", "label": "x", "condition": {"operator": "bogus"}}],
    [{"key": "custom:x", "label": "x", "condition": {"source": "custom:y", "operator": "equals"}}],
):
    try:
        validate_field_settings(bad)
        print("TIDAK DITOLAK", bad)
    except InvalidFieldSettingsError as exc:
        print("ditolak:", exc)

# Syarat kemunculan: pertanyaan muncul sesuai jawaban pertanyaan sumber.
bersyarat = validate_field_settings(
    [
        {
            "key": "custom:jenis-kegiatan",
            "label": "Jenis Kegiatan",
            "type": "choice",
            "options": ["Tugas akhir", "Hibah penelitian", "Lomba/Kompetisi/PKM"],
            "required": True,
        },
        {
            "key": "custom:logbook",
            "label": "Logbook Kegiatan Penelitian",
            "type": "file",
            "required": True,
            "condition": {
                "source": "custom:jenis-kegiatan",
                "operator": "equals",
                "value": "Tugas akhir",
            },
        },
        {
            "key": "custom:artikel",
            "label": "Artikel Ilmiah yang Telah Dipublikasi",
            "type": "file",
            "required": True,
            "condition": {
                "source": "custom:jenis-kegiatan",
                "operator": "equals",
                "value": "Hibah penelitian",
            },
        },
        {
            "key": "custom:sertifikat",
            "label": "Sertifikat Peserta",
            "type": "file",
            "condition": {
                "source": "custom:jenis-kegiatan",
                "operator": "equals",
                "value": "Lomba/Kompetisi/PKM",
            },
        },
    ]
)
print("--- syarat kemunculan ---")
for jawaban in ("Tugas akhir", "Hibah penelitian", "Lomba/Kompetisi/PKM"):
    tampil = [item["key"] for item in visible_custom_questions(bersyarat, {"custom:jenis-kegiatan": jawaban})]
    wajib = [item["key"] for item in required_custom_fields(bersyarat, {"custom:jenis-kegiatan": jawaban})]
    print(f"{jawaban}: tampil={tampil} wajib={wajib}")
