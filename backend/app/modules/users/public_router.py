"""Endpoint publik daftar verifikator (dosen pengampu / pembimbing / kalab).

Pemohon memilih verifikator dari daftar, bukan mengetik bebas, supaya
alamat email tujuan notifikasi satu-klik benar-benar ada dan bisa dipakai.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import distinct, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import TenantContext, get_db, resolve_public_tenant
from app.common.exceptions import TenantNotFound
from app.common.responses import success_response
from app.modules.iam.models import Role, UserRole
from app.modules.users.models import TenantMember, User

public_router = APIRouter(tags=["Public Members"])

#: Role yang boleh menjadi verifikator pengajuan layanan.
VERIFIER_ROLE_CODES: tuple[str, ...] = ("DOSEN", "KALAB", "DEKAN_KAPRODI")

#: Batas jumlah verifikator yang dikembalikan.
MAX_VERIFIERS = 200


def _tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise TenantNotFound(
            "Tenant tidak dapat dikenali. Buka halaman lab yang benar untuk melanjutkan."
        )
    return tenant_ctx.tenant_id


@public_router.get("/public/verifiers")
async def list_public_verifiers(
    tenant: Annotated[TenantContext, Depends(resolve_public_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """Daftar dosen/kalab yang dapat dipilih sebagai verifikator."""
    tenant_id = _tenant_id(tenant)
    filters = [
        UserRole.tenant_id == tenant_id,
        UserRole.revoked_at.is_(None),
        User.deleted_at.is_(None),
        TenantMember.tenant_id == tenant_id,
        TenantMember.deleted_at.is_(None),
        TenantMember.status == "active",
        Role.code.in_(VERIFIER_ROLE_CODES),
    ]
    if search:
        pattern = f"%{search.strip().lower()}%"
        filters.append(User.full_name.ilike(pattern) | User.email.ilike(pattern))
    stmt = (
        select(distinct(User.id), User.full_name, User.email, Role.code)
        .join(UserRole, UserRole.user_id == User.id)
        .join(Role, Role.id == UserRole.role_id)
        .join(TenantMember, TenantMember.user_id == User.id)
        .where(*filters)
        .order_by(User.full_name)
        .limit(MAX_VERIFIERS)
    )
    rows = (await db.execute(stmt)).all()
    return success_response(
        data=[
            {
                "id": str(row[0]),
                "name": row[1],
                "email": row[2],
                "role_code": row[3],
            }
            for row in rows
        ],
        message="Public verifiers retrieved.",
    )
