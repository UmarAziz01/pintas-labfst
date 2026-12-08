from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import TenantContext, get_db, resolve_optional_tenant
from app.common.responses import success_response
from app.core.app_config import runtime_config
from app.core.config import settings
from app.core.health import run_health_checks
from app.core.storage import storage_client
from app.modules.storage.service import StorageService

public_router = APIRouter(tags=["Public"])

#: Key konfigurasi yang boleh diekspos tanpa autentikasi.
PUBLIC_CONFIG_KEYS: list[str] = [
    "app.name",
    "app.version",
    "app.description",
    "app.favicon_url",
    "app.logo_url",
    "app.og_image",
    "app.primary_color",
    "app.url",
    "auth.gallery_slides",
    "auth.logo_marquee",
    "auth.logo_marquee_duration",
]


class OneClickApprovalPayload(BaseModel):
    """Payload for one-click email approval verification."""

    token: str
    action: str  # "approve" | "reject"
    note: str | None = None


@public_router.get("/health")
async def health_check(
    strict: bool = Query(
        default=False,
        description="Return HTTP 503 if any dependency is unhealthy",
    ),
) -> JSONResponse:
    """Deep health check for backend, PostgreSQL, Redis, MinIO, SMTP, and SSO."""
    result = await run_health_checks()
    status_code = 200
    if strict and result["status"] != "healthy":
        status_code = 503
    return JSONResponse(
        status_code=status_code,
        content=success_response(
            data=result,
            message=f"Service status: {result['status']}.",
        ),
    )


@public_router.get("/public/app-config")
async def get_public_app_config(
    tenant: Annotated[TenantContext, Depends(resolve_optional_tenant)],
) -> dict:
    """Branding & konten halaman login yang dipakai frontend sebelum login.

    Nilai diambil dari override platform, digantikan override tenant bila
    permintaan membawa konteks tenant. Tidak ada nilai secret di sini.
    """
    tenant_id = tenant.tenant_id
    values = await runtime_config.effective_map(PUBLIC_CONFIG_KEYS, tenant_id)
    return success_response(
        data={
            "scope": "tenant" if tenant_id else "platform",
            "app": {
                "name": values.get("app.name"),
                "version": values.get("app.version"),
                "description": values.get("app.description"),
                "favicon_url": values.get("app.favicon_url"),
                "logo_url": values.get("app.logo_url"),
                "og_image": values.get("app.og_image"),
                "primary_color": values.get("app.primary_color"),
                "url": values.get("app.url"),
            },
            "auth": {
                "gallery_slides": values.get("auth.gallery_slides"),
                "logo_marquee": values.get("auth.logo_marquee"),
                "logo_marquee_duration": values.get("auth.logo_marquee_duration"),
            },
        },
        message="Public app configuration retrieved.",
    )


@public_router.get("/public/calendar")
async def get_public_calendar(
    room_id: str | None = Query(default=None),
    prodi_id: str | None = Query(default=None),
) -> dict:
    """Public lab occupancy calendar with study-program color coding."""
    return success_response(
        data={
            "events": [],
            "filters": {"room_id": room_id, "prodi_id": prodi_id},
        },
        message="Public calendar retrieved.",
    )


@public_router.post("/public/approvals/one-click")
async def one_click_approval(payload: OneClickApprovalPayload) -> dict:
    """One-click email approval endpoint (to be wired to approvals module)."""
    return success_response(
        data={"token": payload.token, "action": payload.action, "processed": False},
        message="One-click approval endpoint ready (approvals module pending).",
    )


@public_router.get("/public/letters/verify/{qr_token}")
async def verify_letter_qr(qr_token: str) -> dict:
    """Public QR verification endpoint for issued letters."""
    return success_response(
        data={"qr_token": qr_token, "verified": False},
        message="Letter QR verification endpoint ready (letters module pending).",
    )


@public_router.get("/public/storage/shares/{token}")
async def resolve_storage_share(
    token: str,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RedirectResponse:
    """Resolve a storage share link into a short-lived download URL.

    The token is the durable secret; the URL handed to the browser expires in
    a few minutes so a leaked link cannot be replayed indefinitely.
    """
    obj = await StorageService(db).resolve_link_share(token)
    await db.commit()
    if obj.public_object_key:
        url = storage_client.public_url(obj.public_object_key)
    else:
        url = storage_client.generate_presigned_download_url(
            obj.object_key,
            bucket=obj.bucket,
            filename=obj.filename,
            expires_in=settings.STORAGE_SHARE_LINK_EXPIRE_SECONDS,
        )
    return RedirectResponse(url=url, status_code=302)


@public_router.post("/public/bookings/checkin/{qr_token}")
async def checkin_booking_qr(qr_token: str) -> dict:
    """Public QR check-in endpoint for lab bookings."""
    return success_response(
        data={"qr_token": qr_token, "checked_in": False},
        message="Booking QR check-in endpoint ready (bookings module pending).",
    )
