"""HTTP endpoint modul tanda tangan digital.

Router ini dipasang dengan prefix ``/signatures`` oleh
``app/api/v1/router.py``.

Semua endpoint menulis memakai permission ``signature:manage``; membaca memakai
``signature:list``. Verifikasi tanda tangan lewat token tersedia secara
publik (tanpa login) karena QR tanda tangan harus bisa dipindai siapa pun.
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_db,
    require_permission,
    resolve_tenant,
    user_has_permission,
)
from app.common.exceptions import NotFoundError, PermissionDenied
from app.common.responses import success_response
from app.modules.signatures.schemas import (
    SignatureProfileCreate,
    SignatureProfileUpdate,
)
from app.modules.signatures.service import (
    SignaturesService,
    build_signature_qr_png,
    signature_verify_url,
)

router = APIRouter()


def _service(db: AsyncSession) -> SignaturesService:
    return SignaturesService(db)


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    """Tenant aktif dari konteks."""
    if not tenant_ctx.tenant_id:
        raise ValueError("Tenant context is required for signatures.")
    return tenant_ctx.tenant_id


@router.get("/signatures")
async def list_signatures(
    user: Annotated[CurrentUser, Depends(require_permission("signature:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    owner_user_id: Annotated[uuid.UUID | None, Query()] = None,
) -> dict:
    """Daftar profil tanda tangan.

    Tanpa ``owner_user_id`` hanya profil milik pengguna yang sedang login yang
    dikembalikan. Melihat tanda tangan milik pengguna lain memerlukan
    permission ``signature:list``.
    """
    tenant_id = _tenant_id(tenant_ctx)
    me = uuid.UUID(user.user_id)
    if owner_user_id is not None and owner_user_id != me:
        allowed = await user_has_permission(
            db, user, str(tenant_id), "signature:list"
        )
        if not allowed:
            raise PermissionDenied(
                "Melihat tanda tangan milik pengguna lain tidak diizinkan."
            )
    data = await _service(db).list_profiles(tenant_id, owner_user_id or me)
    return success_response(data=data, message="Tanda tangan berhasil diambil.")


@router.post("/signatures", status_code=status.HTTP_201_CREATED)
async def create_signature(
    payload: Annotated[SignatureProfileCreate, Form()],
    user: Annotated[CurrentUser, Depends(require_permission("signature:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    file: Annotated[UploadFile, File()],
) -> dict:
    """Unggah profil tanda tangan baru.

    Gambar dikirim sebagai bagian multipart. Frontend menggambar coretan di
    layar memakai canvas lalu mengirimnya sebagai PNG dengan ``source=drawn``.
    """
    data = await file.read()
    obj = await _service(db).create_profile(
        _tenant_id(tenant_ctx),
        uuid.UUID(user.user_id),
        {
            **payload.model_dump(),
            "image_data": data,
            "content_type": file.content_type or "image/png",
        },
        current_user=user,
        tenant_slug=tenant_ctx.tenant_slug,
    )
    await db.commit()
    return success_response(data=obj, message="Tanda tangan berhasil disimpan.")


@router.patch("/signatures/{profile_id}")
async def update_signature(
    profile_id: uuid.UUID,
    payload: Annotated[SignatureProfileUpdate, Form()],
    user: Annotated[CurrentUser, Depends(require_permission("signature:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    file: Annotated[UploadFile | None, File()] = None,
) -> dict:
    """Ubah profil tanda tangan, termasuk mengganti gambarnya.

    Skema dikirim sebagai form field, sama seperti endpoint pembuatan, agar
    metadata dan berkas baru bisa dikirim dalam satu request multipart.
    """
    body: dict = payload.model_dump(exclude_unset=True)
    if file is not None:
        body["image_data"] = await file.read()
        body["content_type"] = file.content_type or "image/png"
    await _assert_owner_or_manager(db, user, tenant_ctx, profile_id)
    data = await _service(db).update_profile(
        _tenant_id(tenant_ctx),
        profile_id,
        body,
        current_user=user,
        tenant_slug=tenant_ctx.tenant_slug,
    )
    await db.commit()
    return success_response(data=data, message="Tanda tangan berhasil diperbarui.")


@router.delete("/signatures/{profile_id}")
async def delete_signature(
    profile_id: uuid.UUID,
    user: Annotated[CurrentUser, Depends(require_permission("signature:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Arsipkan profil tanda tangan."""
    await _assert_owner_or_manager(db, user, tenant_ctx, profile_id)
    data = await _service(db).delete_profile(_tenant_id(tenant_ctx), profile_id)
    await db.commit()
    return success_response(data=data, message="Tanda tangan dinonaktifkan.")


async def _assert_owner_or_manager(
    db: AsyncSession,
    user: CurrentUser,
    tenant_ctx: TenantContext,
    profile_id: uuid.UUID,
) -> None:
    """Pastikan pemohon pemilik profil atau punya hak ``signature:list``."""
    profile = await _service(db).repo.get_profile(_tenant_id(tenant_ctx), profile_id)
    if profile is None:
        raise NotFoundError("Profil tanda tangan tidak ditemukan.")
    if profile.owner_user_id == uuid.UUID(user.user_id):
        return
    allowed = await user_has_permission(db, user, str(_tenant_id(tenant_ctx)), "signature:list")
    if not allowed:
        raise PermissionDenied("Tanda tangan milik pengguna lain tidak dapat diubah.")


@router.get("/signatures/{profile_id}/qr")
async def signature_qr(
    profile_id: uuid.UUID,
    user: Annotated[CurrentUser, Depends(require_permission("signature:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
):
    """QR tanda tangan sebagai PNG.

    QR memuat URL verifikasi publik. Saat dipindai, halaman verifikasi
    menampilkan gambar tanda tangan beserta watermark identitas pemilik.
    """
    await _assert_owner_or_manager(db, user, tenant_ctx, profile_id)
    profile = await _service(db).get_profile(_tenant_id(tenant_ctx), profile_id)
    token = profile.get("token")
    if not token:
        raise NotFoundError("Token tanda tangan belum tersedia.")
    png = build_signature_qr_png(signature_verify_url(token))
    return Response(content=png, media_type="image/png")


@router.get("/signatures/{profile_id}/image")
async def signature_image(
    profile_id: uuid.UUID,
    user: Annotated[CurrentUser, Depends(require_permission("signature:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
):
    """Gambar tanda tangan ber-watermark sebagai PNG."""
    await _assert_owner_or_manager(db, user, tenant_ctx, profile_id)
    profile = await _service(db).get_profile(_tenant_id(tenant_ctx), profile_id)
    png = await _service(db).watermarked_image(
        _tenant_id(tenant_ctx), profile_id, profile.get("watermark_token") or ""
    )
    if not png:
        raise NotFoundError("Gambar tanda tangan tidak tersedia.")
    return Response(content=png, media_type="image/png")


__all__ = ["router"]
