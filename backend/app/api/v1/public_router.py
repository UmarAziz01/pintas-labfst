import uuid
from datetime import date, datetime, time, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import TenantContext, get_db, resolve_public_tenant
from app.common.responses import success_response
from app.core.app_config import runtime_config
from app.core.config import settings
from app.core.health import run_health_checks
from app.core.storage import storage_client
from app.modules.approvals.public_router import public_router as approvals_public_router
from app.modules.assets.public_router import public_router as assets_public_router
from app.modules.lettering.service import LetteringService
from app.modules.letters.public_router import public_router as letters_public_router
from app.modules.landing.public_router import public_router as landing_public_router
from app.modules.org_units.models import OrgUnit
from app.modules.people.public_router import public_router as people_public_router
from app.modules.practicums.public_router import public_router as practicums_public_router
from app.modules.rooms.models import Room, RoomBlock
from app.modules.rooms.public_router import public_router as rooms_public_router
from app.modules.service_requests.models import ServiceRequest
from app.modules.service_requests.public_router import (
    public_router as service_requests_public_router,
)
from app.modules.signatures.public_router import public_router as signatures_public_router
from app.modules.storage.service import StorageService
from app.modules.users.public_router import public_router as users_public_router

public_router = APIRouter(tags=["Public"])
public_router.include_router(service_requests_public_router)
public_router.include_router(rooms_public_router)
public_router.include_router(assets_public_router)
public_router.include_router(users_public_router)
public_router.include_router(letters_public_router)
public_router.include_router(signatures_public_router)
public_router.include_router(people_public_router)
public_router.include_router(approvals_public_router)
public_router.include_router(practicums_public_router)
public_router.include_router(landing_public_router)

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


#: Status tiket yang benar-benar memegang ruang (lihat `ROOM_HOLDING_STATUSES`).
_CALENDAR_ROOM_HOLDING_STATUSES = ("approved", "picked_up")


def _as_uuid(value: str | None) -> uuid.UUID | None:
    """Parse string UUID; nilai tidak valid diperlakukan sebagai "tidak difilter"."""
    if not value:
        return None
    try:
        return uuid.UUID(value)
    except (ValueError, AttributeError, TypeError):
        return None


def _parse_calendar_date(value: str | None) -> date | None:
    """Parse tanggal ISO (`YYYY-MM-DD`); nilai tidak valid → None."""
    if not value:
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return None


def _event_time(day: date, value: time | None, *, fallback: str) -> str:
    """Gabungkan tanggal dengan jam (ISO) untuk event kalender."""
    return datetime.combine(day, value or time.min).isoformat()


async def _public_calendar_events(
    db: AsyncSession,
    tenant_id: uuid.UUID,
    *,
    window_start: date,
    window_end: date,
    room_id: uuid.UUID | None,
    prodi_id: uuid.UUID | None,
) -> list[dict]:
    """Susun event okupansi ruang untuk kalender publik.

    Event okupansi berasal dari tiket yang sudah disetujui; event blokir
    berasal dari `room_blocks` (libur/perawatan/ujian). Keduanya membawa
    warna unit organizador supaya frontend bisa memberi kode warna per prodi.
    """
    room_stmt = select(Room, OrgUnit).outerjoin(OrgUnit, OrgUnit.id == Room.org_unit_id)
    room_filters = [
        Room.tenant_id == tenant_id,
        Room.deleted_at.is_(None),
    ]
    if room_id is not None:
        room_filters.append(Room.id == room_id)
    if prodi_id is not None:
        room_filters.append(Room.org_unit_id == prodi_id)
    room_stmt = room_stmt.where(*room_filters)
    room_rows = (await db.execute(room_stmt)).all()

    rooms: dict[uuid.UUID, tuple[Room, OrgUnit | None]] = {
        row.id: (row, unit) for row, unit in room_rows
    }

    events: list[dict] = []

    # --- okupansi dari tiket yang sudah disetujui
    req_stmt = select(ServiceRequest).where(
        ServiceRequest.tenant_id == tenant_id,
        ServiceRequest.deleted_at.is_(None),
        ServiceRequest.room_id.is_not(None),
        ServiceRequest.scheduled_date >= window_start,
        ServiceRequest.scheduled_date <= window_end,
        ServiceRequest.status.in_(_CALENDAR_ROOM_HOLDING_STATUSES),
    )
    if room_id is not None:
        req_stmt = req_stmt.where(ServiceRequest.room_id == room_id)
    requests = (await db.execute(req_stmt)).scalars().all()

    for req in requests:
        if req.room_id is None or req.room_id not in rooms:
            continue
        room, unit = rooms[req.room_id]
        events.append(
            {
                "id": str(req.id),
                "kind": "booking",
                "title": req.title,
                "room_id": str(room.id),
                "room_code": room.code,
                "room_name": room.name,
                "org_unit_id": str(room.org_unit_id),
                "org_unit_name": unit.name if unit else None,
                "org_unit_type": unit.type if unit else None,
                "color_hex": unit.color_hex if unit else None,
                # Data pemohon termasuk data publik sesuai kebijakan operasional
                # FST (NIM, email, dan no. telp ditampilkan terbuka).
                "applicant_name": req.applicant_name,
                "applicant_id": req.applicant_id,
                "applicant_email": req.applicant_email,
                "applicant_phone": req.applicant_phone,
                "applicant_org": req.applicant_org,
                # Jenis peminjaman ruang, mis. "Praktikum", "Penelitian
                # Mahasiswa (Individu)", "Izin Lembur Individu".
                "service_label": req.service_label,
                "service_code": req.service_code,
                "start": _event_time(req.scheduled_date, req.scheduled_start, fallback="00:00"),
                "end": _event_time(req.scheduled_date, req.scheduled_end, fallback="23:59"),
                "date": req.scheduled_date.isoformat(),
                "status": req.status,
            }
        )

    # --- blokir ruang (libur/perawatan/ujian)
    block_stmt = select(RoomBlock).where(
        RoomBlock.tenant_id == tenant_id,
        RoomBlock.starts_at < datetime.combine(window_end + timedelta(days=1), time.min),
        RoomBlock.ends_at > datetime.combine(window_start, time.min),
    )
    if room_id is not None:
        block_stmt = block_stmt.where(RoomBlock.room_id == room_id)
    blocks = (await db.execute(block_stmt)).scalars().all()

    for block in blocks:
        if block.room_id not in rooms:
            continue
        room, unit = rooms[block.room_id]
        events.append(
            {
                "id": str(block.id),
                "kind": "blocked",
                "title": block.reason or "Ruang tidak tersedia",
                "room_id": str(room.id),
                "room_code": room.code,
                "room_name": room.name,
                "org_unit_id": str(room.org_unit_id),
                "org_unit_name": unit.name if unit else None,
                "org_unit_type": unit.type if unit else None,
                "color_hex": unit.color_hex if unit else None,
                "applicant_name": None,
                "applicant_id": None,
                "applicant_email": None,
                "applicant_phone": None,
                "applicant_org": None,
                "service_label": None,
                "service_code": None,
                "start": block.starts_at.isoformat(),
                "end": block.ends_at.isoformat(),
                "date": block.starts_at.date().isoformat(),
                "status": "blocked",
                "notes": block.notes,
            }
        )

    events.sort(key=lambda e: (e["start"], e["room_code"]))
    return events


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
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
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
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    room_id: str | None = Query(default=None),
    prodi_id: str | None = Query(default=None),
    start: str | None = Query(default=None),
    end: str | None = Query(default=None),
) -> dict:
    """Public lab occupancy calendar with study-program color coding.

    Sumber okupansi adalah tiket layanan yang sudah disetujui (`approved` /
    `picked_up`) dan punya ruang — tiket yang belum disetujui belum mengunci
    ruang, jadi tidak ditampilkan. Blokir ruang (libur/perawatan/ujian) ikut
    ditampilkan sebagai event `blocked`.
    """
    if tenant.tenant_id is None:
        return success_response(
            data={
                "events": [],
                "filters": {"room_id": room_id, "prodi_id": prodi_id},
            },
            message="Public calendar retrieved.",
        )

    window_start = _parse_calendar_date(start) or date.today()
    window_end = _parse_calendar_date(end) or (window_start + timedelta(days=13))

    events = await _public_calendar_events(
        db,
        tenant.tenant_id,
        window_start=window_start,
        window_end=window_end,
        room_id=_as_uuid(room_id),
        prodi_id=_as_uuid(prodi_id),
    )
    return success_response(
        data={
            "events": events,
            "filters": {
                "room_id": room_id,
                "prodi_id": prodi_id,
                "start": window_start.isoformat(),
                "end": window_end.isoformat(),
            },
        },
        message="Public calendar retrieved.",
    )


@public_router.get("/public/lettering/preview")
async def preview_letter_number(
    segment: Annotated[str, Query(min_length=1, max_length=20)],
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    year: Annotated[int, Query(ge=2000, le=9999)] = 2026,
) -> dict:
    """Pratinjau nomor surat berikutnya untuk form pengajuan publik.

    Tidak mengalokasikan nomor — hanya menampilkan nomor yang akan terbit
    berikutnya sesuai pengaturan penomoran tenant.
    """
    if tenant.tenant_id is None:
        return success_response(
            data={
                "segment": segment.strip().upper(),
                "year": year,
                "next_number": 1,
                "next_letter_no": f"001/Lab-FST/{segment.strip().upper()}/{year}",
            },
            message="Letter number preview generated.",
        )
    data = await LetteringService(db).preview_next(tenant.tenant_id, segment, year)
    return success_response(data=data, message="Letter number preview generated.")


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
