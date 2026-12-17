"""Public HTTP endpoints for one-click approval from email (no login required).

Persetujuan dari email memakai token sekali-pakai. Token sendiri adalah
kredensial: tenant diambil dari token tersebut, bukan dari header — supaya
tautan yang dikirim ke surel tetap berlaku walau dibuka tanpa header tenant.

Catatan: modul ``service_requests`` sudah-moregistrasi
``/public/approvals/one-click`` untuk persetujuan datarnya. Endpoint modul
ini memakai ``/public/approvals/decision`` supaya tidak saling menimpa.
"""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db
from app.common.responses import success_response
from app.modules.approvals.schemas import ApprovalOneClickRequest
from app.modules.approvals.service import ApprovalService

public_router = APIRouter(tags=["Public Approvals"])


@public_router.get("/public/approvals/token-info/{token}")
async def get_approval_token_info(
    token: str,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ringkasan pengajuan untuk halaman konfirmasi persetujuan satu-klik."""
    service = ApprovalService(db)
    data = await service.token_info_by_token(token)
    return success_response(data=data, message="Approval link validated.")


@public_router.post("/public/approvals/decision")
async def post_approval_one_click(
    payload: ApprovalOneClickRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Terapkan persetujuan/tolak dari tautan email — tanpa login.

    Token bersifat sekali-pakai: setelah dipakai, tautan tidak berlaku lagi.
    """
    service = ApprovalService(db)
    data = await service.apply_one_click_by_token(
        payload.token, payload.decision, payload.note
    )
    await db.commit()
    return success_response(
        data=data,
        message=(
            "Pengajuan disetujui."
            if payload.decision == "approve"
            else "Pengajuan ditolak."
            if payload.decision == "reject"
            else "Pengajuan dikembalikan untuk revisi."
        ),
    )
