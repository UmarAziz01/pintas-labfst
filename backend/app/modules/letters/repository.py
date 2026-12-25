"""Akses data tenant-scoped untuk modul surat.

Semua query memfilter ``tenant_id`` sehingga data antar tenant tidak pernah
saling terlihat, dan baris yang sudah dihapus (soft delete) disembunyikan.
Modul ini hanya membaca model ``service_requests`` dan ``approvals`` — tidak
mengubahnya.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.approvals.models import ApprovalFlow, ApprovalFlowStep
from app.modules.letters.models import (
    DocumentNumberFormat,
    Letter,
    LetterApprovalLog,
    LetterAttachment,
    LetterType,
    LetterTypeVersion,
    ResearchOutput,
    SampleSubmission,
    TenantLetterhead,
)
from app.modules.service_requests.models import ServiceRequest, ServiceType


class LettersRepository:
    """Repository untuk seluruh entitas modul surat."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # ------------------------------------------------------- kop surat

    async def list_letterheads(self, tenant_id: uuid.UUID) -> list[TenantLetterhead]:
        stmt = (
            select(TenantLetterhead)
            .where(
                TenantLetterhead.tenant_id == tenant_id,
                TenantLetterhead.deleted_at.is_(None),
            )
            .order_by(TenantLetterhead.is_default.desc(), TenantLetterhead.name)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_letterhead(
        self, tenant_id: uuid.UUID, letterhead_id: uuid.UUID
    ) -> TenantLetterhead | None:
        stmt = select(TenantLetterhead).where(
            TenantLetterhead.id == letterhead_id,
            TenantLetterhead.tenant_id == tenant_id,
            TenantLetterhead.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_default_letterhead(
        self, tenant_id: uuid.UUID
    ) -> TenantLetterhead | None:
        stmt = (
            select(TenantLetterhead)
            .where(
                TenantLetterhead.tenant_id == tenant_id,
                TenantLetterhead.deleted_at.is_(None),
                TenantLetterhead.is_default.is_(True),
            )
            .limit(1)
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    # -------------------------------------------------- format penomoran

    async def list_number_formats(
        self, tenant_id: uuid.UUID, *, only_active: bool = False
    ) -> list[DocumentNumberFormat]:
        stmt = select(DocumentNumberFormat).where(
            DocumentNumberFormat.tenant_id == tenant_id,
            DocumentNumberFormat.deleted_at.is_(None),
        )
        if only_active:
            stmt = stmt.where(DocumentNumberFormat.is_active.is_(True))
        stmt = stmt.order_by(DocumentNumberFormat.name)
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_number_format(
        self, tenant_id: uuid.UUID, number_format_id: uuid.UUID
    ) -> DocumentNumberFormat | None:
        stmt = select(DocumentNumberFormat).where(
            DocumentNumberFormat.id == number_format_id,
            DocumentNumberFormat.tenant_id == tenant_id,
            DocumentNumberFormat.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_default_number_format(
        self, tenant_id: uuid.UUID
    ) -> DocumentNumberFormat | None:
        stmt = (
            select(DocumentNumberFormat)
            .where(
                DocumentNumberFormat.tenant_id == tenant_id,
                DocumentNumberFormat.deleted_at.is_(None),
                DocumentNumberFormat.is_active.is_(True),
            )
            .order_by(DocumentNumberFormat.name)
            .limit(1)
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    # ------------------------------------------------------ jenis surat

    async def list_letter_types(
        self, tenant_id: uuid.UUID, *, only_active: bool = False
    ) -> list[LetterType]:
        stmt = select(LetterType).where(
            LetterType.tenant_id == tenant_id, LetterType.deleted_at.is_(None)
        )
        if only_active:
            stmt = stmt.where(LetterType.is_active.is_(True))
        stmt = stmt.order_by(LetterType.code)
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_letter_type(
        self, tenant_id: uuid.UUID, letter_type_id: uuid.UUID
    ) -> LetterType | None:
        stmt = select(LetterType).where(
            LetterType.id == letter_type_id,
            LetterType.tenant_id == tenant_id,
            LetterType.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_letter_type_by_code(
        self, tenant_id: uuid.UUID, code: str
    ) -> LetterType | None:
        stmt = select(LetterType).where(
            LetterType.tenant_id == tenant_id,
            LetterType.code == code.strip().upper(),
            LetterType.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_letter_types_by_service_code(
        self, tenant_id: uuid.UUID, service_code: str
    ) -> list[LetterType]:
        """Jenis surat yang terhubung ke sebuah kode layanan.

        Dipakai sebagai cadangan saat kode jenis surat bawaan tidak ada
        di tenant (mis. jenis surat sudah diganti/di-seed ulang).
        """
        stmt = (
            select(LetterType)
            .where(
                LetterType.tenant_id == tenant_id,
                LetterType.service_code == service_code,
                LetterType.deleted_at.is_(None),
            )
            .order_by(LetterType.code)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    # ------------------------------------------------------------ versi

    async def list_versions(
        self, tenant_id: uuid.UUID, letter_type_id: uuid.UUID
    ) -> list[LetterTypeVersion]:
        stmt = (
            select(LetterTypeVersion)
            .where(
                LetterTypeVersion.tenant_id == tenant_id,
                LetterTypeVersion.letter_type_id == letter_type_id,
            )
            .order_by(LetterTypeVersion.version.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_version(
        self, tenant_id: uuid.UUID, version_id: uuid.UUID
    ) -> LetterTypeVersion | None:
        stmt = select(LetterTypeVersion).where(
            LetterTypeVersion.id == version_id,
            LetterTypeVersion.tenant_id == tenant_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def max_version(self, tenant_id: uuid.UUID, letter_type_id: uuid.UUID) -> int:
        stmt = select(func.max(LetterTypeVersion.version)).where(
            LetterTypeVersion.tenant_id == tenant_id,
            LetterTypeVersion.letter_type_id == letter_type_id,
        )
        return int((await self.db.execute(stmt)).scalar() or 0)

    async def get_published_version(
        self, tenant_id: uuid.UUID, letter_type_id: uuid.UUID
    ) -> LetterTypeVersion | None:
        stmt = (
            select(LetterTypeVersion)
            .where(
                LetterTypeVersion.tenant_id == tenant_id,
                LetterTypeVersion.letter_type_id == letter_type_id,
                LetterTypeVersion.is_published.is_(True),
            )
            .order_by(LetterTypeVersion.version.desc())
            .limit(1)
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    # ------------------------------------------------------------ surat

    async def list_letters(
        self,
        tenant_id: uuid.UUID,
        *,
        status: str | None = None,
        letter_type_id: uuid.UUID | None = None,
        letter_type_code: str | None = None,
        search: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[Letter], int]:
        conditions = [Letter.tenant_id == tenant_id, Letter.deleted_at.is_(None)]
        if status:
            conditions.append(Letter.status == status)
        if letter_type_id:
            conditions.append(Letter.letter_type_id == letter_type_id)
        if letter_type_code:
            conditions.append(
                Letter.letter_type_id.in_(
                    select(LetterType.id).where(
                        LetterType.tenant_id == tenant_id,
                        LetterType.code == letter_type_code.strip().upper(),
                    )
                )
            )
        if search:
            like = f"%{search.strip()}%"
            conditions.append(
                or_(Letter.letter_no.ilike(like), Letter.subject.ilike(like))
            )

        total_stmt = select(func.count()).select_from(Letter).where(*conditions)
        total = int((await self.db.execute(total_stmt)).scalar() or 0)

        stmt = (
            select(Letter)
            .where(*conditions)
            .order_by(Letter.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = list((await self.db.execute(stmt)).scalars().all())
        return rows, total

    async def get_letter(
        self, tenant_id: uuid.UUID, letter_id: uuid.UUID
    ) -> Letter | None:
        stmt = select(Letter).where(
            Letter.id == letter_id,
            Letter.tenant_id == tenant_id,
            Letter.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_letter_by_qr_token(
        self, tenant_id: uuid.UUID, qr_token: str
    ) -> Letter | None:
        stmt = select(Letter).where(
            Letter.tenant_id == tenant_id,
            Letter.qr_token == qr_token,
            Letter.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_letter_by_qr_token_any_tenant(self, qr_token: str) -> Letter | None:
        """Cari surat berdasarkan token QR tanpa filter tenant.

        ``qr_token`` punya batasan unik global (``uq_letters_qr_token``), jadi
        token yang valid menunjuk tepat satu surat. Pencarian lintas tenant
        dipakai endpoint verifikasi publik: URL pendek pada domain root harus
        tetap menemukan suratnya meski dibuka tanpa header tenant.
        """
        stmt = select(Letter).where(
            Letter.qr_token == qr_token,
            Letter.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_letters_by_service_request(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> list[Letter]:
        """Surat-surat yang dibuat dari sebuah pengajuan layanan."""
        stmt = (
            select(Letter)
            .where(
                Letter.tenant_id == tenant_id,
                Letter.source_service_request_id == request_id,
                Letter.deleted_at.is_(None),
            )
            .order_by(Letter.created_at.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def qr_token_exists(self, tenant_id: uuid.UUID, qr_token: str) -> bool:
        stmt = select(func.count()).select_from(Letter).where(
            Letter.tenant_id == tenant_id, Letter.qr_token == qr_token
        )
        return bool((await self.db.execute(stmt)).scalar() or 0)

    async def list_attachments(
        self, tenant_id: uuid.UUID, letter_id: uuid.UUID
    ) -> list[LetterAttachment]:
        stmt = (
            select(LetterAttachment)
            .where(
                LetterAttachment.tenant_id == tenant_id,
                LetterAttachment.letter_id == letter_id,
            )
            .order_by(LetterAttachment.created_at)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def delete_attachments(
        self, tenant_id: uuid.UUID, letter_id: uuid.UUID
    ) -> list[LetterAttachment]:
        """Hapus lampiran satu surat (dipakai saat surat direvisi).

        Objek berkasnya di object storage dihapus terpisah oleh pemanggil;
        di sini hanya baris lampiran yang dibersihkan.
        """
        rows = await self.list_attachments(tenant_id, letter_id)
        for row in rows:
            await self.db.delete(row)
        if rows:
            await self.db.flush()
        return rows

    async def list_approval_logs(
        self, tenant_id: uuid.UUID, letter_id: uuid.UUID
    ) -> list[LetterApprovalLog]:
        stmt = (
            select(LetterApprovalLog)
            .where(
                LetterApprovalLog.tenant_id == tenant_id,
                LetterApprovalLog.letter_id == letter_id,
            )
            .order_by(LetterApprovalLog.approved_at, LetterApprovalLog.created_at)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    # ------------------------------------------------- luaran penelitian

    async def list_research_outputs(
        self,
        tenant_id: uuid.UUID,
        *,
        requester_user_id: uuid.UUID | None = None,
        applicant_id: str | None = None,
        verified: bool | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[ResearchOutput], int]:
        conditions = [
            ResearchOutput.tenant_id == tenant_id,
            ResearchOutput.deleted_at.is_(None),
        ]
        if requester_user_id is not None:
            conditions.append(ResearchOutput.requester_user_id == requester_user_id)
        if applicant_id:
            conditions.append(ResearchOutput.applicant_id == applicant_id.strip())
        if verified is not None:
            conditions.append(ResearchOutput.verified.is_(verified))

        total_stmt = select(func.count()).select_from(ResearchOutput).where(*conditions)
        total = int((await self.db.execute(total_stmt)).scalar() or 0)

        stmt = (
            select(ResearchOutput)
            .where(*conditions)
            .order_by(ResearchOutput.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = list((await self.db.execute(stmt)).scalars().all())
        return rows, total

    async def get_research_output(
        self, tenant_id: uuid.UUID, output_id: uuid.UUID
    ) -> ResearchOutput | None:
        stmt = select(ResearchOutput).where(
            ResearchOutput.id == output_id,
            ResearchOutput.tenant_id == tenant_id,
            ResearchOutput.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    # ----------------------------------------------------------- sampel

    async def list_sample_submissions(
        self,
        tenant_id: uuid.UUID,
        *,
        letter_id: uuid.UUID | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[SampleSubmission], int]:
        conditions = [
            SampleSubmission.tenant_id == tenant_id,
            SampleSubmission.deleted_at.is_(None),
        ]
        if letter_id is not None:
            conditions.append(SampleSubmission.letter_id == letter_id)

        total_stmt = select(func.count()).select_from(SampleSubmission).where(*conditions)
        total = int((await self.db.execute(total_stmt)).scalar() or 0)

        stmt = (
            select(SampleSubmission)
            .where(*conditions)
            .order_by(SampleSubmission.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = list((await self.db.execute(stmt)).scalars().all())
        return rows, total

    async def get_sample_submission(
        self, tenant_id: uuid.UUID, sample_id: uuid.UUID
    ) -> SampleSubmission | None:
        stmt = select(SampleSubmission).where(
            SampleSubmission.id == sample_id,
            SampleSubmission.tenant_id == tenant_id,
            SampleSubmission.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    # ------------------------------------------------ pengajuan layanan

    async def list_service_types(self, tenant_id: uuid.UUID) -> list[ServiceType]:
        """Katalog jenis layanan tenant (dibaca saja, tidak dimodifikasi)."""
        stmt = (
            select(ServiceType)
            .where(
                ServiceType.tenant_id == tenant_id,
                ServiceType.deleted_at.is_(None),
            )
            .order_by(ServiceType.code)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def list_approval_flows(
        self, tenant_id: uuid.UUID, *, include_inactive: bool = False
    ) -> list[ApprovalFlow]:
        """Daftar alur persetujuan tenant (dibaca saja, tidak dimodifikasi)."""
        stmt = select(ApprovalFlow).where(
            ApprovalFlow.tenant_id == tenant_id,
            ApprovalFlow.deleted_at.is_(None),
        )
        if not include_inactive:
            stmt = stmt.where(ApprovalFlow.is_active.is_(True))
        stmt = stmt.order_by(ApprovalFlow.name)
        return list((await self.db.execute(stmt)).scalars().all())

    async def list_approval_steps(
        self, tenant_id: uuid.UUID, flow_ids: list[uuid.UUID]
    ) -> list[ApprovalFlowStep]:
        """Tahap-tahap dari sekumpulan alur persetujuan."""
        if not flow_ids:
            return []
        stmt = (
            select(ApprovalFlowStep)
            .where(
                ApprovalFlowStep.tenant_id == tenant_id,
                ApprovalFlowStep.flow_id.in_(flow_ids),
            )
            .order_by(ApprovalFlowStep.flow_id, ApprovalFlowStep.step_order)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def list_service_requests_for(
        self,
        tenant_id: uuid.UUID,
        *,
        requester_user_id: uuid.UUID | None = None,
        applicant_id: str | None = None,
    ) -> list[ServiceRequest]:
        """Pengajuan layanan milik satu pemohon (dibaca saja, tidak dimodifikasi)."""
        conditions = [
            ServiceRequest.tenant_id == tenant_id,
            ServiceRequest.deleted_at.is_(None),
        ]
        if requester_user_id is not None:
            conditions.append(ServiceRequest.requester_user_id == requester_user_id)
        if applicant_id:
            conditions.append(ServiceRequest.applicant_id == applicant_id.strip())
        stmt = select(ServiceRequest).where(*conditions).order_by(ServiceRequest.created_at)
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_tenant_code(self, tenant_id: uuid.UUID) -> str:
        """Kode tenant untuk variabel ``{{TENANT_CODE}}``."""
        from app.modules.tenants.models import Tenant

        stmt = select(Tenant.code).where(Tenant.id == tenant_id)
        return str((await self.db.execute(stmt)).scalar() or "")

    async def get_tenant_slug(self, tenant_id: uuid.UUID) -> str | None:
        """Slug tenant — dipakai saat menyimpan PDF ke object storage."""
        from app.modules.tenants.models import Tenant

        stmt = select(Tenant.slug).where(Tenant.id == tenant_id)
        return (await self.db.execute(stmt)).scalar() or None

    async def get_tenant_name(self, tenant_id: uuid.UUID) -> str | None:
        """Nama tenant — dipakai sebagai isi kop surat."""
        from app.modules.tenants.models import Tenant

        stmt = select(Tenant.name).where(Tenant.id == tenant_id)
        return (await self.db.execute(stmt)).scalar() or None

    async def get_storage_folder(
        self, tenant_id: uuid.UUID, category: str, slug: str
    ) -> uuid.UUID | None:
        """Folder root dengan category+slug tertentu (mis. ``letters``)."""
        from app.modules.storage.models import StorageFolder

        stmt = select(StorageFolder.id).where(
            StorageFolder.tenant_id == tenant_id,
            StorageFolder.category == category,
            StorageFolder.slug == slug,
            StorageFolder.parent_id.is_(None),
            StorageFolder.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_storage_folder_by_path(
        self, tenant_id: uuid.UUID, *path: str
    ) -> uuid.UUID | None:
        """Folder berdasarkan jalur slug dari root tenant.

        Path walked dari root memakai ``slug`` tiap segmen, sehingga
        ``("letters", "templates")`` menunjuk folder ``Template Surat``.
        """
        from app.modules.storage.models import StorageFolder

        parent_id: uuid.UUID | None = None
        folder_id: uuid.UUID | None = None
        for segment in path:
            stmt = select(StorageFolder.id).where(
                StorageFolder.tenant_id == tenant_id,
                StorageFolder.parent_id == parent_id,
                StorageFolder.slug == segment,
                StorageFolder.deleted_at.is_(None),
            )
            folder_id = (await self.db.execute(stmt)).scalar_one_or_none()
            if folder_id is None:
                return None
            parent_id = folder_id
        return folder_id

    async def get_service_request(
        self, tenant_id: uuid.UUID, request_id: uuid.UUID
    ) -> ServiceRequest | None:
        """Ambil satu pengajuan layanan milik tenant tersebut."""
        stmt = select(ServiceRequest).where(
            ServiceRequest.id == request_id,
            ServiceRequest.tenant_id == tenant_id,
            ServiceRequest.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def count(self, model: Any, tenant_id: uuid.UUID) -> int:
        stmt = select(func.count()).select_from(model).where(model.tenant_id == tenant_id)
        return int((await self.db.execute(stmt)).scalar() or 0)


__all__ = ["LettersRepository"]
