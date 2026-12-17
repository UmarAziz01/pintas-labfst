"""Request & response DTOs for the practicums module.

Dua masters yang berbeda sengaja dipisah lewat ``scope``:

* ``student`` — program studi asal mahasiswa (dipakai profil asprak).
* ``practicum`` — program studi pemilik acara praktikum.

Mahasiswa boleh praktikum lintas prodi, jadi dropdown katalog mengikuti
program studi praktikum yang dipilih, bukan prodi asal pemohon.
"""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

StudyProgramScope = Literal["student", "practicum"]

#: Scope default untuk program studi baru — dipakai pada katalog praktikum.
DEFAULT_STUDY_PROGRAM_SCOPE = "practicum"


# ------------------------------------------------------------- study program


class StudyProgramCreateRequest(BaseModel):
    """Buat program studi baru."""

    code: str = Field(min_length=1, max_length=30)
    name: str = Field(min_length=1, max_length=150)
    scope: StudyProgramScope = DEFAULT_STUDY_PROGRAM_SCOPE
    description: str | None = None
    #: Laboratorium/departemen yang tertaut ke program studi ini.
    org_unit_ids: list[uuid.UUID] = Field(default_factory=list)
    is_active: bool = True


class StudyProgramUpdateRequest(BaseModel):
    """Ubah field program studi yang boleh diedit."""

    code: str | None = Field(default=None, min_length=1, max_length=30)
    name: str | None = Field(default=None, min_length=1, max_length=150)
    scope: StudyProgramScope | None = None
    description: str | None = None
    #: Mengganti seluruh tautan laboratorium/departemen program studi ini.
    org_unit_ids: list[uuid.UUID] | None = None
    is_active: bool | None = None


class StudyProgramOrgUnitOut(BaseModel):
    """Laboratorium/departemen yang tertaut ke program studi."""

    id: str
    code: str
    name: str
    type: str
    path: str | None = None


class StudyProgramOut(BaseModel):
    """Satu program studi."""

    id: str
    tenant_id: str
    code: str
    name: str
    scope: StudyProgramScope
    description: str | None = None
    is_active: bool = True
    org_units: list[StudyProgramOrgUnitOut] = Field(default_factory=list)
    created_at: datetime | None = None


class StudyProgramOrgUnitCandidate(BaseModel):
    """Org unit yang boleh ditautkan ke program studi."""

    id: str
    code: str
    name: str
    type: str


# ------------------------------------------------------------------ course


class PracticumCourseCreateRequest(BaseModel):
    """Buat acara praktikum (judul acara) di bawah satu program studi."""

    study_program_id: uuid.UUID
    code: str = Field(min_length=1, max_length=40)
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    supervisor_user_ids: list[uuid.UUID] = Field(default_factory=list)
    is_active: bool = True


class PracticumCourseUpdateRequest(BaseModel):
    """Ubah acara praktikum."""

    study_program_id: uuid.UUID | None = None
    code: str | None = Field(default=None, min_length=1, max_length=40)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    supervisor_user_ids: list[uuid.UUID] | None = None
    is_active: bool | None = None


class PracticumSupervisorOut(BaseModel):
    """Satu dosen pembimbing."""

    id: str
    full_name: str
    email: str | None = None


class PracticumModuleSummaryOut(BaseModel):
    """Ringkasan modul di dalam daftar acara."""

    id: str
    title: str
    file_count: int = 0
    item_count: int = 0


class PracticumCourseOut(BaseModel):
    """Satu acara praktikum beserta program studi & dosen pembimbing."""

    id: str
    tenant_id: str
    study_program_id: str
    study_program_name: str | None = None
    study_program_code: str | None = None
    code: str
    title: str
    description: str | None = None
    is_active: bool = True
    supervisors: list[PracticumSupervisorOut] = Field(default_factory=list)
    module_count: int = 0
    modules: list[PracticumModuleSummaryOut] = Field(default_factory=list)
    created_at: datetime | None = None


# ------------------------------------------------------------------ module


class PracticumModuleCreateRequest(BaseModel):
    """Buat modul praktikum di bawah sebuah acara."""

    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    is_active: bool = True


class PracticumModuleUpdateRequest(BaseModel):
    """Ubah modul praktikum."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    is_active: bool | None = None


class PracticumModuleFileOut(BaseModel):
    """Satu berkas pendukung modul."""

    id: str
    module_id: str
    storage_object_id: str
    label: str | None = None
    filename: str | None = None
    content_type: str | None = None
    size_bytes: int | None = None
    public: bool = False
    download_url: str | None = None


class PracticumModuleItemOut(BaseModel):
    """Satu baris preset alat/bahan modul."""

    id: str
    module_id: str
    asset_item_id: str | None = None
    item_code: str | None = None
    item_name: str
    item_type: str = "Alat"
    pool: str | None = None
    quantity: float | None = None
    unit: str = "unit"
    sort_order: int = 0


class PracticumModuleOut(BaseModel):
    """Satu modul praktikum beserta berkas dan preset alat/bahan."""

    id: str
    tenant_id: str
    course_id: str
    title: str
    description: str | None = None
    is_active: bool = True
    files: list[PracticumModuleFileOut] = Field(default_factory=list)
    items: list[PracticumModuleItemOut] = Field(default_factory=list)
    created_at: datetime | None = None


# ------------------------------------------------------------- module file


class PracticumModuleFileCreateRequest(BaseModel):
    """Tautkan berkas object storage ke sebuah modul."""

    storage_object_id: uuid.UUID
    label: str | None = Field(default=None, max_length=150)


# -------------------------------------------------------------- module item


class PracticumModuleItemCreateRequest(BaseModel):
    """Tambah baris preset alat/bahan pada modul."""

    asset_item_id: uuid.UUID | None = None
    item_code: str | None = Field(default=None, max_length=60)
    item_name: str = Field(min_length=1, max_length=200)
    item_type: str = Field(default="Alat", max_length=20)
    pool: str | None = Field(default=None, max_length=20)
    quantity: float = Field(default=1, gt=0)
    unit: str = Field(default="unit", max_length=20)
    sort_order: int = 0


class PracticumModuleItemUpdateRequest(BaseModel):
    """Ubah baris preset alat/bahan modul."""

    asset_item_id: uuid.UUID | None = None
    item_code: str | None = Field(default=None, max_length=60)
    item_name: str | None = Field(default=None, min_length=1, max_length=200)
    item_type: str | None = Field(default=None, max_length=20)
    pool: str | None = Field(default=None, max_length=20)
    quantity: float | None = Field(default=None, gt=0)
    unit: str | None = Field(default=None, max_length=20)
    sort_order: int | None = None
