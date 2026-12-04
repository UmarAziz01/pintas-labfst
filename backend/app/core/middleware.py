import uuid
from contextvars import ContextVar
from typing import Any

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response

from app.core.config import settings

request_id_ctx: ContextVar[str | None] = ContextVar("request_id", default=None)
tenant_id_ctx: ContextVar[str | None] = ContextVar("tenant_id", default=None)
tenant_slug_ctx: ContextVar[str | None] = ContextVar("tenant_slug", default=None)
audit_context_ctx: ContextVar[dict[str, Any] | None] = ContextVar("audit_context", default=None)


def extract_tenant_slug_from_host(host: str | None, root_domain: str) -> str | None:
    """Extract tenant slug from subdomain (e.g. `fst.sinflab.my.id` -> `fst`)."""
    if not host:
        return None
    hostname = host.split(":")[0].lower().strip()
    root = root_domain.lower().strip()
    if hostname == root or not hostname.endswith(f".{root}"):
        return None
    subdomain = hostname[: -(len(root) + 1)]
    if not subdomain or subdomain in {"www", "api", "sso", "admin"}:
        return None
    return subdomain.split(".")[0]


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Attach Request-ID, Tenant hints (header/subdomain), and Audit context per request."""

    async def dispatch(
        self,
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        req_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        header_tenant_id = request.headers.get("X-Tenant-ID")
        header_tenant_slug = request.headers.get("X-Tenant-Slug")
        host_slug = extract_tenant_slug_from_host(
            request.headers.get("host"),
            settings.ROOT_DOMAIN,
        )
        resolved_slug = header_tenant_slug or host_slug

        client_ip = request.client.host if request.client else None
        user_agent = request.headers.get("user-agent")

        request.state.request_id = req_id
        request.state.tenant_id_hint = header_tenant_id
        request.state.tenant_slug_hint = resolved_slug

        tok_req = request_id_ctx.set(req_id)
        tok_tid = tenant_id_ctx.set(header_tenant_id)
        tok_tslug = tenant_slug_ctx.set(resolved_slug)
        tok_audit = audit_context_ctx.set(
            {
                "request_id": req_id,
                "ip_address": client_ip,
                "user_agent": user_agent,
                "method": request.method,
                "path": request.url.path,
            }
        )

        try:
            response = await call_next(request)
            response.headers["X-Request-ID"] = req_id
            return response
        finally:
            request_id_ctx.reset(tok_req)
            tenant_id_ctx.reset(tok_tid)
            tenant_slug_ctx.reset(tok_tslug)
            audit_context_ctx.reset(tok_audit)
