"""HTTP endpoints for the people module (Asprak & Aslab directories).

Perlindungan memakai permission `people:*`:

* ``people:asprak:list``    — melihat direktori Asprak
* ``people:asprak:manage``  — mengelola profil Asprak & penugasan mata kuliah
* ``people:asprak:approve`` — menilai pengajuan Asprak sebagai Kaprodi
* ``people:assignment:*``   — struktur kepengurusan laboratorium
* ``people:certificate:*``  — penerbitan & pencabutan sertifikat
* ``people:report``         — rekap honorarium
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    CurrentUser,
    TenantContext,
    get_db,
    get_pagination,
    require_permission,
    resolve_tenant,
)
from app.common.exceptions import NotFoundError
from app.common.pagination import PaginationMeta, PaginationParams
from app.common.responses import success_response
from app.modules.people.schemas import (
    AsprakCreateRequest,
    AsprakUpdateRequest,
    CertificateIssueRequest,
    CertificateRevokeRequest,
    LabAssignmentCreateRequest,
    LabAssignmentUpdateRequest,
    SubjectAssignmentCreateRequest,
    SubjectAssignmentUpdateRequest,
    SubmissionCreateRequest,
    SubmissionReviewRequest,
)
from app.modules.people.service import PeopleService

router = APIRouter()


def _service(db: AsyncSession) -> PeopleService:
    return PeopleService(db)


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise NotFoundError("Tenant context is required for people operations.")
    return tenant_ctx.tenant_id


# ------------------------------------------------------------ asprak profiles


@router.get("/asprak")
async def list_asprak(
    _: Annotated[CurrentUser, Depends(require_permission("people:asprak:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    org_unit_id: Annotated[uuid.UUID | None, Query()] = None,
    cohort_year: Annotated[int | None, Query()] = None,
    status_: Annotated[str | None, Query(alias="status")] = None,
    study_program: Annotated[str | None, Query(max_length=150)] = None,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Daftar Asprak dengan filter unit, angkatan, status, prodi, dan pencarian."""
    rows, total = await _service(db).list_aspraks(
        _tenant_id(tenant_ctx),
        org_unit_id=org_unit_id,
        cohort_year=cohort_year,
        status=status_,
        study_program=study_program,
        search=search,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(
        data=rows, message="Asprak retrieved.", meta=meta.model_dump()
    )


@router.post("/asprak", status_code=status.HTTP_201_CREATED)
async def create_asprak(
    payload: AsprakCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("people:asprak:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tambah Asprak ke direktori (NIM unik per tenant)."""
    data = await _service(db).create_asprak(_tenant_id(tenant_ctx), payload.model_dump())
    await db.commit()
    return success_response(data=data, message="Asprak created.")


@router.get("/asprak-users")
async def list_asprak_users(
    _: Annotated[CurrentUser, Depends(require_permission("people:asprak:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Daftar Asprak dari user yang memegang role Asprak."""
    data = await _service(db).list_asprak_users(_tenant_id(tenant_ctx))
    return success_response(data=data, message="Asprak users retrieved.")


@router.get("/asprak/{profile_id}")
async def get_asprak(
    profile_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("people:asprak:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail satu profil Asprak."""
    data = await _service(db).get_asprak(_tenant_id(tenant_ctx), profile_id)
    return success_response(data=data, message="Asprak retrieved.")


@router.patch("/asprak/{profile_id}")
async def update_asprak(
    profile_id: uuid.UUID,
    payload: AsprakUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("people:asprak:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah profil Asprak."""
    data = await _service(db).update_asprak(
        _tenant_id(tenant_ctx), profile_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Asprak updated.")


@router.delete("/asprak/{profile_id}")
async def delete_asprak(
    profile_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("people:asprak:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus (soft) profil Asprak."""
    await _service(db).delete_asprak(_tenant_id(tenant_ctx), profile_id)
    await db.commit()
    return success_response(
        data={"id": str(profile_id)}, message="Asprak deleted."
    )


# ------------------------------------------------------- subject assignments


@router.get("/subject-assignments")
async def list_subject_assignments(
    _: Annotated[CurrentUser, Depends(require_permission("people:asprak:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    asprak_profile_id: Annotated[uuid.UUID | None, Query()] = None,
    subject_code: Annotated[str | None, Query(max_length=30)] = None,
    academic_period: Annotated[str | None, Query(max_length=30)] = None,
    is_active: Annotated[bool | None, Query()] = None,
) -> dict:
    """Daftar penugasan mata kuliah per Asprak."""
    rows, total = await _service(db).list_subject_assignments(
        _tenant_id(tenant_ctx),
        asprak_profile_id=asprak_profile_id,
        subject_code=subject_code,
        academic_period=academic_period,
        is_active=is_active,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(
        data=rows, message="Subject assignments retrieved.", meta=meta.model_dump()
    )


@router.post("/asprak/{profile_id}/subject-assignments", status_code=status.HTTP_201_CREATED)
async def create_subject_assignment(
    profile_id: uuid.UUID,
    payload: SubjectAssignmentCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("people:asprak:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Catat mata kuliah yang diampu Asprak."""
    data = await _service(db).create_subject_assignment(
        _tenant_id(tenant_ctx), profile_id, payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Subject assignment created.")


@router.post("/asprak-users/{user_id}/subject-assignments", status_code=status.HTTP_201_CREATED)
async def create_subject_assignment_for_user(
    user_id: uuid.UUID,
    payload: SubjectAssignmentCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("people:asprak:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Catat mata kuliah yang diampu user ber-role Asprak."""
    data = await _service(db).create_subject_assignment_for_user(
        _tenant_id(tenant_ctx), user_id, payload.model_dump()
    )
    await db.commit()
    return success_response(data=data, message="Subject assignment created.")


@router.patch("/subject-assignments/{assignment_id}")
async def update_subject_assignment(
    assignment_id: uuid.UUID,
    payload: SubjectAssignmentUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("people:asprak:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah penugasan mata kuliah (mis. menonaktifkan)."""
    data = await _service(db).update_subject_assignment(
        _tenant_id(tenant_ctx), assignment_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Subject assignment updated.")


@router.delete("/subject-assignments/{assignment_id}")
async def delete_subject_assignment(
    assignment_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("people:asprak:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus (soft) penugasan mata kuliah."""
    await _service(db).delete_subject_assignment(_tenant_id(tenant_ctx), assignment_id)
    await db.commit()
    return success_response(
        data={"id": str(assignment_id)}, message="Subject assignment deleted."
    )


# --------------------------------------------------------------- submissions


@router.post("/asprak-submissions", status_code=status.HTTP_201_CREATED)
async def submit_asprak(
    payload: SubmissionCreateRequest,
    current_user: Annotated[CurrentUser, Depends(require_permission("people:asprak:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ajukan Asprak ke Kaprodi."""
    data = await _service(db).submit_asprak(
        _tenant_id(tenant_ctx),
        payload.model_dump(),
        submitted_by=current_user.user_id,
    )
    await db.commit()
    return success_response(data=data, message="Asprak submission created.")


@router.get("/asprak-submissions")
async def list_asprak_submissions(
    _: Annotated[CurrentUser, Depends(require_permission("people:asprak:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    status_: Annotated[str | None, Query(alias="status")] = None,
    academic_period: Annotated[str | None, Query(max_length=30)] = None,
) -> dict:
    """Daftar pengajuan Asprak (default: menunggu Kaprodi)."""
    rows, total = await _service(db).list_submissions(
        _tenant_id(tenant_ctx),
        status=status_,
        academic_period=academic_period,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(
        data=rows, message="Asprak submissions retrieved.", meta=meta.model_dump()
    )


@router.post("/asprak-submissions/{submission_id}/approve")
async def approve_asprak_submission(
    submission_id: uuid.UUID,
    payload: SubmissionReviewRequest,
    current_user: Annotated[
        CurrentUser, Depends(require_permission("people:asprak:approve"))
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Setujui pengajuan — profil Asprak & penugasan mata kuliah terbentuk."""
    data = await _service(db).approve_submission(
        _tenant_id(tenant_ctx),
        submission_id,
        reviewed_by=current_user.user_id,
        review_note=payload.review_note,
        sk_document_ref=payload.sk_document_ref,
    )
    await db.commit()
    return success_response(data=data, message="Asprak submission approved.")


@router.post("/asprak-submissions/{submission_id}/reject")
async def reject_asprak_submission(
    submission_id: uuid.UUID,
    payload: SubmissionReviewRequest,
    current_user: Annotated[
        CurrentUser, Depends(require_permission("people:asprak:approve"))
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tolak pengajuan Asprak."""
    data = await _service(db).reject_submission(
        _tenant_id(tenant_ctx),
        submission_id,
        reviewed_by=current_user.user_id,
        review_note=payload.review_note,
    )
    await db.commit()
    return success_response(data=data, message="Asprak submission rejected.")


# ---------------------------------------------------------- lab assignments


@router.get("/lab-assignments")
async def list_lab_assignments(
    _: Annotated[CurrentUser, Depends(require_permission("people:assignment:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    academic_period: Annotated[str | None, Query(max_length=30)] = None,
    org_unit_id: Annotated[uuid.UUID | None, Query()] = None,
    status_: Annotated[str | None, Query(alias="status")] = None,
    role_in_lab: Annotated[str | None, Query(max_length=20)] = None,
) -> dict:
    """Daftar penugasan tenaga laboratorium."""
    rows, total = await _service(db).list_lab_assignments(
        _tenant_id(tenant_ctx),
        academic_period=academic_period,
        org_unit_id=org_unit_id,
        status=status_,
        role_in_lab=role_in_lab,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(
        data=rows, message="Lab assignments retrieved.", meta=meta.model_dump()
    )


@router.get("/lab-assignments/current")
async def list_current_lab_assignments(
    _: Annotated[CurrentUser, Depends(require_permission("people:assignment:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    academic_period: Annotated[str, Query(max_length=30)],
) -> dict:
    """Struktur kepengurusan laboratorium aktif pada satu periode."""
    rows = await _service(db).list_current_lab_assignments(
        _tenant_id(tenant_ctx), academic_period=academic_period
    )
    return success_response(data=rows, message="Current lab assignments retrieved.")


@router.post("/lab-assignments", status_code=status.HTTP_201_CREATED)
async def create_lab_assignment(
    payload: LabAssignmentCreateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("people:assignment:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Tunjuk tenaga laboratorium untuk satu periode."""
    data = await _service(db).create_lab_assignment(_tenant_id(tenant_ctx), payload.model_dump())
    await db.commit()
    return success_response(data=data, message="Lab assignment created.")


@router.get("/lab-assignments/{assignment_id}")
async def get_lab_assignment(
    assignment_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("people:assignment:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail satu penugasan laboratorium."""
    data = await _service(db).get_lab_assignment(_tenant_id(tenant_ctx), assignment_id)
    return success_response(data=data, message="Lab assignment retrieved.")


@router.patch("/lab-assignments/{assignment_id}")
async def update_lab_assignment(
    assignment_id: uuid.UUID,
    payload: LabAssignmentUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("people:assignment:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Ubah penugasan tenaga laboratorium."""
    data = await _service(db).update_lab_assignment(
        _tenant_id(tenant_ctx), assignment_id, payload.model_dump(exclude_unset=True)
    )
    await db.commit()
    return success_response(data=data, message="Lab assignment updated.")


@router.delete("/lab-assignments/{assignment_id}")
async def delete_lab_assignment(
    assignment_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("people:assignment:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Hapus (soft) penugasan tenaga laboratorium."""
    await _service(db).delete_lab_assignment(_tenant_id(tenant_ctx), assignment_id)
    await db.commit()
    return success_response(
        data={"id": str(assignment_id)}, message="Lab assignment deleted."
    )


# --------------------------------------------------------------- certificates


@router.get("/certificates")
async def list_certificates(
    _: Annotated[CurrentUser, Depends(require_permission("people:certificate:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    asprak_profile_id: Annotated[uuid.UUID | None, Query()] = None,
    academic_period: Annotated[str | None, Query(max_length=30)] = None,
    certificate_type: Annotated[str | None, Query(max_length=30)] = None,
    status_: Annotated[str | None, Query(alias="status")] = None,
) -> dict:
    """Daftar sertifikat Asprak."""
    rows, total = await _service(db).list_certificates(
        _tenant_id(tenant_ctx),
        asprak_profile_id=asprak_profile_id,
        academic_period=academic_period,
        certificate_type=certificate_type,
        status=status_,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(
        data=rows, message="Certificates retrieved.", meta=meta.model_dump()
    )


@router.post("/certificates", status_code=status.HTTP_201_CREATED)
async def issue_certificate(
    payload: CertificateIssueRequest,
    current_user: Annotated[
        CurrentUser, Depends(require_permission("people:certificate:issue"))
    ],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Terbitkan sertifikat Asprak (butuh penugasan mata kuliah & laboran aktif)."""
    data = await _service(db).issue_certificate(
        _tenant_id(tenant_ctx), payload.model_dump(), issued_by=current_user.user_id
    )
    await db.commit()
    return success_response(data=data, message="Certificate issued.")


@router.get("/certificates/{certificate_id}")
async def get_certificate(
    certificate_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("people:certificate:list"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Detail satu sertifikat."""
    data = await _service(db).get_certificate(_tenant_id(tenant_ctx), certificate_id)
    return success_response(data=data, message="Certificate retrieved.")


@router.post("/certificates/{certificate_id}/revoke")
async def revoke_certificate(
    certificate_id: uuid.UUID,
    payload: CertificateRevokeRequest,
    _: Annotated[CurrentUser, Depends(require_permission("people:certificate:issue"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Cabut sertifikat yang sudah terbit."""
    data = await _service(db).revoke_certificate(
        _tenant_id(tenant_ctx), certificate_id, reason=payload.revocation_reason
    )
    await db.commit()
    return success_response(data=data, message="Certificate revoked.")


# ------------------------------------------------------------------- reports


@router.get("/reports/honorarium")
async def honorarium_report(
    _: Annotated[CurrentUser, Depends(require_permission("people:report"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    academic_period: Annotated[str | None, Query(max_length=30)] = None,
) -> dict:
    """Rekap honorarium: sesi praktikum per Asprak + jumlah sertifikat."""
    data = await _service(db).honorarium_report(
        _tenant_id(tenant_ctx), academic_period=academic_period
    )
    return success_response(data=data, message="Honorarium report retrieved.")
