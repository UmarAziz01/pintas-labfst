"""Business logic untuk modul surat dinamis.

Modul ini menangani:

* kop surat (letterhead) dan aturan penomoran variabel,
* katalog jenis surat beserta versi template,
* surat: draft, terbitkan (dengan nomor atomik + PDF + QR), cabut,
* Surat Bebas Tanggungan Lab (cek kelayakan + penerbitan),
* luaran penelitian (CRUD + verifikasi),
* penerimaan sampel Form F-06,
* seeding jenis surat bawaan per tenant.

Penomoran memakai counter atomik modul ``lettering`` sehingga penomoran baku
dan penomoran variabel tidak pernah bentrok.
"""

from __future__ import annotations

import hashlib
import logging
import uuid
from dataclasses import dataclass
from dataclasses import field as dataclasses_field
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.exceptions import BadRequestError, ConflictError, NotFoundError
from app.common.utils import format_date_id, generate_qr_token

logger = logging.getLogger(__name__)
from app.core.config import settings
from app.modules.approvals.models import serialize_flow, serialize_step
from app.modules.lettering.service import LetteringService
from app.modules.letters.attachments import (
    attachments_for_service,
    build_attachment_body,
    build_attachment_signatures,
)
from app.modules.letters.filenames import build_letter_filename
from app.modules.letters.letterhead_kop import (
    DEFAULT_KOP_HTML,
    build_letterhead_assets,
)
from app.modules.letters.models import (
    DEFAULT_FORM_F06,
    DEFAULT_LETTER_TYPE_CODES,
    DEFAULT_SURAT_BEBAS_LAB,
    DEFAULT_SURAT_IZIN_PENELITIAN,
    DEFAULT_SURAT_PENGANTAR_PRAKTIKUM,
    RENDER_MODE_HTML,
    STATUS_DRAFT,
    STATUS_ISSUED,
    STATUS_REVOKED,
    DocumentNumberFormat,
    Letter,
    LetterApprovalLog,
    LetterAttachment,
    LetterType,
    LetterTypeVersion,
    ResearchOutput,
    SampleSubmission,
    TenantLetterhead,
    serialize_approval_log,
    serialize_attachment,
    serialize_letter,
    serialize_letter_type,
    serialize_letter_type_version,
    serialize_letterhead,
    serialize_number_format,
    serialize_research_output,
    serialize_sample_submission,
)
from app.modules.letters.numbering import (
    build_context,
    period_key_for,
    render_pattern,
    scope_key_for,
    validate_pattern,
)
from app.modules.letters.pdf_metadata import (
    APPLICATION_NAME,
    apply_pdf_metadata,
    build_metadata,
    merge_pdf_documents,
)
from app.modules.letters.pdf_renderer import (
    PdfRenderError,
    qr_png_bytes,
    render_html,
    render_pdf,
    validate_template,
)
from app.modules.letters.repository import LettersRepository
from app.modules.letters.service_folders import (
    LETTER_TYPE_SERVICE_CODES,
    folder_slug_for_service,
    letter_type_code_for_service,
)
from app.modules.letters.service_templates import (
    HTML_PREVIEW_SAMPLE_DATA,
    SERVICE_LETTER_SPECS,
    slugify_key,
)
from app.modules.letters.template_parts import (
    normalize_template,
    parse_tte_slots,
    render_doc_control,
)
from app.modules.letters.tte import (
    TteLayout,
    TteSlot,
    layout_from_mappings,
    sha256_hex,
    signature_role,
    slot_label,
    tte_anchor,
    tte_qr_payload,
)
from app.modules.letters.weasy_pdf import render_html_to_pdf
from app.modules.service_requests.models import (
    CLEARANCE_SERVICE_CODES,
    ITEM_REJECTED,
    LIABILITY_COMPLETE,
    STATUS_APPROVED,
    STATUS_CANCELLED,
    STATUS_CLOSED,
    STATUS_PENDING_APPROVAL,
    STATUS_PICKED_UP,
    STATUS_REJECTED,
    STATUS_RETURNED,
    STATUS_SUBMITTED,
)
from app.modules.signatures.models import SIGNATURE_TARGET_LETTER

#: Pattern penomoran bawaan bila tenant belum punya format sendiri.
DEFAULT_NUMBER_PATTERN = "{{SEQ}}/Lab-FST/{{DOC_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}"

#: Label status pengajuan layanan untuk halaman verifikasi QR.
_SERVICE_REQUEST_STATUS_LABELS = {
    STATUS_SUBMITTED: "Diajukan",
    STATUS_PENDING_APPROVAL: "Menunggu Persetujuan",
    STATUS_APPROVED: "Disetujui",
    STATUS_PICKED_UP: "Diambil",
    STATUS_RETURNED: "Dikembalikan",
    STATUS_CLOSED: "Selesai",
    STATUS_REJECTED: "Ditolak",
    STATUS_CANCELLED: "Dibatalkan",
}

#: Nama kop surat bawaan.
DEFAULT_LETTERHEAD_NAME = "Kop Surat Laboratorium"

#: Template bawaan tiap jenis surat.
DEFAULT_LETTER_TYPE_SPECS: tuple[dict[str, Any], ...] = (
    {
        "code": DEFAULT_SURAT_IZIN_PENELITIAN,
        "name": "Surat Izin Penelitian",
        "category": "penelitian",
        "form_schema": {
            "type": "object",
            "required": ["applicant_name", "research_title"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Pemohon"},
                "applicant_id": {"type": "string", "title": "NIM / NID"},
                "research_title": {"type": "string", "title": "Judul Penelitian"},
                "laboratory": {"type": "string", "title": "Laboratorium"},
                "start_date": {"type": "string", "title": "Mulai Penelitian"},
                "end_date": {"type": "string", "title": "Selesai Penelitian"},
            },
        },
        "html_template": (
            "<h2>SURAT IZIN PENELITIAN</h2>"
            "<p>Yang bertanda tangan di bawah ini,Nama Pemohon: {{applicant_name}} "
            "({{applicant_id}}),berpermintaan izin melakukan penelitian dengan judul "
            "<strong>{{research_title}}</strong> di {{laboratory}} pada periode "
            "{{start_date}} sampai {{end_date}}.</p>"
            "<p>Demikian surat ini dibuat agar dapat dipergunakan sebagaimana mestinya.</p>"
        ),
    },
    {
        "code": DEFAULT_SURAT_PENGANTAR_PRAKTIKUM,
        "name": "Surat Pengantar Praktikum",
        "category": "praktikum",
        "form_schema": {
            "type": "object",
            "required": ["applicant_name", "course"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Mahasiswa"},
                "applicant_id": {"type": "string", "title": "NIM"},
                "course": {"type": "string", "title": "Mata Kuliah"},
                "class_name": {"type": "string", "title": "Kelas"},
                "schedule": {"type": "string", "title": "Jadwal Praktikum"},
            },
        },
        "html_template": (
            "<h2>SURAT PENGANTAR PRAKTIKUM</h2>"
            "<p>Dengan hormat,Yth. {{laboratory}}</p>"
            "<p>Nama Mahasiswa: {{applicant_name}} ({{applicant_id}}), mata kuliah "
            "{{course}}, kelas {{class_name}}, dijadwalkan pada {{schedule}}.</p>"
            "<p>Surat ini diterbitkan agar mahasiswa dapat hadir mengikuti praktikum.</p>"
        ),
    },
    {
        "code": DEFAULT_SURAT_BEBAS_LAB,
        "name": "Surat Bebas Tanggungan Lab",
        "category": "ketanggungjawaban",
        "form_schema": {
            "type": "object",
            "required": ["applicant_name"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Pemohon"},
                "applicant_id": {"type": "string", "title": "NIM / NID"},
                "statement": {"type": "string", "title": "Pernyataan"},
            },
        },
        "html_template": (
            "<h2>SURAT BEBAS TANGGUNGAN LABORATORIUM</h2>"
            "<p>Yang bertanda tangan di bawah ini,Nama Pemohon: {{applicant_name}} "
            "({{applicant_id}}),dengan ini menyatakan bahwa seluruh kewajiban "
            "terkait penggunaan laboratorium telah dipenuhi dan tidak ada "
            "tanggungan yang tersisa.</p>"
            "<p>Pernyataan ini dibuat dengan sebenarnya untuk dipergunakan "
            "sebagaimana mestinya.</p>"
        ),
    },
    {
        "code": DEFAULT_FORM_F06,
        "name": "Form F-06 Penerimaan Sampel",
        "category": "form",
        "form_schema": {
            "type": "object",
            "required": ["applicant_name", "sample_description"],
            "properties": {
                "applicant_name": {"type": "string", "title": "Nama Pemohon"},
                "applicant_id": {"type": "string", "title": "NIM / NID"},
                "sample_description": {"type": "string", "title": "Deskripsi Sampel"},
                "quantity": {"type": "number", "title": "Jumlah"},
                "unit": {"type": "string", "title": "Satuan"},
            },
        },
        "html_template": (
            "<h2>FORM F-06 PENERIMAAN SAMPEL</h2>"
            "<table>"
            "<tr><td>Nama Pemohon</td><td>{{applicant_name}}</td></tr>"
            "<tr><td>NIM / NID</td><td>{{applicant_id}}</td></tr>"
            "<tr><td>Deskripsi Sampel</td><td>{{sample_description}}</td></tr>"
            "<tr><td>Jumlah</td><td>{{quantity}} {{unit}}</td></tr>"
            "</table>"
        ),
    },
)


def _validate_html_template(html_template: str) -> None:
    """Pastikan template HTML surat bisa dirender Jinja.

    Kesalahan kurung kurawal pada placeholder (`{{field}`) harus tertangkap
    saat admin menyimpan template, bukan saat surat diterbitkan.
    """
    try:
        validate_template(html_template)
    except PdfRenderError as exc:
        raise BadRequestError(str(exc)) from exc


def _now() -> datetime:
    return datetime.now(UTC)


def _parse_datetime(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed


#: Nama dan NIP contoh untuk pratinjau blok tanda tangan.
_PREVIEW_SIGNATURES: dict[str, tuple[str, str]] = {
    "pembimbing": ("Dr. Budi Santoso, M.T.", "NIP. 198001122005011001"),
    "kalab": ("Yuanita Rachmawati, M.Sc.", "NIP. 198808192019032009"),
    "dekan": ("Prof. Dr. H. Abdul Mujib, M.Ag.", "NIP. 196805121994031001"),
    "laboran": ("Siti Aminah, S.Pd.", "NIP. 199003122015032001"),
    "aslab": ("Rizky Pratama, S.T.", "NIP. 199508182020011001"),
}


def _preview_signatures(slots: list[str]) -> dict[str, dict[str, str]]:
    """Contoh penandatangan untuk pratinjau template.

    Tanpa ini blok tanda tangan tidak muncul di pratinjau — admin jadi
    tidak bisa memeriksa tata letaknya (satu baris atau dua baris).
    """
    return {
        slot: {
            "profile_id": "00000000-0000-0000-0000-000000000000",
            "name": name,
            "identifier": identifier,
        }
        for slot, (name, identifier) in (
            (slot, _PREVIEW_SIGNATURES.get(slot, (slot.replace("_", " ").title(), "")))
            for slot in slots
        )
    }


@dataclass(slots=True)
class _TemplateView:
    """Bayangan versi template untuk pratinjau draf.

    Pratinjau boleh memakai template dan pengaturan yang belum disimpan,
    jadi versi tidak selalu berasal dari basis data.
    """

    html_template: str = ""
    template_mappings: dict[str, Any] = dataclasses_field(default_factory=dict)


class LettersService:
    """Service modul surat dinamis."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = LettersRepository(db)
        self.lettering = LetteringService(db)

    # ==================================================== kop surat

    async def list_letterheads(self, tenant_id: uuid.UUID) -> list[dict[str, Any]]:
        rows = await self.repo.list_letterheads(tenant_id)
        return [serialize_letterhead(row) for row in rows]

    async def get_letterhead(
        self, tenant_id: uuid.UUID, letterhead_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_letterhead(tenant_id, letterhead_id)
        if row is None:
            raise NotFoundError("Kop surat tidak ditemukan.")
        return serialize_letterhead(row)

    async def create_letterhead(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        name = (payload.get("name") or "").strip()
        if not name:
            raise BadRequestError("Nama kop surat wajib diisi.")
        row = TenantLetterhead(
            tenant_id=tenant_id,
            name=name,
            level=payload.get("level") or "platform",
            logo_left_url=payload.get("logo_left_url"),
            logo_right_url=payload.get("logo_right_url"),
            watermark_url=payload.get("watermark_url"),
            html_template=payload.get("html_template") or "",
            is_default=bool(payload.get("is_default")),
        )
        self.db.add(row)
        await self.db.flush()
        if row.is_default:
            await self._unset_other_default_letterheads(tenant_id, row.id)
        return serialize_letterhead(row)

    async def update_letterhead(
        self, tenant_id: uuid.UUID, letterhead_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        row = await self.repo.get_letterhead(tenant_id, letterhead_id)
        if row is None:
            raise NotFoundError("Kop surat tidak ditemukan.")
        for field in (
            "name",
            "level",
            "logo_left_url",
            "logo_right_url",
            "watermark_url",
            "html_template",
        ):
            if field in payload and payload[field] is not None:
                setattr(row, field, payload[field])
        if payload.get("is_default") is not None:
            row.is_default = bool(payload["is_default"])
        await self.db.flush()
        if row.is_default:
            await self._unset_other_default_letterheads(tenant_id, row.id)
        return serialize_letterhead(row)

    async def delete_letterhead(
        self, tenant_id: uuid.UUID, letterhead_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_letterhead(tenant_id, letterhead_id)
        if row is None:
            raise NotFoundError("Kop surat tidak ditemukan.")
        row.deleted_at = _now()
        await self.db.flush()
        return {"id": str(row.id), "deleted": True}

    async def _unset_other_default_letterheads(
        self, tenant_id: uuid.UUID, keep_id: uuid.UUID
    ) -> None:
        for other in await self.repo.list_letterheads(tenant_id):
            if other.id != keep_id and other.is_default:
                other.is_default = False
        await self.db.flush()

    # ============================================ format penomoran

    async def list_number_formats(
        self, tenant_id: uuid.UUID, *, only_active: bool = False
    ) -> list[dict[str, Any]]:
        rows = await self.repo.list_number_formats(tenant_id, only_active=only_active)
        return [serialize_number_format(row) for row in rows]

    async def get_number_format(
        self, tenant_id: uuid.UUID, number_format_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_number_format(tenant_id, number_format_id)
        if row is None:
            raise NotFoundError("Format penomoran tidak ditemukan.")
        return serialize_number_format(row)

    async def create_number_format(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        name = (payload.get("name") or "").strip()
        if not name:
            raise BadRequestError("Nama format penomoran wajib diisi.")
        pattern = validate_pattern(payload.get("pattern") or DEFAULT_NUMBER_PATTERN)
        row = DocumentNumberFormat(
            tenant_id=tenant_id,
            name=name,
            pattern=pattern,
            reset_policy=payload.get("reset_policy") or "yearly",
            reset_at_month_day=payload.get("reset_at_month_day"),
            is_active=bool(payload.get("is_active", True)),
        )
        self.db.add(row)
        await self.db.flush()
        return serialize_number_format(row)

    async def update_number_format(
        self, tenant_id: uuid.UUID, number_format_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        row = await self.repo.get_number_format(tenant_id, number_format_id)
        if row is None:
            raise NotFoundError("Format penomoran tidak ditemukan.")
        if payload.get("name"):
            row.name = payload["name"].strip()
        if payload.get("pattern"):
            row.pattern = validate_pattern(payload["pattern"])
        if payload.get("reset_policy"):
            row.reset_policy = payload["reset_policy"]
        if "reset_at_month_day" in payload:
            row.reset_at_month_day = payload["reset_at_month_day"]
        if payload.get("is_active") is not None:
            row.is_active = bool(payload["is_active"])
        await self.db.flush()
        return serialize_number_format(row)

    async def delete_number_format(
        self, tenant_id: uuid.UUID, number_format_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_number_format(tenant_id, number_format_id)
        if row is None:
            raise NotFoundError("Format penomoran tidak ditemukan.")
        row.deleted_at = _now()
        await self.db.flush()
        return {"id": str(row.id), "deleted": True}

    async def preview_number(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Pratinjau nomor surat tanpa mengalokasikan counter."""
        pattern = validate_pattern(payload.get("pattern") or DEFAULT_NUMBER_PATTERN)
        on_date = date.today()
        if payload.get("date"):
            try:
                on_date = date.fromisoformat(payload["date"])
            except ValueError:
                raise BadRequestError("Tanggal tidak valid (format YYYY-MM-DD).")
        tenant_code = payload.get("tenant_code") or await self.repo.get_tenant_code(
            tenant_id
        )
        fmt = await self.repo.get_default_number_format(tenant_id)
        scope = scope_key_for(payload.get("doc_code"), fmt.name if fmt else None)
        period = period_key_for(
            fmt.reset_policy if fmt else "yearly",
            reset_at_month_day=fmt.reset_at_month_day if fmt else None,
        )
        seq = payload.get("seq")
        if seq is None:
            seq = await self.lettering.peek_scope_number(tenant_id, scope, period)
        context = build_context(
            seq=int(seq),
            doc_code=payload.get("doc_code"),
            unit_code=payload.get("unit_code"),
            tenant_code=tenant_code,
            on_date=on_date,
        )
        return {
            "pattern": pattern,
            "context": context,
            "letter_no": render_pattern(pattern, context),
            "scope_key": scope,
            "period_key": period,
        }

    # ================================================== jenis surat

    async def list_letter_types(
        self, tenant_id: uuid.UUID, *, only_active: bool = False
    ) -> list[dict[str, Any]]:
        rows = await self.repo.list_letter_types(tenant_id, only_active=only_active)
        return [serialize_letter_type(row) for row in rows]

    async def letter_type_overview(self, tenant_id: uuid.UUID) -> dict[str, Any]:
        """Ringkasan konfigurasi jenis surat untuk halaman admin.

        Mengembalikan tiap jenis surat beserta kode layanan (segmen penomoran),
        alur persetujuan yang dipakai, dan nomor surat berikutnya. Admin
        memakai data ini untuk memastikan penomoran dan alur persetujuan tiap
        jenis surat sudah benar.
        """
        rows = await self.repo.list_letter_types(tenant_id)
        service_types = await self.repo.list_service_types(tenant_id)
        flows = await self.repo.list_approval_flows(tenant_id, include_inactive=True)
        steps = await self.repo.list_approval_steps(
            tenant_id, [flow.id for flow in flows]
        )
        steps_by_flow: dict[uuid.UUID, list[dict[str, Any]]] = {}
        for step in steps:
            steps_by_flow.setdefault(step.flow_id, []).append(serialize_step(step))
        flow_by_id = {flow.id: flow for flow in flows}
        service_type_by_code = {row.code: row for row in service_types}

        items: list[dict[str, Any]] = []
        for row in rows:
            service_code = await self._resolve_letter_type_service_code(
                tenant_id, row
            )
            service_type = service_type_by_code.get(service_code) if service_code else None
            flow_id = row.approval_flow_id or (
                service_type.approval_flow_id if service_type else None
            )
            flow = flow_by_id.get(flow_id) if flow_id else None
            items.append(
                {
                    **serialize_letter_type(row),
                    "service_code": service_code,
                    "service_label": service_type.label if service_type else None,
                    "approval_flow": (
                        serialize_flow(flow, steps=steps_by_flow.get(flow.id, []))
                        if flow
                        else None
                    ),
                    "approval_flow_source": (
                        "letter_type"
                        if row.approval_flow_id
                        else ("service_type" if flow_id else None)
                    ),
                    "next_letter_no": await self._preview_letter_no(tenant_id, row),
                }
            )

        return {
            "letter_types": items,
            "service_types": [
                {
                    "code": row.code,
                    "label": row.label,
                    "category": row.category,
                    "sub_type": row.sub_type,
                    "approval_flow_id": (
                        str(row.approval_flow_id) if row.approval_flow_id else None
                    ),
                }
                for row in service_types
            ],
            "approval_flows": [
                serialize_flow(flow, steps=steps_by_flow.get(flow.id, []))
                for flow in flows
            ],
        }

    async def get_letter_type(
        self, tenant_id: uuid.UUID, letter_type_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_letter_type(tenant_id, letter_type_id)
        if row is None:
            raise NotFoundError("Jenis surat tidak ditemukan.")
        return serialize_letter_type(row)

    async def create_letter_type(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        code = (payload.get("code") or "").strip().upper()
        name = (payload.get("name") or "").strip()
        if not code:
            raise BadRequestError("Kode jenis surat wajib diisi.")
        if not name:
            raise BadRequestError("Nama jenis surat wajib diisi.")
        existing = await self.repo.get_letter_type_by_code(tenant_id, code)
        if existing is not None:
            raise ConflictError(f"Kode jenis surat '{code}' sudah dipakai.")
        service_code = self._clean_service_code(payload.get("service_code"))
        approval_flow_id = await self._resolve_approval_flow_id(
            tenant_id, payload.get("approval_flow_id"), service_code
        )
        row = LetterType(
            tenant_id=tenant_id,
            code=code,
            name=name,
            category=payload.get("category") or "umum",
            requires_approval=bool(payload.get("requires_approval", True)),
            is_active=bool(payload.get("is_active", True)),
            letterhead_id=payload.get("letterhead_id"),
            number_format_id=payload.get("number_format_id"),
            service_code=service_code,
            approval_flow_id=approval_flow_id,
        )
        self.db.add(row)
        await self.db.flush()
        return serialize_letter_type(row)

    async def update_letter_type(
        self, tenant_id: uuid.UUID, letter_type_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        row = await self.repo.get_letter_type(tenant_id, letter_type_id)
        if row is None:
            raise NotFoundError("Jenis surat tidak ditemukan.")
        for field in ("name", "category"):
            if payload.get(field):
                setattr(row, field, payload[field])
        for field in ("requires_approval", "is_active"):
            if payload.get(field) is not None:
                setattr(row, field, bool(payload[field]))
        for field in ("letterhead_id", "number_format_id", "approval_flow_id"):
            if field in payload:
                setattr(row, field, payload[field])
        if "service_code" in payload:
            row.service_code = self._clean_service_code(payload.get("service_code"))
            row.approval_flow_id = await self._resolve_approval_flow_id(
                tenant_id,
                payload.get("approval_flow_id"),
                row.service_code,
                fallback=row.approval_flow_id,
            )
        await self.db.flush()
        return serialize_letter_type(row)

    @staticmethod
    def _clean_service_code(value: Any) -> str | None:
        """Normalisasi kode layanan (segmen penomoran) jenis surat."""
        code = str(value or "").strip().upper()
        return code or None

    async def _resolve_approval_flow_id(
        self,
        tenant_id: uuid.UUID,
        approval_flow_id: Any,
        service_code: str | None,
        *,
        fallback: uuid.UUID | None = None,
    ) -> uuid.UUID | None:
        """Tentukan alur persetujuan untuk sebuah jenis surat.

        Alur yang dipilih admin pada jenis surat selalu menang. Bila kosong,
        alur diambil dari jenis layanan yang memakai kode layanan tersebut —
        sehingga surat dan pengajuannya memakai alur persetujuan yang sama.
        """
        if approval_flow_id:
            return uuid.UUID(str(approval_flow_id))
        if service_code:
            for service_type in await self.repo.list_service_types(tenant_id):
                if (service_type.code or "").strip().upper() != service_code:
                    continue
                if service_type.approval_flow_id:
                    return service_type.approval_flow_id
                break
        return fallback

    async def delete_letter_type(
        self, tenant_id: uuid.UUID, letter_type_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_letter_type(tenant_id, letter_type_id)
        if row is None:
            raise NotFoundError("Jenis surat tidak ditemukan.")
        row.deleted_at = _now()
        await self.db.flush()
        return {"id": str(row.id), "deleted": True}

    # ------------------------------------------------------------ versi

    async def list_versions(
        self, tenant_id: uuid.UUID, letter_type_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        letter_type = await self.repo.get_letter_type(tenant_id, letter_type_id)
        if letter_type is None:
            raise NotFoundError("Jenis surat tidak ditemukan.")
        rows = await self.repo.list_versions(tenant_id, letter_type_id)
        return [serialize_letter_type_version(row) for row in rows]

    async def get_version(
        self, tenant_id: uuid.UUID, version_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_version(tenant_id, version_id)
        if row is None:
            raise NotFoundError("Versi jenis surat tidak ditemukan.")
        return serialize_letter_type_version(row)

    async def create_version(
        self, tenant_id: uuid.UUID, letter_type_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Buat versi baru; nomor versi naik otomatis."""
        letter_type = await self.repo.get_letter_type(tenant_id, letter_type_id)
        if letter_type is None:
            raise NotFoundError("Jenis surat tidak ditemukan.")
        html_template = normalize_template(payload.get("html_template") or "")
        _validate_html_template(html_template)
        next_version = await self.repo.max_version(tenant_id, letter_type_id) + 1
        row = LetterTypeVersion(
            tenant_id=tenant_id,
            letter_type_id=letter_type_id,
            version=next_version,
            form_schema=payload.get("form_schema") or {},
            html_template=html_template,
            change_note=payload.get("change_note"),
            is_published=bool(payload.get("is_published", False)),
            template_mappings=payload.get("template_mappings") or {},
        )
        self.db.add(row)
        await self.db.flush()
        if row.is_published:
            await self._unpublish_other_versions(tenant_id, letter_type_id, row.id)
        return serialize_letter_type_version(row)

    async def update_version(
        self, tenant_id: uuid.UUID, version_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        row = await self.repo.get_version(tenant_id, version_id)
        if row is None:
            raise NotFoundError("Versi jenis surat tidak ditemukan.")
        if payload.get("form_schema") is not None:
            row.form_schema = payload["form_schema"]
        if payload.get("html_template") is not None:
            normalized = normalize_template(payload["html_template"])
            _validate_html_template(normalized)
            row.html_template = normalized
            # Template HTML adalah jalur render utama. Begitu admin
            # mengedit template HTML, versi ini harus dirender dari HTML.
            row.render_mode = RENDER_MODE_HTML
        if payload.get("change_note") is not None:
            row.change_note = payload["change_note"]
        if payload.get("is_published") is not None:
            row.is_published = bool(payload["is_published"])
        if payload.get("template_mappings") is not None:
            mappings = dict(row.template_mappings or {})
            mappings.update(payload["template_mappings"])
            row.template_mappings = mappings
        await self.db.flush()
        if row.is_published:
            await self._unpublish_other_versions(tenant_id, row.letter_type_id, row.id)
        return serialize_letter_type_version(row)

    async def publish_version(
        self, tenant_id: uuid.UUID, version_id: uuid.UUID
    ) -> dict[str, Any]:
        """Terbitkan satu versi; versi lain pada jenis surat yang sama menjadi draft."""
        row = await self.repo.get_version(tenant_id, version_id)
        if row is None:
            raise NotFoundError("Versi jenis surat tidak ditemukan.")
        row.is_published = True
        await self.db.flush()
        await self._unpublish_other_versions(tenant_id, row.letter_type_id, row.id)
        return serialize_letter_type_version(row)

    async def _unpublish_other_versions(
        self, tenant_id: uuid.UUID, letter_type_id: uuid.UUID, keep_id: uuid.UUID
    ) -> None:
        for other in await self.repo.list_versions(tenant_id, letter_type_id):
            if other.id != keep_id and other.is_published:
                other.is_published = False
        await self.db.flush()

    async def _preview_letter_no(
        self, tenant_id: uuid.UUID, letter_type: LetterType | None
    ) -> str:
        """Nomor surat berikutnya untuk pratinjau.

        Jenis surat yang punya kode layanan memakai nomor berikutnya dari
        segmen penomoran kode layanan tersebut, sehingga pratinjau memakai
        kode dan urutan yang sama dengan surat yang benar-benar terbit.
        Jenis surat tanpa kode layanan memakai pola variabel tenant.
        """
        if letter_type is None:
            return ""
        service_code = await self._resolve_letter_type_service_code(tenant_id, letter_type)
        today = date.today()
        if service_code:
            preview = await self.lettering.preview_next(
                tenant_id, service_code, today.year, month=today.month
            )
            return preview["next_letter_no"]

        number_format = None
        if letter_type.number_format_id:
            number_format = await self.repo.get_number_format(
                tenant_id, letter_type.number_format_id
            )
        if number_format is None:
            number_format = await self.repo.get_default_number_format(tenant_id)
        if number_format is None:
            pattern = DEFAULT_NUMBER_PATTERN
            reset_policy = "yearly"
            reset_at_month_day = None
            format_name = "default"
        else:
            pattern = number_format.pattern
            reset_policy = number_format.reset_policy
            reset_at_month_day = number_format.reset_at_month_day
            format_name = number_format.name

        scope = scope_key_for(letter_type.code, format_name)
        period = period_key_for(
            reset_policy, today=today, reset_at_month_day=reset_at_month_day
        )
        seq = await self.lettering.peek_scope_number(tenant_id, scope, period)
        context = build_context(
            seq=seq,
            doc_code=letter_type.code,
            unit_code=None,
            tenant_code=await self.repo.get_tenant_code(tenant_id),
            on_date=today,
        )
        return render_pattern(pattern, context)

    async def _resolve_letter_type_service_code(
        self, tenant_id: uuid.UUID, letter_type: LetterType
    ) -> str | None:
        """Kode layanan (segmen penomoran) milik sebuah jenis surat.

        Nilai yang disetel admin pada jenis surat menang; bila kosong, pakai
        pemetaan bawaan sistem.
        """
        if letter_type.service_code:
            return letter_type.service_code.strip().upper()
        mapped = LETTER_TYPE_SERVICE_CODES.get(letter_type.code)
        return mapped.strip().upper() if mapped else None

    async def preview_html_pdf(
        self,
        tenant_id: uuid.UUID,
        version_id: uuid.UUID,
        html_template: str | None = None,
        body_data: dict[str, Any] | None = None,
        template_mappings: dict[str, Any] | None = None,
    ) -> bytes:
        """Render PDF pratinjau dari template HTML dengan data contoh.

        Template yang belum tersimpan boleh ikut dipratinjau — panel editor
        mengirim draf yang sedang diketik agar admin langsung melihat
        hasilnya tanpa menyimpan dulu. Pengaturan tata letak tanda tangan
        dan blok kendali dokumen juga boleh dikirim sebagai draf.
        """
        row = await self.repo.get_version(tenant_id, version_id)
        if row is None:
            raise NotFoundError("Versi jenis surat tidak ditemukan.")

        template = html_template if html_template is not None else (row.html_template or "")
        if not template.strip():
            raise BadRequestError("Versi ini belum memiliki template HTML.")
        _validate_html_template(template)

        mappings = dict(row.template_mappings or {})
        if template_mappings:
            mappings.update(template_mappings)
        preview_version = _TemplateView(template, mappings)

        letter_type = await self.repo.get_letter_type(tenant_id, row.letter_type_id)
        letterhead = await self.repo.get_default_letterhead(tenant_id)
        if letter_type is not None and letter_type.letterhead_id:
            letterhead = (
                await self.repo.get_letterhead(tenant_id, letter_type.letterhead_id)
            ) or letterhead

        values: dict[str, Any] = {
            **HTML_PREVIEW_SAMPLE_DATA,
            **(body_data or {}),
        }
        letter_no = str(
            (body_data or {}).get("letter_no")
            or await self._preview_letter_no(tenant_id, letter_type)
        )
        values["letter_no"] = letter_no
        # Contoh penandatangan supaya blok tanda tangan terlihat di pratinjau.
        values.setdefault("signatures", _preview_signatures(parse_tte_slots(template)))
        tte_slots = await self._build_tte_slots(
            tenant_id,
            preview_version,
            values,
            None,
            verify_url=self.build_verify_url("pratinjau"),
            issued_date=values.get("issued_date"),
        )
        try:
            rendered = await self._render_letter(
                html_template=template,
                body_data=values,
                letterhead=letterhead,
                letter_no=letter_no,
                doc_code=str(values.get("doc_code") or "SAMPLE"),
                verify_url=self.build_verify_url("pratinjau"),
                printed_at=_now(),
                tenant_name=await self.repo.get_tenant_name(tenant_id),
                tte_slots=tte_slots,
                version=preview_version,
            )
        except PdfRenderError as exc:
            raise BadRequestError(str(exc)) from exc
        return rendered.pdf_bytes

    async def _store_asset(
        self,
        *,
        tenant_id: uuid.UUID,
        tenant_slug: str | None,
        current_user: Any,
        filename: str,
        data: bytes,
        content_type: str = "image/png",
    ) -> uuid.UUID | None:
        """Simpan berkas gambar ke object storage tenant."""
        if current_user is None or not data:
            return None
        if not tenant_slug:
            tenant_slug = await self.repo.get_tenant_slug(tenant_id)
        if not tenant_slug:
            return None
        try:
            from app.modules.storage.service import StorageService

            folder_id = await self.repo.get_storage_folder_by_path(
                tenant_id, "letters", "templates"
            )
            storage = StorageService(self.db)
            uploaded = await storage.upload(
                tenant_id,
                tenant_slug,
                filename=filename,
                content_type=content_type,
                data=data,
                folder_id=folder_id,
                visibility=None,
                is_web_asset=False,
                asset_category="letters",
                current_user=current_user,
            )
            return uuid.UUID(str(uploaded["id"]))
        except Exception:  # noqa: BLE001 - kegagalan simpan dilaporkan ke pemanggil
            return None

    async def _read_object(
        self, tenant_id: uuid.UUID, object_id: uuid.UUID
    ) -> bytes | None:
        """Baca isi objek dari object storage (gambar atau lampiran)."""
        try:
            from app.core.storage import storage_client
            from app.modules.storage.repository import StorageRepository

            obj = await StorageRepository(self.db).get_object(tenant_id, object_id)
            if obj is None:
                return None
            return storage_client.read_bytes(obj.object_key, bucket=obj.bucket)
        except Exception:  # noqa: BLE001 - file hilang tidak boleh menggagalkan surat
            return None

    # ======================================================== surat

    async def _generate_unique_qr_token(self, tenant_id: uuid.UUID) -> str:
        """Token QR kriptografis dan unik per tenant."""
        for _ in range(10):
            token = generate_qr_token(24)
            if not await self.repo.qr_token_exists(tenant_id, token):
                return token
        raise ConflictError("Gagal membuat token QR unik. Silakan coba lagi.")

    async def create_letter(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        letter_type = await self.repo.get_letter_type(tenant_id, payload["letter_type_id"])
        if letter_type is None:
            raise NotFoundError("Jenis surat tidak ditemukan.")

        version_id = payload.get("letter_type_version_id")
        if version_id:
            version = await self.repo.get_version(tenant_id, version_id)
            if version is None or version.letter_type_id != letter_type.id:
                raise BadRequestError("Versi surat tidak sesuai dengan jenis surat.")
        else:
            version = await self.repo.get_published_version(tenant_id, letter_type.id)
            if version is None:
                raise BadRequestError(
                    f"Jenis surat '{letter_type.code}' belum memiliki versi yang diterbitkan."
                )

        row = Letter(
            tenant_id=tenant_id,
            letter_type_id=letter_type.id,
            letter_type_version_id=version.id,
            subject=payload.get("subject"),
            doc_code=payload.get("doc_code"),
            recipients=payload.get("recipients") or [],
            body_data=payload.get("body_data") or {},
            status=STATUS_DRAFT,
            qr_token=await self._generate_unique_qr_token(tenant_id),
            source_service_request_id=payload.get("source_service_request_id"),
            related_letter_type_id=payload.get("related_letter_type_id"),
            letterhead_id=letter_type.letterhead_id,
        )
        self.db.add(row)
        await self.db.flush()
        return serialize_letter(row)

    async def pdf_bytes_for_service_request(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> bytes | None:
        """Byte PDF surat yang dibuat dari sebuah pengajuan layanan."""
        rows = await self.repo.list_letters_by_service_request(tenant_id, request_id)
        for row in rows:
            if row.status != STATUS_ISSUED or not row.pdf_object_id:
                continue
            data = await self._read_object(tenant_id, row.pdf_object_id)
            if data:
                return data
        return None

    async def issue_for_service_request(
        self,
        tenant_id: uuid.UUID,
        request: Any,
        *,
        actors: list[dict[str, Any]] | None = None,
        tenant_slug: str | None = None,
        room_name: str | None = None,
        current_user: Any = None,
    ) -> dict[str, Any] | None:
        """Terbitkan surat pengikut sebuah pengajuan layanan.

        Surat diambil dari jenis surat yang cocok dengan kode layanan; bila
        sudah ada surat untuk pengajuan ini, surat itu yang dipakai. Para
        approver yang sudah menandatangani digital disisipkan ke slot tanda
        tangan pada template.

        Mengembalikan ``None`` bila tenant belum punya jenis surat untuk
        layanan tersebut — pengajuan tetap berlaku, hanya suratnya belum
        ada.
        """
        rows = await self.repo.list_letters_by_service_request(tenant_id, request.id)
        row = rows[0] if rows else None

        if row is None:
            letter_type, version = await self._resolve_service_letter_type(
                tenant_id, request.service_code
            )
            if letter_type is None or version is None:
                logger.warning(
                    "Tidak ada jenis surat terbit untuk layanan %s (pengajuan %s)",
                    request.service_code,
                    getattr(request, "ticket_code", None),
                )
                return None
            body_data = await self._service_request_body_data(request, room_name)
            created = await self.create_letter(
                tenant_id,
                {
                    "letter_type_id": letter_type.id,
                    "letter_type_version_id": version.id,
                    "subject": request.title or request.service_label,
                    "recipients": [],
                    "body_data": body_data,
                    "source_service_request_id": request.id,
                },
            )
            row = await self.repo.get_letter(tenant_id, uuid.UUID(str(created["id"])))
            if row is None:
                return None
        elif row.status == STATUS_ISSUED:
            return serialize_letter(row)

        version = await self.repo.get_version(tenant_id, row.letter_type_version_id)
        body_data = dict(row.body_data or {})
        body_data.update(await self._service_request_body_data(request, room_name))
        if version is not None:
            body_data["signatures"] = self._signature_body_data(version, actors or [])
        row.body_data = body_data
        await self.db.flush()
        issued = await self.issue_letter(
            tenant_id,
            row.id,
            {"body_data": body_data},
            tenant_slug=tenant_slug,
            current_user=current_user,
            letter_no=request.letter_no or None,
        )
        return issued

    async def _resolve_service_letter_type(
        self, tenant_id: uuid.UUID, service_code: str | None
    ) -> tuple[Any, Any]:
        """Cari jenis surat (+ versi terbit) untuk sebuah kode layanan.

        Urutan pencarian:

        1. Kode jenis surat bawaan modul (mis. ``SURAT_PENELITIAN_MAHASISWA_FST``).
        2. Jenis surat lain di tenant yang terhubung ke kode layanan yang sama —
           dipakai bila kode bawaan tidak ada di tenant, mis. karena jenis
           surat sudah diganti kodenya atau di-seed ulang.

        Mengembalikan ``(None, None)`` bila tenant tidak punya jenis surat
        terbit untuk layanan tersebut.
        """
        if not service_code:
            return None, None

        preferred_code = letter_type_code_for_service(service_code)
        if preferred_code:
            letter_type = await self.repo.get_letter_type_by_code(tenant_id, preferred_code)
            if letter_type is not None:
                version = await self.repo.get_published_version(tenant_id, letter_type.id)
                if version is not None:
                    return letter_type, version

        for letter_type in await self.repo.list_letter_types_by_service_code(
            tenant_id, service_code
        ):
            if letter_type.code == preferred_code:
                continue
            version = await self.repo.get_published_version(tenant_id, letter_type.id)
            if version is not None:
                logger.info(
                    "Kode jenis surat bawaan %s tidak ada; memakai %s untuk layanan %s",
                    preferred_code,
                    letter_type.code,
                    service_code,
                )
                return letter_type, version
        return None, None

    async def _service_request_body_data(
        self, request: Any, room_name: str | None = None
    ) -> dict[str, Any]:
        """Data pengajuan yang mengisi placeholder surat."""
        item_rows = await self._service_request_item_rows(request)
        scheduled_time = ""
        if request.scheduled_start and request.scheduled_end:
            scheduled_time = (
                f"{request.scheduled_start.strftime('%H:%M')} - "
                f"{request.scheduled_end.strftime('%H:%M')}"
            )
        elif request.scheduled_start:
            scheduled_time = request.scheduled_start.strftime("%H:%M")
        practicum = await self._practicum_body_data(request, scheduled_time)
        return {
            "applicant_name": request.applicant_name,
            "applicant_id": request.applicant_id,
            "applicant_org": request.applicant_org,
            "applicant_email": request.applicant_email,
            "applicant_phone": request.applicant_phone,
            "title": request.title,
            "ticket_code": request.ticket_code,
            "letter_no": request.letter_no,
            "ticket_letter_no": request.letter_no,
            "service_label": request.service_label,
            "service_code": request.service_code,
            "room_name": room_name or practicum.get("practicum_room"),
            "scheduled_date": (
                request.scheduled_date.isoformat() if request.scheduled_date else None
            ),
            "scheduled_time": scheduled_time or None,
            "items_summary": ", ".join(
                f"{row['name']} x{row['quantity']}" for row in item_rows
            )
            or None,
            #: Baris item siap dirender sebagai tabel pada template.
            "items_rows": item_rows,
            #: Jumlah revisi pengajuan yang sudah masuk ke surat.
            "revision_no": getattr(request, "revision_no", 0) or 0,
            "verifier_name": request.verifier_name,
            "verifier_nip": request.verifier_nip,
            #: Waktu pengajuan disetujui — dipakai footer "Disahkan pada".
            "approved_at": (
                request.approved_at.isoformat() if request.approved_at else None
            ),
            **(practicum),
        }

    async def _practicum_body_data(
        self, request: Any, scheduled_time: str
    ) -> dict[str, Any]:
        """Data acara praktikum yang mengisi placeholder surat.

        Pengajuan praktikum menyimpan id acara, kelas, dan daftar asprak
        pilihan pemohon pada ``form_data``. Dari situ surat diisi dengan mata
        kuliah, unit laboratorium, dan nama asprak yang mendampingi.
        """
        form_data = getattr(request, "form_data", None) or {}
        course_id = form_data.get("praktikum_acara_id")
        if not course_id:
            return {}
        try:
            from app.modules.practicums.service import PracticumService

            course = await PracticumService(self.db).get_course(
                request.tenant_id, uuid.UUID(str(course_id))
            )
        except (ValueError, NotFoundError):
            return {}

        asprak = course.get("asprak") or []
        chosen = form_data.get("asprak_praktikum") or []
        chosen_names = [str(name) for name in chosen if str(name).strip()]
        if not chosen_names:
            chosen_names = [str(item.get("full_name")) for item in asprak]

        schedule = ""
        if request.scheduled_date:
            schedule = request.scheduled_date.isoformat()
            if scheduled_time:
                schedule = f"{schedule}, {scheduled_time}"

        return {
            #: Mata kuliah — nama mapel yang dipakai acara ini.
            "course": course.get("subject_name") or course.get("title"),
            #: Kelas yang dipilih pemohon.
            "class_name": form_data.get("kelas_praktikum"),
            #: Nama unit laboratorium (mis. "Sistem Informasi Laboratory").
            "laboratory": course.get("org_unit_name"),
            #: Nama ruang yang dipakai acara ini.
            "practicum_room": course.get("rooms")[0].get("name")
            if course.get("rooms")
            else None,
            #: Asisten praktikum yang mendampingi acara.
            "asprak_names": ", ".join(chosen_names) or None,
            #: Jadwal lengkap praktikum — tanggal dan jam.
            "schedule": schedule or None,
        }

    async def _service_request_item_rows(self, request: Any) -> list[dict[str, Any]]:
        """Baris alat/bahan pada sebuah pengajuan.

        Item yang ditolak otomatis (stok pool habis) tidak masuk ke surat —
        pemohon sudah diberi tahu lewat email dan timeline.
        """
        from sqlalchemy import select

        from app.modules.service_requests.models import ServiceRequestItem

        stmt = (
            select(
                ServiceRequestItem.item_name,
                ServiceRequestItem.quantity,
                ServiceRequestItem.unit,
                ServiceRequestItem.origin,
                ServiceRequestItem.revision_no,
                ServiceRequestItem.status,
            )
            .where(
                ServiceRequestItem.tenant_id == request.tenant_id,
                ServiceRequestItem.request_id == request.id,
            )
            .order_by(ServiceRequestItem.created_at)
        )
        rows = (await self.db.execute(stmt)).all()
        return [
            {
                "name": name,
                "quantity": f"{float(quantity):g}",
                "unit": unit or "",
                "origin": origin or "initial",
                "revision_no": revision_no or 0,
            }
            for name, quantity, unit, origin, revision_no, status in rows
            if status != ITEM_REJECTED
        ]

    async def _service_request_items(self, request: Any) -> list[str]:
        """Ringkasan alat/bahan yang diminta pada sebuah pengajuan."""
        rows = await self._service_request_item_rows(request)
        return [f"{row['name']} x{row['quantity']}" for row in rows]

    def _signature_body_data(
        self, version: Any, actors: list[dict[str, Any]]
    ) -> dict[str, Any]:
        """Pasangkan profil tanda tangan approver ke slot pada template.

        Slot diambil dari ``template_mappings["signature_slots"]``. Approver
        dicocokkan ke slot lewat peran yang ia pegangi, jadi tahap yang
        dilewati — misalnya pengajuan tanpa pembimbing — tidak menggeser
        tanda tangan approver berikutnya ke slot yang salah. Approver yang
        tidak punya slot tersisa tidak bisa ditambahkan.
        """
        slots = self._signature_slots(version)
        by_slot: dict[str, dict[str, Any]] = {}
        leftovers: list[dict[str, Any]] = []
        for actor in actors:
            slot = str(actor.get("slot") or "")
            if slot and slot in slots and slot not in by_slot:
                by_slot[slot] = actor
            else:
                leftovers.append(actor)

        signatures: dict[str, Any] = {}
        for slot in slots:
            actor = by_slot.get(slot)
            if actor is None:
                if not leftovers:
                    continue
                actor = leftovers.pop(0)
            profile_id = actor.get("profile_id")
            if not profile_id:
                continue
            signatures[slot] = {
                "profile_id": str(profile_id),
                # Kebijakan TTE: tidak ada tanda tangan basah/gambar statis —
                # setiap penandatangan memakai QR Code ke halaman verifikasi.
                "mode": actor.get("mode") or "qr",
                "name": actor.get("name"),
                "identifier": actor.get("identifier"),
            }
        return signatures

    @staticmethod
    def _signature_slots(version: Any) -> list[str]:
        """Urutan slot tanda tangan pada sebuah versi template.

        Urutan disimpan sebagai daftar karena kolom JSONB tidak menjaga
        urutan kunci objek — tanpa itu slot bisa tertukar antar approver.
        """
        mappings = version.template_mappings or {}
        slots = mappings.get("signature_slots")
        if isinstance(slots, list) and slots:
            return [str(slot) for slot in slots]
        return [str(slot) for slot in (mappings.get("signatures") or {}).values()]

    async def get_letter(
        self, tenant_id: uuid.UUID, letter_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_letter(tenant_id, letter_id)
        if row is None:
            raise NotFoundError("Surat tidak ditemukan.")
        attachments = await self.repo.list_attachments(tenant_id, letter_id)
        return serialize_letter(
            row, attachments=[serialize_attachment(a) for a in attachments]
        )

    async def list_letters(
        self,
        tenant_id: uuid.UUID,
        *,
        status: str | None = None,
        letter_type_id: uuid.UUID | None = None,
        letter_type_code: str | None = None,
        search: str | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_letters(
            tenant_id,
            status=status,
            letter_type_id=letter_type_id,
            letter_type_code=letter_type_code,
            search=search,
            limit=per_page,
            offset=(page - 1) * per_page,
        )
        return [serialize_letter(row) for row in rows], total

    async def update_letter(
        self, tenant_id: uuid.UUID, letter_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        row = await self.repo.get_letter(tenant_id, letter_id)
        if row is None:
            raise NotFoundError("Surat tidak ditemukan.")
        if row.status != STATUS_DRAFT:
            raise BadRequestError("Surat yang sudah terbit tidak dapat diubah.")
        if payload.get("subject") is not None:
            row.subject = payload["subject"]
        if payload.get("recipients") is not None:
            row.recipients = payload["recipients"]
        if payload.get("body_data") is not None:
            row.body_data = payload["body_data"]
        if payload.get("letter_type_version_id"):
            version = await self.repo.get_version(tenant_id, payload["letter_type_version_id"])
            if version is None:
                raise BadRequestError("Versi surat tidak ditemukan.")
            row.letter_type_version_id = version.id
        if "related_letter_type_id" in payload:
            row.related_letter_type_id = payload["related_letter_type_id"]
        if "source_service_request_id" in payload:
            request_id = payload["source_service_request_id"]
            if request_id is not None:
                request = await self.repo.get_service_request(tenant_id, request_id)
                if request is None:
                    raise BadRequestError("Pengajuan layanan tidak ditemukan.")
            row.source_service_request_id = request_id
        await self.db.flush()
        return serialize_letter(row)

    async def delete_letter(
        self, tenant_id: uuid.UUID, letter_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_letter(tenant_id, letter_id)
        if row is None:
            raise NotFoundError("Surat tidak ditemukan.")
        if row.status == STATUS_ISSUED:
            raise BadRequestError("Surat yang sudah terbit tidak dapat dihapus; cabut saja.")
        row.deleted_at = _now()
        await self.db.flush()
        return {"id": str(row.id), "deleted": True}

    # --------------------------------------- pratinjau & simpan sebagai template

    async def preview_letter(
        self,
        tenant_id: uuid.UUID,
        letter_id: uuid.UUID,
        body_data: dict[str, Any] | None = None,
    ) -> bytes:
        """Render PDF pratinjau surat tanpa menyimpan apa pun ke storage.

        Draf boleh dipratinjau. Nomor surat memakai nomor draf bila sudah
        ada; bila belum, dipakai nomor contoh supaya tata letak tetap terbaca.
        """
        row = await self.repo.get_letter(tenant_id, letter_id)
        if row is None:
            raise NotFoundError("Surat tidak ditemukan.")
        letter_type = await self.repo.get_letter_type(tenant_id, row.letter_type_id)
        version = await self.repo.get_version(tenant_id, row.letter_type_version_id)
        if letter_type is None or version is None:
            raise NotFoundError("Jenis atau versi surat tidak ditemukan.")

        values = {**(row.body_data or {}), **(body_data or {})}
        letter_no = row.letter_no or await self._preview_letter_no(tenant_id, letter_type)
        verify_url = self.build_verify_url(row.qr_token)

        pdf: bytes | None = None
        letterhead = await self._resolve_letterhead(tenant_id, letter_type, row)
        tte_slots = await self._build_tte_slots(
            tenant_id,
            version,
            values,
            None,
            verify_url=verify_url,
            issued_date=values.get("issued_date"),
        )
        try:
            rendered = await self._render_letter(
                html_template=version.html_template or "",
                body_data=values,
                letterhead=letterhead,
                letter_no=letter_no,
                doc_code=row.doc_code or letter_type.code,
                verify_url=verify_url,
                printed_at=_now(),
                tenant_name=await self.repo.get_tenant_name(tenant_id),
                tte_slots=tte_slots,
                version=version,
            )
            pdf = rendered.pdf_bytes
        except PdfRenderError:
            pdf = None

        if not pdf:
            raise BadRequestError(
                "Pratinjau tidak dapat dirender. Periksa template atau konfigurasi server."
            )
        return pdf

    async def save_letter_as_template(
        self, tenant_id: uuid.UUID, letter_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Simpan surat sebagai template yang bisa diedit lalu dipakai ulang.

        Template turunan membawa template HTML versi asal. Skema
        formulir diturunkan dari isian surat, dan nilai yang sudah terisi
        disimpan sebagai nilai awal form. Versi baru tidak langsung
        diterbitkan — admin memverifikasinya di Konfigurasi Surat dulu.
        """
        row = await self.repo.get_letter(tenant_id, letter_id)
        if row is None:
            raise NotFoundError("Surat tidak ditemukan.")
        source_type = await self.repo.get_letter_type(tenant_id, row.letter_type_id)
        source_version = await self.repo.get_version(tenant_id, row.letter_type_version_id)
        if source_type is None or source_version is None:
            raise NotFoundError("Jenis atau versi surat tidak ditemukan.")

        name = (payload.get("name") or "").strip()
        if not name:
            raise BadRequestError("Nama template wajib diisi.")

        form_schema = self._form_schema_from_letter(source_version, row.body_data or {})
        change_note = (
            (payload.get("change_note") or "").strip()
            or f"Template turunan dari surat {row.letter_no or row.subject or row.id}."
        )

        if (payload.get("target") or "type") == "version":
            letter_type = await self.repo.get_letter_type(
                tenant_id, payload.get("letter_type_id") or row.letter_type_id
            )
            if letter_type is None:
                raise NotFoundError("Jenis surat tujuan tidak ditemukan.")
            version_no = await self.repo.max_version(tenant_id, letter_type.id) + 1
        else:
            letter_type = LetterType(
                tenant_id=tenant_id,
                code=await self._unique_letter_type_code(
                    tenant_id, payload.get("code") or name
                ),
                name=name,
                category=(payload.get("category") or source_type.category or "umum"),
                requires_approval=source_type.requires_approval,
                is_active=True,
                letterhead_id=source_type.letterhead_id,
                number_format_id=source_type.number_format_id,
                service_code=source_type.service_code,
                approval_flow_id=source_type.approval_flow_id,
            )
            self.db.add(letter_type)
            await self.db.flush()
            version_no = 1

        version = LetterTypeVersion(
            tenant_id=tenant_id,
            letter_type_id=letter_type.id,
            version=version_no,
            form_schema=form_schema,
            html_template=source_version.html_template,
            change_note=change_note,
            is_published=False,
            render_mode=source_version.render_mode,
            template_mappings=source_version.template_mappings,
        )
        self.db.add(version)
        await self.db.flush()
        return {
            "letter_type": serialize_letter_type(letter_type),
            "version": serialize_letter_type_version(version),
        }

    async def _unique_letter_type_code(self, tenant_id: uuid.UUID, source: str) -> str:
        """Kode jenis surat yang belum dipakai tenant ini."""
        base = slugify_key(source).upper() or "SURAT"
        base = "".join(ch if ch.isalnum() else "_" for ch in base)[:40].strip("_")
        code = base or "SURAT"
        suffix = 2
        while await self.repo.get_letter_type_by_code(tenant_id, code) is not None:
            code = f"{base[:37]}_{suffix}"
            suffix += 1
        return code

    def _form_schema_from_letter(
        self, version: LetterTypeVersion, body_data: dict[str, Any]
    ) -> dict[str, Any]:
        """Turunkan skema formulir dari isian surat.

        Kunci isian menjadi field formulir; nilai yang sudah terisi disimpan
        sebagai nilai awal (``default``) supaya template langsung bisa dipakai
        ulang.
        """
        source_props = (version.form_schema or {}).get("properties") or {}
        properties: dict[str, Any] = {}
        required: list[str] = []
        for key, value in body_data.items():
            if key == "signatures":
                continue
            prop = source_props.get(key) or {}
            is_number = isinstance(value, (int, float)) and not isinstance(value, bool)
            entry: dict[str, Any] = {
                "type": prop.get("type") or ("number" if is_number else "string"),
                "title": prop.get("title") or key.replace("_", " ").title(),
            }
            options = prop.get("options") or prop.get("enum")
            if options:
                entry["options"] = options
            if prop.get("placeholder"):
                entry["placeholder"] = prop["placeholder"]
            if value not in (None, ""):
                entry["default"] = value
            properties[key] = entry
            if prop.get("required"):
                required.append(key)
        return {"type": "object", "required": required, "properties": properties}

    # --------------------------------------------- penomoran & penerbitan

    async def _allocate_letter_no(
        self,
        tenant_id: uuid.UUID,
        *,
        letter_type: LetterType,
        doc_code: str,
        unit_code: str | None,
        on_date: date,
        service_code: str | None = None,
    ) -> str:
        """Alokasikan nomor surat dari format penomoran tenant.

        Counter diambil dari modul ``lettering`` (baris dikunci
        ``SELECT ... FOR UPDATE``) sehingga dua penerbitan paralel tidak pernah
        mendapat nomor yang sama.

        Surat yang berasal dari sebuah layanan memakai penomoran baku
        ``{seq}/{prefix}/{kode layanan}/{bulan romawi}/{tahun}`` dan memakai
        counter yang sama dengan pengajuan layanannya, sehingga nomor surat
        dan nomor tiket berasal dari satu alokasi. Surat tanpa kode layanan
        memakai pola variabel milik tenant.
        """
        if service_code:
            _, letter_no = await self.lettering.allocate_next_number(
                tenant_id,
                service_code,
                on_date.year,
                month=on_date.month,
            )
            return letter_no

        number_format = None
        if letter_type.number_format_id:
            number_format = await self.repo.get_number_format(
                tenant_id, letter_type.number_format_id
            )
        if number_format is None:
            number_format = await self.repo.get_default_number_format(tenant_id)
        if number_format is None:
            pattern = DEFAULT_NUMBER_PATTERN
            reset_policy = "yearly"
            reset_at_month_day = None
            format_name = "default"
        else:
            pattern = number_format.pattern
            reset_policy = number_format.reset_policy
            reset_at_month_day = number_format.reset_at_month_day
            format_name = number_format.name

        scope_key = scope_key_for(doc_code, format_name)
        period_key = period_key_for(
            reset_policy, today=on_date, reset_at_month_day=reset_at_month_day
        )
        seq = await self.lettering.allocate_scope_number(tenant_id, scope_key, period_key)
        tenant_code = await self.repo.get_tenant_code(tenant_id)
        context = build_context(
            seq=seq,
            doc_code=doc_code,
            unit_code=unit_code,
            tenant_code=tenant_code,
            on_date=on_date,
        )
        return render_pattern(pattern, context)

    async def issue_letter(
        self,
        tenant_id: uuid.UUID,
        letter_id: uuid.UUID,
        payload: dict[str, Any] | None = None,
        *,
        current_user: Any = None,
        tenant_slug: str | None = None,
        issued_by: uuid.UUID | None = None,
        letter_no: str | None = None,
    ) -> dict[str, Any]:
        """Terbitkan surat: alokasikan nomor, render PDF + QR, simpan ke storage.

        ``letter_no`` dipakai untuk surat yang menyertai pengajuan layanan:
        nomornya sudah dialokasikan saat pengajuan dibuat memakai format baku
        ``{seq}/{prefix}/{kode layanan}/{bulan romawi}/{tahun}``.
        """
        payload = payload or {}
        row = await self.repo.get_letter(tenant_id, letter_id)
        if row is None:
            raise NotFoundError("Surat tidak ditemukan.")
        if row.status == STATUS_ISSUED:
            raise ConflictError("Surat sudah diterbitkan.")
        if row.status == STATUS_REVOKED:
            raise BadRequestError("Surat yang telah dicabut tidak dapat diterbitkan ulang.")

        letter_type = await self.repo.get_letter_type(tenant_id, row.letter_type_id)
        if letter_type is None:
            raise NotFoundError("Jenis surat tidak ditemukan.")
        version = await self.repo.get_version(tenant_id, row.letter_type_version_id)
        if version is None:
            raise NotFoundError("Versi jenis surat tidak ditemukan.")

        if payload.get("subject"):
            row.subject = payload["subject"]
        if payload.get("recipients") is not None:
            row.recipients = payload["recipients"]
        if payload.get("body_data") is not None:
            row.body_data = {**(row.body_data or {}), **payload["body_data"]}
        body_data = dict(row.body_data or {})

        issued_at = _parse_datetime(payload.get("issued_at")) or _now()
        on_date = issued_at.date()
        doc_code = row.doc_code or letter_type.code
        row.doc_code = doc_code
        service_code = await self._resolve_service_code(tenant_id, row, letter_type)
        row.letter_no = letter_no or await self._allocate_letter_no(
            tenant_id,
            letter_type=letter_type,
            doc_code=doc_code,
            unit_code=payload.get("unit_code"),
            on_date=on_date,
            service_code=service_code,
        )
        # Isi surat memakai nomor surat yang baru dialokasikan; nomor tiket
        # tetap tersedia lewat ``ticket_letter_no``.
        body_data["letter_no"] = row.letter_no
        body_data["issued_date"] = format_date_id(on_date)

        letterhead = await self._resolve_letterhead(tenant_id, letter_type, row)
        verify_url = self.build_verify_url(row.qr_token)

        # Template rusak → jangan terbitkan surat yang isinya tidak bisa dirender.
        _validate_html_template(version.html_template or "")
        tte_slots = await self._build_tte_slots(
            tenant_id,
            version,
            body_data,
            row.id,
            verify_url=verify_url,
            issued_date=body_data.get("issued_date"),
        )
        row.body_data = body_data

        pdf_bytes: bytes | None = None
        try:
            rendered = await self._render_letter(
                html_template=version.html_template or "",
                body_data=body_data,
                letterhead=letterhead,
                letter_no=row.letter_no,
                doc_code=doc_code,
                verify_url=verify_url,
                printed_at=issued_at,
                tenant_name=await self.repo.get_tenant_name(tenant_id),
                tte_slots=tte_slots,
                version=version,
            )
            row.rendered_html = rendered.html
            pdf_bytes = rendered.pdf_bytes
        except PdfRenderError:
            # QR/PDF gagal dirender — surat tetap terbit dengan HTML saja.
            row.rendered_html = render_html(
                version.html_template or "",
                body_data,
                letterhead_name=letterhead.name if letterhead else None,
                letter_no=row.letter_no,
                doc_code=doc_code,
                verify_url=verify_url,
                printed_at=issued_at,
                approved_at=_parse_datetime(body_data.get("approved_at")) or issued_at,
                tte_slots=tte_slots,
            )
            pdf_bytes = None

        if pdf_bytes is not None:
            # TTE: sidik jari SHA-256 berkas PDF yang benar-benar terbit.
            row.file_hash = sha256_hex(pdf_bytes)
            pdf_object_id = await self._store_pdf(
                tenant_id=tenant_id,
                tenant_slug=tenant_slug,
                current_user=current_user,
                letter_no=row.letter_no,
                pdf_bytes=pdf_bytes,
                service_code=await self._resolve_service_code(
                    tenant_id, row, letter_type
                ),
                applicant_name=str(body_data.get("applicant_name") or "") or None,
            )
            if pdf_object_id is not None:
                row.pdf_object_id = pdf_object_id

        await self._render_attachments(
            tenant_id,
            row,
            version=version,
            body_data=body_data,
            letterhead=letterhead,
            verify_url=verify_url,
            service_code=await self._resolve_service_code(tenant_id, row, letter_type),
            tenant_slug=tenant_slug,
            current_user=current_user,
            issued_at=issued_at,
        )
        await self._merge_attachments_into_letter(
            tenant_id,
            row,
            tenant_slug=tenant_slug,
            current_user=current_user,
            service_code=await self._resolve_service_code(tenant_id, row, letter_type),
            body_data=body_data,
            issued_at=issued_at,
        )

        row.status = STATUS_ISSUED
        row.issued_at = issued_at
        row.issued_by = issued_by or row.issued_by
        await self._sync_approval_logs(tenant_id, row)
        await self.db.flush()
        return serialize_letter(row)

    async def revoke_letter(
        self, tenant_id: uuid.UUID, letter_id: uuid.UUID, reason: str
    ) -> dict[str, Any]:
        row = await self.repo.get_letter(tenant_id, letter_id)
        if row is None:
            raise NotFoundError("Surat tidak ditemukan.")
        if row.status == STATUS_REVOKED:
            raise BadRequestError("Surat sudah dicabut sebelumnya.")
        if row.status != STATUS_ISSUED:
            raise BadRequestError("Hanya surat yang sudah terbit yang dapat dicabut.")
        cleaned = (reason or "").strip()
        if not cleaned:
            raise BadRequestError("Alasan pencabutan wajib diisi.")
        row.status = STATUS_REVOKED
        row.revoked_at = _now()
        row.revocation_reason = cleaned
        await self.db.flush()
        return serialize_letter(row)

    async def revise_letter_for_service_request(
        self,
        tenant_id: uuid.UUID,
        request: Any,
        *,
        revision_no: int,
        actors: list[dict[str, Any]] | None = None,
        tenant_slug: str | None = None,
        room_name: str | None = None,
        current_user: Any = None,
    ) -> dict[str, Any] | None:
        """Terbitkan ulang surat pengikut pengajuan sebagai revisi.

        Nomor surat dan token QR tetap sama — yang berubah hanya isi surat,
        lampiran, dan sidik jari SHA-256 berkasnya. Dipakai ketika pengajuan
        mendapat tambahan alat/bahan sehingga surat harus mencantumkan daftar
        yang terbaru.

        Mengembalikan ``None`` bila pengajuan ini belum punya surat terbit.
        """
        rows = await self.repo.list_letters_by_service_request(tenant_id, request.id)
        letter = rows[0] if rows else None
        if letter is None or letter.status != STATUS_ISSUED:
            return None

        version = await self.repo.get_version(tenant_id, letter.letter_type_version_id)
        if version is None:
            return None

        body_data = dict(letter.body_data or {})
        body_data.update(await self._service_request_body_data(request, room_name))
        body_data["revision_no"] = revision_no
        if version is not None:
            body_data["signatures"] = self._signature_body_data(version, actors or [])
        letter.body_data = body_data

        await self.db.flush()

        issued = await self._render_and_store(
            tenant_id,
            letter,
            version=version,
            body_data=body_data,
            tenant_slug=tenant_slug,
            current_user=current_user,
            replace_attachments=True,
        )
        if issued is None:
            return None
        return serialize_letter(issued)

    async def regenerate_letter_for_service_request(
        self,
        tenant_id: uuid.UUID,
        request: Any,
        *,
        actors: list[dict[str, Any]] | None = None,
        tenant_slug: str | None = None,
        room_name: str | None = None,
        current_user: Any = None,
    ) -> dict[str, Any] | None:
        """Terbitkan ulang surat pengikut pengajuan memakai data terbaru.

        Dipakai staff untuk memperbaiki surat yang isinya belum lengkap —
        misalnya daftar alat/bahan yang baru direkam setelah surat terbit.
        Nomor surat dan token QR tetap sama; isi, lampiran, dan sidik jari
        berkasnya yang diperbarui.

        Bila pengajuan belum punya surat sama sekali, surat baru diterbitkan
        memakai nomor yang sudah dialokasikan pada pengajuan tersebut.
        """
        rows = await self.repo.list_letters_by_service_request(tenant_id, request.id)
        row = rows[0] if rows else None
        if row is None or row.status != STATUS_ISSUED:
            return await self.issue_for_service_request(
                tenant_id,
                request,
                actors=actors,
                tenant_slug=tenant_slug,
                room_name=room_name,
                current_user=current_user,
            )
        return await self.revise_letter_for_service_request(
            tenant_id,
            request,
            revision_no=int(getattr(request, "revision_no", 0) or 0),
            actors=actors,
            tenant_slug=tenant_slug,
            room_name=room_name,
            current_user=current_user,
        )

    async def _render_and_store(
        self,
        tenant_id: uuid.UUID,
        row: Letter,
        *,
        version: LetterTypeVersion,
        body_data: dict[str, Any],
        tenant_slug: str | None,
        current_user: Any,
        replace_attachments: bool = False,
    ) -> Letter | None:
        """Render ulang PDF surat dan simpan replaces berkas sebelumnya.

        Dipakai bersama oleh penerbitan awal dan revisi: nomor surat, token
        QR, serta nomor tiket tidak berubah — hanya isi dan lampiran yang
        diperbarui, berikut sidik jari SHA-256 berkas barunya.
        """
        letter_type = await self.repo.get_letter_type(tenant_id, row.letter_type_id)
        if letter_type is None:
            return None

        doc_code = row.doc_code or letter_type.code
        row.doc_code = doc_code
        body_data["letter_no"] = row.letter_no
        body_data.setdefault("issued_date", format_date_id(_now().date()))

        letterhead = await self._resolve_letterhead(tenant_id, letter_type, row)
        verify_url = self.build_verify_url(row.qr_token)

        tte_slots = await self._build_tte_slots(
            tenant_id,
            version,
            body_data,
            row.id,
            verify_url=verify_url,
            issued_date=body_data.get("issued_date"),
        )
        row.body_data = body_data

        pdf_bytes: bytes | None = None
        try:
            rendered = await self._render_letter(
                html_template=version.html_template or "",
                body_data=body_data,
                letterhead=letterhead,
                letter_no=row.letter_no,
                doc_code=doc_code,
                verify_url=verify_url,
                printed_at=_now(),
                tenant_name=await self.repo.get_tenant_name(tenant_id),
                tte_slots=tte_slots,
                version=version,
            )
            row.rendered_html = rendered.html
            pdf_bytes = rendered.pdf_bytes
        except PdfRenderError:
            row.rendered_html = render_html(
                version.html_template or "",
                body_data,
                letterhead_name=letterhead.name if letterhead else None,
                letter_no=row.letter_no,
                doc_code=doc_code,
                verify_url=verify_url,
                printed_at=_now(),
                approved_at=_parse_datetime(body_data.get("approved_at")),
                tte_slots=tte_slots,
            )
            pdf_bytes = None

        if pdf_bytes is not None:
            # TTE: sidik jari SHA-256 berkas PDF yang benar-benar terbit.
            row.file_hash = sha256_hex(pdf_bytes)
            previous_object_id = row.pdf_object_id
            pdf_object_id = await self._store_pdf(
                tenant_id=tenant_id,
                tenant_slug=tenant_slug,
                current_user=current_user,
                letter_no=row.letter_no,
                pdf_bytes=pdf_bytes,
                service_code=await self._resolve_service_code(
                    tenant_id, row, letter_type
                ),
                applicant_name=str(body_data.get("applicant_name") or "") or None,
            )
            if pdf_object_id is not None:
                row.pdf_object_id = pdf_object_id
                if previous_object_id is not None and previous_object_id != pdf_object_id:
                    await self._delete_storage_object(tenant_id, previous_object_id)

        await self._render_attachments(
            tenant_id,
            row,
            version=version,
            body_data=body_data,
            letterhead=letterhead,
            verify_url=verify_url,
            service_code=await self._resolve_service_code(tenant_id, row, letter_type),
            tenant_slug=tenant_slug,
            current_user=current_user,
            issued_at=_now(),
            replace_existing=replace_attachments,
        )
        await self._merge_attachments_into_letter(
            tenant_id,
            row,
            tenant_slug=tenant_slug,
            current_user=current_user,
            service_code=await self._resolve_service_code(tenant_id, row, letter_type),
            body_data=body_data,
            issued_at=_now(),
        )

        row.status = STATUS_ISSUED
        await self.db.flush()
        return row

    async def _merge_attachments_into_letter(
        self,
        tenant_id: uuid.UUID,
        row: Letter,
        *,
        tenant_slug: str | None,
        current_user: Any,
        service_code: str | None,
        body_data: dict[str, Any],
        issued_at: Any,
    ) -> None:
        """Satukan lampiran ke PDF surat jadi satu berkas.

        Pemohon menerima satu berkas PDF yang memuat surat beserta
        lampirannya (mis. daftar alat/bahan), bukan berkas terpisah per
        lampiran. Berkas lampiran tetap tersimpan sendiri sebagai arsip
        TTE, hanya salinan yang dikirim ke pemohon berupa satu berkas.
        """
        if row.pdf_object_id is None:
            return
        attachments = await self.repo.list_attachments(tenant_id, row.id)
        if not attachments:
            return
        main_bytes = await self._read_object(tenant_id, row.pdf_object_id)
        if not main_bytes:
            logger.warning(
                "Berkas PDF surat %s tidak terbaca; lampiran tidak digabung.", row.letter_no
            )
            return
        extra: list[bytes] = []
        for item in attachments:
            if item.storage_object_id is None:
                continue
            data = await self._read_object(tenant_id, item.storage_object_id)
            if data:
                extra.append(data)
        if not extra:
            logger.warning(
                "Lampiran surat %s tidak terbaca dari storage; PDF tidak digabung.",
                row.letter_no,
            )
            return

        merged = merge_pdf_documents(main_bytes, extra)
        if merged == main_bytes:
            logger.warning(
                "Penggabungan lampiran surat %s gagal; berkas utama dipakai.", row.letter_no
            )
            return
        merged = apply_pdf_metadata(
            merged,
            self._document_metadata(
                body_data,
                letter_no=row.letter_no,
                doc_code=row.doc_code,
                created_at=issued_at,
            ),
        )

        previous_object_id = row.pdf_object_id
        pdf_object_id = await self._store_pdf(
            tenant_id=tenant_id,
            tenant_slug=tenant_slug,
            current_user=current_user,
            letter_no=row.letter_no or "surat",
            pdf_bytes=merged,
            service_code=service_code,
            applicant_name=str(body_data.get("applicant_name") or "") or None,
        )
        if pdf_object_id is None:
            return
        row.pdf_object_id = pdf_object_id
        row.file_hash = sha256_hex(merged)
        await self.db.flush()
        if previous_object_id != pdf_object_id:
            await self._delete_storage_object(tenant_id, previous_object_id)

    async def _delete_storage_object(
        self, tenant_id: uuid.UUID, object_id: uuid.UUID
    ) -> None:
        """Hapus berkas lama dari object storage (mis. PDF sebelum revisi)."""
        try:
            from app.modules.storage.service import StorageService

            await StorageService(self.db).delete_object(tenant_id, object_id)
        except Exception:  # noqa: BLE001 - berkas lama yang tertinggal tidak fatal
            logger.warning("Gagal menghapus berkas surat lama %s", object_id)

    # -------------------------------------------------------- lampiran

    async def _render_attachments(
        self,
        tenant_id: uuid.UUID,
        row: Letter,
        *,
        version: LetterTypeVersion,
        body_data: dict[str, Any],
        letterhead: TenantLetterhead | None,
        verify_url: str,
        service_code: str | None,
        tenant_slug: str | None,
        current_user: Any,
        issued_at: Any,
        replace_existing: bool = False,
    ) -> None:
        """Terbitkan lampiran wajib sebagai dokumen TTE tersendiri.

        Setiap lampiran dirender sebagai PDF sendiri dengan QR Code tanda
        tangan ber-anchor berbeda, disclaimer wajib, dan sidik jari SHA-256.
        Lampiran yang sudah ada dilewati agar penerbitan ulang tidak
        menggandakan arsip — kecuali ``replace_existing`` aktif, yang dipakai
        saat surat direvisi agar lampiran memuat daftar alat/bahan terbaru.
        """
        specs = attachments_for_service(service_code)
        if not specs:
            return

        existing = await self.repo.list_attachments(tenant_id, row.id)
        if replace_existing:
            for item in existing:
                if item.storage_object_id is not None:
                    await self._delete_storage_object(tenant_id, item.storage_object_id)
            await self.repo.delete_attachments(tenant_id, row.id)
            existing = []
        # Nama lampiran berakhiran ``-<slug>.pdf``; pencocokan memakai
        # ``endswith`` supaya slug beranda (``daftar-alat``) tetap dikenali.
        spec_slugs = {spec.slug for spec in specs}
        if any(
            (item.filename or "").endswith(f"-{slug}.pdf") for slug in spec_slugs
            for item in existing
        ):
            return

        items: list[dict[str, Any]] = []
        members: list[dict[str, Any]] = []
        if row.source_service_request_id:
            request = await self.repo.get_service_request(
                tenant_id, row.source_service_request_id
            )
            if request is not None:
                items, members = await self._attachment_source_data(
                    tenant_id, request.id
                )

        signatures = body_data.get("signatures") or {}
        slots = self._signature_slots(version)

        letterhead_html = ""
        background_data_uri = None
        if letterhead is not None:
            assets = await build_letterhead_assets(
                logo_left_url=letterhead.logo_left_url,
                logo_right_url=letterhead.logo_right_url,
                watermark_url=letterhead.watermark_url,
                html_template=letterhead.html_template,
                tenant_name=await self.repo.get_tenant_name(tenant_id),
                letterhead_name=letterhead.name,
            )
            letterhead_html = assets.kop_html
            background_data_uri = assets.background_data_uri

        layout = self._tte_layout(version)
        for spec in specs:
            # Setiap entitas tanda tangan pada lampiran memakai anchor
            # sendiri supaya QR lampiran tidak menunjuk ke tanda tangan
            # surat utama yang berbeda konteksnya.
            attachment_slots: list[TteSlot] = []
            for slot in slots:
                config = signatures.get(slot) or {}
                if not config.get("profile_id"):
                    continue
                anchor = tte_anchor(f"{spec.slug}-{slot}")
                try:
                    qr_png = qr_png_bytes(tte_qr_payload(verify_url, anchor))
                except PdfRenderError:
                    continue
                attachment_slots.append(
                    TteSlot(
                        slot=slot,
                        role=signature_role(slot),
                        name=str(config.get("name") or ""),
                        identifier=str(config.get("identifier") or ""),
                        label=slot_label(slot, layout.labels),
                        place=layout.place or "",
                        date=layout.date or str(body_data.get("issued_date") or ""),
                        qr_png=qr_png,
                        anchor=anchor,
                        verify_url=verify_url,
                    )
                )

            attachment_body = build_attachment_body(
                spec, body=body_data, items=items, members=members
            )
            attachment_body += build_attachment_signatures(
                attachment_slots, layout=layout
            )
            try:
                rendered = render_pdf(
                    attachment_body,
                    body_data,
                    letterhead_html=letterhead_html,
                    letterhead_name=letterhead.name if letterhead else None,
                    letter_no=row.letter_no,
                    doc_code=spec.doc_code,
                    verify_url=verify_url,
                    printed_at=issued_at,
                    background_data_uri=background_data_uri,
                )
            except PdfRenderError:
                continue
            pdf_bytes = await render_html_to_pdf(rendered.html) or rendered.pdf_bytes
            if not pdf_bytes:
                continue
            pdf_bytes = apply_pdf_metadata(
                pdf_bytes,
                self._document_metadata(
                    body_data,
                    letter_no=row.letter_no,
                    doc_code=spec.doc_code,
                    created_at=issued_at,
                ),
            )

            filename = build_letter_filename(
                row.letter_no,
                applicant_name=str(body_data.get("applicant_name") or "") or None,
                slug=spec.slug,
            )
            storage_object_id = await self._store_pdf(
                tenant_id=tenant_id,
                tenant_slug=tenant_slug,
                current_user=current_user,
                letter_no=row.letter_no or "surat",
                pdf_bytes=pdf_bytes,
                service_code=service_code,
                applicant_name=str(body_data.get("applicant_name") or "") or None,
                slug=spec.slug,
            )
            if storage_object_id is None:
                # Lampiran tanpa berkas di object storage tidak bisa
                # diverifikasi, jadi tidak dicatat sebagai lampiran.
                continue
            self.db.add(
                LetterAttachment(
                    tenant_id=tenant_id,
                    letter_id=row.id,
                    storage_object_id=storage_object_id,
                    filename=filename,
                    content_type="application/pdf",
                    size_bytes=len(pdf_bytes),
                    # TTE: sidik jari SHA-256 lampiran yang benar-benar terbit.
                    file_hash=sha256_hex(pdf_bytes),
                )
            )
        # Sesi memakai ``autoflush=False``, jadi lampiran baru harus
        # difluskan agar ikut terbaca saat lampiran digabung ke PDF surat.
        await self.db.flush()

    async def _attachment_source_data(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """Ambil daftar alat/bahan dan anggota tim dari pengajuan asal."""
        from app.modules.service_requests.models import (
            ServiceRequestItem,
            ServiceRequestMember,
        )

        item_stmt = select(ServiceRequestItem).where(
            ServiceRequestItem.tenant_id == tenant_id,
            ServiceRequestItem.request_id == request_id,
        )
        items = [
            {
                "name": item.item_name,
                "quantity": f"{float(item.quantity):g}",
                "unit": item.unit or "",
            }
            for item in (await self.db.execute(item_stmt)).scalars().all()
        ]
        member_stmt = select(ServiceRequestMember).where(
            ServiceRequestMember.tenant_id == tenant_id,
            ServiceRequestMember.request_id == request_id,
        )
        members = [
            {
                "name": member.name,
                "member_id": member.member_id or "",
                "is_leader": bool(member.is_leader),
            }
            for member in (await self.db.execute(member_stmt)).scalars().all()
        ]
        return items, members

    async def add_attachment(
        self, tenant_id: uuid.UUID, letter_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        row = await self.repo.get_letter(tenant_id, letter_id)
        if row is None:
            raise NotFoundError("Surat tidak ditemukan.")
        attachment = LetterAttachment(
            tenant_id=tenant_id,
            letter_id=letter_id,
            storage_object_id=payload["storage_object_id"],
            filename=payload.get("filename") or "lampiran",
            content_type=payload.get("content_type"),
            size_bytes=payload.get("size_bytes"),
        )
        self.db.add(attachment)
        await self.db.flush()
        return serialize_attachment(attachment)

    async def list_attachments(
        self, tenant_id: uuid.UUID, letter_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        rows = await self.repo.list_attachments(tenant_id, letter_id)
        return [serialize_attachment(row) for row in rows]

    async def delete_attachment(
        self, tenant_id: uuid.UUID, letter_id: uuid.UUID, attachment_id: uuid.UUID
    ) -> dict[str, Any]:
        rows = await self.repo.list_attachments(tenant_id, letter_id)
        for row in rows:
            if row.id == attachment_id:
                self.db.delete(row)
                await self.db.flush()
                return {"id": str(attachment_id), "deleted": True}
        raise NotFoundError("Lampiran tidak ditemukan.")

    # --------------------------------------------------- render & storage

    def build_verify_url(self, qr_token: str) -> str:
        """URL publik untuk memverifikasi keaslian surat.

        Bentuk pendek ``/verify/{token}`` dipakai supaya URL yang dicetak pada
        QR ringkas dan bisa diketik manual.
        """
        base = settings.FRONTEND_BASE_URL.rstrip("/")
        return f"{base}/verify/{qr_token}"

    async def _resolve_letterhead(
        self, tenant_id: uuid.UUID, letter_type: LetterType, row: Letter
    ) -> TenantLetterhead | None:
        if row.letterhead_id:
            letterhead = await self.repo.get_letterhead(tenant_id, row.letterhead_id)
            if letterhead is not None:
                return letterhead
        if letter_type.letterhead_id:
            letterhead = await self.repo.get_letterhead(tenant_id, letter_type.letterhead_id)
            if letterhead is not None:
                return letterhead
        return await self.repo.get_default_letterhead(tenant_id)

    def _tte_layout(self, version: Any) -> TteLayout:
        """Tata letak blok tanda tangan sebuah versi template.

        Disimpan pada ``template_mappings["tte"]`` supaya tiap jenis surat
        bisa memakai tata letak berbeda — ada yang satu baris (grid dua
        kolom), ada yang dua baris (flex dua per baris).
        """
        return layout_from_mappings(version.template_mappings or {})

    def _tte_slots(self, version: Any) -> list[str]:
        """Slot tanda tangan yang dipakai sebuah versi template.

        Urutan diambil dari blok tanda tangan di dalam template; bila
        template belum memuatnya, dipakai urutan alur persetujuan.
        """
        slots = parse_tte_slots(version.html_template or "")
        if slots:
            return slots
        return self._signature_slots(version)

    async def _build_tte_slots(
        self,
        tenant_id: uuid.UUID,
        version: Any,
        body_data: dict[str, Any],
        letter_id: uuid.UUID | None = None,
        *,
        verify_url: str | None = None,
        issued_date: str | None = None,
    ) -> list[TteSlot]:
        """Susun daftar penandatangan elektronik untuk sebuah surat.

        Setiap slot memakai QR Code sendiri dengan *anchor* berbeda yang
        mengarah ke halaman verifikasi, disertai disclaimer wajib di
        bawahnya — tidak ada tanda tangan basah maupun gambar tanda tangan
        statis.

        Slot yang approvernya belum menandatangani dilewati supaya blok
        tidak memuat kotak kosong. Tata letak (grid/flexbox, jumlah kolom
        per baris) diambil dari ``template_mappings["tte"]``.
        """
        layout = self._tte_layout(version)
        slots = self._tte_slots(version)
        if layout.slots:
            ordered = [slot for slot in layout.slots if slot in slots] or slots
        else:
            ordered = slots
        if not ordered:
            return []

        from app.modules.signatures.service import SignaturesService

        signatures = SignaturesService(self.db)
        configured = body_data.get("signatures") or {}
        verify_url = verify_url or self.build_verify_url("pratinjau")
        place = layout.place or ""
        date = layout.date or issued_date or ""

        tte_slots: list[TteSlot] = []
        tte_history: list[dict[str, Any]] = []
        for slot in ordered:
            config = configured.get(slot) or {}
            body_data[f"{slot}_name"] = config.get("name") or ""
            body_data[f"{slot}_identifier"] = config.get("identifier") or ""
            profile_id = config.get("profile_id")
            if not profile_id:
                continue
            anchor = tte_anchor(slot)
            try:
                qr_png = qr_png_bytes(tte_qr_payload(verify_url, anchor))
            except PdfRenderError:
                continue
            tte_slots.append(
                TteSlot(
                    slot=slot,
                    role=signature_role(slot),
                    name=str(config.get("name") or ""),
                    identifier=str(config.get("identifier") or ""),
                    label=slot_label(slot, layout.labels),
                    place=place,
                    date=date,
                    qr_png=qr_png,
                    anchor=anchor,
                    verify_url=verify_url,
                )
            )
            tte_history.append(
                {
                    "slot": slot,
                    "anchor": anchor,
                    "profile_id": str(profile_id),
                    "name": config.get("name") or "",
                    "identifier": config.get("identifier") or "",
                    "verify_url": verify_url,
                }
            )
            if letter_id is not None:
                await signatures.record_use(
                    tenant_id,
                    uuid.UUID(str(profile_id)),
                    target_type=SIGNATURE_TARGET_LETTER,
                    target_id=letter_id,
                    context_label=slot,
                )
        if tte_history:
            body_data["tte_signatures"] = tte_history

        return tte_slots

    async def _render_letter(
        self,
        *,
        html_template: str,
        body_data: dict[str, Any],
        letterhead: TenantLetterhead | None,
        letter_no: str,
        doc_code: str,
        verify_url: str,
        printed_at=None,
        approved_at=None,
        tenant_name: str | None = None,
        tte_slots: list[TteSlot] | None = None,
        version: Any = None,
    ):
        if approved_at is None:
            # Waktu "Disahkan pada" diambil dari pengajuan asal bila ada;
            # fallback-nya waktu cetak.
            approved_at = _parse_datetime(body_data.get("approved_at"))
        letterhead_html = ""
        background_data_uri = None
        if letterhead is not None:
            assets = await build_letterhead_assets(
                logo_left_url=letterhead.logo_left_url,
                logo_right_url=letterhead.logo_right_url,
                watermark_url=letterhead.watermark_url,
                html_template=letterhead.html_template,
                tenant_name=tenant_name,
                letterhead_name=letterhead.name,
            )
            letterhead_html = assets.kop_html
            background_data_uri = assets.background_data_uri

        doc_control_html = ""
        if version is not None:
            doc_control_html = render_doc_control(
                (version.template_mappings or {}).get("doc_control"),
                doc_code=doc_code,
                issued_date=(body_data or {}).get("issued_date"),
                revision=(body_data or {}).get("revision"),
                page_label=(body_data or {}).get("page_label"),
            )

        rendered = render_pdf(
            html_template,
            body_data,
            letterhead_html=letterhead_html,
            letterhead_name=letterhead.name if letterhead else None,
            letter_no=letter_no,
            doc_code=doc_code,
            verify_url=verify_url,
            printed_at=printed_at,
            approved_at=approved_at,
            background_data_uri=background_data_uri,
            doc_control_html=doc_control_html,
            tte_slots=tte_slots,
            tte_layout=self._tte_layout(version) if version is not None else None,
        )
        # WeasyPrint menghormati CSS grid/flexbox, ``@page``, dan gambar
        # latar — dipakai lebih dulu. PDF bawaan menjadi cadangan terakhir
        # bila konverter tidak tersedia di lingkungan ini.
        pdf_bytes = await render_html_to_pdf(rendered.html)
        if pdf_bytes:
            rendered.pdf_bytes = pdf_bytes
        rendered.pdf_bytes = apply_pdf_metadata(
            rendered.pdf_bytes,
            self._document_metadata(body_data, letter_no=letter_no, doc_code=doc_code),
        )
        return rendered

    @staticmethod
    def _document_metadata(
        body_data: dict[str, Any],
        *,
        letter_no: str | None,
        doc_code: str | None,
        created_at: Any = None,
    ) -> dict[str, str]:
        """Properti dokumen (judul, penulis, subjek, kata kunci) untuk PDF.

        Nilai diambil dari isi surat supaya properties PDF sesuai dengan
        suratnya — bukan sekadar nama berkas.
        """
        subject = str(body_data.get("title") or body_data.get("service_label") or "").strip()
        title_parts = [part for part in (doc_code, letter_no, subject) if part]
        title = " — ".join(title_parts) if title_parts else "Surat Laboratorium"
        author = str(body_data.get("applicant_name") or "").strip()
        keywords = ", ".join(
            part
            for part in (
                str(body_data.get("service_label") or "").strip(),
                str(body_data.get("ticket_code") or "").strip(),
                str(body_data.get("letter_no") or letter_no or "").strip(),
            )
            if part
        )
        return build_metadata(
            title=title,
            author=author or None,
            subject=subject or None,
            keywords=keywords or None,
            application=APPLICATION_NAME,
            created_at=created_at or body_data.get("issued_at") or body_data.get("issued_date"),
        )

    async def _store_pdf(
        self,
        *,
        tenant_id: uuid.UUID,
        tenant_slug: str | None,
        current_user: Any,
        letter_no: str,
        pdf_bytes: bytes,
        service_code: str | None = None,
        applicant_name: str | None = None,
        slug: str | None = None,
    ) -> uuid.UUID | None:
        """Simpan PDF surat ke object storage.

        PDF ditaruh pada folder layanan asal surat; surat tanpa layanan yang
        dikenali disimpan di folder ``Surat``. Nama berkas mengikuti nomor
        surat yang dicetak, mis. ``001.Lab-FST.PMK.XII.2026-Umar_Abdul_Aziz.pdf``.
        """
        if current_user is None:
            return None
        if not tenant_slug:
            tenant_slug = await self.repo.get_tenant_slug(tenant_id)
        if not tenant_slug:
            return None
        try:
            from app.modules.storage.service import StorageService

            folder_id = await self._resolve_letter_folder(tenant_id, service_code)
            storage = StorageService(self.db)
            uploaded = await storage.upload(
                tenant_id,
                tenant_slug,
                filename=build_letter_filename(
                    letter_no, applicant_name=applicant_name, slug=slug
                ),
                content_type="application/pdf",
                data=pdf_bytes,
                folder_id=folder_id,
                visibility=None,
                is_web_asset=False,
                asset_category="letters",
                current_user=current_user,
            )
            return uuid.UUID(str(uploaded["id"]))
        except Exception:  # noqa: BLE001 - penyimpanan PDF bersifat opsional
            # Penyimpanan PDF tidak boleh menggagalkan penerbitan surat; HTML dan
            # QR tetap tersedia sehingga surat tetap bisa diverifikasi.
            logger.warning(
                "Gagal menyimpan PDF surat %s ke object storage.", letter_no, exc_info=True
            )
            return None

    async def _resolve_letter_folder(
        self, tenant_id: uuid.UUID, service_code: str | None
    ) -> uuid.UUID | None:
        """Folder tujuan PDF surat: folder layanan, atau root ``Surat``."""
        slug = folder_slug_for_service(service_code)
        if slug:
            folder_id = await self.repo.get_storage_folder_by_path(
                tenant_id, "letters", slug
            )
            if folder_id is not None:
                return folder_id
        return await self.repo.get_storage_folder(tenant_id, "letters", "letters")

    async def _resolve_service_code(
        self, tenant_id: uuid.UUID, row: Letter, letter_type: LetterType
    ) -> str | None:
        """Kode layanan asal surat.

        Pengajuan asal lebih diprioritaskan karena servicelah yang tahu
        layanan mana yang dipakai, termasuk untuk layanan yang belum punya
        jenis surat bawaan. Bila surat tidak berasal dari pengajuan, kode
        diambil dari jenis surat — hasil setting admin bila ada, lalu
        pemetaan bawaan sistem.
        """
        if row.source_service_request_id:
            request = await self.repo.get_service_request(
                tenant_id, row.source_service_request_id
            )
            if request is not None and request.service_code:
                return request.service_code
        return await self._resolve_letter_type_service_code(tenant_id, letter_type)

    # ============================================ verifikasi publik

    async def verify_by_qr_token(
        self, tenant_id: uuid.UUID | None, qr_token: str
    ) -> dict[str, Any]:
        """Cek keaslian surat berdasarkan token QR.

        ``tenant_id`` boleh ``None``: token QR dijamin unik lintas tenant,
        sehingga verifikasi publik tetap menemukan suratnya meski halaman
        dibuka tanpa konteks tenant (mis. domain root tanpa subdomain).
        """
        if tenant_id is None:
            row = await self.repo.get_letter_by_qr_token_any_tenant(qr_token)
        else:
            row = await self.repo.get_letter_by_qr_token(tenant_id, qr_token)
        if row is None:
            return {
                "verified": False,
                "found": False,
                "revoked": False,
                "status": None,
                "qr_token": qr_token,
                "message": "Surat tidak ditemukan atau token tidak valid.",
            }

        owner_tenant_id = row.tenant_id
        letter_type = await self.repo.get_letter_type(owner_tenant_id, row.letter_type_id)
        letterhead = None
        if row.letterhead_id:
            letterhead = await self.repo.get_letterhead(owner_tenant_id, row.letterhead_id)
        issuing_organisation = letterhead.name if letterhead else None
        if issuing_organisation is None and letter_type is not None:
            issuing_organisation = letter_type.name

        revoked = row.status == STATUS_REVOKED
        verified = row.status == STATUS_ISSUED
        if revoked:
            message = "Surat telah dicabut dan tidak berlaku lagi."
        elif verified:
            message = "Surat asli dan masih berlaku."
        else:
            message = "Surat belum diterbitkan."

        service_request = None
        if row.source_service_request_id:
            request = await self.repo.get_service_request(
                owner_tenant_id, row.source_service_request_id
            )
            if request is not None:
                service_request = {
                    "ticket_code": request.ticket_code,
                    "title": request.title,
                    "service_label": request.service_label,
                    "applicant_name": request.applicant_name,
                    "status": request.status,
                    "status_label": _SERVICE_REQUEST_STATUS_LABELS.get(
                        request.status, request.status
                    ),
                    "approval_status": request.approval_status,
                    "submitted_at": (
                        request.submitted_at.isoformat() if request.submitted_at else None
                    ),
                    "closed_at": request.closed_at.isoformat() if request.closed_at else None,
                }

        return {
            "verified": verified,
            "found": True,
            "revoked": revoked,
            "status": row.status,
            "qr_token": row.qr_token,
            "letter_no": row.letter_no,
            "doc_code": row.doc_code,
            "letter_type_code": letter_type.code if letter_type else None,
            "subject": row.subject,
            "issued_at": row.issued_at.isoformat() if row.issued_at else None,
            "issued_date": row.issued_at.date().isoformat() if row.issued_at else None,
            "issuing_organisation": issuing_organisation,
            "revoked_at": row.revoked_at.isoformat() if row.revoked_at else None,
            "revocation_reason": row.revocation_reason,
            "verify_url": self.build_verify_url(row.qr_token),
            "service_request": service_request,
            "file_hash": row.file_hash,
            "tte_signatures": self._tte_signature_history(row),
            "approval_logs": await self._approval_logs(owner_tenant_id, row),
            "attachments": await self._attachment_summaries(owner_tenant_id, row),
            "message": message,
        }

    @staticmethod
    def _tte_signature_history(row: Letter) -> list[dict[str, Any]]:
        """Riwayat tanda tangan elektronik yang tertanam pada surat.

        Disimpan saat penerbitan di ``body_data["tte_signatures"]`` supaya
        halaman verifikasi bisa menampilkan siapa saja yang menandatangani.
        """
        history = (row.body_data or {}).get("tte_signatures") or []
        return [item for item in history if isinstance(item, dict)]

    async def _attachment_summaries(
        self, tenant_id: uuid.UUID, row: Letter
    ) -> list[dict[str, Any]]:
        """Ringkasan lampiran beserta sidik jarinya untuk halaman verifikasi."""
        rows = await self.repo.list_attachments(tenant_id, row.id)
        return [
            {
                "filename": item.filename,
                "file_hash": item.file_hash,
                "size_bytes": item.size_bytes,
            }
            for item in rows
        ]

    async def _approval_logs(self, tenant_id: uuid.UUID, row: Letter) -> list[dict[str, Any]]:
        """Riwayat keputusan persetujuan yang menghasilkan surat ini."""
        rows = await self.repo.list_approval_logs(tenant_id, row.id)
        return [serialize_approval_log(item) for item in rows]

    async def _sync_approval_logs(self, tenant_id: uuid.UUID, row: Letter) -> None:
        """Salin keputusan persetujuan pengajuan menjadi riwayat approval surat.

        Sumbernya adalah ``approval_tasks`` pada pengajuan layanan yang
        menjadi asal surat ini — decision approver, jenjang perannya, dan
        sidik jari signature-nya dicatat apa adanya ke ``letter_approval_logs``
        supaya riwayat persetujuan tidak hilang setelah surat terbit.
        """
        if not row.source_service_request_id:
            return
        request = await self.repo.get_service_request(
            tenant_id, row.source_service_request_id
        )
        if request is None or not request.approval_request_id:
            return

        from app.modules.approvals.repository import ApprovalRepository

        tasks = await ApprovalRepository(self.db).list_tasks(
            tenant_id, request.approval_request_id
        )
        if not tasks:
            return

        existing = {
            (item.approver_id, item.role_level, item.action)
            for item in await self.repo.list_approval_logs(tenant_id, row.id)
        }
        for task in tasks:
            if task.status not in ("approved", "rejected"):
                continue
            action = "APPROVED" if task.status == "approved" else "REJECTED"
            role_level = task.assignee_role_code or ""
            approver_id = task.decided_by or task.assignee_user_id
            if (approver_id, role_level, action) in existing:
                continue
            self.db.add(
                LetterApprovalLog(
                    tenant_id=tenant_id,
                    letter_id=row.id,
                    approver_id=approver_id,
                    role_level=role_level,
                    action=action,
                    catatan=task.decision_note,
                    approved_at=task.decided_at,
                    signature_hash=task.signature_hash,
                )
            )

    # ======================================= bebas tanggungan (clearance)

    async def check_clearance_eligibility(
        self,
        tenant_id: uuid.UUID,
        *,
        requester_user_id: uuid.UUID | None = None,
        applicant_id: str | None = None,
        applicant_name: str | None = None,
        require_research_outputs: bool = True,
    ) -> dict[str, Any]:
        """Periksa apakah pemohon berhak atas Surat Bebas Tanggungan Lab.

        Syarat: seluruh pengajuan layanan milik pemohon berstatus bebas
        tanggungan dan seluruh luaran penelitiannya sudah diverifikasi.
        """
        if requester_user_id is None and not applicant_id and not applicant_name:
            raise BadRequestError(
                "Pemohon harus diidentifikasi (requester_user_id, applicant_id, atau applicant_name)."
            )

        outstanding: list[str] = []

        requests = await self.repo.list_service_requests_for(
            tenant_id,
            requester_user_id=requester_user_id,
            applicant_id=applicant_id,
        )
        if not requests and applicant_name:
            requests = await self._requests_by_name(tenant_id, applicant_name)
        counted = 0
        for request in requests:
            # Tiket pengajuan surat bebas tanggungan tidak boleh menghitung
            # dirinya sebagai tanggungan yang menggagalkan penerbitan surat.
            if request.service_code in CLEARANCE_SERVICE_CODES:
                continue
            counted += 1
            if request.liability_status != LIABILITY_COMPLETE:
                outstanding.append(
                    f"Pengajuan {request.ticket_code} ({request.title}) belum bebas "
                    f"tanggungan (status tanggungan: {request.liability_status})."
                )
        if counted == 0:
            outstanding.append(
                "Belum ada pengajuan layanan yang tercatat untuk pemohon."
            )

        outputs, _ = await self.repo.list_research_outputs(
            tenant_id,
            requester_user_id=requester_user_id,
            applicant_id=applicant_id,
            limit=200,
        )
        if not outputs and applicant_name:
            outputs, _ = await self.repo.list_research_outputs(tenant_id, limit=200)
            outputs = [
                o
                for o in outputs
                if (o.applicant_name or "").strip().lower()
                == applicant_name.strip().lower()
            ]
        for output in outputs:
            if not output.verified:
                outstanding.append(
                    f"Luaran penelitian '{output.title}' ({output.output_type}) belum diverifikasi."
                )
        if require_research_outputs and not outputs:
            outstanding.append("Belum ada luaran penelitian yang diverifikasi.")

        return {
            "eligible": not outstanding,
            "outstanding": outstanding,
            "service_request_count": len(requests),
            "research_output_count": len(outputs),
        }

    async def _requests_by_name(self, tenant_id: uuid.UUID, applicant_name: str):
        from sqlalchemy import select

        from app.modules.service_requests.models import ServiceRequest

        stmt = select(ServiceRequest).where(
            ServiceRequest.tenant_id == tenant_id,
            ServiceRequest.deleted_at.is_(None),
            ServiceRequest.applicant_name == applicant_name.strip(),
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def _clearance_request_id(
        self,
        tenant_id: uuid.UUID,
        *,
        requester_user_id: uuid.UUID | None = None,
        applicant_id: str | None = None,
        applicant_name: str | None = None,
    ) -> uuid.UUID | None:
        """Tiket pengajuan surat bebas tanggungan milik pemohon (jika ada).

        Surat yang diterbitkan ditautkan ke tiket ini supaya jejaknya
        (tiket → surat) tetap satu arah.
        """
        requests = await self.repo.list_service_requests_for(
            tenant_id,
            requester_user_id=requester_user_id,
            applicant_id=applicant_id,
        )
        if not requests and applicant_name:
            requests = await self._requests_by_name(tenant_id, applicant_name)
        candidates = [
            request
            for request in requests
            if request.service_code in CLEARANCE_SERVICE_CODES
            and request.status not in (STATUS_CANCELLED, STATUS_REJECTED)
        ]
        if not candidates:
            return None
        return max(candidates, key=lambda request: request.created_at).id

    async def issue_clearance_letter(
        self,
        tenant_id: uuid.UUID,
        payload: dict[str, Any],
        *,
        current_user: Any = None,
        tenant_slug: str | None = None,
        issued_by: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        """Terbitkan Surat Bebas Tanggungan Lab bila pemohon benar-benar bebas."""
        requester_user_id = payload.get("requester_user_id")
        applicant_id = payload.get("applicant_id")
        applicant_name = payload.get("applicant_name")

        eligibility = await self.check_clearance_eligibility(
            tenant_id,
            requester_user_id=requester_user_id,
            applicant_id=applicant_id,
            applicant_name=applicant_name,
        )
        if not eligibility["eligible"]:
            details = "; ".join(eligibility["outstanding"])
            raise BadRequestError(
                "Surat bebas tanggungan lab belum dapat diterbitkan. "
                "Hal yang masih tertunda: " + details
            )

        letter_type_id = payload.get("letter_type_id")
        if letter_type_id:
            letter_type = await self.repo.get_letter_type(tenant_id, letter_type_id)
            if letter_type is None:
                raise NotFoundError("Jenis surat tidak ditemukan.")
        else:
            letter_type = await self.repo.get_letter_type_by_code(
                tenant_id, DEFAULT_SURAT_BEBAS_LAB
            )
            if letter_type is None:
                raise NotFoundError(
                    f"Jenis surat '{DEFAULT_SURAT_BEBAS_LAB}' belum tersedia untuk tenant ini."
                )

        body_data = dict(payload.get("body_data") or {})
        if applicant_name and "applicant_name" not in body_data:
            body_data["applicant_name"] = applicant_name
        if applicant_id and "applicant_id" not in body_data:
            body_data["applicant_id"] = applicant_id

        source_request_id = await self._clearance_request_id(
            tenant_id,
            requester_user_id=requester_user_id,
            applicant_id=applicant_id,
            applicant_name=applicant_name,
        )

        letter = await self.create_letter(
            tenant_id,
            {
                "letter_type_id": letter_type.id,
                "subject": "Surat Bebas Tanggungan Laboratorium",
                "recipients": payload.get("recipients") or [],
                "body_data": body_data,
                "source_service_request_id": source_request_id,
            },
        )
        issued = await self.issue_letter(
            tenant_id,
            uuid.UUID(letter["id"]),
            {"body_data": body_data},
            current_user=current_user,
            tenant_slug=tenant_slug,
            issued_by=issued_by,
        )
        issued["eligibility"] = eligibility
        return issued

    # ========================================== luaran penelitian

    async def list_research_outputs(
        self,
        tenant_id: uuid.UUID,
        *,
        requester_user_id: uuid.UUID | None = None,
        applicant_id: str | None = None,
        verified: bool | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_research_outputs(
            tenant_id,
            requester_user_id=requester_user_id,
            applicant_id=applicant_id,
            verified=verified,
            limit=per_page,
            offset=(page - 1) * per_page,
        )
        return [serialize_research_output(row) for row in rows], total

    async def get_research_output(
        self, tenant_id: uuid.UUID, output_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_research_output(tenant_id, output_id)
        if row is None:
            raise NotFoundError("Luaran penelitian tidak ditemukan.")
        return serialize_research_output(row)

    async def create_research_output(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        row = ResearchOutput(
            tenant_id=tenant_id,
            requester_user_id=payload.get("requester_user_id"),
            applicant_name=payload.get("applicant_name"),
            applicant_id=payload.get("applicant_id"),
            output_type=payload.get("output_type") or "logbook",
            title=payload.get("title"),
            source_request_id=payload.get("source_request_id"),
            file_ref=payload.get("file_ref"),
            verified=False,
        )
        self.db.add(row)
        await self.db.flush()
        return serialize_research_output(row)

    async def upload_research_output_file(
        self,
        tenant_id: uuid.UUID,
        output_id: uuid.UUID,
        *,
        filename: str,
        data: bytes,
        content_type: str | None,
        current_user: Any = None,
        tenant_slug: str | None = None,
    ) -> dict[str, Any]:
        """Unggah berkas luaran penelitian (mis. logbook yang sudah diisi).

        Berkas disimpan di object storage folder ``research-outputs`` dan
        ``file_ref`` diisi dengan id objek penyimpanan.
        """
        row = await self.repo.get_research_output(tenant_id, output_id)
        if row is None:
            raise NotFoundError("Luaran penelitian tidak ditemukan.")
        if not data:
            raise BadRequestError("Berkas luaran penelitian wajib diunggah.")

        object_id = await self._store_research_output_file(
            tenant_id=tenant_id,
            tenant_slug=tenant_slug,
            current_user=current_user,
            filename=filename,
            data=data,
            content_type=content_type or "application/octet-stream",
        )
        if object_id is None:
            raise BadRequestError("Berkas luaran penelitian gagal disimpan.")
        row.file_ref = str(object_id)
        await self.db.flush()
        return serialize_research_output(row)

    async def _store_research_output_file(
        self,
        *,
        tenant_id: uuid.UUID,
        tenant_slug: str | None,
        current_user: Any,
        filename: str,
        data: bytes,
        content_type: str,
    ) -> uuid.UUID | None:
        """Simpan berkas luaran penelitian ke object storage."""
        if current_user is None:
            return None
        if not tenant_slug:
            tenant_slug = await self.repo.get_tenant_slug(tenant_id)
        if not tenant_slug:
            return None
        try:
            from app.modules.storage.service import StorageService

            folder_id = await self.repo.get_storage_folder_by_path(
                tenant_id, "research-outputs"
            )
            storage = StorageService(self.db)
            uploaded = await storage.upload(
                tenant_id,
                tenant_slug,
                filename=filename,
                content_type=content_type,
                data=data,
                folder_id=folder_id,
                visibility=None,
                is_web_asset=False,
                asset_category="research_outputs",
                current_user=current_user,
            )
            return uuid.UUID(str(uploaded["id"]))
        except Exception:  # noqa: BLE001 - dilaporkan ke pemanggil
            return None

    async def update_research_output(
        self, tenant_id: uuid.UUID, output_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        row = await self.repo.get_research_output(tenant_id, output_id)
        if row is None:
            raise NotFoundError("Luaran penelitian tidak ditemukan.")
        for field in (
            "applicant_name",
            "applicant_id",
            "output_type",
            "title",
            "source_request_id",
            "file_ref",
        ):
            if payload.get(field) is not None:
                setattr(row, field, payload[field])
        await self.db.flush()
        return serialize_research_output(row)

    async def verify_research_output(
        self,
        tenant_id: uuid.UUID,
        output_id: uuid.UUID,
        payload: dict[str, Any],
        *,
        verified_by: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        row = await self.repo.get_research_output(tenant_id, output_id)
        if row is None:
            raise NotFoundError("Luaran penelitian tidak ditemukan.")
        verified = bool(payload.get("verified", True))
        row.verified = verified
        row.verified_at = _now() if verified else None
        row.verified_by = verified_by if verified else None
        await self.db.flush()
        return serialize_research_output(row)

    async def delete_research_output(
        self, tenant_id: uuid.UUID, output_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_research_output(tenant_id, output_id)
        if row is None:
            raise NotFoundError("Luaran penelitian tidak ditemukan.")
        row.deleted_at = _now()
        await self.db.flush()
        return {"id": str(row.id), "deleted": True}

    # =================================================== sampel F-06

    async def list_sample_submissions(
        self,
        tenant_id: uuid.UUID,
        *,
        letter_id: uuid.UUID | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_sample_submissions(
            tenant_id, letter_id=letter_id, limit=per_page, offset=(page - 1) * per_page
        )
        return [serialize_sample_submission(row) for row in rows], total

    async def get_sample_submission(
        self, tenant_id: uuid.UUID, sample_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_sample_submission(tenant_id, sample_id)
        if row is None:
            raise NotFoundError("Penerimaan sampel tidak ditemukan.")
        return serialize_sample_submission(row)

    async def create_sample_submission(
        self, tenant_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        row = SampleSubmission(
            tenant_id=tenant_id,
            letter_id=payload.get("letter_id"),
            reference_no=payload.get("reference_no"),
            applicant_name=payload.get("applicant_name"),
            applicant_id=payload.get("applicant_id"),
            sample_description=payload.get("sample_description"),
            quantity=payload.get("quantity", 1),
            unit=payload.get("unit") or "sampel",
            received_at=_parse_datetime(payload.get("received_at")) or _now(),
            received_by=payload.get("received_by"),
            condition_on_receipt=payload.get("condition_on_receipt"),
            notes=payload.get("notes"),
        )
        self.db.add(row)
        await self.db.flush()
        return serialize_sample_submission(row)

    async def update_sample_submission(
        self, tenant_id: uuid.UUID, sample_id: uuid.UUID, payload: dict[str, Any]
    ) -> dict[str, Any]:
        row = await self.repo.get_sample_submission(tenant_id, sample_id)
        if row is None:
            raise NotFoundError("Penerimaan sampel tidak ditemukan.")
        for field in (
            "reference_no",
            "applicant_name",
            "applicant_id",
            "sample_description",
            "unit",
            "condition_on_receipt",
            "notes",
        ):
            if field in payload and payload[field] is not None:
                setattr(row, field, payload[field])
        if payload.get("quantity") is not None:
            row.quantity = payload["quantity"]
        if payload.get("received_at"):
            parsed = _parse_datetime(payload["received_at"])
            if parsed is not None:
                row.received_at = parsed
        await self.db.flush()
        return serialize_sample_submission(row)

    async def delete_sample_submission(
        self, tenant_id: uuid.UUID, sample_id: uuid.UUID
    ) -> dict[str, Any]:
        row = await self.repo.get_sample_submission(tenant_id, sample_id)
        if row is None:
            raise NotFoundError("Penerimaan sampel tidak ditemukan.")
        row.deleted_at = _now()
        await self.db.flush()
        return {"id": str(row.id), "deleted": True}

    # ==================================================== seeding

    async def seed_defaults(self, tenant_id: uuid.UUID) -> list[dict[str, Any]]:
        """Pastikan tenant punya jenis surat bawaan.

        Dipanggil secara lazy saat admin membuka daftar jenis surat, sehingga
        tenant yang sudah ada mendapat jenis surat standar tanpa perlu
        migrasi data manual.
        """
        created: list[dict[str, Any]] = []

        letterhead = await self.repo.get_default_letterhead(tenant_id)
        if letterhead is None:
            letterhead = TenantLetterhead(
                tenant_id=tenant_id,
                name=DEFAULT_LETTERHEAD_NAME,
                level="laboratory",
                html_template=DEFAULT_KOP_HTML,
                is_default=True,
            )
            self.db.add(letterhead)
            await self.db.flush()

        number_format = await self.repo.get_default_number_format(tenant_id)
        if number_format is None:
            number_format = DocumentNumberFormat(
                tenant_id=tenant_id,
                name="Format Standar",
                pattern=DEFAULT_NUMBER_PATTERN,
                reset_policy="yearly",
                is_active=True,
            )
            self.db.add(number_format)
            await self.db.flush()

        for spec in DEFAULT_LETTER_TYPE_SPECS:
            existing = await self.repo.get_letter_type_by_code(tenant_id, spec["code"])
            if existing is not None:
                continue
            letter_type = LetterType(
                tenant_id=tenant_id,
                code=spec["code"],
                name=spec["name"],
                category=spec["category"],
                requires_approval=True,
                is_active=True,
                letterhead_id=letterhead.id,
                number_format_id=number_format.id,
                service_code=LETTER_TYPE_SERVICE_CODES.get(spec["code"]),
            )
            self.db.add(letter_type)
            await self.db.flush()
            version = LetterTypeVersion(
                tenant_id=tenant_id,
                letter_type_id=letter_type.id,
                version=1,
                form_schema=spec["form_schema"],
                html_template=spec["html_template"],
                change_note="Versi bawaan sistem.",
                is_published=True,
            )
            self.db.add(version)
            await self.db.flush()
            created.append(serialize_letter_type(letter_type))

        created.extend(await self._seed_service_letter_types(tenant_id, letterhead, number_format))
        await self._link_letter_type_services(tenant_id)
        return created

    async def _link_letter_type_services(
        self, tenant_id: uuid.UUID
    ) -> None:
        """Pastikan tiap jenis surat terhubung ke kode layanan & alur persetujuan.

        Jenis surat lama yang belum punya kode layanan mengikuti pemetaan
        bawaan sistem. Alur persetujuan diambil dari jenis layanan bila
        jenis surat belum memilih alurnya sendiri.
        """
        rows = await self.repo.list_letter_types(tenant_id)
        service_rows = await self.repo.list_service_types(tenant_id)
        flow_by_code: dict[str, uuid.UUID] = {}
        owners: dict[uuid.UUID, set[str]] = {}
        for service_row in service_rows:
            code = (service_row.code or "").strip().upper()
            if not code or not service_row.approval_flow_id:
                continue
            flow_by_code[code] = service_row.approval_flow_id
            owners.setdefault(service_row.approval_flow_id, set()).add(code)
        changed = False
        for row in rows:
            if not row.service_code:
                mapped = LETTER_TYPE_SERVICE_CODES.get(row.code)
                if mapped:
                    row.service_code = mapped
                    changed = True
            if not row.approval_flow_id and row.service_code:
                flow_id = await self._resolve_approval_flow_id(
                    tenant_id, None, row.service_code
                )
                if flow_id:
                    row.approval_flow_id = flow_id
                    changed = True
            elif row.approval_flow_id and row.service_code:
                expected = flow_by_code.get(row.service_code)
                if (
                    expected
                    and expected != row.approval_flow_id
                    and row.approval_flow_id in owners
                    and row.service_code not in owners[row.approval_flow_id]
                ):
                    # Alur warisan dari kode layanan lain — mis. nama alur pernah
                    # diubah sehingga jenis surat tertinggal ke alur lama.
                    row.approval_flow_id = expected
                    changed = True
        if changed:
            await self.db.flush()

    async def _seed_service_letter_types(
        self,
        tenant_id: uuid.UUID,
        letterhead: TenantLetterhead,
        number_format: DocumentNumberFormat,
    ) -> list[dict[str, Any]]:
        """Seed surat siap pakai untuk layanan di halaman landing.

        Setiap layanan punya satu jenis surat HTML yang sudah memuat nomor
        surat, data pemohon, blok tanda tangan approver, dan QR keaslian.
        Pemetaan placeholder tanda tangan disimpan pada
        ``template_mappings["signatures"]`` supaya slot approver terisi sesuai
        urutan tahap alur persetujuan.
        """
        created: list[dict[str, Any]] = []
        for spec in SERVICE_LETTER_SPECS:
            existing = await self.repo.get_letter_type_by_code(tenant_id, spec.code)
            if existing is not None:
                await self._refresh_builtin_version(tenant_id, existing, spec)
                continue
            letter_type = LetterType(
                tenant_id=tenant_id,
                code=spec.code,
                name=spec.name,
                category=spec.category,
                requires_approval=True,
                is_active=True,
                letterhead_id=letterhead.id,
                number_format_id=number_format.id,
                service_code=spec.service_code,
            )
            self.db.add(letter_type)
            await self.db.flush()
            version = LetterTypeVersion(
                tenant_id=tenant_id,
                letter_type_id=letter_type.id,
                version=1,
                form_schema=spec.form_schema,
                html_template=spec.html_template,
                change_note="Surat siap pakai bawaan sistem.",
                is_published=True,
                template_mappings=spec.signature_mappings,
            )
            self.db.add(version)
            await self.db.flush()
            created.append(serialize_letter_type(letter_type))
        return created

    async def _refresh_builtin_version(
        self,
        tenant_id: uuid.UUID,
        letter_type: LetterType,
        spec: Any,
    ) -> bool:
        """Perbarui versi template bawaan bila admin belum mengubahnya.

        Sidik jari isi template bawaan disimpan pada versi template. Kalau
        isi saat ini masih sama dengan sidik jari itu, template boleh
        diganti dengan versi terbaru; kalau berbeda, berarti admin sudah
        menyuntingnya sehingga tidak boleh ditimpa.
        """
        version = await self.repo.get_published_version(tenant_id, letter_type.id)
        if version is None:
            return False
        mappings = version.template_mappings or {}
        stored_sha = mappings.get("builtin_sha256")
        current_sha = hashlib.sha256(
            (version.html_template or "").encode("utf-8")
        ).hexdigest()
        if stored_sha is not None and stored_sha != current_sha:
            return False
        if stored_sha == spec.builtin_sha256:
            return False
        version.html_template = spec.html_template
        version.form_schema = spec.form_schema
        version.template_mappings = spec.signature_mappings
        await self.db.flush()
        return True


__all__ = [
    "DEFAULT_LETTER_TYPE_CODES",
    "DEFAULT_LETTER_TYPE_SPECS",
    "DEFAULT_NUMBER_PATTERN",
    "LettersService",
]
