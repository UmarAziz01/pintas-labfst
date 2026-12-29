"""Request & response DTOs for the service requests module."""

import uuid
from datetime import date, time
from typing import Any, Literal

from pydantic import BaseModel, Field

Category = Literal["internal", "external"]
ApprovalStatus = Literal["pending", "approved", "rejected", "cancelled"]
PickupStatus = Literal["not_taken", "taken", "not_required"]
ReturnStatus = Literal["not_returned", "returned_complete", "returned_incomplete"]
LiabilityStatus = Literal["none", "pending", "complete"]
RequestStatus = Literal[
    "submitted",
    "pending_approval",
    "approved",
    "picked_up",
    "returned",
    "closed",
    "rejected",
    "cancelled",
]
ReturnCompleteness = Literal["returned_complete", "returned_incomplete"]
ItemCondition = Literal["good", "light_damage", "heavy_damage", "lost"]


# ------------------------------------------------------------ service types


class ServiceTypeCreateRequest(BaseModel):
    """Create a service type."""

    category: Category = "internal"
    code: str = Field(min_length=1, max_length=20)
    sub_type: str | None = Field(default=None, max_length=20)
    label: str = Field(min_length=1, max_length=150)
    pool: str | None = Field(default=None, max_length=20)
    needs_approval: bool = True
    requires_tools: bool = False
    requires_room: bool = True
    requires_members: bool = False
    requires_schedule: bool = True
    #: Minimal jarak hari pengajuan terhadap tanggal kegiatan (1 = minimal H-1).
    min_days_before: int = Field(default=0, ge=0, le=365)
    #: Maksimal jarak hari pengajuan terhadap tanggal kegiatan (None = tanpa batas).
    max_days_before: int | None = Field(default=None, ge=1, le=365)
    #: Urutan blok isian form pengajuan (lihat ``form_fields.py``).
    field_order: list[str] | None = None
    #: Metadata per pertanyaan (kalimat, contoh, panduan, deskripsi, wajib).
    field_settings: list[dict[str, Any]] | None = None
    is_active: bool = True
    #: Alur persetujuan berjenjang yang dipakai layanan ini.
    approval_flow_id: uuid.UUID | None = None


class ServiceTypeUpdateRequest(BaseModel):
    """Update a service type."""

    category: Category | None = None
    code: str | None = Field(default=None, min_length=1, max_length=20)
    sub_type: str | None = Field(default=None, max_length=20)
    label: str | None = Field(default=None, min_length=1, max_length=150)
    pool: str | None = Field(default=None, max_length=20)
    needs_approval: bool | None = None
    requires_tools: bool | None = None
    requires_room: bool | None = None
    requires_members: bool | None = None
    requires_schedule: bool | None = None
    #: Minimal jarak hari pengajuan terhadap tanggal kegiatan (1 = minimal H-1).
    min_days_before: int | None = Field(default=None, ge=0, le=365)
    #: Maksimal jarak hari pengajuan terhadap tanggal kegiatan (None = tanpa batas).
    max_days_before: int | None = Field(default=None, ge=1, le=365)
    #: Urutan blok isian form pengajuan (lihat ``form_fields.py``).
    field_order: list[str] | None = None
    #: Metadata per pertanyaan (kalimat, contoh, panduan, deskripsi, wajib).
    field_settings: list[dict[str, Any]] | None = None
    is_active: bool | None = None
    #: Alur persetujuan berjenjang yang dipakai layanan ini.
    approval_flow_id: uuid.UUID | None = None


# --------------------------------------------------------------- requests


class RequestItemInput(BaseModel):
    """An item (tool/material) requested on a ticket."""

    asset_item_id: uuid.UUID | None = None
    asset_unit_id: uuid.UUID | None = None
    item_code: str | None = Field(default=None, max_length=60)
    item_name: str = Field(min_length=1, max_length=200)
    item_type: str = Field(default="Alat", max_length=20)
    pool: str | None = Field(default=None, max_length=20)
    quantity: float = Field(default=1, gt=0)
    unit: str = Field(default="unit", max_length=20)
    condition_required: str = Field(default="good", max_length=20)


class RequestItemReturnInput(BaseModel):
    """Hasil pemeriksaan satu item saat alat dikembalikan."""

    item_id: uuid.UUID
    returned_qty: int = Field(default=0, ge=0)
    condition: ItemCondition = "good"


class AssigneeInput(BaseModel):
    """An asprak assigned to a ticket."""

    user_id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=150)
    student_id: str | None = Field(default=None, max_length=50)
    subject: str | None = Field(default=None, max_length=150)


class MemberInput(BaseModel):
    """A member of a collective overtime team."""

    name: str = Field(min_length=1, max_length=150)
    member_id: str | None = Field(default=None, max_length=50)
    is_leader: bool = False


class ServiceRequestCreateRequest(BaseModel):
    """Create a service request ticket."""

    service_type_id: uuid.UUID
    title: str = Field(min_length=1, max_length=250)
    applicant_name: str = Field(min_length=1, max_length=150)
    applicant_id: str = Field(min_length=1, max_length=50)
    applicant_batch: str | None = Field(default=None, max_length=50)
    applicant_email: str | None = Field(default=None, max_length=200)
    applicant_phone: str | None = Field(default=None, max_length=30)
    applicant_org: str | None = Field(default=None, max_length=150)
    org_unit_id: uuid.UUID | None = None
    room_id: uuid.UUID | None = None
    scheduled_date: date | None = None
    scheduled_start: time | None = None
    scheduled_end: time | None = None
    verifier_user_id: uuid.UUID | None = None
    verifier_name: str | None = Field(default=None, max_length=150)
    verifier_email: str | None = Field(default=None, max_length=200)
    nomor_surat_pengantar: str | None = Field(default=None, max_length=60)
    form_data: dict[str, Any] = Field(default_factory=dict)
    items: list[RequestItemInput] = Field(default_factory=list)
    assignees: list[AssigneeInput] = Field(default_factory=list)
    members: list[MemberInput] = Field(default_factory=list)


class ServiceRequestUpdateRequest(BaseModel):
    """Revise schedule, room, or notes on a ticket."""

    title: str | None = Field(default=None, min_length=1, max_length=250)
    room_id: uuid.UUID | None = None
    scheduled_date: date | None = None
    scheduled_start: time | None = None
    scheduled_end: time | None = None
    verifier_user_id: uuid.UUID | None = None
    verifier_name: str | None = Field(default=None, max_length=150)
    verifier_email: str | None = Field(default=None, max_length=200)
    applicant_email: str | None = Field(default=None, max_length=200)
    applicant_phone: str | None = Field(default=None, max_length=30)
    nomor_surat_pengantar: str | None = Field(default=None, max_length=60)


class ServiceRequestRejectRequest(BaseModel):
    """Reject a ticket with a mandatory reason."""

    reason: str = Field(min_length=3, max_length=2000)


class ServiceRequestPickupItem(BaseModel):
    """Satu barang yang diserahkan ke pemohon.

    ``quantity`` dipakai untuk serah terima sebagian: pemohon bisa mengambil
    satu per satu atau sekaligus.
    """

    item_id: uuid.UUID
    quantity: float = Field(default=1, gt=0)


class ServiceRequestPickupRequest(BaseModel):
    """Hand over tools to the applicant."""

    note: str | None = Field(default=None, max_length=2000)
    #: Rincian barang yang diserahkan. Kosong = seluruh alat diserahkan.
    items: list[ServiceRequestPickupItem] = Field(default_factory=list)
    #: Staff boleh menandai pengajuan ini sebagai "Tanpa Alat".
    pickup_status: PickupStatus | None = None


class ServiceRequestReturnRequest(BaseModel):
    """Receive returned tools and settle liability."""

    completeness: ReturnCompleteness = "returned_complete"
    condition: ItemCondition = "good"
    note: str | None = Field(default=None, max_length=2000)
    #: Hasil pemeriksaan per item (jumlah kembali + kondisi fisik).
    items: list[RequestItemReturnInput] = Field(default_factory=list)


class TimelineNoteRequest(BaseModel):
    """Append a manual note to the ticket timeline."""

    title: str = Field(min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    visibility: Literal["public", "internal"] = "internal"


class PublicServiceRequestCreate(BaseModel):
    """Public submission payload (no login required).

    ``website`` is a honeypot field — bot yang mengisinya akan ditolak.
    """

    service_type_id: uuid.UUID
    title: str = Field(min_length=1, max_length=250)
    applicant_name: str = Field(min_length=1, max_length=150)
    applicant_id: str = Field(min_length=1, max_length=50)
    applicant_batch: str | None = Field(default=None, max_length=50)
    applicant_email: str | None = Field(default=None, max_length=200)
    applicant_phone: str | None = Field(default=None, max_length=30)
    applicant_org: str | None = Field(default=None, max_length=150)
    room_id: uuid.UUID | None = None
    scheduled_date: date | None = None
    scheduled_start: time | None = None
    scheduled_end: time | None = None
    verifier_user_id: uuid.UUID | None = None
    verifier_name: str | None = Field(default=None, max_length=150)
    verifier_email: str | None = Field(default=None, max_length=200)
    form_data: dict[str, Any] = Field(default_factory=dict)
    items: list[RequestItemInput] = Field(default_factory=list)
    assignees: list[AssigneeInput] = Field(default_factory=list)
    members: list[MemberInput] = Field(default_factory=list)
    website: str | None = None


class PublicOneClickRequest(BaseModel):
    """Permintaan persetujuan satu-klik dari tautan email (tanpa login)."""

    token: str = Field(min_length=8, max_length=200)
    action: Literal["approve", "reject"]
    note: str | None = Field(default=None, max_length=2000)


class PublicTrackQuery(BaseModel):
    """Query for the public ticket tracker."""

    ticket_code: str = Field(min_length=1, max_length=30)
    letter_no: str | None = Field(default=None, max_length=60)
    applicant_id: str | None = Field(default=None, max_length=50)


class PublicSelfActionRequest(BaseModel):
    """Basis aksi mandiri pemohon (batal / konfirmasi praktikum selesai).

    Wajib kombinasi ``ticket_code`` + ``tracking_token`` + ``applicant_id``
    supaya tiket orang lain tidak bisa dibatalkan. Pesan galat sengaja
    generik agar tidak membocorkan keberadaan suatu nomor tiket.
    """

    ticket_code: str = Field(min_length=1, max_length=30)
    tracking_token: str = Field(min_length=8, max_length=64)
    applicant_id: str = Field(min_length=1, max_length=50)
    reason: str | None = Field(default=None, max_length=2000)


class PublicAdditionalItemsRequest(BaseModel):
    """Penambahan alat/bahan pasca pengajuan disetujui (tanpa login).

    Otorisasi memakai kombinasi ``ticket_code`` + ``tracking_token`` +
    ``applicant_id``, sama seperti aksi mandiri lain. Item yang stoknya habis
    ditolak otomatis, tetapi tiket tetap terbuka dan staf diberi tahu untuk
    pengecekan fisik.
    """

    ticket_code: str | None = Field(default=None, max_length=30)
    tracking_token: str = Field(min_length=8, max_length=64)
    applicant_id: str = Field(min_length=1, max_length=50)
    items: list[RequestItemInput] = Field(min_length=1)
    reason: str | None = Field(default=None, max_length=2000)


class ServiceRequestFilters(BaseModel):
    """Filter set for the admin tracing table."""

    category: Category | None = None
    status: RequestStatus | None = None
    service_code: str | None = None
    search: str | None = None
    date_from: date | None = None
    date_to: date | None = None
    limit: int = 50
    offset: int = 0
    extra: dict[str, Any] = Field(default_factory=dict)
