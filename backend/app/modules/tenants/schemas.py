import uuid
from typing import Any, Literal

from pydantic import BaseModel, Field


class TenantCreateRequest(BaseModel):
    """Payload for Platform Admin to create a new tenant/organization."""

    code: str = Field(min_length=2, max_length=30, pattern=r"^[A-Za-z0-9_-]+$")
    slug: str = Field(min_length=2, max_length=100, pattern=r"^[a-z0-9-]+$")
    name: str = Field(min_length=2, max_length=150)
    institution_type: Literal["university", "school", "company", "government"] = "university"
    email: str | None = Field(default=None, max_length=100)
    phone: str | None = Field(default=None, max_length=30)
    address: str | None = None


class DepartmentCreateRequest(BaseModel):
    """Payload to create a new department/laboratory under a tenant."""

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
