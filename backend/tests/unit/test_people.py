"""Unit test modul people: direktori Asprak, pengajuan Kaprodi, dan sertifikat.

Test memakai PostgreSQL dev pada schema terpisah (``people_test``) supaya
tabel modul people bisa dibuat tanpa menyentuh schema ``public`` — migrasi
resmi (``alembic upgrade``) belum dijalankan saat test ini ditulis. Schema
test dihapus lagi di akhir tiap test.

Bila PostgreSQL tidak terjangkau, test dilewati (``pytest.skip``) alih-alih
gagal — sisanya tetap bisa dijalankan.
"""

import asyncio
import uuid
from collections.abc import AsyncGenerator, AsyncIterator

import pytest
import pytest_asyncio
from app.common.base_model import Base
from app.common.exceptions import BadRequestError, ConflictError
from app.core.config import settings
from app.modules.org_units.models import OrgUnit
from app.modules.people.models import (
    AsprakCertificate,
    AsprakProfile,
    AsprakSubjectAssignment,
    AsprakSubmission,
    LabAssignment,
)
from app.modules.people.service import PeopleService
from app.modules.users.models import User
from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool

#: Schema khusus test — tabel modul people dibuat di sini, bukan di ``public``.
TEST_SCHEMA = "people_test"

#: Tabel yang dibuat di schema test: modul people + minimal users & org_units
#: (dipakai foreign key ``lab_assignments``).
TEST_TABLES = (
    User.__table__,
    OrgUnit.__table__,
    AsprakProfile.__table__,
    AsprakSubjectAssignment.__table__,
    AsprakSubmission.__table__,
    LabAssignment.__table__,
    AsprakCertificate.__table__,
)

TENANT_A = uuid.UUID("11111111-1111-1111-1111-111111111111")
TENANT_B = uuid.UUID("22222222-2222-2222-2222-222222222222")

PERIOD = "2025/2026 Ganjil"


@pytest.fixture(scope="module")
def people_engine() -> AsyncIterator[AsyncEngine]:
    """Engine PostgreSQL dengan schema ``people_test`` (dibuat sekali per modul).

    ``NullPool`` dipakai supaya tiap session mendapat koneksi baru — engine
    dipakai lintas event loop pytest-asyncio (loop per test).
    """
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    try:
        asyncio.run(_prepare_schema(engine))
    except Exception as exc:  # pragma: no cover - lingkungan tanpa database
        pytest.skip(f"PostgreSQL tidak dapat diakses untuk test people: {exc}")
    yield engine
    asyncio.run(_drop_schema(engine))
    asyncio.run(engine.dispose())


async def _prepare_schema(engine: AsyncEngine) -> None:
    """Buat schema test + tabel modul people (dan users/org_units minimum)."""
    async with engine.begin() as conn:
        await conn.execute(text(f'DROP SCHEMA IF EXISTS "{TEST_SCHEMA}" CASCADE'))
        await conn.execute(text(f'CREATE SCHEMA "{TEST_SCHEMA}"'))
        await conn.execute(
            text("SELECT set_config('search_path', :sp, false)"),
            {"sp": f"{TEST_SCHEMA},public"},
        )
        await conn.run_sync(
            lambda sync_conn: Base.metadata.create_all(
                sync_conn, tables=list(TEST_TABLES), checkfirst=False
            )
        )


async def _drop_schema(engine: AsyncEngine) -> None:
    async with engine.begin() as conn:
        await conn.execute(text(f'DROP SCHEMA IF EXISTS "{TEST_SCHEMA}" CASCADE'))


@pytest_asyncio.fixture()
async def db(people_engine: AsyncEngine) -> AsyncGenerator[AsyncSession, None]:
    """Session PostgreSQL terisolasi pada schema ``people_test``.

    Setiap test berjalan dalam satu transaksi yang di-rollback di akhir —
    data antar test tidak saling mempengaruhi dan ``search_path`` schema test
    tetap berlaku untuk seluruh query.
    """
    maker = async_sessionmaker(bind=people_engine, expire_on_commit=False)
    async with maker() as session:
        await session.execute(
            text("SELECT set_config('search_path', :sp, false)"),
            {"sp": f"{TEST_SCHEMA},public"},
        )
        await session.execute(
            text(
                f"TRUNCATE {', '.join(f'{TEST_SCHEMA}.{t.name}' for t in TEST_TABLES)} "
                "RESTART IDENTITY CASCADE"
            )
        )
        yield session
        try:
            await session.rollback()
        except Exception:  # pragma: no cover - test gagal di tengah jalan
            await session.rollback()


async def _make_user(session: AsyncSession, suffix: str) -> User:
    """Buat user fiktif (dipakai penugasan laboratorium)."""
    user = User(email=f"lab-{suffix}@example.test", full_name=f"Lab User {suffix}")
    session.add(user)
    await session.flush()
    return user


async def _make_org_unit(session: AsyncSession, tenant_id: uuid.UUID, code: str) -> OrgUnit:
    """Buat unit laboratorium fiktif."""
    org_unit = OrgUnit(
        tenant_id=tenant_id,
        type="laboratory",
        code=code,
        name=f"Lab {code}",
        path=f"/{code}",
        is_active=True,
    )
    session.add(org_unit)
    await session.flush()
    return org_unit


async def _approved_asprak(
    service: PeopleService,
    tenant_id: uuid.UUID,
    *,
    full_name: str,
    student_id: str,
    subject_code: str,
    subject_name: str,
    period: str = PERIOD,
) -> dict:
    """Buat Asprak lewat jalur resmi: pengajuan → persetujuan Kaprodi."""
    submission = await service.submit_asprak(
        tenant_id,
        {
            "proposed_full_name": full_name,
            "proposed_student_id": student_id,
            "proposed_study_program": "S1 Informatika",
            "proposed_cohort_year": 2024,
            "academic_period": period,
            "subject_code": subject_code,
            "subject_name": subject_name,
        },
    )
    approved = await service.approve_submission(
        tenant_id, uuid.UUID(submission["id"]), review_note="Disetujui Kaprodi"
    )
    return approved


# ------------------------------------------------------------------- profil


@pytest.mark.asyncio
async def test_create_asprak_profile(db: AsyncSession) -> None:
    """Profil Asprak tersimpan lengkap dengan NIM dan angkatan."""
    service = PeopleService(db)

    data = await service.create_asprak(
        TENANT_A,
        {
            "full_name": "Siti Aminah",
            "student_id": "221011234567",
            "study_program": "S1 Informatika",
            "class_name": "IF-3A",
            "cohort_year": 2024,
            "current_semester": 5,
            "phone": "08123456789",
        },
    )

    assert data["full_name"] == "Siti Aminah"
    assert data["student_id"] == "221011234567"
    assert data["cohort_year"] == 2024
    assert data["status"] == "active"

    fetched = await service.get_asprak(TENANT_A, uuid.UUID(data["id"]))
    assert fetched["student_id"] == "221011234567"


@pytest.mark.asyncio
async def test_duplicate_nim_in_same_tenant_is_rejected(db: AsyncSession) -> None:
    """NIM ganda di tenant yang sama ditolak."""
    service = PeopleService(db)
    await service.create_asprak(
        TENANT_A, {"full_name": "Siti Aminah", "student_id": "221011234567"}
    )
    with pytest.raises(ConflictError):
        await service.create_asprak(
            TENANT_A, {"full_name": "Siti Aminah", "student_id": "221011234567"}
        )


@pytest.mark.asyncio
async def test_same_nim_in_different_tenant_is_allowed(db: AsyncSession) -> None:
    """NIM yang sama boleh dipakai tenant lain — unik per tenant."""
    service = PeopleService(db)
    await service.create_asprak(
        TENANT_A, {"full_name": "Siti Aminah", "student_id": "221011234567"}
    )
    other = await service.create_asprak(
        TENANT_B, {"full_name": "Budi Santoso", "student_id": "221011234567"}
    )
    assert other["tenant_id"] == str(TENANT_B)
    assert other["student_id"] == "221011234567"


# ------------------------------------------------------------- pengajuan


@pytest.mark.asyncio
async def test_kaprodi_approval_creates_profile_and_subject_assignment(
    db: AsyncSession,
) -> None:
    """Persetujuan Kaprodi membentuk profil Asprak + penugasan mata kuliah."""
    service = PeopleService(db)

    approved = await _approved_asprak(
        service,
        TENANT_A,
        full_name="Rina Wijaya",
        student_id="221022345678",
        subject_code="IF301",
        subject_name="Praktikum Basis Data",
    )
    assert approved["status"] == "approved"
    profile_id = approved["asprak_profile_id"]
    assert profile_id

    profile = await service.get_asprak(TENANT_A, uuid.UUID(profile_id))
    assert profile["full_name"] == "Rina Wijaya"
    assert profile["student_id"] == "221022345678"
    assert profile["status"] == "active"

    assignments, total = await service.list_subject_assignments(
        TENANT_A, asprak_profile_id=uuid.UUID(profile_id)
    )
    assert total == 1
    assert assignments[0]["subject_code"] == "IF301"
    assert assignments[0]["subject_name"] == "Praktikum Basis Data"
    assert assignments[0]["academic_period"] == PERIOD
    assert assignments[0]["is_active"] is True


# ------------------------------------------------------------- sertifikat


@pytest.mark.asyncio
async def test_certificate_requires_approved_subject_assignment(db: AsyncSession) -> None:
    """Sertifikat tidak boleh terbit tanpa penugasan mata kuliah disetujui."""
    service = PeopleService(db)
    profile = await service.create_asprak(
        TENANT_A, {"full_name": "Rina Wijaya", "student_id": "221022345678"}
    )
    with pytest.raises(BadRequestError):
        await service.issue_certificate(
            TENANT_A,
            {
                "asprak_profile_id": profile["id"],
                "certificate_type": "praktikum",
                "academic_period": PERIOD,
                "subject_name": "Praktikum Basis Data",
            },
        )


@pytest.mark.asyncio
async def test_certificate_requires_active_lab_assignment(db: AsyncSession) -> None:
    """Tanpa tenaga laboratorium aktif, sertifikat tetap ditolak."""
    service = PeopleService(db)
    approved = await _approved_asprak(
        service,
        TENANT_A,
        full_name="Rina Wijaya",
        student_id="221022345678",
        subject_code="IF301",
        subject_name="Praktikum Basis Data",
    )
    with pytest.raises(BadRequestError):
        await service.issue_certificate(
            TENANT_A,
            {
                "asprak_profile_id": approved["asprak_profile_id"],
                "certificate_type": "praktikum",
                "academic_period": PERIOD,
                "subject_name": "Praktikum Basis Data",
            },
        )


@pytest.mark.asyncio
async def test_issue_and_revoke_certificate(db: AsyncSession) -> None:
    """Sertifikat terbit, lalu dicabut satu kali; pencabutan kedua ditolak."""
    service = PeopleService(db)
    approved = await _approved_asprak(
        service,
        TENANT_A,
        full_name="Rina Wijaya",
        student_id="221022345678",
        subject_code="IF301",
        subject_name="Praktikum Basis Data",
    )

    user = await _make_user(db, "staf")
    org_unit = await _make_org_unit(db, TENANT_A, "LABIF")
    await service.create_lab_assignment(
        TENANT_A,
        {
            "user_id": user.id,
            "org_unit_id": org_unit.id,
            "role_in_lab": "coordinator",
            "academic_period": PERIOD,
            "status": "active",
        },
    )
    certificate = await service.issue_certificate(
        TENANT_A,
        {
            "asprak_profile_id": approved["asprak_profile_id"],
            "certificate_type": "praktikum",
            "academic_period": PERIOD,
            "subject_name": "Praktikum Basis Data",
        },
    )
    assert certificate["status"] == "issued"
    assert certificate["serial_number"].startswith(f"LAB-FST/ASPRAK/{PERIOD}/")
    assert certificate["qr_token"]
    assert certificate["payload"]["student_id"] == "221022345678"

    revoked = await service.revoke_certificate(
        TENANT_A, uuid.UUID(certificate["id"]), reason="Data salah"
    )
    assert revoked["status"] == "revoked"
    assert revoked["revoked_at"]
    assert revoked["revocation_reason"] == "Data salah"

    with pytest.raises(BadRequestError):
        await service.revoke_certificate(
            TENANT_A, uuid.UUID(certificate["id"]), reason="Ulangi"
        )


@pytest.mark.asyncio
async def test_public_certificate_verification(db: AsyncSession) -> None:
    """Verifikasi publik: sah saat terbit, tidak sah setelah dicabut."""
    service = PeopleService(db)
    approved = await _approved_asprak(
        service,
        TENANT_A,
        full_name="Rina Wijaya",
        student_id="221022345678",
        subject_code="IF301",
        subject_name="Praktikum Basis Data",
    )
    user = await _make_user(db, "staf")
    org_unit = await _make_org_unit(db, TENANT_A, "LABIF")
    await service.create_lab_assignment(
        TENANT_A,
        {
            "user_id": user.id,
            "org_unit_id": org_unit.id,
            "academic_period": PERIOD,
            "status": "active",
        },
    )
    certificate = await service.issue_certificate(
        TENANT_A,
        {
            "asprak_profile_id": approved["asprak_profile_id"],
            "certificate_type": "praktikum",
            "academic_period": PERIOD,
            "subject_name": "Praktikum Basis Data",
        },
    )
    verified = await service.verify_certificate(certificate["qr_token"])
    assert verified["valid"] is True
    assert verified["status"] == "issued"
    assert verified["asprak_name"] == "Rina Wijaya"
    assert verified["subject_name"] == "Praktikum Basis Data"
    assert verified["academic_period"] == PERIOD

    await service.revoke_certificate(
        TENANT_A, uuid.UUID(certificate["id"]), reason="Dicabut"
    )
    revoked = await service.verify_certificate(certificate["qr_token"])
    assert revoked["valid"] is False
    assert revoked["status"] == "revoked"
    assert revoked["revocation_reason"] == "Dicabut"

    unknown = await service.verify_certificate("token-yang-tidak-ada")
    assert unknown["valid"] is False
    assert unknown["status"] == "not_found"


# ----------------------------------------------------------- direktori publik


@pytest.mark.asyncio
async def test_public_asprak_list_filters_by_subject(db: AsyncSession) -> None:
    """Daftar publik Asprak: difilter mata kuliah & hanya yang disetujui."""
    service = PeopleService(db)

    await _approved_asprak(
        service,
        TENANT_A,
        full_name="Rina Wijaya",
        student_id="221022345678",
        subject_code="IF301",
        subject_name="Praktikum Basis Data",
    )
    await _approved_asprak(
        service,
        TENANT_A,
        full_name="Andi Pratama",
        student_id="221033456789",
        subject_code="IF302",
        subject_name="Praktikum Jaringan",
    )
    # Asprak nonaktif: punya penugasan tapi tidak boleh tayang di daftar publik.
    inactive = await service.create_asprak(
        TENANT_A,
        {
            "full_name": "Citra Laras",
            "student_id": "221044567890",
            "status": "on_leave",
        },
    )
    await service.create_subject_assignment(
        TENANT_A,
        uuid.UUID(inactive["id"]),
        {
            "subject_code": "IF301",
            "subject_name": "Praktikum Basis Data",
            "academic_period": PERIOD,
        },
    )
    rows = await service.list_public_asprak(TENANT_A, subject_code="IF301")
    names = {row["full_name"] for row in rows}
    assert names == {"Rina Wijaya"}
    assert rows[0]["student_id"] == "221022345678"
    assert rows[0]["subject_name"] == "Praktikum Basis Data"
    assert rows[0]["cohort_year"] == 2024
    assert rows[0]["study_program"] == "S1 Informatika"

    all_rows = await service.list_public_asprak(TENANT_A)
    assert len(all_rows) == 2

    by_period = await service.list_public_asprak(TENANT_A, academic_period=PERIOD)
    assert len(by_period) == 2
    assert await service.list_public_asprak(TENANT_A, academic_period="2099/2100") == []
