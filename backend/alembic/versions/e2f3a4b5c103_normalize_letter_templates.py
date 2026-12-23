"""normalize letter templates to region format

Template surat lama memakai satu HTML utuh: tabel kendali dokumen
(``table.box``) dan tabel tanda tangan (``table.sig``) berada di dalam
isi. Format baru memisahkan template menjadi bagian yang terkunci (kop
surat, blok kendali dokumen) dan bagian yang bebas disunting (isi, blok
tanda tangan, footer).

Migrasi ini menormalkan seluruh template yang tersimpan ke format baru
dan menambahkan pengaturan tata letak tanda tangan (``tte``) serta
pengaturan blok kendali dokumen (``doc_control``) pada
``template_mappings``.

Revision ID: e2f3a4b5c103
Revises: d1e2f3a4b102
Create Date: 2026-12-23 09:00:00.000000

"""

import json
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.modules.letters.template_parts import normalize_template

# revision identifiers, used by Alembic.
revision: str = "e2f3a4b5c103"
down_revision: str | Sequence[str] | None = "d1e2f3a4b102"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

#: Nama tabel versi template surat.
VERSIONS = "letter_type_versions"


def upgrade() -> None:
    connection = op.get_bind()
    rows = connection.execute(
        sa.text(f"SELECT id, html_template, template_mappings FROM {VERSIONS}")
    ).fetchall()

    for row in rows:
        template = row.html_template or ""
        mappings = dict(row.template_mappings or {})

        slots = mappings.get("signature_slots")
        if not isinstance(slots, list):
            slots = list((mappings.get("signatures") or {}).values())

        # Peta tanda tangan lama memakai placeholder ``{{ttd_x}}`` atau
        # label bebas; format baru memakai token ``{{tte_x}}`` dengan nilai
        # tetap berupa nama slot approver.
        signatures = mappings.get("signatures")
        if isinstance(signatures, dict):
            mappings["signatures"] = {
                f"{{{{tte_{slot}}}}}": slot for slot in signatures.values()
            }

        if not isinstance(mappings.get("tte"), dict):
            mappings["tte"] = {
                "display": "grid",
                "columns": 2,
                "per_row": 2,
                "slots": [str(slot) for slot in slots],
                "labels": {},
                "place": "Surabaya",
            }
        if not isinstance(mappings.get("doc_control"), dict):
            mappings["doc_control"] = {
                "title": "FORMULIR",
                "doc_code": "",
                "revision": "1",
                "pages": "1 dari 1",
            }

        connection.execute(
            sa.text(
                f"UPDATE {VERSIONS} SET html_template = :template, "
                "template_mappings = CAST(:mappings AS jsonb) WHERE id = :id"
            ),
            {
                "id": row.id,
                "template": normalize_template(template) if template.strip() else "",
                "mappings": json.dumps(mappings),
            },
        )


def downgrade() -> None:
    """Penormalan template tidak dibalik.

    Keterbalikan penuh menuntut HTML asli tiap template tersimpan, yang
    tidak tersedia pada migrasi ini. Format baru lebih lengkap — penanda
    bagian dan pengaturan tata letak — sehingga template lama yang
    disalin kembali tetap berfungsi.
    """
