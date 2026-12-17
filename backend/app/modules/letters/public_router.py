"""Endpoint publik modul surat (tanpa login).

Dua hal yang tersedia untuk publik:

* ``GET /public/letters/verify/{qr_token}`` — verifikasi keaslian surat dari
  QR yang tercetak pada surat.
* ``GET /public/letters/clearance-eligibility`` — cek apakah seorang pemohon
  sudah bebas tanggungan (dipakai halaman portal untuk menampilkan daftar
  yang masih tertunda).

Router ini harus dipasang ke ``app/api/v1/public_router.py`` (pemilik repo
menambahkan baris include-nya). Stub lama di ``app/api/v1/public_router.py``
yang mengembalikan ``verified: false`` perlu dihapus agar tidak menjadi dua
rute dengan path sama.
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import TenantContext, get_db, resolve_public_tenant
from app.common.exceptions import RateLimitExceeded, TenantNotFound
from app.common.responses import success_response
from app.core.database import get_db_session
from app.core.redis import check_rate_limit
from app.modules.letters.service import LettersService
from app.modules.letters.verify_page import render_verify_page

public_router = APIRouter(tags=["Public Letters"])

#: Batas request per jendela waktu (detik).
VERIFY_LIMIT = 30
VERIFY_WINDOW_SECONDS = 60
ELIGIBILITY_LIMIT = 10
ELIGIBILITY_WINDOW_SECONDS = 600


def _client_key(request: Request, scope: str) -> str:
    """Kunci rate limit: IP + tenant + endpoint."""
    client = request.client.host if request.client else "unknown"
    tenant = request.headers.get("X-Tenant-Slug") or request.headers.get("X-Tenant-ID") or "-"
    return f"letters:{scope}:{tenant}:{client}"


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


async def _unscoped_db() -> AsyncGenerator[AsyncSession, None]:
    """Session tanpa filter RLS tenant.

    Verifikasi QR bersifat lintas tenant: token pada QR dijamin unik global,
    sehingga siapa pun yang memegang token sah berhak melihat status suratnya
    tanpa harus tahu tenant mana yang menerbitkannya.
    """
    async for session in get_db_session(tenant_id=None):
        yield session


def _wants_html(request: Request) -> bool:
    """Apakah pemohon meminta HTML (browser) alih-alih JSON (API client).

    Browser mengirim `Accept: text/html,...`; pemanggil API seperti axios
    mengirim `Accept: application/json` atau `*/*`. Hanya `text/html` yang
    eksplisit yang dianggap permintaan halaman web.
    """
    accept = request.headers.get("accept", "")
    return "text/html" in accept.lower()


@public_router.get("/public/letters/verify/{qr_token}")
async def verify_letter(
    qr_token: str,
    request: Request,
    db: Annotated[AsyncSession, Depends(_unscoped_db)],
):
    """Verifikasi keaslian surat berdasarkan token QR.

    Mengembalikan ``verified`` (surat asli dan masih berlaku), ``revoked``
    (surat sudah dicabut), nomor surat, kode dokumen, judul, tanggal terbit,
    dan penerbitnya.

    Pencarian bersifat lintas tenant karena token QR dijamin unik global —
    URL pendek pada domain root harus tetap menemukan suratnya.

    Bentuk respons dipilih lewat content negotiation: browser (mis. orang yang
    memindai QR) menerima halaman web HTML, sedangkan pemanggil API tetap
    menerima JSON.
    """
    await _enforce_rate_limit(
        request, "verify", limit=VERIFY_LIMIT, window_seconds=VERIFY_WINDOW_SECONDS
    )
    data = await LettersService(db).verify_by_qr_token(None, qr_token)
    if _wants_html(request):
        return HTMLResponse(render_verify_page(data))
    return success_response(data=data, message=data.get("message", "Verifikasi selesai."))


@public_router.get("/public/letters/clearance-eligibility")
async def check_clearance_eligibility(
    request: Request,
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    requester_user_id: Annotated[uuid.UUID | None, Query()] = None,
    applicant_id: Annotated[str | None, Query(max_length=50)] = None,
    applicant_name: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Cek kelayakan Surat Bebas Tanggungan Lab untuk seorang pemohon."""
    await _enforce_rate_limit(
        request,
        "eligibility",
        limit=ELIGIBILITY_LIMIT,
        window_seconds=ELIGIBILITY_WINDOW_SECONDS,
    )
    data = await LettersService(db).check_clearance_eligibility(
        _tenant_id(tenant),
        requester_user_id=requester_user_id,
        applicant_id=applicant_id,
        applicant_name=applicant_name,
    )
    return success_response(data=data, message="Kelayakan diperiksa.")


__all__ = ["public_router"]
