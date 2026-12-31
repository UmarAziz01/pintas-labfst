"""Tenant-scoped models for laboratory service requests (tiket pengajuan layanan).

Tujuh tabel, mengikuti rancangan di ``note/service_requests_design.md``:

``ServiceType``
    Katalog jenis layanan (Praktikum, Penelitian Mahasiswa, …) beserta kode
    surat yang dipakai untuk penomoran.

``ServiceRequest``
    Tiket pengajuan utama: nomor tiket, nomor surat, pemohon, jadwal, dan
    seluruh status (pengajuan, alat, dan tanggungan).

``ServiceRequestItem``
    Alat/bahan yang dipinjam pada tiket.

``ServiceRequestAssignee``
    Asprak yang ditugaskan menangani pengajuan.

``ServiceRequestMember``
    Anggota tim lembur kolektif.

``ServiceRequestTimeline``
    Riwayat status — sumber tracing tunggal untuk admin maupun pemohon.
"""

import uuid
from datetime import date, datetime, time
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, SoftDeleteMixin, TenantMixin, TimestampMixin, UUIDMixin
from app.modules.service_requests.form_fields import DEFAULT_FIELD_ORDER
from app.modules.service_requests.service_profiles import (
    GROUP_CLEARANCE,
    SERVICE_PROFILES,
    profile_for,
)

# --------------------------------------------------------------- kategori

CATEGORY_INTERNAL = "internal"
CATEGORY_EXTERNAL = "external"
CATEGORIES = (CATEGORY_INTERNAL, CATEGORY_EXTERNAL)

#: Kode jenis layanan yang相信自己 sendiri: tiket pengajuan surat bebas
#: tanggungan tidak boleh dihitung sebagai "tanggungan" yang menggagalkan
#: penerbitan surat bebas tanggungan itu sendiri.
CLEARANCE_SERVICE_CODES = frozenset(
    profile.code for profile in SERVICE_PROFILES if profile.group == GROUP_CLEARANCE
)

#: Alokasi stok yang relevan untuk suatu jenis layanan.
POOL_PRACTICUM = "praktikum"
POOL_RESEARCH = "penelitian"

# ------------------------------------------------------- status pengajuan

STATUS_SUBMITTED = "submitted"
STATUS_PENDING_APPROVAL = "pending_approval"
STATUS_APPROVED = "approved"
STATUS_PICKED_UP = "picked_up"
STATUS_RETURNED = "returned"
STATUS_CLOSED = "closed"
STATUS_REJECTED = "rejected"
STATUS_CANCELLED = "cancelled"
STATUSES = (
    STATUS_SUBMITTED,
    STATUS_PENDING_APPROVAL,
    STATUS_APPROVED,
    STATUS_PICKED_UP,
    STATUS_RETURNED,
    STATUS_CLOSED,
    STATUS_REJECTED,
    STATUS_CANCELLED,
)

#: Status verifikasi (approval) oleh dosen/Kalab.
APPROVAL_PENDING = "pending"
APPROVAL_APPROVED = "approved"
APPROVAL_REJECTED = "rejected"
APPROVAL_CANCELLED = "cancelled"
APPROVAL_STATUSES = (APPROVAL_PENDING, APPROVAL_APPROVED, APPROVAL_REJECTED, APPROVAL_CANCELLED)

#: Status serah terima alat.
PICKUP_NOT_TAKEN = "not_taken"
PICKUP_TAKEN = "taken"
#: Pengajuan tanpa alat (peminjaman ruang / izin lembur / praktikum tanpa alat).
PICKUP_NOT_REQUIRED = "not_required"
PICKUP_STATUSES = (PICKUP_NOT_TAKEN, PICKUP_TAKEN, PICKUP_NOT_REQUIRED)

#: Status pengembalian alat.
RETURN_NOT_RETURNED = "not_returned"
RETURN_COMPLETE = "returned_complete"
RETURN_INCOMPLETE = "returned_incomplete"
RETURN_STATUSES = (RETURN_NOT_RETURNED, RETURN_COMPLETE, RETURN_INCOMPLETE)

#: Status tanggungan pemohon.
LIABILITY_NONE = "none"
LIABILITY_PENDING = "pending"
LIABILITY_COMPLETE = "complete"
LIABILITY_STATUSES = (LIABILITY_NONE, LIABILITY_PENDING, LIABILITY_COMPLETE)

#: Status baris item di dalam tiket.
ITEM_REQUESTED = "requested"
ITEM_RELEASED = "released"
ITEM_RETURNED = "returned"
#: Item tambahan yang ditolak otomatis karena stok pool habis.
ITEM_REJECTED = "rejected"
ITEM_STATUSES = (ITEM_REQUESTED, ITEM_RELEASED, ITEM_RETURNED, ITEM_REJECTED)

#: Asal item pada tiket: bawaan pengajuan awal atau tambahan pasca-submit.
ITEM_ORIGIN_INITIAL = "initial"
ITEM_ORIGIN_ADDITIONAL = "additional"
ITEM_ORIGINS = (ITEM_ORIGIN_INITIAL, ITEM_ORIGIN_ADDITIONAL)

#: Status alur penambahan alat/bahan pada level tiket.
ADDITIONAL_NONE = "none"
ADDITIONAL_APPROVED = "approved"
ADDITIONAL_REJECTED = "rejected"
ADDITIONAL_STATUSES = (ADDITIONAL_NONE, ADDITIONAL_APPROVED, ADDITIONAL_REJECTED)

#: Status alokasi unit fisik pada item alat: dikunci saat disetujui,
#: dipinjam saat diserahkan, bebas lagi setelah dikembalikan.
UNIT_ALLOC_RESERVED = "reserved"
UNIT_ALLOC_BORROWED = "borrowed"
UNIT_ALLOC_RETURNED = "returned"
UNIT_ALLOC_STATUSES = (UNIT_ALLOC_RESERVED, UNIT_ALLOC_BORROWED, UNIT_ALLOC_RETURNED)

#: Visibility event pada timeline.
TIMELINE_PUBLIC = "public"
TIMELINE_INTERNAL = "internal"


class ServiceType(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Katalog jenis layanan yang bisa dipilih pada form pengajuan."""

    __tablename__ = "service_types"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "category",
            "code",
            "sub_type",
            name="uq_service_types_tenant_category_code_subtype",
        ),
        Index("ix_service_types_tenant_category", "tenant_id", "category"),
        Index("ix_service_types_tenant_code", "tenant_id", "code"),
    )

    category: Mapped[str] = mapped_column(
        String(20), nullable=False, default=CATEGORY_INTERNAL, server_default=text("'internal'")
    )
    code: Mapped[str] = mapped_column(String(20), nullable=False)
    sub_type: Mapped[str | None] = mapped_column(String(20), nullable=True)
    label: Mapped[str] = mapped_column(String(150), nullable=False)
    pool: Mapped[str | None] = mapped_column(String(20), nullable=True)
    needs_approval: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    requires_tools: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    requires_room: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    requires_members: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    #: Apakah jenis layanan ini memerlukan jadwal (tanggal + jam).
    #: Surat keterangan bebas tanggungan, misalnya, tidak punya jadwal.
    requires_schedule: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    #: Minimal jarak hari pengajuan terhadap tanggal kegiatan. ``1`` berarti
    #: pengajuan baru boleh masuk paling cepat H-1 (tidak bisa H-0).
    min_days_before: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    #: Maksimal jarak hari pengajuan terhadap tanggal kegiatan. ``None`` berarti
    #: tidak ada batas atas (boleh jauh-jauh hari).
    max_days_before: Mapped[int | None] = mapped_column(Integer, nullable=True)
    #: Urutan blok isian form pengajuan untuk layanan ini.
    field_order: Mapped[list[str]] = mapped_column(
        JSONB,
        nullable=False,
        default=lambda: list(DEFAULT_FIELD_ORDER),
        server_default=text("'[]'::jsonb"),
    )
    #: Metadata per pertanyaan: kalimat pertanyaan, contoh jawaban, panduan
    #: jawaban, deskripsi singkat, dan penanda wajib/opsional. Hanya nilai
    #: yang berbeda dari bawaan yang disimpan.
    field_settings: Mapped[list[dict]] = mapped_column(
        JSONB,
        nullable=False,
        default=list,
        server_default=text("'[]'::jsonb"),
    )
    #: Alur persetujuan berjenjang yang dipakai layanan ini.
    #: Bila diisi, pengajuan berjalan mengikuti tahap-tahap alur tersebut
    #: alih-alih satu verifikator tunggal.
    approval_flow_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("approval_flows.id", ondelete="SET NULL"),
        nullable=True,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )


class ServiceRequest(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Tiket pengajuan layanan."""

    __tablename__ = "service_requests"
    __table_args__ = (
        UniqueConstraint("tenant_id", "ticket_code", name="uq_service_requests_tenant_ticket"),
        UniqueConstraint("tenant_id", "letter_no", name="uq_service_requests_tenant_letter"),
        Index("ix_service_requests_tenant_status", "tenant_id", "status"),
        Index("ix_service_requests_tenant_category", "tenant_id", "category"),
        Index("ix_service_requests_tenant_applicant", "tenant_id", "applicant_id"),
        Index("ix_service_requests_tenant_submitted", "tenant_id", "submitted_at"),
    )

    ticket_code: Mapped[str] = mapped_column(String(30), nullable=False)
    letter_no: Mapped[str] = mapped_column(String(60), nullable=False)
    letter_year: Mapped[int] = mapped_column(Integer, nullable=False)

    service_type_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("service_types.id", ondelete="RESTRICT"),
        nullable=False,
    )
    category: Mapped[str] = mapped_column(String(20), nullable=False)
    service_code: Mapped[str] = mapped_column(String(20), nullable=False)
    service_label: Mapped[str] = mapped_column(String(150), nullable=False)

    title: Mapped[str] = mapped_column(String(250), nullable=False)
    applicant_name: Mapped[str] = mapped_column(String(150), nullable=False)
    applicant_id: Mapped[str] = mapped_column(String(50), nullable=False)
    applicant_batch: Mapped[str | None] = mapped_column(String(50), nullable=True)
    applicant_email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    applicant_phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    applicant_org: Mapped[str | None] = mapped_column(String(150), nullable=True)

    requester_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    org_unit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("org_units.id", ondelete="SET NULL"), nullable=True
    )
    room_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="SET NULL"), nullable=True
    )

    scheduled_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    scheduled_start: Mapped[time | None] = mapped_column(nullable=True)
    scheduled_end: Mapped[time | None] = mapped_column(nullable=True)

    #: Isian tambahan per jenis layanan (mis. "keperluan" pada surat
    #: bebas tanggungan). Disimpan sebagai JSON agar tiap jenis layanan punya
    #: kolom khusus tanpa perlu menambah tabel/kolom baru.
    form_data: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )

    verifier_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    verifier_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    verifier_email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    #: NIP pembimbing — disalin dari ``member_profiles`` saat tiket dibuat.
    verifier_nip: Mapped[str | None] = mapped_column(String(30), nullable=True)

    #: Permintaan persetujuan pada mesin alur berjenjang.
    #: Terisi bila jenis layanan memakai ``approval_flow_id``.
    approval_request_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("approval_requests.id", ondelete="SET NULL"),
        nullable=True,
    )

    approval_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default=APPROVAL_PENDING, server_default=text("'pending'")
    )
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    #: Waktu penolakan terakhir (diisi baik oleh admin maupun tautan email).
    rejected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    #: Nomor surat pengantar (dikasioleh secara manual oleh petugas).
    nomor_surat_pengantar: Mapped[str | None] = mapped_column(String(60), nullable=True)

    pickup_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default=PICKUP_NOT_TAKEN, server_default=text("'not_taken'")
    )
    picked_up_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    pickup_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    return_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=RETURN_NOT_RETURNED,
        server_default=text("'not_returned'"),
    )
    returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    return_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    liability_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default=LIABILITY_NONE, server_default=text("'none'")
    )
    is_practicum: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    practicum_completed: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )

    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=STATUS_SUBMITTED,
        server_default=text("'submitted'"),
    )
    #: Jumlah revisi pengajuan yang sudah masuk ke surat. 0 berarti surat
    #: masih versi awal; tiap penambahan alat/bahan yang disetujui menaikkan
    #: angka ini dan memunculkan "Revisi ke-N" pada footer surat.
    revision_no: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    #: Status terakhir alur penambahan alat/bahan pada tiket ini.
    additional_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default=ADDITIONAL_NONE, server_default=text("'none'")
    )
    tracking_token: Mapped[str] = mapped_column(String(64), nullable=False)
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class ServiceRequestItem(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Alat/bahan yang diminta pada sebuah tiket."""

    __tablename__ = "service_request_items"
    __table_args__ = (
        Index("ix_service_request_items_tenant_request", "tenant_id", "request_id"),
        Index("ix_service_request_items_tenant_unit", "tenant_id", "asset_unit_id"),
        Index("ix_service_request_items_tenant_stock", "tenant_id", "asset_stock_id"),
    )

    request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("service_requests.id", ondelete="CASCADE"),
        nullable=False,
    )
    asset_item_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("asset_items.id", ondelete="SET NULL"), nullable=True
    )
    #: Unit fisik yang dipilih pemohon (PAL) — unit inilah yang dipinjam.
    asset_unit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("asset_units.id", ondelete="SET NULL"), nullable=True
    )
    #: Baris stok yang dikunci saat pengajuan disetujui (mode kuantitas).
    asset_stock_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("asset_stocks.id", ondelete="SET NULL"), nullable=True
    )
    item_code: Mapped[str | None] = mapped_column(String(60), nullable=True)
    item_name: Mapped[str] = mapped_column(String(200), nullable=False)
    item_type: Mapped[str] = mapped_column(
        String(20), nullable=False, default="Alat", server_default=text("'Alat'")
    )
    pool: Mapped[str | None] = mapped_column(String(20), nullable=True)
    quantity: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, default=Decimal("1"), server_default=text("1")
    )
    unit: Mapped[str] = mapped_column(
        String(20), nullable=False, default="unit", server_default=text("'unit'")
    )
    released_qty: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, default=Decimal("0"), server_default=text("0")
    )
    returned_qty: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, default=Decimal("0"), server_default=text("0")
    )
    condition_required: Mapped[str] = mapped_column(
        String(20), nullable=False, default="good", server_default=text("'good'")
    )
    unit_condition: Mapped[str | None] = mapped_column(String(20), nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default=ITEM_REQUESTED, server_default=text("'requested'")
    )
    #: Asal item: bawaan pengajuan awal atau tambahan pasca-submit.
    origin: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=ITEM_ORIGIN_INITIAL,
        server_default=text("'initial'"),
    )
    #: Nomor revisi tempat item tambahan ini ditambahkan. 0 untuk item awal.
    revision_no: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )


class ServiceRequestItemUnit(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Unit fisik yang dikunci untuk satu item alat pada sebuah pengajuan.

    Satu baris item bisa meminta banyak unit (mis. 50 access point), jadi
    pemetaan item ke unit fisik perlu tabel tersendiri. Baris ini yang
    membuat unit di inventaris tampil terkunci selama pengajuan berjalan.
    """

    __tablename__ = "service_request_item_units"
    __table_args__ = (
        Index("ix_service_request_item_units_tenant_request", "tenant_id", "request_id"),
        Index("ix_service_request_item_units_tenant_item", "tenant_id", "item_id"),
        UniqueConstraint(
            "tenant_id", "item_id", "asset_unit_id", name="uq_sri_units_item_unit"
        ),
    )

    request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("service_requests.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("service_request_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    asset_unit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("asset_units.id", ondelete="SET NULL"), nullable=True
    )
    #: Status alokasi unit: ``reserved`` → ``borrowed`` → ``returned``.
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=UNIT_ALLOC_RESERVED,
        server_default=text("'reserved'"),
    )


class ServiceRequestAssignee(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Asprak yang ditugaskan menangani pengajuan."""

    __tablename__ = "service_request_assignees"
    __table_args__ = (
        Index("ix_service_request_assignees_tenant_request", "tenant_id", "request_id"),
    )

    request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("service_requests.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    student_id: Mapped[str | None] = mapped_column(String(50), nullable=True)
    subject: Mapped[str | None] = mapped_column(String(150), nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default=APPROVAL_PENDING, server_default=text("'pending'")
    )


class ServiceRequestMember(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Anggota tim lembur kolektif."""

    __tablename__ = "service_request_members"
    __table_args__ = (
        Index("ix_service_request_members_tenant_request", "tenant_id", "request_id"),
    )

    request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("service_requests.id", ondelete="CASCADE"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    member_id: Mapped[str | None] = mapped_column(String(50), nullable=True)
    is_leader: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )


class ServiceRequestApprovalToken(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Token sekali-pakai untuk persetujuan satu-klik dari email.

    Dosen/kalab memverifikasi pengajuan tanpa login: tautan di email
    membawa token yang menunjuk satu tiket dan satu aksi (setujui/tolak).
    """

    __tablename__ = "service_request_approval_tokens"
    __table_args__ = (
        UniqueConstraint("token", name="uq_service_request_approval_tokens_token"),
        Index("ix_service_request_approval_tokens_tenant_request", "tenant_id", "request_id"),
    )

    request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("service_requests.id", ondelete="CASCADE"),
        nullable=False,
    )
    token: Mapped[str] = mapped_column(String(80), nullable=False)
    action: Mapped[str] = mapped_column(
        String(20), nullable=False, default="approve", server_default=text("'approve'")
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ServiceRequestTimeline(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Riwayat status tiket — sumber tracing tunggal."""

    __tablename__ = "service_request_timeline"
    __table_args__ = (
        Index("ix_service_request_timeline_tenant_request", "tenant_id", "request_id"),
        Index("ix_service_request_timeline_tenant_created", "tenant_id", "created_at"),
    )

    request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("service_requests.id", ondelete="CASCADE"),
        nullable=False,
    )
    event_code: Mapped[str] = mapped_column(String(40), nullable=False)
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    from_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    to_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    actor_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    visibility: Mapped[str] = mapped_column(
        String(20), nullable=False, default=TIMELINE_PUBLIC, server_default=text("'public'")
    )
    metadata_: Mapped[dict[str, Any] | None] = mapped_column("metadata", JSONB, nullable=True)


# ------------------------------------------------------------ serializers


def serialize_service_type(row: ServiceType) -> dict[str, Any]:
    """Serialisasi katalog jenis layanan."""
    profile = profile_for(row.code)
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "category": row.category,
        "code": row.code,
        "sub_type": row.sub_type,
        "label": row.label,
        "pool": row.pool,
        "needs_approval": row.needs_approval,
        "requires_tools": row.requires_tools,
        "requires_room": row.requires_room,
        "requires_members": row.requires_members,
        "requires_schedule": row.requires_schedule,
        "min_days_before": row.min_days_before,
        "max_days_before": row.max_days_before,
        # Kelompok dan sifat melekat lainnya diambil dari profil layanan
        # berdasarkan kode, jadi frontend tidak perlu menebak dari kode.
        "group": profile.group if profile is not None else None,
        "allows_field_location": profile.allows_field_location if profile else False,
        "field_order": list(row.field_order or []),
        "field_settings": list(row.field_settings or []),
        "is_active": row.is_active,
        "approval_flow_id": str(row.approval_flow_id) if row.approval_flow_id else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_request_item(row: ServiceRequestItem) -> dict[str, Any]:
    """Serialisasi baris alat/bahan pada tiket."""
    return {
        "id": str(row.id),
        "request_id": str(row.request_id),
        "asset_item_id": str(row.asset_item_id) if row.asset_item_id else None,
        "asset_unit_id": str(row.asset_unit_id) if row.asset_unit_id else None,
        "asset_stock_id": str(row.asset_stock_id) if row.asset_stock_id else None,
        "item_code": row.item_code,
        "item_name": row.item_name,
        "item_type": row.item_type,
        "pool": row.pool,
        "quantity": float(row.quantity),
        "unit": row.unit,
        "released_qty": float(row.released_qty),
        "returned_qty": float(row.returned_qty),
        "condition_required": row.condition_required,
        "unit_condition": row.unit_condition,
        "status": row.status,
        "origin": row.origin,
        "revision_no": row.revision_no,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def serialize_assignee(row: ServiceRequestAssignee) -> dict[str, Any]:
    """Serialisasi asprak yang ditugaskan."""
    return {
        "id": str(row.id),
        "request_id": str(row.request_id),
        "user_id": str(row.user_id) if row.user_id else None,
        "name": row.name,
        "student_id": row.student_id,
        "subject": row.subject,
        "status": row.status,
    }


def serialize_member(row: ServiceRequestMember) -> dict[str, Any]:
    """Serialisasi anggota tim kolektif."""
    return {
        "id": str(row.id),
        "request_id": str(row.request_id),
        "name": row.name,
        "member_id": row.member_id,
        "is_leader": row.is_leader,
    }


def serialize_timeline(row: ServiceRequestTimeline) -> dict[str, Any]:
    """Serialisasi satu event timeline."""
    return {
        "id": str(row.id),
        "request_id": str(row.request_id),
        "event_code": row.event_code,
        "title": row.title,
        "description": row.description,
        "from_status": row.from_status,
        "to_status": row.to_status,
        "actor_name": row.actor_name,
        "visibility": row.visibility,
        "metadata": row.metadata_ or {},
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def serialize_request(
    row: ServiceRequest,
    *,
    items: list[dict[str, Any]] | None = None,
    assignees: list[dict[str, Any]] | None = None,
    members: list[dict[str, Any]] | None = None,
    timeline: list[dict[str, Any]] | None = None,
    room_name: str | None = None,
) -> dict[str, Any]:
    """Serialisasi tiket beserta relasinya (relasi boleh dilewati)."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "ticket_code": row.ticket_code,
        "letter_no": row.letter_no,
        "letter_year": row.letter_year,
        "service_type_id": str(row.service_type_id),
        "category": row.category,
        "service_code": row.service_code,
        "service_label": row.service_label,
        "title": row.title,
        "applicant_name": row.applicant_name,
        "applicant_id": row.applicant_id,
        "applicant_batch": row.applicant_batch,
        "applicant_email": row.applicant_email,
        "applicant_phone": row.applicant_phone,
        "applicant_org": row.applicant_org,
        "requester_user_id": str(row.requester_user_id) if row.requester_user_id else None,
        "org_unit_id": str(row.org_unit_id) if row.org_unit_id else None,
        "room_id": str(row.room_id) if row.room_id else None,
        "room_name": room_name,
        "scheduled_date": row.scheduled_date.isoformat() if row.scheduled_date else None,
        "scheduled_start": row.scheduled_start.strftime("%H:%M") if row.scheduled_start else None,
        "scheduled_end": row.scheduled_end.strftime("%H:%M") if row.scheduled_end else None,
        "form_data": row.form_data or {},
        "verifier_user_id": str(row.verifier_user_id) if row.verifier_user_id else None,
        "verifier_name": row.verifier_name,
        "verifier_email": row.verifier_email,
        "verifier_nip": row.verifier_nip,
        "approval_status": row.approval_status,
        "approved_at": row.approved_at.isoformat() if row.approved_at else None,
        "rejection_reason": row.rejection_reason,
        "rejected_at": row.rejected_at.isoformat() if row.rejected_at else None,
        "nomor_surat_pengantar": row.nomor_surat_pengantar,
        "pickup_status": row.pickup_status,
        "picked_up_at": row.picked_up_at.isoformat() if row.picked_up_at else None,
        "pickup_note": row.pickup_note,
        "return_status": row.return_status,
        "returned_at": row.returned_at.isoformat() if row.returned_at else None,
        "return_note": row.return_note,
        "liability_status": row.liability_status,
        "is_practicum": row.is_practicum,
        "practicum_completed": row.practicum_completed,
        "status": row.status,
        "revision_no": row.revision_no,
        "additional_status": row.additional_status,
        "submitted_at": row.submitted_at.isoformat() if row.submitted_at else None,
        "closed_at": row.closed_at.isoformat() if row.closed_at else None,
        "items": items or [],
        "assignees": assignees or [],
        "members": members or [],
        "timeline": timeline or [],
    }
