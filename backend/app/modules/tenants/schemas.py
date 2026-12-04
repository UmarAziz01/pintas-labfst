import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, EmailStr, Field


class TenantCreateRequest(BaseModel):
    """Payload for Platform Admin to create a new tenant/organization."""

    code: str = Field(min_length=2, max_length=30, pattern=r"^[A-Za-z0-9_-]+$")
    slug: str = Field(min_length=2, max_length=100, pattern=r"^[a-z0-9-]+$")
    name: str = Field(min_length=2, max_length=150)
    institution_type: Literal["university", "school", "company", "government"] = "university"
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=30)
    address: str | None = None
    plan_code: Literal["FREE", "PRO", "ENTERPRISE"] = "FREE"
    initial_admin_email: EmailStr | None = Field(
        default=None,
        description="Opsional: email user yang langsung dijadikan TENANT_ADMIN (jika kosong, pembuat/platform admin tidak otomatis masuk kecuali diisi).",
    )
    initial_admin_full_name: str | None = Field(default=None, max_length=150)
    initial_admin_password: str | None = Field(default=None, min_length=8, max_length=128)


class TenantUpdateRequest(BaseModel):
    """Payload for Tenant Admin to update tenant profile & general settings."""

    name: str | None = Field(default=None, min_length=2, max_length=150)
    institution_type: Literal["university", "school", "company", "government"] | None = None
    address: str | None = None
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None
    logo_url: str | None = Field(default=None, max_length=500)
    custom_domain: str | None = Field(default=None, max_length=150)
    settings: dict[str, Any] | None = None


class SubscriptionUpdateRequest(BaseModel):
    """Payload for Platform Admin to update tenant subscription plan & limits."""

    plan_code: Literal["FREE", "PRO", "ENTERPRISE"]
    limits: dict[str, Any] | None = None
    features: dict[str, Any] | None = None
    status: Literal["trial", "active", "past_due", "suspended", "canceled"] = "active"
    expires_at: datetime | None = None


class DepartmentCreateRequest(BaseModel):
    """Payload to create a new org unit / department / laboratory under a tenant."""

    tenant_id: uuid.UUID | None = None
    parent_id: uuid.UUID | None = None
    type: Literal["faculty", "study_program", "laboratory", "department", "other"] = "laboratory"
    code: str = Field(min_length=2, max_length=30)
    name: str = Field(min_length=2, max_length=150)
    color_hex: str | None = Field(default="#3B82F6", pattern=r"^#[0-9A-Fa-f]{6}$")


class TenantSSOUpsertRequest(BaseModel):
    """Payload to configure or update OIDC/SSO provider for a tenant."""

    provider: Literal["keycloak", "authentik", "cloudflare", "google", "custom_oidc"] = "keycloak"
    display_name: str = Field(min_length=2, max_length=100)
    issuer_url: str = Field(min_length=5, max_length=255)
    client_id: str = Field(min_length=2, max_length=150)
    client_secret: str | None = None
    scopes: str = Field(default="openid profile email", max_length=255)
    claim_mapping: dict[str, Any] = Field(
        default_factory=lambda: {
            "role_claim": "realm_access.roles",
            "username_claim": "preferred_username",
        }
    )
    auto_provision_user: bool = True
    is_active: bool = True