"""Tanda tangan digital untuk surat dan pengajuan layanan.

Tiga tabel:

``SignatureProfile``
    Tanda tangan milik satu pengguna. Dua sumber gambar yang didukung:
    berkas gambar yang diunggah (PNG/JPG) atau coretan yang digambar langsung
    di layar lalu dikirim sebagai PNG. Setiap profil punya token publik
    supaya tanda tangan bisa dipindai dari dokumen fisik.

``SignatureToken``
    Token publik untuk satu profil tanda tangan. Dipakai untuk menyusun QR
    tanda tangan: memindai QR membuka halaman yang menampilkan gambar tanda
    tangan beserta watermark identitas pemilik (nama, NIP/NIM, id gambar, dan
    URL copyright).

``SignatureUse``
    Catatan bahwa sebuah profil tanda tangan dipakai pada satu dokumen —
    surat atau pengajuan layanan. Dipakai untuk audit: siapa menandatangani
    dokumen apa, dan kapan.

``SignatureInvitation``
    Undangan mengisi tanda tangan tanpa login. Dikirim ke approver yang belum
    punya tanda tangan digital: tautannya membuka halaman publik tempat
    approver menggambar tanda tangannya sendiri.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, SoftDeleteMixin, TenantMixin, TimestampMixin, UUIDMixin

#: Sumber gambar tanda tangan: berkas yang diunggah pengguna.
SIGNATURE_SOURCE_UPLOAD = "upload"
#: Sumber gambar tanda tangan: coretan yang digambar di layar.
SIGNATURE_SOURCE_DRAWN = "drawn"
SIGNATURE_SOURCES = (SIGNATURE_SOURCE_UPLOAD, SIGNATURE_SOURCE_DRAWN)

#: Status profil tanda tangan: aktif (dipakai) atau nonaktif (arsip).
SIGNATURE_STATUS_ACTIVE = "active"
SIGNATURE_STATUS_INACTIVE = "inactive"
SIGNATURE_STATUSES = (SIGNATURE_STATUS_ACTIVE, SIGNATURE_STATUS_INACTIVE)

#: Sumber dokumen tempat tanda tangan dipakai.
SIGNATURE_TARGET_LETTER = "letter"
SIGNATURE_TARGET_SERVICE_REQUEST = "service_request"
SIGNATURE_TARGETS = (SIGNATURE_TARGET_LETTER, SIGNATURE_TARGET_SERVICE_REQUEST)

#: Status undangan: menunggu, sudah dipakai, atau kedaluwarsa.
SIGNATURE_INVITATION_PENDING = "pending"
SIGNATURE_INVITATION_ACCEPTED = "accepted"
SIGNATURE_INVITATION_EXPIRED = "expired"
SIGNATURE_INVITATION_STATUSES = (
    SIGNATURE_INVITATION_PENDING,
    SIGNATURE_INVITATION_ACCEPTED,
    SIGNATURE_INVITATION_EXPIRED,
)


class SignatureProfile(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Profil tanda tangan milik satu pengguna."""

    __tablename__ = "signature_profiles"
    __table_args__ = (
        Index("ix_signature_profiles_tenant_owner", "tenant_id", "owner_user_id"),
        Index("ix_signature_profiles_tenant_status", "tenant_id", "status"),
    )

    owner_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    label: Mapped[str] = mapped_column(String(120), nullable=False, default="Tanda Tangan")
    source: Mapped[str] = mapped_column(
        String(20), nullable=False, default=SIGNATURE_SOURCE_UPLOAD, server_default=text("'upload'")
    )
    #: Objek gambar tanda tangan di object storage.
    image_object_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("storage_objects.id", ondelete="SET NULL"),
        nullable=True,
    )
    #: Nama/NIP/NIM yang dipakai pada watermark halaman verifikasi.
    signer_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    signer_identifier: Mapped[str | None] = mapped_column(String(50), nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default=SIGNATURE_STATUS_ACTIVE, server_default=text("'active'")
    )
    is_default: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )


class SignatureToken(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Token publik untuk memverifikasi satu profil tanda tangan."""

    __tablename__ = "signature_tokens"
    __table_args__ = (
        UniqueConstraint("token", name="uq_signature_tokens_token"),
        Index("ix_signature_tokens_tenant_profile", "tenant_id", "profile_id"),
    )

    profile_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("signature_profiles.id", ondelete="CASCADE"),
        nullable=False,
    )
    token: Mapped[str] = mapped_column(String(80), nullable=False)
    #: Token PDF tanda tangan yang dipakai sebagai cap air.
    watermark_token: Mapped[str] = mapped_column(String(80), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class SignatureUse(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Catatan pemakaian profil tanda tangan pada satu dokumen."""

    __tablename__ = "signature_uses"
    __table_args__ = (
        Index("ix_signature_uses_tenant_profile", "tenant_id", "profile_id"),
        Index("ix_signature_uses_tenant_target", "tenant_id", "target_type", "target_id"),
    )

    profile_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("signature_profiles.id", ondelete="CASCADE"),
        nullable=False,
    )
    token_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("signature_tokens.id", ondelete="SET NULL"),
        nullable=True,
    )
    target_type: Mapped[str] = mapped_column(String(30), nullable=False)
    target_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    #: Nama dokumen yang ditandatangani, untuk jejak audit.
    context_label: Mapped[str | None] = mapped_column(String(255), nullable=True)
    used_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )


class SignatureInvitation(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Undangan mengisi tanda tangan digital tanpa login.

    Dipakai ketika approver belum punya tanda tangan: approver menerima
    tautan yang membuka halaman publik untuk menggambar atau mengunggah
    tanda tangannya sendiri. Tautan bersifat sekali-pakai dan berumur
    terbatas.
    """

    __tablename__ = "signature_invitations"
    __table_args__ = (
        UniqueConstraint("token", name="uq_signature_invitations_token"),
        Index("ix_signature_invitations_tenant_owner", "tenant_id", "owner_user_id"),
        Index("ix_signature_invitations_tenant_status", "tenant_id", "status"),
    )

    token: Mapped[str] = mapped_column(String(80), nullable=False)
    owner_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    label: Mapped[str] = mapped_column(String(120), nullable=False, default="Tanda Tangan")
    #: Nama/NIP yang dipakai pada watermark halaman verifikasi.
    signer_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    signer_identifier: Mapped[str | None] = mapped_column(String(50), nullable=True)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=SIGNATURE_INVITATION_PENDING,
        server_default=text("'pending'"),
    )
    #: Pemicu undangan (mis. id permintaan persetujuan + id tugas approver).
    context: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


# ------------------------------------------------------------ serializers


def serialize_signature_invitation(row: SignatureInvitation) -> dict[str, Any]:
    """Serialisasi undangan tanda tangan."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "owner_user_id": str(row.owner_user_id),
        "token": row.token,
        "label": row.label,
        "signer_name": row.signer_name,
        "signer_identifier": row.signer_identifier,
        "status": row.status,
        "context": row.context or {},
        "expires_at": row.expires_at.isoformat() if row.expires_at else None,
        "used_at": row.used_at.isoformat() if row.used_at else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def serialize_signature_profile(
    row: SignatureProfile, *, token: str | None = None, watermark_token: str | None = None
) -> dict[str, Any]:
    """Serialisasi profil tanda tangan."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "owner_user_id": str(row.owner_user_id),
        "label": row.label,
        "source": row.source,
        "image_object_id": str(row.image_object_id) if row.image_object_id else None,
        "signer_name": row.signer_name,
        "signer_identifier": row.signer_identifier,
        "status": row.status,
        "is_default": row.is_default,
        "token": token,
        "watermark_token": watermark_token,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_signature_use(row: SignatureUse) -> dict[str, Any]:
    """Serialisasi catatan pemakaian tanda tangan."""
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "profile_id": str(row.profile_id),
        "token_id": str(row.token_id) if row.token_id else None,
        "target_type": row.target_type,
        "target_id": str(row.target_id),
        "context_label": row.context_label,
        "used_at": row.used_at.isoformat() if row.used_at else None,
    }


__all__ = [
    "SIGNATURE_INVITATION_ACCEPTED",
    "SIGNATURE_INVITATION_EXPIRED",
    "SIGNATURE_INVITATION_PENDING",
    "SIGNATURE_INVITATION_STATUSES",
    "SIGNATURE_SOURCES",
    "SIGNATURE_SOURCE_DRAWN",
    "SIGNATURE_SOURCE_UPLOAD",
    "SIGNATURE_STATUSES",
    "SIGNATURE_STATUS_ACTIVE",
    "SIGNATURE_STATUS_INACTIVE",
    "SIGNATURE_TARGETS",
    "SIGNATURE_TARGET_LETTER",
    "SIGNATURE_TARGET_SERVICE_REQUEST",
    "SignatureInvitation",
    "SignatureProfile",
    "SignatureToken",
    "SignatureUse",
    "serialize_signature_invitation",
    "serialize_signature_profile",
    "serialize_signature_use",
]
