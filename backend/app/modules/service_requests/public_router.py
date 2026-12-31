"""Public HTTP endpoints for service requests (no login required).

Berisi dua hal yang harusnya berada di halaman publik (landing page), bukan di
aplikasi admin:

* form pengajuan layanan — ``POST /public/service-requests``
* lacak status tiket — ``GET /public/service-requests/track``

Endpoint publik dijaga rate limit dan anti-enumerasi: lacak status wajib
kombinasi nomor tiket + (nomor surat atau NIM/ID pemohon), dan pesan galat
sengaja dibuat generik agar tidak membocorkan apakah suatu nomor tiket ada.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Query, Request, Response, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_db,
    optional_current_user,
    resolve_public_tenant,
)
from app.common.exceptions import (
    BadRequestError,
    NotFoundError,
    RateLimitExceeded,
    TenantNotFound,
)
from app.common.responses import success_response
from app.core.redis import check_rate_limit
from app.modules.service_requests.form_fields import ALLOWED_UPLOAD_EXTENSIONS
from app.modules.service_requests.schemas import (
    PublicAdditionalItemsRequest,
    PublicOneClickRequest,
    PublicSelfActionRequest,
    PublicServiceRequestCreate,
)
from app.modules.service_requests.service import ServiceRequestService

public_router = APIRouter(tags=["Public Service Requests"])

#: Batas request per jendela waktu (detik) untuk tiap endpoint publik.
SUBMIT_LIMIT = 500
SUBMIT_WINDOW_SECONDS = 600
TRACK_LIMIT = 3000
TRACK_WINDOW_SECONDS = 60
PREFILL_LIMIT = 1000
PREFILL_WINDOW_SECONDS = 600
UPLOAD_LIMIT = 2000
UPLOAD_WINDOW_SECONDS = 600


def _client_key(request: Request, scope: str) -> str:
    """Kunci rate limit: IP + tenant + endpoint."""
    client = request.client.host if request.client else "unknown"
    tenant = request.headers.get("X-Tenant-Slug") or request.headers.get("X-Tenant-ID") or "-"
    return f"service-requests:{scope}:{tenant}:{client}"


async def _enforce_rate_limit(
    request: Request, scope: str, *, limit: int, window_seconds: int
) -> None:
    allowed, _remaining = await check_rate_limit(
        _client_key(request, scope), limit=limit, window_seconds=window_seconds
    )
    if not allowed:
        raise RateLimitExceeded("Terlalu banyak permintaan. Silakan coba beberapa saat lagi.")


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise TenantNotFound(
            "Tenant tidak dapat dikenali. Buka halaman lab yang benar untuk melanjutkan."
        )
    return tenant_ctx.tenant_id


@public_router.get("/public/service-types")
async def list_public_service_types(
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    category: Annotated[str | None, Query()] = None,
) -> dict:
    """Katalog jenis layanan untuk form pengajuan publik."""
    await _enforce_rate_limit(
        request, "service-types", limit=TRACK_LIMIT, window_seconds=TRACK_WINDOW_SECONDS
    )
    data = await ServiceRequestService(db).list_service_types(
        _tenant_id(tenant), category=category
    )
    await db.commit()
    return success_response(data=data, message="Service types retrieved.")


async def _tenant_slug(db: AsyncSession, tenant_id: uuid.UUID) -> str:
    """Slug tenant — dipakai sebagai prefix object storage."""
    from app.modules.tenants.models import Tenant

    slug = (
        await db.execute(select(Tenant.slug).where(Tenant.id == tenant_id))
    ).scalar_one_or_none()
    if not slug:
        raise TenantNotFound("Tenant tidak dapat dikenali.")
    return str(slug)


async def _upload_folder_id(
    db: AsyncSession, tenant_id: uuid.UUID, tenant_slug: str
) -> uuid.UUID:
    """Folder object storage untuk berkas lampiran pengajuan."""
    from app.modules.storage.models import StorageFolder
    from app.modules.storage.seed import ensure_tenant_storage

    await ensure_tenant_storage(db, tenant_id, tenant_slug)
    folder_id = (
        await db.execute(
            select(StorageFolder.id).where(
                StorageFolder.tenant_id == tenant_id,
                StorageFolder.slug == "service-request-uploads",
                StorageFolder.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if folder_id is None:
        raise BadRequestError("Folder unggahan belum siap. Silakan coba lagi.")
    return uuid.UUID(str(folder_id))


@public_router.post("/public/service-requests/uploads")
async def upload_public_service_request_file(
    request: Request,
    file: Annotated[UploadFile, File()],
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Unggah lampiran untuk pertanyaan bertipe berkas pada form pengajuan.

    Endpoint ini terbuka untuk pengunjung tanpa login, jadi batasnya diperketat:
    tipe berkas dibatasi ke daftar dokumen umum, ukuran dibatasi, dan jumlah
    unggahan per jendela waktu dibatasi.
    """
    await _enforce_rate_limit(
        request, "upload", limit=UPLOAD_LIMIT, window_seconds=UPLOAD_WINDOW_SECONDS
    )

    from app.modules.storage.policy import is_allowed_mime, max_file_bytes
    from app.modules.storage.service import StorageService

    filename = (file.filename or "berkas").strip()
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension not in ALLOWED_UPLOAD_EXTENSIONS:
        raise BadRequestError(
            "Format berkas tidak didukung. Gunakan: "
            + ", ".join(ALLOWED_UPLOAD_EXTENSIONS)
            + "."
        )

    content_type = (file.content_type or "application/octet-stream").split(";")[0].strip()
    if not is_allowed_mime(content_type):
        raise BadRequestError(f"Tipe berkas '{content_type}' tidak diizinkan.")

    data = await file.read()
    if not data:
        raise BadRequestError("Berkas kosong.")
    if len(data) > max_file_bytes():
        raise BadRequestError(
            f"Ukuran berkas melebihi batas {max_file_bytes() // (1024 * 1024)} MB."
        )

    tenant_id = _tenant_id(tenant)
    tenant_slug = tenant.tenant_slug or await _tenant_slug(db, tenant_id)
    folder_id = await _upload_folder_id(db, tenant_id, tenant_slug)

    uploaded = await StorageService(db).upload(
        tenant_id,
        tenant_slug,
        filename=filename,
        content_type=content_type,
        data=data,
        folder_id=folder_id,
        visibility="private",
        is_web_asset=False,
        asset_category="service_request_uploads",
        current_user=None,
    )
    await db.commit()
    return success_response(
        data={
            "object_id": uploaded["id"],
            "filename": uploaded["filename"],
            "content_type": content_type,
            "size_bytes": uploaded.get("size_bytes", len(data)),
        },
        message="Berkas berhasil diunggah.",
    )


@public_router.post("/public/service-requests", status_code=status.HTTP_201_CREATED)
async def submit_public_service_request(
    payload: PublicServiceRequestCreate,
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[
        CurrentUser | None, Depends(optional_current_user)
    ] = None,
) -> dict:
    """Kirim pengajuan layanan tanpa login.

    Field ``website`` adalah honeypot — permintaan yang mengisinya ditolak
    sebagai bot tanpa memberi pemohon pesan teknis.

    Pemohon yang punya sesi login tetap bisa mengirim tanpa login; bila
    ditemukan, notifikasi dikirim ke semua alamat email yang dicentangnya.
    """
    await _enforce_rate_limit(
        request, "submit", limit=SUBMIT_LIMIT, window_seconds=SUBMIT_WINDOW_SECONDS
    )
    if payload.website:
        raise NotFoundError("Pengajuan tidak dapat diproses.")

    service = ServiceRequestService(db)
    data = await service.create_request(
        _tenant_id(tenant),
        payload.model_dump(exclude={"website"}),
        include_tracking_token=True,
        current_user=current_user,
        db_only_verifier=True,
    )
    await db.commit()
    return success_response(
        data={
            "ticket_code": data["ticket_code"],
            "letter_no": data["letter_no"],
            "status": data["status"],
            "tracking_token": data["tracking_token"],
            "tracking_url": f"/public/track?kode={data['ticket_code']}",
        },
        message="Pengajuan diterima.",
    )


@public_router.get("/public/service-requests/track")
async def track_public_service_request(
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    ticket_code: Annotated[str, Query(min_length=1, max_length=30)],
    letter_no: Annotated[str | None, Query(max_length=60)] = None,
    applicant_id: Annotated[str | None, Query(max_length=50)] = None,
) -> dict:
    """Lacak status tiket pengajuan.

    Wajib kombinasi nomor tiket + (nomor surat atau NIM/ID pemohon) supaya
    status tiket tidak bisa ditelusuri orang lain.
    """
    await _enforce_rate_limit(
        request, "track", limit=TRACK_LIMIT, window_seconds=TRACK_WINDOW_SECONDS
    )
    if not letter_no and not applicant_id:
        raise NotFoundError("Tiket tidak ditemukan.")

    data = await ServiceRequestService(db).track_public(
        _tenant_id(tenant),
        ticket_code=ticket_code,
        letter_no=letter_no,
        applicant_id=applicant_id,
    )
    return success_response(data=data, message="Ticket status retrieved.")


@public_router.post("/public/service-requests/cancel")
async def cancel_public_service_request(
    payload: PublicSelfActionRequest,
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Batalkan pengajuan sendiri tanpa login.

    Wajib kombinasi nomor tiket + token pelacakan + NIM/ID pemohon. Pesan
    galat sengaja generik agar tidak membocorkan keberadaan suatu tiket.
    """
    await _enforce_rate_limit(
        request, "cancel", limit=TRACK_LIMIT, window_seconds=TRACK_WINDOW_SECONDS
    )
    data = await ServiceRequestService(db).cancel_public(
        _tenant_id(tenant),
        ticket_code=payload.ticket_code,
        tracking_token=payload.tracking_token,
        applicant_id=payload.applicant_id,
        reason=payload.reason,
    )
    await db.commit()
    return success_response(data=data, message="Pengajuan dibatalkan.")


@public_router.post("/public/service-requests/practicum-complete")
async def practicum_complete_public_service_request(
    payload: PublicSelfActionRequest,
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Konfirmasi praktikum tanpa alat sudah selesai.

    Tombol ini melepas tanggungan pemohon untuk praktikum yang tidak
    meminjam alat.
    """
    await _enforce_rate_limit(
        request, "practicum-complete", limit=TRACK_LIMIT, window_seconds=TRACK_WINDOW_SECONDS
    )
    data = await ServiceRequestService(db).practicum_complete_public(
        _tenant_id(tenant),
        ticket_code=payload.ticket_code,
        tracking_token=payload.tracking_token,
        applicant_id=payload.applicant_id,
    )
    await db.commit()
    return success_response(data=data, message="Praktikum dikonfirmasi selesai.")


@public_router.get("/public/service-requests/asset-units")
async def list_public_asset_units(
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    item_id: Annotated[uuid.UUID | None, Query()] = None,
) -> dict:
    """Unit alat fisik yang boleh dipilih pemohon (mis. PAL)."""
    await _enforce_rate_limit(
        request, "asset-units", limit=TRACK_LIMIT, window_seconds=TRACK_WINDOW_SECONDS
    )
    data = await ServiceRequestService(db).list_selectable_units(
        _tenant_id(tenant), item_id=item_id
    )
    return success_response(data=data, message="Asset units retrieved.")


@public_router.post("/public/service-requests/{ticket_code}/additional")
async def add_public_service_request_items(
    ticket_code: str,
    payload: PublicAdditionalItemsRequest,
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tambah alat/bahan pada tiket yang sudah disetujui, tanpa login.

    Barang yang tersedia langsung dikunci dan surat diterbitkan ulang sebagai
    revisi; barang yang stoknya habis ditolak otomatis tetapi tiket tetap
    terbuka untuk pemeriksaan fisik oleh petugas.
    """
    await _enforce_rate_limit(
        request, "additional", limit=SUBMIT_LIMIT, window_seconds=SUBMIT_WINDOW_SECONDS
    )
    if payload.ticket_code and payload.ticket_code.strip().upper() != ticket_code.upper():
        raise BadRequestError("Nomor tiket pada permintaan tidak cocok dengan tautan.")
    data = await ServiceRequestService(db).add_items_public(
        _tenant_id(tenant),
        ticket_code=ticket_code,
        tracking_token=payload.tracking_token,
        applicant_id=payload.applicant_id,
        reason=payload.reason or "Penambahan alat/bahan atas permintaan pemohon.",
        items=[item.model_dump() for item in payload.items],
    )
    await db.commit()
    return success_response(data=data, message="Permintaan tambahan alat/bahan diproses.")


@public_router.get("/public/service-requests/{ticket_code}/prefill")
async def prefill_public_service_request(
    ticket_code: str,
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    applicant_id: Annotated[str, Query(min_length=1, max_length=50)],
) -> dict:
    """Data tiket lama untuk diisi ulang form pengajuan ("Ajukan Ulang")."""
    await _enforce_rate_limit(
        request, "prefill", limit=PREFILL_LIMIT, window_seconds=PREFILL_WINDOW_SECONDS
    )
    data = await ServiceRequestService(db).prefill_public(
        _tenant_id(tenant), ticket_code=ticket_code, applicant_id=applicant_id
    )
    return success_response(data=data, message="Prefill data retrieved.")


@public_router.get("/public/service-requests/{ticket_code}/letter.pdf")
async def download_public_letter(
    ticket_code: str,
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    token: Annotated[str, Query(min_length=8, max_length=200)],
) -> Response:
    """Unduh surat pengajuan tanpa login.

    Token pelacakan yang sama dengan tautan lacak status menjadi
    otorisasinya, jadi pemohon yang menerima email keberhasilan bisa
    langsung mengunduh suratnya.
    """
    await _enforce_rate_limit(
        request, "letter-download", limit=TRACK_LIMIT, window_seconds=TRACK_WINDOW_SECONDS
    )
    service = ServiceRequestService(db)
    data = await service.letter_pdf_public(
        _tenant_id(tenant), ticket_code=ticket_code, tracking_token=token
    )
    filename = await service.letter_filename_public(
        _tenant_id(tenant), ticket_code=ticket_code, tracking_token=token
    )
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@public_router.get("/public/approvals/one-click")
async def get_one_click_approval(
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    token: Annotated[str, Query(min_length=8, max_length=200)],
) -> dict:
    """Ringkasan pengajuan untuk halaman konfirmasi persetujuan satu-klik."""
    await _enforce_rate_limit(
        request, "one-click-view", limit=TRACK_LIMIT, window_seconds=TRACK_WINDOW_SECONDS
    )
    data = await ServiceRequestService(db).approval_token_info(_tenant_id(tenant), token)
    return success_response(data=data, message="Approval link validated.")


@public_router.post("/public/approvals/one-click")
async def post_one_click_approval(
    payload: PublicOneClickRequest,
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Terapkan persetujuan/tolak dari tautan email — tanpa login.

    Token bersifat sekali-pakai: setelah dipakai, tautan tidak berlaku lagi.
    """
    await _enforce_rate_limit(
        request, "one-click-action", limit=TRACK_LIMIT, window_seconds=TRACK_WINDOW_SECONDS
    )
    data = await ServiceRequestService(db).apply_one_click(
        _tenant_id(tenant),
        payload.token,
        payload.action,
        payload.note,
    )
    await db.commit()
    return success_response(
        data={
            "ticket_code": data.get("ticket_code"),
            "approval_status": data.get("approval_status"),
            "status": data.get("status"),
        },
        message=(
            "Pengajuan disetujui."
            if payload.action == "approve"
            else "Pengajuan ditolak."
        ),
    )
