import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, SoftDeleteMixin, TenantMixin, TimestampMixin, UUIDMixin

#: Visibility ladder. `public` objects live in the anonymously readable bucket.
VISIBILITY_PRIVATE = "private"
VISIBILITY_RESTRICTED = "restricted"
VISIBILITY_PUBLIC = "public"
VISIBILITIES = (VISIBILITY_PRIVATE, VISIBILITY_RESTRICTED, VISIBILITY_PUBLIC)

#: Purpose separates web assets (site imagery) from ordinary user uploads.
PURPOSE_USER_FILE = "user_file"
PURPOSE_WEB_ASSET = "web_asset"
PURPOSES = (PURPOSE_USER_FILE, PURPOSE_WEB_ASSET)

#: Share target kinds. `link` is the anonymous, token-based grant.
SHARE_USER = "user"
SHARE_ROLE = "role"
SHARE_LINK = "link"
SHARE_TYPES = (SHARE_USER, SHARE_ROLE, SHARE_LINK)


class StorageFolder(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Logical folder in the tenant's storage tree.

    The S3 prefix stays authoritative for *where bytes live*; this row is
    authoritative for *what the user sees* (tree shape, category, default
    visibility) so the two can evolve independently.
    """

    __tablename__ = "storage_folders"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id", "parent_id", "slug", name="uq_storage_folders_tenant_parent_slug"
        ),
        Index("ix_storage_folders_tenant_parent", "tenant_id", "parent_id"),
        Index("ix_storage_folders_tenant_category", "tenant_id", "category"),
    )

    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("storage_folders.id", ondelete="CASCADE"),
        nullable=True,
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    slug: Mapped[str] = mapped_column(String(150), nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    prefix: Mapped[str] = mapped_column(String(400), nullable=False)
    is_system: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    is_web_asset: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    default_visibility: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=VISIBILITY_PRIVATE,
        server_default=text("'private'"),
    )
    sync_to_drive: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    """Folder ini ikut disalin ke Google Drive saat sinkronisasi dijalankan."""
    drive_folder_id: Mapped[str | None] = mapped_column(String(150), nullable=True)
    """ID folder Drive yang menjadi padanan folder ini (dipakai saat sinkronisasi)."""
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )


class StorageObject(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Registry row for one stored file.

    The canonical copy always lives in the private bucket. Publishing creates a
    *copy* in the public bucket and records it in `public_object_key`; the
    private master is never removed, so unpublishing is lossless.
    """

    __tablename__ = "storage_objects"
    __table_args__ = (
        UniqueConstraint("tenant_id", "bucket", "object_key", name="uq_storage_objects_tenant_key"),
        Index("ix_storage_objects_tenant_folder", "tenant_id", "folder_id"),
        Index("ix_storage_objects_tenant_visibility", "tenant_id", "visibility"),
        Index("ix_storage_objects_tenant_category", "tenant_id", "category"),
        Index("ix_storage_objects_tenant_web_asset", "tenant_id", "is_web_asset"),
    )

    tenant_slug: Mapped[str] = mapped_column(String(100), nullable=False)
    bucket: Mapped[str] = mapped_column(String(100), nullable=False)
    object_key: Mapped[str] = mapped_column(String(500), nullable=False)
    public_bucket: Mapped[str | None] = mapped_column(String(100), nullable=True)
    public_object_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
    visibility: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=VISIBILITY_PRIVATE,
        server_default=text("'private'"),
    )
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    folder_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("storage_folders.id", ondelete="SET NULL"),
        nullable=True,
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(150), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_web_asset: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    asset_category: Mapped[str | None] = mapped_column(String(40), nullable=True)
    download_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    last_downloaded_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    drive_file_id: Mapped[str | None] = mapped_column(String(150), nullable=True)
    """ID berkas padanannya di Google Drive, bila berkas ini sudah disinkronkan."""
    drive_synced_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )


class StorageDriveConnection(Base, TimestampMixin):
    """Koneksi Google Drive milik satu tenant.

    Token disimpan di baris ini (bukan di env) supaya tiap tenant bisa memakai
    akun Google yang berbeda tanpa mengubah konfigurasi server.
    """

    __tablename__ = "storage_drive_connections"

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        primary_key=True,
    )
    access_token: Mapped[str] = mapped_column(Text, nullable=False)
    """Token yang dipakai untuk memanggil Drive API."""
    refresh_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    """Bila diisi, access token diperbarui otomatis saat kedaluwarsa."""
    root_folder_id: Mapped[str | None] = mapped_column(String(150), nullable=True)
    """ID folder Drive yang menjadi akar sinkronisasi tenant."""
    account_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    last_sync_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    connected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("now()"),
    )


class StorageShare(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Per-object access grant: to a user, to a role, or to anyone with a link."""

    __tablename__ = "storage_shares"
    __table_args__ = (
        Index("ix_storage_shares_tenant_object", "tenant_id", "object_id"),
        Index("ix_storage_shares_tenant_user", "tenant_id", "user_id"),
        Index("ix_storage_shares_tenant_role", "tenant_id", "role_id"),
        Index("ix_storage_shares_token", "token"),
    )

    object_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("storage_objects.id", ondelete="CASCADE"),
        nullable=False,
    )
    share_type: Mapped[str] = mapped_column(String(20), nullable=False)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
    )
    role_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("roles.id", ondelete="CASCADE"),
        nullable=True,
    )
    token: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True)
    can_download: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    max_downloads: Mapped[int | None] = mapped_column(Integer, nullable=True)
    download_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)


class StorageTenantUsage(Base, TimestampMixin):
    """Denormalized per-tenant byte/count counters for the quota meter."""

    __tablename__ = "storage_tenant_usage"

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        primary_key=True,
    )
    used_bytes: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    object_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )


def serialize_storage_object(
    obj: StorageObject, *, public_url: str | None = None
) -> dict[str, Any]:
    """Serialize a storage object row for API responses."""
    return {
        "id": str(obj.id),
        "folder_id": str(obj.folder_id) if obj.folder_id else None,
        "filename": obj.filename,
        "original_filename": obj.original_filename,
        "content_type": obj.content_type,
        "size_bytes": obj.size_bytes,
        "sha256": obj.sha256,
        "visibility": obj.visibility,
        "category": obj.category,
        "is_web_asset": obj.is_web_asset,
        "asset_category": obj.asset_category,
        "object_key": obj.object_key,
        "public_object_key": obj.public_object_key,
        "public_url": public_url,
        "download_count": obj.download_count,
        "uploaded_by": str(obj.uploaded_by) if obj.uploaded_by else None,
        "created_at": obj.created_at.isoformat() if obj.created_at else None,
        "updated_at": obj.updated_at.isoformat() if obj.updated_at else None,
    }
