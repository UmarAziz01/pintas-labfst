"""Unit test modul surat dinamis.

Cakupan:

* pembuatan jenis surat + versi template (nomor versi naik otomatis),
* render pattern penomoran variabel (``{{SEQ}}/{{DOC_CODE}}/{{YEAR}}``),
* alokasi counter atomik tidak menghasilkan nomor kembar,
* keunikan token QR,
* verifikasi publik untuk surat terbit dan surat yang dicabut,
* Surat Bebas Tanggungan Lab ditolak saat tanggungan belum lunas,
* alur verifikasi luaran penelitian.

Test memakai session tiruan (mock), sama seperti ``test_lettering.py`` — tidak
ada database sungguhan pada unit test.
"""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest
from app.common.exceptions import BadRequestError, ConflictError
from app.modules.letters.models import (
    DEFAULT_SURAT_BEBAS_LAB,
    STATUS_ISSUED,
    STATUS_REVOKED,
    DocumentNumberFormat,
    Letter,
    LetterType,
    LetterTypeVersion,
    ResearchOutput,
    SampleSubmission,
    TenantLetterhead,
)
from app.modules.letters.numbering import (
    build_context,
    period_key_for,
    render_pattern,
    validate_pattern,
)
from app.modules.letters.service import LettersService
from app.modules.lettering.models import LetterCounter
from app.modules.lettering.service import LetteringService
from app.modules.service_requests.models import (
    LIABILITY_COMPLETE,
    LIABILITY_PENDING,
    ServiceRequest,
)

TENANT_ID = uuid.uuid4()


# ------------------------------------------------------------------ alat


class FakeDB:
    """Session tiruan: mencatat objek yang ditambahkan dan memberi id."""

    def __init__(self) -> None:
        self.added: list[object] = []

    def add(self, obj) -> None:
        obj.id = uuid.uuid4()
        now = datetime.now(UTC)
        obj.created_at = now
        obj.updated_at = now
        self.added.append(obj)

    async def flush(self) -> None:
        return None

    async def execute(self, stmt):  # pragma: no cover - tidak dipakai di test
        return MagicMock()

    async def commit(self) -> None:
        return None


class FakeRepo:
    """Repository tiruan yang membaca objek dari FakeDB."""

    def __init__(self, db: FakeDB) -> None:
        self.db = db

    def _rows(self, model) -> list:
        return [obj for obj in self.db.added if isinstance(obj, model)]

    # kop surat
    async def get_letterhead(self, tenant_id, letterhead_id):
        for row in self._rows(TenantLetterhead):
            if row.id == letterhead_id:
                return row
        return None

    async def get_default_letterhead(self, tenant_id):
        for row in self._rows(TenantLetterhead):
            if row.is_default:
                return row
        return None

    async def list_letterheads(self, tenant_id):
        return self._rows(TenantLetterhead)

    # format penomoran
    async def get_number_format(self, tenant_id, number_format_id):
        for row in self._rows(DocumentNumberFormat):
            if row.id == number_format_id:
                return row
        return None

    async def get_default_number_format(self, tenant_id):
        for row in self._rows(DocumentNumberFormat):
            if row.is_active:
                return row
        return None

    # jenis surat & versi
    async def get_letter_type(self, tenant_id, letter_type_id):
        for row in self._rows(LetterType):
            if row.id == letter_type_id:
                return row
        return None

    async def get_letter_type_by_code(self, tenant_id, code):
        for row in self._rows(LetterType):
            if row.code == code.strip().upper():
                return row
        return None

    async def list_letter_types(self, tenant_id, only_active=False):
        return self._rows(LetterType)

    async def list_versions(self, tenant_id, letter_type_id):
        rows = [
            row
            for row in self._rows(LetterTypeVersion)
            if row.letter_type_id == letter_type_id
        ]
        return sorted(rows, key=lambda r: r.version, reverse=True)

    async def get_version(self, tenant_id, version_id):
        for row in self._rows(LetterTypeVersion):
            if row.id == version_id:
                return row
        return None

    async def max_version(self, tenant_id, letter_type_id):
        versions = [
            row.version
            for row in self._rows(LetterTypeVersion)
            if row.letter_type_id == letter_type_id
        ]
        return max(versions) if versions else 0

    async def get_published_version(self, tenant_id, letter_type_id):
        rows = await self.list_versions(tenant_id, letter_type_id)
        for row in rows:
            if row.is_published:
                return row
        return None

    # surat
    async def get_letter(self, tenant_id, letter_id):
        for row in self._rows(Letter):
            if row.id == letter_id:
                return row
        return None

    async def get_letter_by_qr_token(self, tenant_id, qr_token):
        for row in self._rows(Letter):
            if row.qr_token == qr_token:
                return row
        return None

    async def qr_token_exists(self, tenant_id, qr_token):
        return any(row.qr_token == qr_token for row in self._rows(Letter))

    async def list_attachments(self, tenant_id, letter_id):
        return []

    # pengajuan layanan
    async def list_service_requests_for(
        self, tenant_id, requester_user_id=None, applicant_id=None
    ):
        return []

    # luaran penelitian
    async def list_research_outputs(
        self,
        tenant_id,
        requester_user_id=None,
        applicant_id=None,
        verified=None,
        limit=20,
        offset=0,
    ):
        return list(self._rows(ResearchOutput)), len(self._rows(ResearchOutput))

    async def get_research_output(self, tenant_id, output_id):
        for row in self._rows(ResearchOutput):
            if row.id == output_id:
                return row
        return None

    # sampel
    async def list_sample_submissions(self, tenant_id, letter_id=None, limit=20, offset=0):
        return list(self._rows(SampleSubmission)), len(self._rows(SampleSubmission))

    async def get_sample_submission(self, tenant_id, sample_id):
        for row in self._rows(SampleSubmission):
            if row.id == sample_id:
                return row
        return None

    # lain-lain
    async def get_tenant_code(self, tenant_id):
        return "FST"

    async def get_storage_folder(self, tenant_id, category, slug):
        return None


def _service() -> tuple[LettersService, FakeDB, FakeRepo]:
    """Buat service dengan repository tiruan."""
    db = FakeDB()
    service = LettersService(db)  # type: ignore[arg-type]
    repo = FakeRepo(db)
    service.repo = repo  # type: ignore[assignment]
    return service, db, repo


def _lettering_service(counter: LetterCounter | None) -> tuple[LetteringService, MagicMock]:
    db = MagicMock()
    db.add = MagicMock()
    db.flush = AsyncMock()
    result = MagicMock()
    result.scalar_one_or_none.return_value = counter
    result.scalar_one.return_value = counter
    db.execute = AsyncMock(return_value=result)
    return LetteringService(db), db


# ------------------------------------------------- jenis surat & versi


@pytest.mark.asyncio
async def test_create_letter_type_and_version() -> None:
    """Jenis surat dibuat, lalu versinya naik otomatis dan bisa diterbitkan."""
    service, db, repo = _service()
    repo.get_letter_type_by_code = AsyncMock(return_value=None)
    repo.max_version = AsyncMock(return_value=1)
    repo.list_versions = AsyncMock(return_value=[])

    letter_type = await service.create_letter_type(
        TENANT_ID,
        {
            "code": "SURAT_IZIN_PENELITIAN",
            "name": "Surat Izin Penelitian",
            "category": "penelitian",
        },
    )

    assert letter_type["code"] == "SURAT_IZIN_PENELITIAN"
    assert letter_type["name"] == "Surat Izin Penelitian"
    assert letter_type["requires_approval"] is True

    version = await service.create_version(
        TENANT_ID,
        uuid.UUID(letter_type["id"]),
        {
            "form_schema": {"type": "object"},
            "html_template": "<p>{{applicant_name}}</p>",
            "change_note": "Versi 2",
        },
    )
    assert version["version"] == 2
    assert version["is_published"] is False

    repo.get_version = AsyncMock(return_value=db.added[-1])
    published = await service.publish_version(TENANT_ID, uuid.UUID(version["id"]))
    assert published["is_published"] is True


@pytest.mark.asyncio
async def test_create_letter_type_rejects_duplicate_code() -> None:
    service, _db, repo = _service()
    repo.get_letter_type_by_code = AsyncMock(
        return_value=LetterType(
            id=uuid.uuid4(),
            tenant_id=TENANT_ID,
            code="SURAT_IZIN_PENELITIAN",
            name="Sudah ada",
        )
    )

    with pytest.raises(ConflictError):
        await service.create_letter_type(
            TENANT_ID, {"code": "SURAT_IZIN_PENELITIAN", "name": "Duplikat"}
        )


# ---------------------------------------------------- render penomoran


def test_render_pattern_with_variables() -> None:
    """Pattern variabel dirender dari konteks."""
    context = build_context(
        seq=7,
        doc_code="SURAT_IZIN_PENELITIAN",
        unit_code="LAB",
        tenant_code="FST",
        on_date=date(2026, 12, 14),
    )

    letter_no = render_pattern("{{SEQ}}/{{DOC_CODE}}/{{YEAR}}", context)

    assert letter_no == "007/SURAT_IZIN_PENELITIAN/2026"
    assert context["ROMAN_MONTH"] == "XII"
    assert context["MONTH"] == "12"
    assert render_pattern("{{SEQ}}/{{DOC_CODE}}/{{ROMAN_MONTH}}", context) == (
        "007/SURAT_IZIN_PENELITIAN/XII"
    )


def test_render_pattern_keeps_unknown_variable() -> None:
    """Placeholder tanpa nilai dibiarkan apa adanya."""
    assert render_pattern("{{SEQ}}/{{UNKNOWN}}", {"SEQ": "001"}) == "001/{{UNKNOWN}}"


def test_validate_pattern_rejects_unknown_variable() -> None:
    with pytest.raises(BadRequestError):
        validate_pattern("{{SEQ}}/{{NOPE}}")


def test_period_key_follows_reset_policy() -> None:
    """Partisi counter mengikuti kebijakan reset."""
    today = date(2026, 12, 14)
    assert period_key_for("yearly", today=today) == "2026"
    assert period_key_for("monthly", today=today) == "2026-12"
    assert period_key_for("academic_period", today=today) == "2026-2027"
    assert period_key_for("never", today=today) == "all"


# ------------------------------------------------- alokasi counter atomik


@pytest.mark.asyncio
async def test_allocate_scope_number_is_unique_and_locked() -> None:
    """Counter naik berurutan dan baris dikunci saat alokasi."""
    counter = LetterCounter(
        id=uuid.uuid4(),
        tenant_id=TENANT_ID,
        scope_key="doc:SURAT_IZIN_PENELITIAN",
        period_key="2026",
        last_number=0,
    )
    service, db = _lettering_service(counter)

    first = await service.allocate_scope_number(TENANT_ID, counter.scope_key, counter.period_key)
    second = await service.allocate_scope_number(TENANT_ID, counter.scope_key, counter.period_key)

    assert first == 1
    assert second == 2
    assert counter.last_number == 2

    # Statement terakhir harus mengunci baris counter (SELECT ... FOR UPDATE).
    stmt = db.execute.await_args_list[-1].args[0]
    assert stmt._for_update_arg is not None


@pytest.mark.asyncio
async def test_allocate_scope_number_isolated_per_scope() -> None:
    """Dua jenis surat punya counter terpisah."""

    counters = {
        "doc:A": LetterCounter(
            id=uuid.uuid4(),
            tenant_id=TENANT_ID,
            scope_key="doc:A",
            period_key="2026",
            last_number=0,
        ),
        "doc:B": LetterCounter(
            id=uuid.uuid4(),
            tenant_id=TENANT_ID,
            scope_key="doc:B",
            period_key="2026",
            last_number=0,
        ),
    }

    class _ScopeDB:
        def __init__(self) -> None:
            self.add = MagicMock()
            self.flush = AsyncMock()

        async def execute(self, stmt):
            params = stmt.compile().params
            scope = params.get("scope_key_1")
            counter_id = params.get("id_1")
            row = counters.get(scope)
            if row is None and counter_id is not None:
                row = next((c for c in counters.values() if c.id == counter_id), None)
            result = MagicMock()
            result.scalar_one_or_none.return_value = row
            result.scalar_one.return_value = row
            return result

    service = LetteringService(_ScopeDB())  # type: ignore[arg-type]

    assert await service.allocate_scope_number(TENANT_ID, "doc:A", "2026") == 1
    assert await service.allocate_scope_number(TENANT_ID, "doc:A", "2026") == 2
    assert await service.allocate_scope_number(TENANT_ID, "doc:B", "2026") == 1


# -------------------------------------------------------------- token QR


@pytest.mark.asyncio
async def test_qr_token_is_unique(monkeypatch) -> None:
    """Token QR dibuat ulang bila token sebelumnya sudah dipakai."""
    service, _db, repo = _service()
    repo.qr_token_exists = AsyncMock(side_effect=[True, False])

    tokens = iter(["token-pertama", "token-kedua"])
    monkeypatch.setattr(
        "app.modules.letters.service.generate_qr_token", lambda *a, **k: next(tokens)
    )

    token = await service._generate_unique_qr_token(TENANT_ID)

    assert token == "token-kedua"
    assert repo.qr_token_exists.await_count == 2


@pytest.mark.asyncio
async def test_create_letter_generates_distinct_qr_tokens() -> None:
    service, _db, repo = _service()
    repo.qr_token_exists = AsyncMock(return_value=False)
    repo.get_letter_type = AsyncMock(
        return_value=LetterType(
            id=uuid.uuid4(),
            tenant_id=TENANT_ID,
            code="SURAT_IZIN_PENELITIAN",
            name="Surat Izin Penelitian",
        )
    )
    repo.get_published_version = AsyncMock(
        return_value=LetterTypeVersion(
            id=uuid.uuid4(),
            tenant_id=TENANT_ID,
            letter_type_id=uuid.uuid4(),
            version=1,
            html_template="<p>{{applicant_name}}</p>",
        )
    )

    first = await service.create_letter(
        TENANT_ID, {"letter_type_id": uuid.uuid4(), "subject": "Satu"}
    )
    second = await service.create_letter(
        TENANT_ID, {"letter_type_id": uuid.uuid4(), "subject": "Dua"}
    )

    assert first["qr_token"]
    assert second["qr_token"]
    assert first["qr_token"] != second["qr_token"]
    assert first["status"] == "draft"


# ------------------------------------------------------ verifikasi publik


def _issued_letter(status: str = STATUS_ISSUED) -> Letter:
    return Letter(
        id=uuid.uuid4(),
        tenant_id=TENANT_ID,
        letter_type_id=uuid.uuid4(),
        letter_type_version_id=uuid.uuid4(),
        letter_no="001/SURAT/2026",
        doc_code="SURAT",
        subject="Surat uji",
        status=status,
        qr_token="qr-token-uji",
        issued_at=datetime(2026, 12, 14, 9, 0, tzinfo=UTC),
        issued_by=uuid.uuid4(),
        recipients=[],
        body_data={},
    )


@pytest.mark.asyncio
async def test_public_verify_returns_verified_for_issued_letter() -> None:
    service, db, repo = _service()
    letterhead = TenantLetterhead(
        id=uuid.uuid4(),
        tenant_id=TENANT_ID,
        name="Laboratorium Kimia",
        level="laboratory",
        is_default=True,
    )
    db.added.append(letterhead)
    letter = _issued_letter()
    letter.letterhead_id = letterhead.id
    repo.get_letter_by_qr_token = AsyncMock(return_value=letter)
    repo.get_letter_type = AsyncMock(return_value=None)
    repo.get_letterhead = AsyncMock(return_value=letterhead)

    data = await service.verify_by_qr_token(TENANT_ID, "qr-token-uji")

    assert data["verified"] is True
    assert data["revoked"] is False
    assert data["letter_no"] == "001/SURAT/2026"
    assert data["doc_code"] == "SURAT"
    assert data["subject"] == "Surat uji"
    assert data["issued_date"] == "2026-12-14"
    assert data["issuing_organisation"] == "Laboratorium Kimia"
    assert data["qr_token"] == "qr-token-uji"


@pytest.mark.asyncio
async def test_public_verify_reports_revoked_letter() -> None:
    service, _db, repo = _service()
    letter = _issued_letter(status=STATUS_REVOKED)
    letter.revoked_at = datetime(2026, 12, 15, 8, 0, tzinfo=UTC)
    letter.revocation_reason = "Nomor salah cetak"
    repo.get_letter_by_qr_token = AsyncMock(return_value=letter)
    repo.get_letter_type = AsyncMock(return_value=None)
    repo.get_letterhead = AsyncMock(return_value=None)

    data = await service.verify_by_qr_token(TENANT_ID, "qr-token-uji")

    assert data["revoked"] is True
    assert data["verified"] is False
    assert data["revocation_reason"] == "Nomor salah cetak"


@pytest.mark.asyncio
async def test_public_verify_unknown_token() -> None:
    service, _db, repo = _service()
    repo.get_letter_by_qr_token = AsyncMock(return_value=None)

    data = await service.verify_by_qr_token(TENANT_ID, "tidak-ada")

    assert data["verified"] is False
    assert data["found"] is False


# -------------------------------------------- bebas tanggungan (clearance)


def _service_request(liability: str) -> ServiceRequest:
    return ServiceRequest(
        id=uuid.uuid4(),
        tenant_id=TENANT_ID,
        ticket_code="SR-2026-0001",
        title="Peminjaman Alat",
        applicant_name="Budi",
        applicant_id="2210112233",
        requester_user_id=uuid.uuid4(),
        liability_status=liability,
    )


@pytest.mark.asyncio
async def test_clearance_refused_when_liability_pending() -> None:
    """Surat bebas tanggungan ditolak selama ada tanggungan outstanding."""
    service, _db, repo = _service()
    repo.list_service_requests_for = AsyncMock(
        return_value=[_service_request(LIABILITY_PENDING)]
    )
    repo.list_research_outputs = AsyncMock(
        return_value=(
            [
                ResearchOutput(
                    id=uuid.uuid4(),
                    tenant_id=TENANT_ID,
                    applicant_name="Budi",
                    applicant_id="2210112233",
                    output_type="logbook",
                    title="Logbook Praktikum",
                    verified=True,
                )
            ],
            1,
        )
    )

    result = await service.check_clearance_eligibility(
        TENANT_ID, requester_user_id=uuid.uuid4(), applicant_id="2210112233"
    )

    assert result["eligible"] is False
    assert any("belum bebas tanggungan" in item for item in result["outstanding"])


@pytest.mark.asyncio
async def test_clearance_allowed_when_liability_cleared() -> None:
    """Surat bebas tanggungan boleh terbit bila semua kewajiban lunas."""
    service, _db, repo = _service()
    repo.list_service_requests_for = AsyncMock(
        return_value=[_service_request(LIABILITY_COMPLETE)]
    )
    repo.list_research_outputs = AsyncMock(
        return_value=(
            [
                ResearchOutput(
                    id=uuid.uuid4(),
                    tenant_id=TENANT_ID,
                    applicant_name="Budi",
                    applicant_id="2210112233",
                    output_type="logbook",
                    title="Logbook Praktikum",
                    verified=True,
                )
            ],
            1,
        )
    )

    result = await service.check_clearance_eligibility(
        TENANT_ID, requester_user_id=uuid.uuid4(), applicant_id="2210112233"
    )

    assert result["eligible"] is True
    assert result["outstanding"] == []


@pytest.mark.asyncio
async def test_clearance_issue_raises_when_not_eligible() -> None:
    """Penerbitan ditolak dengan pesan yang menyebut item yang tertunda."""
    service, _db, repo = _service()
    repo.list_service_requests_for = AsyncMock(
        return_value=[_service_request(LIABILITY_PENDING)]
    )
    repo.list_research_outputs = AsyncMock(
        return_value=(
            [
                ResearchOutput(
                    id=uuid.uuid4(),
                    tenant_id=TENANT_ID,
                    applicant_name="Budi",
                    applicant_id="2210112233",
                    output_type="artikel",
                    title="Artikel Ilmiah",
                    verified=False,
                )
            ],
            1,
        )
    )

    with pytest.raises(BadRequestError) as excinfo:
        await service.issue_clearance_letter(
            TENANT_ID,
            {"applicant_id": "2210112233", "applicant_name": "Budi"},
        )

    message = str(excinfo.value)
    assert "belum dapat diterbitkan" in message
    assert "belum bebas tanggungan" in message
    assert "belum diverifikasi" in message


@pytest.mark.asyncio
async def test_clearance_issue_succeeds_when_eligible() -> None:
    """Surat bebas tanggungan terbit lengkap dengan nomor dan QR."""
    service, _db, repo = _service()
    letter_type = LetterType(
        id=uuid.uuid4(),
        tenant_id=TENANT_ID,
        code=DEFAULT_SURAT_BEBAS_LAB,
        name="Surat Bebas Tanggungan Lab",
    )
    version = LetterTypeVersion(
        id=uuid.uuid4(),
        tenant_id=TENANT_ID,
        letter_type_id=letter_type.id,
        version=1,
        html_template="<p>Bebas tanggungan {{applicant_name}}</p>",
        is_published=True,
    )
    repo.list_service_requests_for = AsyncMock(
        return_value=[_service_request(LIABILITY_COMPLETE)]
    )
    repo.list_research_outputs = AsyncMock(
        return_value=(
            [
                ResearchOutput(
                    id=uuid.uuid4(),
                    tenant_id=TENANT_ID,
                    applicant_name="Budi",
                    applicant_id="2210112233",
                    output_type="logbook",
                    title="Logbook Praktikum",
                    verified=True,
                )
            ],
            1,
        )
    )
    repo.get_letter_type = AsyncMock(return_value=letter_type)
    repo.get_letter_type_by_code = AsyncMock(return_value=letter_type)
    repo.get_version = AsyncMock(return_value=version)
    repo.get_published_version = AsyncMock(return_value=version)
    repo.get_letterhead = AsyncMock(return_value=None)
    repo.get_default_letterhead = AsyncMock(return_value=None)
    repo.get_number_format = AsyncMock(return_value=None)
    repo.get_default_number_format = AsyncMock(
        return_value=DocumentNumberFormat(
            id=uuid.uuid4(),
            tenant_id=TENANT_ID,
            name="Format Standar",
            pattern="{{SEQ}}/{{DOC_CODE}}/{{YEAR}}",
            reset_policy="yearly",
            is_active=True,
        )
    )
    repo.get_tenant_code = AsyncMock(return_value="FST")
    repo.qr_token_exists = AsyncMock(return_value=False)
    service.lettering = MagicMock()
    service.lettering.allocate_scope_number = AsyncMock(return_value=1)

    result = await service.issue_clearance_letter(
        TENANT_ID,
        {"applicant_id": "2210112233", "applicant_name": "Budi"},
    )

    assert result["status"] == STATUS_ISSUED
    assert result["letter_no"] == f"001/{DEFAULT_SURAT_BEBAS_LAB}/{date.today().year}"
    assert result["qr_token"]
    assert "<p>Bebas tanggungan Budi</p>" in result["rendered_html"]
    assert result["eligibility"]["eligible"] is True


# --------------------------------------------- luaran penelitian


@pytest.mark.asyncio
async def test_research_output_verification_flow() -> None:
    """Luaran penelitian didaftarkan lalu diverifikasi."""
    service, _db, _repo = _service()

    created = await service.create_research_output(
        TENANT_ID,
        {
            "applicant_name": "Sinta",
            "applicant_id": "2210112244",
            "output_type": "artikel",
            "title": "Artikel Ilmiah",
        },
    )
    assert created["verified"] is False
    assert created["verified_at"] is None

    verified = await service.verify_research_output(
        TENANT_ID,
        uuid.UUID(created["id"]),
        {"verified": True},
        verified_by=uuid.uuid4(),
    )
    assert verified["verified"] is True
    assert verified["verified_at"] is not None
    assert verified["verified_by"] is not None

    revoked = await service.verify_research_output(
        TENANT_ID,
        uuid.UUID(created["id"]),
        {"verified": False},
    )
    assert revoked["verified"] is False
    assert revoked["verified_at"] is None


@pytest.mark.asyncio
async def test_seed_defaults_creates_standard_letter_types() -> None:
    """Seeding menyediakan jenis surat bawaan tenant (HTML + DOCX)."""
    service, _db, repo = _service()
    repo.get_default_letterhead = AsyncMock(return_value=None)
    repo.get_default_number_format = AsyncMock(return_value=None)
    repo.get_letter_type_by_code = AsyncMock(return_value=None)

    created = await service.seed_defaults(TENANT_ID)

    codes = {item["code"] for item in created}
    assert codes == {
        "SURAT_IZIN_PENELITIAN",
        "SURAT_PENGANTAR_PRAKTIKUM",
        "SURAT_BEBAS_LAB",
        "FORM_F06",
        "SURAT_IZIN_PENELITIAN_INDIVIDU",
        "SURAT_IZIN_PENELITIAN_KOLEKTIF",
        "SURAT_IZIN_PRAKTIKUM",
        "SURAT_PENELITIAN_DOSEN",
        "SURAT_PEMINJAMAN_ALAT_LAPANGAN",
        "LOGBOOK_PENELITIAN",
    }
