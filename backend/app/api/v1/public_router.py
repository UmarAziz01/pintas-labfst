from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.common.responses import success_response
from app.core.health import run_health_checks

public_router = APIRouter(tags=["Public"])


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


@public_router.post("/public/bookings/checkin/{qr_token}")
async def checkin_booking_qr(qr_token: str) -> dict:
    """Public QR check-in endpoint for lab bookings."""
    return success_response(
        data={"qr_token": qr_token, "checked_in": False},
        message="Booking QR check-in endpoint ready (bookings module pending).",
    )
