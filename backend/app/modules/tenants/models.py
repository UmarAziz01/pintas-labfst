from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, String, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.base_model import Base, SoftDeleteMixin, TimestampMixin, UUIDMixin


class Tenant(Base, UUIDMixin, TimestampMixin, SoftDeleteMixin):
    """SaaS institution/campus tenant."""

    __tablename__ = "tenants"

    code: Mapped[str] = mapped_column(String(30), nullable=False, unique=True)
    slug: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    institution_type: Mapped[str | None] = mapped_column(String(30), nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    email: Mapped[str | None] = mapped_column(String(100), nullable=True)
    logo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    custom_domain: Mapped[str | None] = mapped_column(String(150), nullable=True, unique=True)
    settings: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )


class TenantSubscription(Base, UUIDMixin):
    """SaaS plan, quota limits, and feature flags per tenant."""

    __tablename__ = "tenant_subscriptions"
    __table_args__ = (Index("ix_tenant_subscriptions_tenant_status", "tenant_id", "status"),)

    tenant_id: Mapped[str] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
    )
    plan_code: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        default="FREE",
        server_default=text("'FREE'"),
    )
    limits: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=lambda: {"max_rooms": 5, "max_users": 500, "max_assets": 2000},
        server_default=text('\'{"max_rooms":5,"max_users":500,"max_assets":2000}\'::jsonb'),
    )
    features: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=lambda: {"ai_guard": False, "certificates": True},
        server_default=text('\'{"ai_guard":false,"certificates":true}\'::jsonb'),
    )
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="active",
        server_default=text("'active'"),
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("now()"),
    )
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("now()"),
    )


class TenantIdentityProvider(Base, UUIDMixin, TimestampMixin):
    """Per-tenant OIDC/SSO identity provider configuration."""

    __tablename__ = "tenant_identity_providers"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "provider",
            "issuer_url",
            name="uq_tenant_idp_provider_issuer",
        ),
    )

    tenant_id: Mapped[str] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    provider: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="keycloak",
        server_default=text("'keycloak'"),
    )
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    issuer_url: Mapped[str] = mapped_column(String(255), nullable=False)
    client_id: Mapped[str] = mapped_column(String(150), nullable=False)
    client_secret_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    scopes: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        default="openid profile email",
        server_default=text("'openid profile email'"),
    )
    claim_mapping: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=lambda: {
            "role_claim": "realm_access.roles",
            "username_claim": "preferred_username",
        },
        server_default=text(
            '\'{"role_claim":"realm_access.roles","username_claim":"preferred_username"}\'::jsonb'
        ),
    )
    auto_provision_user: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )