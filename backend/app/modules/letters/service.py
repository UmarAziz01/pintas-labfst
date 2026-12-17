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

import uuid
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.common.exceptions import BadRequestError, ConflictError, NotFoundError
from app.common.utils import generate_qr_token
from app.core.config import settings
from app.modules.lettering.service import LetteringService
from app.modules.letters.models import (
    DEFAULT_FORM_F06,
    DEFAULT_LETTER_TYPE_CODES,
    DEFAULT_SURAT_BEBAS_LAB,
    DEFAULT_SURAT_IZIN_PENELITIAN,
    DEFAULT_SURAT_PENGANTAR_PRAKTIKUM,
    STATUS_DRAFT,
    STATUS_ISSUED,
    STATUS_REVOKED,
    DocumentNumberFormat,
    Letter,
    LetterAttachment,
    LetterType,
    LetterTypeVersion,
    ResearchOutput,
    SampleSubmission,
    TenantLetterhead,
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
from app.modules.letters.pdf_renderer import (
    PdfRenderError,
    render_html,
    render_pdf,
    validate_template,
)
from app.modules.letters.repository import LettersRepository
from app.modules.service_requests.models import LIABILITY_COMPLETE

#: Pattern penomoran bawaan bila tenant belum punya format sendiri.
DEFAULT_NUMBER_PATTERN = "{{SEQ}}/{{DOC_CODE}}/{{YEAR}}"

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
        for field in ("name", "level", "logo_left_url", "logo_right_url", "html_template"):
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
        row = LetterType(
            tenant_id=tenant_id,
            code=code,
            name=name,
            category=payload.get("category") or "umum",
            requires_approval=bool(payload.get("requires_approval", True)),
            is_active=bool(payload.get("is_active", True)),
            letterhead_id=payload.get("letterhead_id"),
            number_format_id=payload.get("number_format_id"),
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
        for field in ("letterhead_id", "number_format_id"):
            if field in payload:
                setattr(row, field, payload[field])
        await self.db.flush()
        return serialize_letter_type(row)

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
        html_template = payload.get("html_template") or ""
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
            _validate_html_template(payload["html_template"])
            row.html_template = payload["html_template"]
        if payload.get("change_note") is not None:
            row.change_note = payload["change_note"]
        if payload.get("is_published") is not None:
            row.is_published = bool(payload["is_published"])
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

    # --------------------------------------------- penomoran & penerbitan

    async def _allocate_letter_no(
        self,
        tenant_id: uuid.UUID,
        *,
        letter_type: LetterType,
        doc_code: str,
        unit_code: str | None,
        on_date: date,
    ) -> str:
        """Alokasikan nomor surat dari format penomoran tenant.

        Counter diambil dari modul ``lettering`` (baris dikunci
        ``SELECT ... FOR UPDATE``) sehingga dua penerbitan paralel tidak pernah
        mendapat nomor yang sama.
        """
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
    ) -> dict[str, Any]:
        """Terbitkan surat: alokasikan nomor, render PDF + QR, simpan ke storage."""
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

        issued_at = _parse_datetime(payload.get("issued_at")) or _now()
        on_date = issued_at.date()
        doc_code = row.doc_code or letter_type.code
        row.doc_code = doc_code
        row.letter_no = await self._allocate_letter_no(
            tenant_id,
            letter_type=letter_type,
            doc_code=doc_code,
            unit_code=payload.get("unit_code"),
            on_date=on_date,
        )

        letterhead = await self._resolve_letterhead(tenant_id, letter_type, row)
        verify_url = self.build_verify_url(row.qr_token)

        # Template rusak → jangan terbitkan surat yang isinya tidak bisa dirender.
        _validate_html_template(version.html_template or "")

        try:
            rendered = self._render_letter(
                version=version,
                body_data=row.body_data or {},
                letterhead=letterhead,
                letter_no=row.letter_no,
                doc_code=doc_code,
                verify_url=verify_url,
            )
            row.rendered_html = rendered.html
            pdf_bytes: bytes | None = rendered.pdf_bytes
        except PdfRenderError:
            # QR/PDF gagal dirender — surat tetap terbit dengan HTML saja.
            row.rendered_html = render_html(
                version.html_template or "",
                row.body_data or {},
                letterhead_name=letterhead.name if letterhead else None,
                letter_no=row.letter_no,
                doc_code=doc_code,
                verify_url=verify_url,
            )
            pdf_bytes = None

        if pdf_bytes is not None:
            pdf_object_id = await self._store_pdf(
                tenant_id=tenant_id,
                tenant_slug=tenant_slug,
                current_user=current_user,
                letter_no=row.letter_no,
                pdf_bytes=pdf_bytes,
            )
            if pdf_object_id is not None:
                row.pdf_object_id = pdf_object_id

        row.status = STATUS_ISSUED
        row.issued_at = issued_at
        row.issued_by = issued_by or row.issued_by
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

    # -------------------------------------------------------- lampiran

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

    def _render_letter(
        self,
        *,
        version: LetterTypeVersion,
        body_data: dict[str, Any],
        letterhead: TenantLetterhead | None,
        letter_no: str,
        doc_code: str,
        verify_url: str,
    ):
        letterhead_html = ""
        if letterhead is not None:
            logos = []
            if letterhead.logo_left_url:
                logos.append(f'<img src="{letterhead.logo_left_url}" alt="logo" />')
            if letterhead.logo_right_url:
                logos.append(f'<img src="{letterhead.logo_right_url}" alt="logo" />')
            letterhead_html = (
                f'<div class="letterhead">{letterhead.html_template or ""}'
                f'<div class="letterhead-logos">{" ".join(logos)}</div></div>'
            )
        return render_pdf(
            version.html_template or "",
            body_data,
            letterhead_html=letterhead_html,
            letterhead_name=letterhead.name if letterhead else None,
            letter_no=letter_no,
            doc_code=doc_code,
            verify_url=verify_url,
        )

    async def _store_pdf(
        self,
        *,
        tenant_id: uuid.UUID,
        tenant_slug: str | None,
        current_user: Any,
        letter_no: str,
        pdf_bytes: bytes,
    ) -> uuid.UUID | None:
        """Simpan PDF surat ke object storage (folder ``letters``)."""
        if current_user is None:
            return None
        if not tenant_slug:
            tenant_slug = await self.repo.get_tenant_slug(tenant_id)
        if not tenant_slug:
            return None
        try:
            from app.modules.storage.service import StorageService

            folder_id = await self.repo.get_storage_folder(tenant_id, "letters", "letters")
            storage = StorageService(self.db)
            uploaded = await storage.upload(
                tenant_id,
                tenant_slug,
                filename=f"{letter_no}.pdf",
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
            return None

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
            "message": message,
        }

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
        if not requests:
            outstanding.append(
                "Belum ada pengajuan layanan yang tercatat untuk pemohon."
            )
        for request in requests:
            if request.liability_status != LIABILITY_COMPLETE:
                outstanding.append(
                    f"Pengajuan {request.ticket_code} ({request.title}) belum bebas "
                    f"tanggungan (status tanggungan: {request.liability_status})."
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

        letter = await self.create_letter(
            tenant_id,
            {
                "letter_type_id": letter_type.id,
                "subject": "Surat Bebas Tanggungan Laboratorium",
                "recipients": payload.get("recipients") or [],
                "body_data": body_data,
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
                html_template=(
                    '<div class="letterhead-text"><strong>{{tenant_name}}</strong>'
                    "<br />Laboratorium</div>"
                ),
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
        return created


__all__ = [
    "DEFAULT_LETTER_TYPE_CODES",
    "DEFAULT_LETTER_TYPE_SPECS",
    "DEFAULT_NUMBER_PATTERN",
    "LettersService",
]
