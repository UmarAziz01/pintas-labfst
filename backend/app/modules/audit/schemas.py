"""Skema respons untuk endpoint jejak audit."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class AuditLogRead(BaseModel):
    """Satu entri jejak audit."""

    id: str
    tenant_id: str
    actor_user_id: str | None = None
    actor_name: str | None = None
    actor_role: str | None = None
    action: str
    entity_type: str
    entity_id: str
    before_data: dict[str, Any] | None = None
    after_data: dict[str, Any] | None = None
    ip_address: str | None = None
    request_id: str | None = None
    user_agent: str | None = None
    created_at: datetime | None = Field(default=None)
