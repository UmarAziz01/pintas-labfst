"""Endpoint publik modul tanda tangan (tanpa login).

``GET /public/signatures/verify/{token}`` — memindai QR tanda tangan membuka
halaman yang menampilkan gambar tanda tangan beserta watermark identitas
(nama, NIP/NIM, id tanda tangan, URL copyright).

``GET/POST /public/signatures/invitations/{token}`` — appease approver yang
belum punya tanda tangan: ia membuka tautan dari email, menggambar tanda
tangannya di layar, dan sistem menyimpannya tanpa perlu login.

Verifikasi bersifat lintas tenant: QR dicetak pada dokumen fisik dan bisa
dipindai siapa pun, tanpa konteks tenant maupun akun. Karena itu halaman ini
tidak memakai filter RLS tenant.
"""

from __future__ import annotations

import base64
from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.exceptions import RateLimitExceeded
from app.common.responses import success_response
from app.core.database import get_db_session
from app.core.redis import check_rate_limit
from app.modules.signatures.models import (
    SIGNATURE_INVITATION_PENDING,
    serialize_signature_invitation,
)
from app.modules.signatures.service import SignaturesService
from app.modules.signatures.verify_page import render_signature_verify_page

public_router = APIRouter(tags=["Public Signatures"])

#: Batas request per jendela waktu (detik).
VERIFY_LIMIT = 30
VERIFY_WINDOW_SECONDS = 60
INVITE_LIMIT = 20
INVITE_WINDOW_SECONDS = 600


def _client_key(request: Request, scope: str) -> str:
    """Kunci rate limit: IP + tenant + endpoint."""
    client = request.client.host if request.client else "unknown"
    tenant = request.headers.get("X-Tenant-Slug") or request.headers.get("X-Tenant-ID") or "-"
    return f"signatures:{scope}:{tenant}:{client}"


async def _enforce_rate_limit(
    request: Request, scope: str, *, limit: int, window_seconds: int
) -> None:
    allowed, _remaining = await check_rate_limit(
        _client_key(request, scope), limit=limit, window_seconds=window_seconds
    )
    if not allowed:
        raise RateLimitExceeded("Terlalu banyak permintaan. Silakan coba beberapa saat lagi.")


async def _unscoped_db() -> AsyncGenerator[AsyncSession, None]:
    """Session tanpa filter RLS tenant (token bersifat lintas tenant)."""
    async for session in get_db_session(tenant_id=None):
        yield session


def _wants_html(request: Request) -> bool:
    """Apakah pemohon meminta HTML (browser) alih-alih JSON (API client)."""
    accept = request.headers.get("accept", "")
    return "text/html" in accept.lower()


@public_router.get("/public/signatures/verify/{token}")
async def verify_signature(
    token: str,
    request: Request,
    db: Annotated[AsyncSession, Depends(_unscoped_db)],
):
    """Verifikasi keaslian tanda tangan digital berdasarkan token QR."""
    await _enforce_rate_limit(
        request, "verify", limit=VERIFY_LIMIT, window_seconds=VERIFY_WINDOW_SECONDS
    )
    service = SignaturesService(db)
    data = await service.verify_by_token(token)

    image_data_url: str | None = None
    if data.get("found") and data.get("profile_id"):
        import uuid as _uuid

        image = await service.watermarked_image(
            _uuid.UUID(data["tenant_id"]),
            _uuid.UUID(data["profile_id"]),
            data.get("watermark_token") or token,
        )
        if image:
            encoded = base64.b64encode(image).decode("ascii")
            image_data_url = f"data:image/png;base64,{encoded}"

    if _wants_html(request):
        return HTMLResponse(
            render_signature_verify_page(data, image_data_url=image_data_url)
        )
    payload = dict(data)
    if image_data_url:
        payload["image_data_url"] = image_data_url
    return success_response(data=payload, message=data.get("message", "Verifikasi selesai."))


@public_router.get("/public/signatures/invitations/{token}")
async def get_signature_invitation(
    token: str,
    request: Request,
    db: Annotated[AsyncSession, Depends(_unscoped_db)],
) -> dict:
    """Ringkasan undangan tanda tangan untuk halaman pengisian."""
    await _enforce_rate_limit(
        request, "invitation-view", limit=INVITE_LIMIT, window_seconds=INVITE_WINDOW_SECONDS
    )
    row = await SignaturesService(db).get_invitation_by_token(token)
    data = serialize_signature_invitation(row)
    data["usable"] = row.status == SIGNATURE_INVITATION_PENDING
    return success_response(data=data, message="Undangan tanda tangan ditemukan.")


@public_router.post("/public/signatures/invitations/{token}")
async def accept_signature_invitation(
    token: str,
    request: Request,
    db: Annotated[AsyncSession, Depends(_unscoped_db)],
    file: Annotated[UploadFile, File()],
    source: Annotated[str, Form()] = "drawn",
    signer_name: Annotated[str | None, Form()] = None,
    signer_identifier: Annotated[str | None, Form()] = None,
) -> dict:
    """Simpan tanda tangan dari undangan — tanpa login.

    Gambar dikirim sebagai multipart. Frontend menggambar coretan di layar
    lalu mengirimnya sebagai PNG.
    """
    await _enforce_rate_limit(
        request, "invitation-accept", limit=INVITE_LIMIT, window_seconds=INVITE_WINDOW_SECONDS
    )
    data = await SignaturesService(db).accept_invitation(
        token,
        {
            "image_data": await file.read(),
            "content_type": file.content_type or "image/png",
            "source": source,
            "signer_name": signer_name,
            "signer_identifier": signer_identifier,
        },
    )
    await db.commit()
    return success_response(data=data, message="Tanda tangan berhasil disimpan.")


__all__ = ["public_router"]
