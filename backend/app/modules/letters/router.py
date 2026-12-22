"""HTTP endpoint admin untuk modul surat dinamis.

Router ini dipasang dengan prefix ``/letters`` oleh ``app/api/v1/router.py``
(perubahan itu dilakukan di berkas tersebut oleh pemilik repo — berkas ini
tidak boleh diubah oleh modul surat).

Rute statis (``/letterheads``, ``/letter-types``, ``/research-outputs``, ...)
dideklarasikan sebelum rute berparameter (``/{letter_id}``) supaya FastAPI
tidak pernah memperlakukan ``research-outputs`` sebagai UUID surat.
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_db,
    require_any_permission,
    require_permission,
    resolve_tenant,
)
from app.common.exceptions import NotFoundError
from app.common.responses import success_response
from app.modules.letters.schemas import (
    ClearanceCheckRequest,
    ClearanceIssueRequest,
    DocxMappingsUpdate,
    DocxPreviewRequest,
    LetterAttachmentCreate,
    LetterCreate,
    LetterheadCreate,
    LetterheadUpdate,
    LetterHtmlPreviewRequest,
    LetterIssueRequest,
    LetterLayoutPreviewRequest,
    LetterLayoutSave,
    LetterPreviewRequest,
    LetterRevokeRequest,
    LetterSaveAsTemplate,
    LetterTypeCreate,
    LetterTypeUpdate,
    LetterTypeVersionCreate,
    LetterTypeVersionUpdate,
    LetterUpdate,
    NumberFormatCreate,
    NumberFormatUpdate,
    NumberPreviewRequest,
    ResearchOutputCreate,
    ResearchOutputUpdate,
    ResearchOutputVerifyRequest,
    SampleSubmissionCreate,
    SampleSubmissionUpdate,
)
from app.modules.letters.service import DOCX_MIME_TYPE, LettersService

router = APIRouter()


def _service(db: AsyncSession) -> LettersService:
    return LettersService(db)


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise NotFoundError("Konteks tenant diperlukan untuk modul surat.")
    return tenant_ctx.tenant_id


def _issued_by(current_user: CurrentUser) -> uuid.UUID | None:
    try:
        return uuid.UUID(current_user.user_id)
    except (ValueError, AttributeError):
        return None


# ======================================================== kop surat


@router.get("/letterheads")
async def list_letterheads(
    _: Annotated[CurrentUser, Depends(require_permission("letterhead:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Daftar kop surat tenant."""
    data = await _service(db).list_letterheads(_tenant_id(tenant_ctx))
    return success_response(data=data, message="Kop surat berhasil diambil.")


@router.post("/letterheads", status_code=status.HTTP_201_CREATED)
async def create_letterhead(
    payload: LetterheadCreate,
    _: Annotated[CurrentUser, Depends(require_permission("letterhead:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat kop surat."""
    data = await _service(db).create_letterhead(
        _tenant_id(tenant_ctx), payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Kop surat dibuat.")


@router.patch("/letterheads/{letterhead_id}")
async def update_letterhead(
    letterhead_id: uuid.UUID,
    payload: LetterheadUpdate,
    _: Annotated[CurrentUser, Depends(require_permission("letterhead:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah kop surat."""
    data = await _service(db).update_letterhead(
        _tenant_id(tenant_ctx), letterhead_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Kop surat diperbarui.")


@router.delete("/letterheads/{letterhead_id}")
async def delete_letterhead(
    letterhead_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("letterhead:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus kop surat (soft delete)."""
    data = await _service(db).delete_letterhead(_tenant_id(tenant_ctx), letterhead_id)
    await db.commit()
    return success_response(data=data, message="Kop surat dihapus.")


# ================================================ format penomoran


@router.get("/number-formats")
async def list_number_formats(
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("number_format:manage", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Daftar aturan penomoran variabel."""
    data = await _service(db).list_number_formats(_tenant_id(tenant_ctx))
    return success_response(data=data, message="Format penomoran berhasil diambil.")


@router.post("/number-formats", status_code=status.HTTP_201_CREATED)
async def create_number_format(
    payload: NumberFormatCreate,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("number_format:manage", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat aturan penomoran variabel."""
    data = await _service(db).create_number_format(
        _tenant_id(tenant_ctx), payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Format penomoran dibuat.")


@router.post("/number-formats/preview")
async def preview_number_format(
    payload: NumberPreviewRequest,
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission("number_format:manage", "letter:list", "letter:read")
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Pratinjau nomor surat tanpa mengalokasikan counter."""
    data = await _service(db).preview_number(
        _tenant_id(tenant_ctx), payload.model_dump()
    )
    return success_response(data=data, message="Pratinjau nomor siap.")


@router.patch("/number-formats/{number_format_id}")
async def update_number_format(
    number_format_id: uuid.UUID,
    payload: NumberFormatUpdate,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("number_format:manage", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah aturan penomoran variabel."""
    data = await _service(db).update_number_format(
        _tenant_id(tenant_ctx),
        number_format_id,
        payload.model_dump(exclude_unset=True),
    )
    await db.commit()
    return success_response(data=data, message="Format penomoran diperbarui.")


@router.delete("/number-formats/{number_format_id}")
async def delete_number_format(
    number_format_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("number_format:manage", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus aturan penomoran variabel (soft delete)."""
    data = await _service(db).delete_number_format(_tenant_id(tenant_ctx), number_format_id)
    await db.commit()
    return success_response(data=data, message="Format penomoran dihapus.")


# ==================================================== jenis surat


@router.get("/letter-types")
async def list_letter_types(
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission("lettertype:manage", "letter_type:manage", "letter:list")
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    only_active: Annotated[bool, Query()] = False,
) -> dict:
    """Daftar jenis surat.

    Pemanggilan pertama otomatis menyiapkan jenis surat bawaan tenant
    (:func:`LettersService.seed_defaults`).
    """
    service = _service(db)
    tenant_id = _tenant_id(tenant_ctx)
    await service.seed_defaults(tenant_id)
    await db.commit()
    data = await service.list_letter_types(tenant_id, only_active=only_active)
    return success_response(data=data, message="Jenis surat berhasil diambil.")


@router.post("/letter-types", status_code=status.HTTP_201_CREATED)
async def create_letter_type(
    payload: LetterTypeCreate,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat jenis surat."""
    data = await _service(db).create_letter_type(
        _tenant_id(tenant_ctx), payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Jenis surat dibuat.")


@router.get("/letter-types/overview")
async def letter_type_overview(
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission("lettertype:manage", "letter_type:manage", "letter:list")
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ringkasan konfigurasi jenis surat.

    Memuat kode layanan, alur persetujuan, dan nomor surat berikutnya untuk
    setiap jenis surat sehingga admin bisa memastikan penomoran serta alur
    persetujuan tiap jenis surat sudah benar.
    """
    service = _service(db)
    tenant_id = _tenant_id(tenant_ctx)
    await service.seed_defaults(tenant_id)
    await db.commit()
    data = await service.letter_type_overview(tenant_id)
    return success_response(data=data, message="Ringkasan jenis surat berhasil diambil.")


@router.get("/letter-types/{letter_type_id}")
async def get_letter_type(
    letter_type_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission("lettertype:manage", "letter_type:manage", "letter:list")
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail jenis surat."""
    data = await _service(db).get_letter_type(_tenant_id(tenant_ctx), letter_type_id)
    return success_response(data=data, message="Jenis surat berhasil diambil.")


@router.patch("/letter-types/{letter_type_id}")
async def update_letter_type(
    letter_type_id: uuid.UUID,
    payload: LetterTypeUpdate,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah jenis surat."""
    data = await _service(db).update_letter_type(
        _tenant_id(tenant_ctx), letter_type_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Jenis surat diperbarui.")


@router.delete("/letter-types/{letter_type_id}")
async def delete_letter_type(
    letter_type_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus jenis surat (soft delete)."""
    data = await _service(db).delete_letter_type(_tenant_id(tenant_ctx), letter_type_id)
    await db.commit()
    return success_response(data=data, message="Jenis surat dihapus.")


# ------------------------------------------------------------- versi


@router.get("/letter-types/{letter_type_id}/versions")
async def list_versions(
    letter_type_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission("lettertype:manage", "letter_type:manage", "letter:list")
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Daftar versi template sebuah jenis surat."""
    data = await _service(db).list_versions(_tenant_id(tenant_ctx), letter_type_id)
    return success_response(data=data, message="Versi surat berhasil diambil.")


@router.post(
    "/letter-types/{letter_type_id}/versions", status_code=status.HTTP_201_CREATED
)
async def create_version(
    letter_type_id: uuid.UUID,
    payload: LetterTypeVersionCreate,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat versi template baru; nomor versi naik otomatis."""
    data = await _service(db).create_version(
        _tenant_id(tenant_ctx), letter_type_id, payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Versi surat dibuat.")


@router.get("/letter-type-versions/{version_id}")
async def get_version(
    version_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission("lettertype:manage", "letter_type:manage", "letter:list")
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail satu versi template."""
    data = await _service(db).get_version(_tenant_id(tenant_ctx), version_id)
    return success_response(data=data, message="Versi surat berhasil diambil.")


@router.patch("/letter-type-versions/{version_id}")
async def update_version(
    version_id: uuid.UUID,
    payload: LetterTypeVersionUpdate,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah versi template."""
    data = await _service(db).update_version(
        _tenant_id(tenant_ctx), version_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Versi surat diperbarui.")


@router.post("/letter-type-versions/{version_id}/publish")
async def publish_version(
    version_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Terbitkan versi template; versi lain menjadi draft."""
    data = await _service(db).publish_version(_tenant_id(tenant_ctx), version_id)
    await db.commit()
    return success_response(data=data, message="Versi surat diterbitkan.")


# ============================================== template DOCX


@router.post("/letter-type-versions/{version_id}/template-docx")
async def upload_docx_template(
    version_id: uuid.UUID,
    user: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    file: Annotated[UploadFile, File()],
) -> dict:
    """Unggah template DOCX untuk satu versi jenis surat.

    Placeholder ``<<Nama Field>>`` dipindai dan skema formulir diturunkan
    otomatis, sehingga admin tidak perlu menandai teks secara manual.
    """
    data = await file.read()
    result = await _service(db).upload_docx_template(
        _tenant_id(tenant_ctx),
        version_id,
        filename=file.filename or "template.docx",
        data=data,
        current_user=user,
        tenant_slug=tenant_ctx.tenant_slug,
    )
    await db.commit()
    return success_response(data=result, message="Template DOCX berhasil diunggah.")


@router.get("/letter-type-versions/{version_id}/template-docx")
async def get_docx_template(
    version_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage", "letter:list")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Informasi template DOCX: placeholder, pemetaan, dan skema formulir."""
    data = await _service(db).docx_template_info(_tenant_id(tenant_ctx), version_id)
    return success_response(data=data, message="Informasi template DOCX berhasil diambil.")


@router.get("/letter-type-versions/{version_id}/template-docx/download")
async def download_docx_template(
    version_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage", "letter:list")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Unduh template DOCX mentah.

    Alur logbook: pengguna mengunduh format kosong, mengisinya di Word, lalu
    mengunggah hasilnya sebagai luaran penelitian.
    """
    docx_bytes, filename = await _service(db).download_docx_template(
        _tenant_id(tenant_ctx), version_id
    )
    return Response(
        content=docx_bytes,
        media_type=DOCX_MIME_TYPE,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.put("/letter-type-versions/{version_id}/template-docx/mappings")
async def update_docx_mappings(
    version_id: uuid.UUID,
    payload: DocxMappingsUpdate,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Simpan pemetaan placeholder yang disunting admin."""
    data = await _service(db).update_docx_mappings(
        _tenant_id(tenant_ctx), version_id, payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Pemetaan placeholder berhasil disimpan.")


@router.post("/letter-type-versions/{version_id}/template-docx/preview-pdf")
async def preview_docx_pdf(
    version_id: uuid.UUID,
    payload: DocxPreviewRequest,
    user: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Pratinjau PDF template DOCX dengan data contoh."""
    pdf = await _service(db).preview_docx_pdf(
        _tenant_id(tenant_ctx),
        version_id,
        payload.body_data,
        current_user=user,
        tenant_slug=tenant_ctx.tenant_slug,
    )
    return Response(content=pdf, media_type="application/pdf")


@router.post("/letter-type-versions/{version_id}/template-html/preview-pdf")
async def preview_html_pdf(
    version_id: uuid.UUID,
    payload: LetterHtmlPreviewRequest,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Pratinjau PDF template HTML dengan data contoh."""
    pdf = await _service(db).preview_html_pdf(
        _tenant_id(tenant_ctx),
        version_id,
        payload.html_template,
        payload.body_data,
    )
    return Response(content=pdf, media_type="application/pdf")


# ==================================================== desainer layout


@router.get("/letter-type-versions/{version_id}/layout")
async def get_letter_layout(
    version_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage", "letter:list")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ambil layout drag-and-drop sebuah versi template."""
    data = await _service(db).get_layout(_tenant_id(tenant_ctx), version_id)
    return success_response(data=data, message="Layout template berhasil diambil.")


@router.put("/letter-type-versions/{version_id}/layout")
async def save_letter_layout(
    version_id: uuid.UUID,
    payload: LetterLayoutSave,
    user: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Simpan layout desainer lalu bangun ulang template DOCX."""
    data = await _service(db).save_layout(
        _tenant_id(tenant_ctx),
        version_id,
        payload.layout,
        current_user=user,
        tenant_slug=tenant_ctx.tenant_slug,
    )
    await db.commit()
    return success_response(data=data, message="Layout template berhasil disimpan.")


@router.post("/letter-type-versions/{version_id}/layout/import")
async def import_letter_layout(
    version_id: uuid.UUID,
    user: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Konversi template DOCX versi ini menjadi layout desainer."""
    data = await _service(db).import_docx_layout(
        _tenant_id(tenant_ctx),
        version_id,
        current_user=user,
        tenant_slug=tenant_ctx.tenant_slug,
    )
    await db.commit()
    return success_response(
        data=data, message="Template DOCX berhasil dikonversi ke desainer."
    )


@router.post("/letter-type-versions/{version_id}/layout/preview")
async def preview_letter_layout(
    version_id: uuid.UUID,
    payload: LetterLayoutPreviewRequest,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("lettertype:manage", "letter_type:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Pratinjau PDF dari layout desainer yang belum disimpan."""
    pdf = await _service(db).preview_layout_pdf(
        _tenant_id(tenant_ctx),
        version_id,
        payload.layout,
        payload.body_data,
    )
    return Response(content=pdf, media_type="application/pdf")


# ============================================ bebas tanggungan (clearance)


@router.post("/clearance/check")
async def check_clearance(
    payload: ClearanceCheckRequest,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:list", "letter:read", "letter:create")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Cek kelayakan Surat Bebas Tanggungan Lab."""
    data = await _service(db).check_clearance_eligibility(
        _tenant_id(tenant_ctx), **payload.model_dump()
    )
    return success_response(data=data, message="Kelayakan diperiksa.")


@router.post("/clearance/issue", status_code=status.HTTP_201_CREATED)
async def issue_clearance(
    payload: ClearanceIssueRequest,
    current_user: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:issue", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Terbitkan Surat Bebas Tanggungan Lab bila pemohon bebas tanggungan."""
    data = await _service(db).issue_clearance_letter(
        _tenant_id(tenant_ctx),
        payload.model_dump(),
        current_user=current_user,
        tenant_slug=tenant_ctx.tenant_slug,
        issued_by=_issued_by(current_user),
    )
    await db.commit()
    return success_response(data=data, message="Surat bebas tanggungan diterbitkan.")


# =============================================== luaran penelitian


@router.get("/research-outputs")
async def list_research_outputs(
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission("research_output:manage", "research_output:verify")
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    requester_user_id: Annotated[uuid.UUID | None, Query()] = None,
    applicant_id: Annotated[str | None, Query()] = None,
    verified: Annotated[bool | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 20,
) -> dict:
    """Daftar luaran penelitian."""
    rows, total = await _service(db).list_research_outputs(
        _tenant_id(tenant_ctx),
        requester_user_id=requester_user_id,
        applicant_id=applicant_id,
        verified=verified,
        page=page,
        per_page=per_page,
    )
    return success_response(
        data=rows,
        message="Luaran penelitian berhasil diambil.",
        meta={"page": page, "per_page": per_page, "total": total},
    )


@router.post("/research-outputs", status_code=status.HTTP_201_CREATED)
async def create_research_output(
    payload: ResearchOutputCreate,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("research_output:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Daftarkan luaran penelitian."""
    data = await _service(db).create_research_output(
        _tenant_id(tenant_ctx), payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Luaran penelitian didaftarkan.")


@router.get("/research-outputs/{output_id}")
async def get_research_output(
    output_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission("research_output:manage", "research_output:verify")
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail luaran penelitian."""
    data = await _service(db).get_research_output(_tenant_id(tenant_ctx), output_id)
    return success_response(data=data, message="Luaran penelitian berhasil diambil.")


@router.post("/research-outputs/{output_id}/file")
async def upload_research_output_file(
    output_id: uuid.UUID,
    user: Annotated[
        CurrentUser,
        Depends(require_any_permission("research_output:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    file: Annotated[UploadFile, File()],
) -> dict:
    """Unggah berkas luaran penelitian (mis. logbook yang sudah diisi di Word)."""
    data = await file.read()
    result = await _service(db).upload_research_output_file(
        _tenant_id(tenant_ctx),
        output_id,
        filename=file.filename or "luaran-penelitian",
        data=data,
        content_type=file.content_type,
        current_user=user,
        tenant_slug=tenant_ctx.tenant_slug,
    )
    await db.commit()
    return success_response(data=result, message="Berkas luaran penelitian diunggah.")


@router.patch("/research-outputs/{output_id}")
async def update_research_output(
    output_id: uuid.UUID,
    payload: ResearchOutputUpdate,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("research_output:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah luaran penelitian."""
    data = await _service(db).update_research_output(
        _tenant_id(tenant_ctx), output_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Luaran penelitian diperbarui.")


@router.post("/research-outputs/{output_id}/verify")
async def verify_research_output(
    output_id: uuid.UUID,
    payload: ResearchOutputVerifyRequest,
    current_user: Annotated[
        CurrentUser,
        Depends(
            require_any_permission("research_output:verify", "research_output:manage")
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Verifikasi (atau tolak verifikasi) luaran penelitian."""
    data = await _service(db).verify_research_output(
        _tenant_id(tenant_ctx),
        output_id,
        payload.model_dump(),
        verified_by=_issued_by(current_user),
    )
    await db.commit()
    return success_response(data=data, message="Luaran penelitian diperbarui.")


@router.delete("/research-outputs/{output_id}")
async def delete_research_output(
    output_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("research_output:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus luaran penelitian (soft delete)."""
    data = await _service(db).delete_research_output(_tenant_id(tenant_ctx), output_id)
    await db.commit()
    return success_response(data=data, message="Luaran penelitian dihapus.")


# ================================================== sampel (Form F-06)


@router.get("/sample-submissions")
async def list_sample_submissions(
    _: Annotated[CurrentUser, Depends(require_permission("sample:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    letter_id: Annotated[uuid.UUID | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 20,
) -> dict:
    """Daftar penerimaan sampel."""
    rows, total = await _service(db).list_sample_submissions(
        _tenant_id(tenant_ctx), letter_id=letter_id, page=page, per_page=per_page
    )
    return success_response(
        data=rows,
        message="Penerimaan sampel berhasil diambil.",
        meta={"page": page, "per_page": per_page, "total": total},
    )


@router.post("/sample-submissions", status_code=status.HTTP_201_CREATED)
async def create_sample_submission(
    payload: SampleSubmissionCreate,
    _: Annotated[CurrentUser, Depends(require_permission("sample:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Catat penerimaan sampel."""
    data = await _service(db).create_sample_submission(
        _tenant_id(tenant_ctx), payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Penerimaan sampel dicatat.")


@router.get("/sample-submissions/{sample_id}")
async def get_sample_submission(
    sample_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("sample:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail penerimaan sampel."""
    data = await _service(db).get_sample_submission(_tenant_id(tenant_ctx), sample_id)
    return success_response(data=data, message="Penerimaan sampel berhasil diambil.")


@router.patch("/sample-submissions/{sample_id}")
async def update_sample_submission(
    sample_id: uuid.UUID,
    payload: SampleSubmissionUpdate,
    _: Annotated[CurrentUser, Depends(require_permission("sample:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah penerimaan sampel."""
    data = await _service(db).update_sample_submission(
        _tenant_id(tenant_ctx), sample_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Penerimaan sampel diperbarui.")


@router.delete("/sample-submissions/{sample_id}")
async def delete_sample_submission(
    sample_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("sample:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus penerimaan sampel (soft delete)."""
    data = await _service(db).delete_sample_submission(_tenant_id(tenant_ctx), sample_id)
    await db.commit()
    return success_response(data=data, message="Penerimaan sampel dihapus.")


# ============================================================ surat


@router.get("")
async def list_letters(
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:list", "letter:read", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    status_filter: Annotated[str | None, Query(alias="status")] = None,
    letter_type_id: Annotated[uuid.UUID | None, Query()] = None,
    letter_type_code: Annotated[str | None, Query()] = None,
    search: Annotated[str | None, Query(max_length=120)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=100)] = 20,
) -> dict:
    """Daftar surat tenant."""
    rows, total = await _service(db).list_letters(
        _tenant_id(tenant_ctx),
        status=status_filter,
        letter_type_id=letter_type_id,
        letter_type_code=letter_type_code,
        search=search,
        page=page,
        per_page=per_page,
    )
    return success_response(
        data=rows,
        message="Surat berhasil diambil.",
        meta={"page": page, "per_page": per_page, "total": total},
    )


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_letter(
    payload: LetterCreate,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:create", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Buat surat (draft)."""
    data = await _service(db).create_letter(_tenant_id(tenant_ctx), payload.model_dump())
    await db.commit()
    return success_response(data=data, message="Surat dibuat.")


@router.get("/{letter_id}")
async def get_letter(
    letter_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:list", "letter:read", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail surat beserta lampiran."""
    data = await _service(db).get_letter(_tenant_id(tenant_ctx), letter_id)
    return success_response(data=data, message="Surat berhasil diambil.")


@router.patch("/{letter_id}")
async def update_letter(
    letter_id: uuid.UUID,
    payload: LetterUpdate,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:create", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah surat yang masih draft."""
    data = await _service(db).update_letter(
        _tenant_id(tenant_ctx), letter_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Surat diperbarui.")


@router.delete("/{letter_id}")
async def delete_letter(
    letter_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:manage", "letter:revoke")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus surat draft (soft delete)."""
    data = await _service(db).delete_letter(_tenant_id(tenant_ctx), letter_id)
    await db.commit()
    return success_response(data=data, message="Surat dihapus.")


@router.post("/{letter_id}/issue")
async def issue_letter(
    letter_id: uuid.UUID,
    payload: LetterIssueRequest,
    current_user: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:issue", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Terbitkan surat: alokasikan nomor, buat PDF + QR, simpan ke storage."""
    data = await _service(db).issue_letter(
        _tenant_id(tenant_ctx),
        letter_id,
        payload.model_dump(exclude_unset=True),
        current_user=current_user,
        tenant_slug=tenant_ctx.tenant_slug,
        issued_by=_issued_by(current_user),
    )
    await db.commit()
    return success_response(data=data, message="Surat diterbitkan.")


@router.post("/{letter_id}/revoke")
async def revoke_letter(
    letter_id: uuid.UUID,
    payload: LetterRevokeRequest,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:revoke", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Cabut surat yang sudah terbit."""
    data = await _service(db).revoke_letter(
        _tenant_id(tenant_ctx), letter_id, payload.reason
    )
    await db.commit()
    return success_response(data=data, message="Surat dicabut.")


@router.post("/{letter_id}/preview")
async def preview_letter(
    letter_id: uuid.UUID,
    payload: LetterPreviewRequest,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:read", "letter:list", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Pratinjau PDF surat. Hasilnya tidak disimpan ke object storage."""
    pdf = await _service(db).preview_letter(
        _tenant_id(tenant_ctx), letter_id, payload.body_data
    )
    return Response(content=pdf, media_type="application/pdf")


@router.post("/{letter_id}/save-as-template", status_code=status.HTTP_201_CREATED)
async def save_letter_as_template(
    letter_id: uuid.UUID,
    payload: LetterSaveAsTemplate,
    _: Annotated[
        CurrentUser,
        Depends(
            require_any_permission(
                "lettertype:manage", "letter_type:manage", "letter:manage"
            )
        ),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Simpan surat sebagai template yang bisa diedit lalu dipakai ulang."""
    data = await _service(db).save_letter_as_template(
        _tenant_id(tenant_ctx), letter_id, payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Surat disimpan sebagai template.")


# ------------------------------------------------------- lampiran


@router.get("/{letter_id}/attachments")
async def list_attachments(
    letter_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:list", "letter:read", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Daftar lampiran surat."""
    data = await _service(db).list_attachments(_tenant_id(tenant_ctx), letter_id)
    return success_response(data=data, message="Lampiran berhasil diambil.")


@router.post("/{letter_id}/attachments", status_code=status.HTTP_201_CREATED)
async def add_attachment(
    letter_id: uuid.UUID,
    payload: LetterAttachmentCreate,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:create", "letter:manage")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tautkan lampiran yang sudah ada di object storage."""
    data = await _service(db).add_attachment(
        _tenant_id(tenant_ctx), letter_id, payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Lampiran ditambahkan.")


@router.delete("/{letter_id}/attachments/{attachment_id}")
async def delete_attachment(
    letter_id: uuid.UUID,
    attachment_id: uuid.UUID,
    _: Annotated[
        CurrentUser,
        Depends(require_any_permission("letter:manage", "letter:revoke")),
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Lepas lampiran dari surat."""
    data = await _service(db).delete_attachment(
        _tenant_id(tenant_ctx), letter_id, attachment_id
    )
    await db.commit()
    return success_response(data=data, message="Lampiran dihapus.")
