import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import (
    Base,
    SoftDeleteMixin,
    TenantMixin,
    TimestampMixin,
    UUIDMixin,
)


class User(Base, UUIDMixin, TimestampMixin, SoftDeleteMixin):
    """Global user identity across tenants."""

    __tablename__ = "users"

    # Satu-satunya sumber email di database: dipakai untuk login sekaligus
    # sebagai alamat tujuan notifikasi anggota.
    email: Mapped[str] = mapped_column(String(150), nullable=False, unique=True, index=True)
    username: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
        unique=True,
        index=True,
    )
    email_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    password_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    must_change_password: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    gender: Mapped[str | None] = mapped_column(String(20), nullable=True)
    birth_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="active",
        server_default=text("'active'"),
    )
    preferences: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    last_login_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )


class PlatformAdmin(Base, UUIDMixin):
    """SaaS platform-level super administrator."""

    __tablename__ = "platform_admins"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class TenantMember(Base, UUIDMixin, SoftDeleteMixin):
    """Membership linking a global user to a specific tenant."""

    __tablename__ = "tenant_members"
    __table_args__ = (
        UniqueConstraint("tenant_id", "user_id", name="uq_tenant_members_tenant_user"),
        UniqueConstraint("tenant_id", "id", name="uq_tenant_members_tenant_id"),
        Index("ix_tenant_members_tenant_status", "tenant_id", "status"),
    )

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    member_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="internal",
        server_default=text("'internal'"),
    )
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="active",
        server_default=text("'active'"),
    )
    joined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class UserIdentity(Base, UUIDMixin):
    """OIDC / Keycloak identity mapping to a global user."""
    __tablename__ = "user_identities"
    __table_args__ = (
        UniqueConstraint("issuer_url", "provider_sub", name="uq_issuer_sub"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    tenant_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id", ondelete="SET NULL"),
        nullable=True,
    )
    provider: Mapped[str] = mapped_column(String(30), nullable=False)
    issuer_url: Mapped[str] = mapped_column(String(255), nullable=False)
    provider_sub: Mapped[str] = mapped_column(String(255), nullable=False)
    preferred_username: Mapped[str | None] = mapped_column(String(100), nullable=True)
    email_at_link_time: Mapped[str | None] = mapped_column(String(150), nullable=True)
    linked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    last_login_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )


# --------------------------------------------------------------- member identity

#: Golongan anggota menurut pengenal yang dimiliki.
#:
#: - ``external``       — orang luar, identitas utama hanya KTP.
#: - ``internal_staff`` — dosen, kepala lab, staff laboratorium (memiliki NIP).
#: - ``internal_student`` — mahasiswa, asisten laboratorium, laboran (memiliki NIM).
MEMBER_GROUP_EXTERNAL = "external"
MEMBER_GROUP_INTERNAL_STAFF = "internal_staff"
MEMBER_GROUP_INTERNAL_STUDENT = "internal_student"
MEMBER_GROUPS = (
    MEMBER_GROUP_EXTERNAL,
    MEMBER_GROUP_INTERNAL_STAFF,
    MEMBER_GROUP_INTERNAL_STUDENT,
)

#: Jenis dokumen identitas yang bisa dilampirkan lebih dari satu.
IDENTITY_TYPE_KTP = "ktp"
IDENTITY_TYPE_SIM = "sim"
IDENTITY_TYPE_NPWP = "npwp"
IDENTITY_TYPE_PASPOR = "paspor"
IDENTITY_TYPE_KIA = "kia"
IDENTITY_TYPES = (
    IDENTITY_TYPE_KTP,
    IDENTITY_TYPE_SIM,
    IDENTITY_TYPE_NPWP,
    IDENTITY_TYPE_PASPOR,
    IDENTITY_TYPE_KIA,
)

#: Label nomor telepon.
PHONE_LABEL_PRIMARY = "utama"
PHONE_LABEL_MOBILE = "hp"
PHONE_LABEL_HOME = "rumah"
PHONE_LABEL_OFFICE = "kantor"
PHONE_LABEL_WHATSAPP = "whatsapp"
PHONE_LABELS = (
    PHONE_LABEL_PRIMARY,
    PHONE_LABEL_MOBILE,
    PHONE_LABEL_HOME,
    PHONE_LABEL_OFFICE,
    PHONE_LABEL_WHATSAPP,
)

#: Label alamat email.
EMAIL_LABEL_PRIMARY = "utama"
EMAIL_LABEL_PERSONAL = "pribadi"
EMAIL_LABEL_INSTITUTION = "institusi"
EMAIL_LABEL_OTHER = "lainnya"
EMAIL_LABELS = (
    EMAIL_LABEL_PRIMARY,
    EMAIL_LABEL_PERSONAL,
    EMAIL_LABEL_INSTITUTION,
    EMAIL_LABEL_OTHER,
)


class MemberProfile(Base, UUIDMixin, TenantMixin, TimestampMixin, SoftDeleteMixin):
    """Data pengenal anggota: golongan, NIP/NIM/KTP, dan alamat.

    Satu baris per anggota (``tenant_members``). Nomor identitas, nomor
    telepon, dan alamat email yang bisa lebih dari satu disimpan di tabel anak
    (``member_identities``, ``member_phones``, dan ``member_emails``).
    """

    __tablename__ = "member_profiles"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_member_profiles_tenant_id"),
        UniqueConstraint(
            "tenant_id", "member_id", name="uq_member_profiles_tenant_member"
        ),
        Index("ix_member_profiles_tenant_group", "tenant_id", "member_group"),
        Index("ix_member_profiles_tenant_nip", "tenant_id", "nip"),
        Index("ix_member_profiles_tenant_nim", "tenant_id", "nim"),
    )

    member_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenant_members.id", ondelete="CASCADE"),
        nullable=False,
    )
    member_group: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=MEMBER_GROUP_EXTERNAL,
        server_default=text("'external'"),
    )
    #: Nomor KTP — pengenal utama untuk anggota eksternal.
    external_id: Mapped[str | None] = mapped_column(String(50), nullable=True)
    #: Nomor Induk Pegawai — untuk dosen, kepala lab, dan staff laboratorium.
    nip: Mapped[str | None] = mapped_column(String(30), nullable=True)
    #: Nomor Induk Mahasiswa — untuk mahasiswa, asisten laboratorium, dan laboran.
    nim: Mapped[str | None] = mapped_column(String(30), nullable=True)
    address_line: Mapped[str | None] = mapped_column(Text, nullable=True)
    village: Mapped[str | None] = mapped_column(String(100), nullable=True)
    district: Mapped[str | None] = mapped_column(String(100), nullable=True)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    province: Mapped[str | None] = mapped_column(String(100), nullable=True)
    postal_code: Mapped[str | None] = mapped_column(String(10), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    #: Apakah email akun (login) ikut dipakai sebagai tujuan notifikasi.
    notify_account_email: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )


class MemberIdentity(Base, UUIDMixin, TenantMixin):
    """Nomor identitas tambahan — satu anggota boleh punya lebih dari satu."""

    __tablename__ = "member_identities"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_member_identities_tenant_id"),
        Index("ix_member_identities_tenant_profile", "tenant_id", "profile_id"),
        Index("ix_member_identities_tenant_number", "tenant_id", "identity_number"),
    )

    profile_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("member_profiles.id", ondelete="CASCADE"),
        nullable=False,
    )
    identity_type: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default=IDENTITY_TYPE_KTP,
        server_default=text("'ktp'"),
    )
    identity_number: Mapped[str] = mapped_column(String(60), nullable=False)
    is_primary: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )


class MemberEmail(Base, UUIDMixin, TenantMixin, TimestampMixin):
    """Alamat email tambahan seorang anggota — boleh lebih dari satu.

    Berbeda dengan ``users.email`` yang dipakai untuk login, tabel ini
    menyimpan alamat lain yang dipakai sebagai tujuan pengiriman email.
    Alamat akun tidak disalin ke sini supaya tidak ada duplikasi.

    ``is_primary`` menandai satu alamat "utama" (dipakai pada form layanan),
    sedangkan ``use_for_notification`` menandai alamat yang dipakai sebagai
    tujuan notifikasi — boleh lebih dari satu.
    """

    __tablename__ = "member_emails"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_member_emails_tenant_id"),
        Index("ix_member_emails_tenant_profile", "tenant_id", "profile_id"),
        Index("ix_member_emails_tenant_address", "tenant_id", "email_address"),
        # Satu profil tidak boleh punya alamat yang sama dua kali (case-insensitive).
        Index(
            "uq_member_emails_profile_address",
            "profile_id",
            text("lower(email_address)"),
            unique=True,
        ),
        # Hanya satu alamat yang boleh ditandai "utama" per profil.
        Index(
            "uq_member_emails_one_primary",
            "profile_id",
            unique=True,
            postgresql_where=text("is_primary"),
        ),
    )

    profile_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("member_profiles.id", ondelete="CASCADE"),
        nullable=False,
    )
    email_address: Mapped[str] = mapped_column(String(150), nullable=False)
    label: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=EMAIL_LABEL_PRIMARY,
        server_default=text("'utama'"),
    )
    is_primary: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    #: Alamat ini dipakai sebagai tujuan notifikasi (boleh lebih dari satu).
    use_for_notification: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )


class MemberPhone(Base, UUIDMixin, TenantMixin):
    """Nomor telepon anggota — boleh lebih dari satu (utama, HP, rumah, dsb)."""

    __tablename__ = "member_phones"
    __table_args__ = (
        UniqueConstraint("tenant_id", "id", name="uq_member_phones_tenant_id"),
        Index("ix_member_phones_tenant_profile", "tenant_id", "profile_id"),
        Index("ix_member_phones_tenant_number", "tenant_id", "phone_number"),
    )

    profile_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("member_profiles.id", ondelete="CASCADE"),
        nullable=False,
    )
    phone_number: Mapped[str] = mapped_column(String(30), nullable=False)
    label: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default=PHONE_LABEL_PRIMARY,
        server_default=text("'utama'"),
    )
    is_primary: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
