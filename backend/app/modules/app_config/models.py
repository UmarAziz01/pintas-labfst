import uuid
from typing import Any

from sqlalchemy import Boolean, ForeignKey, String, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, TenantMixin, TimestampMixin, UUIDMixin
from app.modules.users.models import User  # noqa: F401 - memastikan metadata FK users.id


class AppSetting(Base, UUIDMixin, TimestampMixin):
    """Override setting aplikasi pada level platform (global).

    Satu baris per key. Nilai disimpan sebagai JSONB supaya bisa menyimpan
    scalar (string/bool/int), daftar string, maupun daftar object seperti
    konfigurasi galeri login.
    """

    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(150), nullable=False, unique=True)
    value: Mapped[Any] = mapped_column(JSONB, nullable=False)
    is_secret: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )


class TenantAppSetting(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Override setting aplikasi pada level tenant.

    Menggantikan nilai default platform untuk satu tenant. Hanya setting yang
    ditandai ``tenant_overridable`` di katalog yang boleh diisi di sini.
    """

    __tablename__ = "tenant_app_settings"
    __table_args__ = (
        UniqueConstraint("tenant_id", "key", name="uq_tenant_app_settings_tenant_key"),
    )

    key: Mapped[str] = mapped_column(String(150), nullable=False)
    value: Mapped[Any] = mapped_column(JSONB, nullable=False)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
