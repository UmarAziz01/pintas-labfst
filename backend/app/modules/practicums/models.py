"""Katalog praktikum: mata kuliah, acara praktikum, modul, dan equipment.

Tabel:

``StudyProgram``
    Master data program studi. Dipakai sebagai acuan baik oleh profil
    mahasiswa (prodi asal) maupun oleh acara praktikum (prodi pemilik acara).
    ``scope`` membedakan dua pemakaian itu: ``student`` untuk prodi asal
    mahasiswa, ``practicum`` untuk prodi yang punya acara praktikum. Seorang
    mahasiswa boleh mengikuti praktikum prodi lain, jadi kedua daftar
    sengaja terpisah.

``PracticumCourse``
    Mata kuliah / acara praktikum milik satu program studi. Menyimpan judul
    acara, kode, deskripsi, dan daftar dosen pembimbing (bisa lebih dari satu)
    lewat tabel asosiasi.

``PracticumCourseSupervisor``
    Asosiasi ``course`` ↔ ``users`` untuk dosen pembimbing.

``PracticumModule``
    Modul praktikum milik sebuah acara. Menyimpan preset alat/bahan yang
    dipakai untuk mengisi otomatis form pengajuan praktikum, plus daftar
    berkas (PDF, gambar, video) yang menyertainya.

``PracticumModuleFile``
    Asosiasi modul ↔ ``storage_objects`` untuk berkas pendukung modul.

``PracticumModuleItem``
    Baris preset alat/bahan pada sebuah modul. Dipakai untuk mengisi form
    pengajuan secara otomatis — nilainya tetap bisa diubah pemohon.
"""

import uuid
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, SoftDeleteMixin, TenantMixin, TimestampMixin, UUIDMixin

# --------------------------------------------------------------- study program

#: Prodi asal mahasiswa (dipakai pada profil asprak).
STUDY_PROGRAM_SCOPE_STUDENT = "student"
#: Prodi pemilik acara praktikum (dipakai pada katalog praktikum).
STUDY_PROGRAM_SCOPE_PRACTICUM = "practicum"

STUDY_PROGRAM_SCOPES = (STUDY_PROGRAM_SCOPE_STUDENT, STUDY_PROGRAM_SCOPE_PRACTICUM)

#: Jenis default baris preset alat/bahan modul.
PRACTICUM_ITEM_TYPE_DEFAULT = "Alat"

#: Tipe ``org_units`` yang boleh ditautkan ke program studi. Fakultas dan
#: prodi bukan unit kerja yang dipakai praktikum, jadi tidak boleh masuk.
ORG_UNIT_LINKABLE_TYPES = ("laboratory", "department")


class StudyProgram(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Master data program studi dalam satu tenant."""

    __tablename__ = "study_programs"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_study_programs_tenant_id"),
        Index("ix_study_programs_tenant_scope", "tenant_id", "scope"),
        Index("ix_study_programs_tenant_name", "tenant_id", "name"),
        # Partial supaya kode yang di-soft-delete bisa dipakai lagi.
        Index(
            "uq_study_programs_tenant_code",
            "tenant_id",
            "code",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    code: Mapped[str] = mapped_column(String(30), nullable=False)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    #: Pemakaian data: prodi asal mahasiswa atau prodi pemilik praktikum.
    scope: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=STUDY_PROGRAM_SCOPE_PRACTICUM,
        server_default=text("'practicum'"),
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    #: Kode prodi pada NIM UINSA (mis. "06" = Sistem Informasi). Dipakai untuk
    #: mengenali prodi asal mahasiswa langsung dari NIM-nya.
    nim_code: Mapped[str | None] = mapped_column(String(10), nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class StudyProgramOrgUnit(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Asosiasi program studi ↔ laboratorium/departemen (``org_units``).

    Laboratorium dan departemen sudah tersimpan di ``org_units`` (dipakai juga
    oleh ruang dan anggota tenant), jadi tabel ini hanya menautkannya ke
    program studi tanpa menduplikasi data.

    Hubungan sengaja many-to-many: satu laboratorium bisa dipakai lebih dari
    satu program studi karena mahasiswa boleh praktikum lintas prodi.
    """

    __tablename__ = "study_program_org_units"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "study_program_id",
            "org_unit_id",
            name="uq_study_program_org_units_tenant_program_unit",
        ),
        Index(
            "ix_study_program_org_units_tenant_program",
            "tenant_id",
            "study_program_id",
        ),
        Index(
            "ix_study_program_org_units_tenant_unit",
            "tenant_id",
            "org_unit_id",
        ),
    )

    study_program_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("study_programs.id", ondelete="CASCADE"),
        nullable=False,
    )
    org_unit_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("org_units.id", ondelete="CASCADE"),
        nullable=False,
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


# ------------------------------------------------------------------ practicum

class PracticumCourse(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Mata kuliah / acara praktikum milik satu program studi."""

    __tablename__ = "practicum_courses"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_practicum_courses_tenant_id"),
        Index("ix_practicum_courses_tenant_program", "tenant_id", "study_program_id"),
        Index("ix_practicum_courses_tenant_title", "tenant_id", "title"),
        Index(
            "uq_practicum_courses_tenant_code",
            "tenant_id",
            "code",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    study_program_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("study_programs.id", ondelete="RESTRICT"),
        nullable=False,
    )
    code: Mapped[str] = mapped_column(String(40), nullable=False)
    #: Judul acara yang tampil di katalog.
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class PracticumCourseSupervisor(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Dosen pembimbing sebuah acara praktikum (bisa lebih dari satu)."""

    __tablename__ = "practicum_course_supervisors"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "course_id",
            "supervisor_user_id",
            name="uq_practicum_course_supervisors_tenant_course_supervisor",
        ),
        Index("ix_practicum_course_supervisors_tenant_course", "tenant_id", "course_id"),
        Index(
            "ix_practicum_course_supervisors_tenant_supervisor",
            "tenant_id",
            "supervisor_user_id",
        ),
    )

    course_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("practicum_courses.id", ondelete="CASCADE"),
        nullable=False,
    )
    supervisor_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )


class PracticumModule(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Modul praktikum milik sebuah acara."""

    __tablename__ = "practicum_modules"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_practicum_modules_tenant_id"),
        Index("ix_practicum_modules_tenant_course", "tenant_id", "course_id"),
        Index("ix_practicum_modules_tenant_title", "tenant_id", "title"),
    )

    course_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("practicum_courses.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class PracticumModuleFile(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Berkas pendukung modul (PDF, gambar, video, dsb.)."""

    __tablename__ = "practicum_module_files"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "module_id",
            "storage_object_id",
            name="uq_practicum_module_files_tenant_module_object",
        ),
        Index("ix_practicum_module_files_tenant_module", "tenant_id", "module_id"),
    )

    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("practicum_modules.id", ondelete="CASCADE"),
        nullable=False,
    )
    storage_object_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("storage_objects.id", ondelete="CASCADE"),
        nullable=False,
    )
    #: Label yang ditampilkan, mis. "Modul Bab 1" atau "Video percobaan".
    label: Mapped[str | None] = mapped_column(String(150), nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class PracticumModuleItem(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Preset alat/bahan pada sebuah modul praktikum.

    Baris ini dipakai untuk mengisi otomatis form pengajuan praktikum ketika
    pemohon memilih judul acara. Nilainya tetap dapat diubah pemohon.
    """

    __tablename__ = "practicum_module_items"
    __table_args__ = (
        Index("ix_practicum_module_items_tenant_module", "tenant_id", "module_id"),
        Index("ix_practicum_module_items_tenant_asset_item", "tenant_id", "asset_item_id"),
    )

    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("practicum_modules.id", ondelete="CASCADE"),
        nullable=False,
    )
    #: Katalog aset bila preset ini merujuk alat yang terdaftar.
    asset_item_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("asset_items.id", ondelete="SET NULL"), nullable=True
    )
    item_code: Mapped[str | None] = mapped_column(String(60), nullable=True)
    item_name: Mapped[str] = mapped_column(String(200), nullable=False)
    item_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=PRACTICUM_ITEM_TYPE_DEFAULT,
        server_default=text("'Alat'"),
    )
    pool: Mapped[str | None] = mapped_column(String(20), nullable=True)
    quantity: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, default=1, server_default=text("1")
    )
    unit: Mapped[str] = mapped_column(
        String(20), nullable=False, default="unit", server_default=text("'unit'")
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


# ------------------------------------------------------------------ serializer


def serialize_study_program(
    program: StudyProgram,
    *,
    org_units: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Serialisasi satu program studi."""
    return {
        "id": str(program.id),
        "tenant_id": str(program.tenant_id),
        "code": program.code,
        "name": program.name,
        "scope": program.scope,
        "description": program.description,
        "nim_code": program.nim_code,
        "is_active": program.is_active,
        "org_units": org_units or [],
        "created_at": program.created_at.isoformat() if program.created_at else None,
    }


def serialize_practicum_course(
    course: PracticumCourse,
    *,
    study_program_name: str | None = None,
    study_program_code: str | None = None,
    supervisors: list[dict[str, Any]] | None = None,
    module_count: int = 0,
    modules: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Serialisasi satu acara praktikum beserta relasinya."""
    return {
        "id": str(course.id),
        "tenant_id": str(course.tenant_id),
        "study_program_id": str(course.study_program_id),
        "study_program_name": study_program_name,
        "study_program_code": study_program_code,
        "code": course.code,
        "title": course.title,
        "description": course.description,
        "is_active": course.is_active,
        "supervisors": supervisors or [],
        "module_count": module_count,
        "modules": modules or [],
        "created_at": course.created_at.isoformat() if course.created_at else None,
    }


def serialize_practicum_module(
    module: PracticumModule,
    *,
    files: list[dict[str, Any]] | None = None,
    items: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Serialisasi satu modul praktikum beserta berkas dan preset alat/bahan."""
    return {
        "id": str(module.id),
        "tenant_id": str(module.tenant_id),
        "course_id": str(module.course_id),
        "title": module.title,
        "description": module.description,
        "is_active": module.is_active,
        "files": files or [],
        "items": items or [],
        "created_at": module.created_at.isoformat() if module.created_at else None,
    }


def serialize_practicum_module_item(item: PracticumModuleItem) -> dict[str, Any]:
    """Serialisasi satu baris preset alat/bahan modul."""
    return {
        "id": str(item.id),
        "module_id": str(item.module_id),
        "asset_item_id": str(item.asset_item_id) if item.asset_item_id else None,
        "item_code": item.item_code,
        "item_name": item.item_name,
        "item_type": item.item_type,
        "pool": item.pool,
        "quantity": float(item.quantity) if item.quantity is not None else None,
        "unit": item.unit,
        "sort_order": item.sort_order,
    }
