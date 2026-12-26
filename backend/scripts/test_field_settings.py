"""Uji validasi konfigurasi pertanyaan per jenis layanan."""

from app.modules.service_requests.form_fields import (
    InvalidFieldSettingsError,
    custom_field_definitions,
    required_custom_fields,
    required_payload_paths,
    validate_field_settings,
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
):
    try:
        validate_field_settings(bad)
        print("TIDAK DITOLAK", bad)
    except InvalidFieldSettingsError as exc:
        print("ditolak:", exc)
