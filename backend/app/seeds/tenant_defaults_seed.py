import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.iam.models import Permission, Role, RolePermission

# Role templates aligned with note/matrix-oauth.md
ROLE_TEMPLATES: list[dict[str, Any]] = [
    {
        "code": "TENANT_ADMIN",
        "name": "Tenant / Org Admin",
        "description": "Administrator penuh pada tingkat organisasi/tenant.",
        "allowed_scope_types": None,
        "is_system": True,
        "is_locked": True,
        "idp_role_name": "tenant_admin",
        "permissions": [
            ("tenant:manage", None),
            ("subscription:read", None),
            ("org_unit:manage", None),
            ("academic_period:manage", None),
            ("member:read", None),
            ("member:manage", None),
            ("member:self", None),
            ("role:read", None),
            ("role:manage", None),
            ("role_request:approve", None),
            ("approval_flow:manage", None),
            ("approval_task:act", None),
            ("letterhead:manage", None),
            ("number_format:manage", None),
            ("letter_type:manage", None),
            ("letter:create", None),
            ("letter:read", None),
            ("letter:issue", None),
            ("letter:revoke", None),
            ("research_output:verify", None),
            ("room:manage", None),
            ("room:read", None),
            ("room:read_public", None),
            ("practicum:manage", None),
            ("asset:manage", None),
            ("asset:read", None),
            ("asset:stock_adjust", None),
            ("booking:create", None),
            ("booking:read", None),
            ("booking:handover_return", None),
            ("booking:revise_resources", None),
            ("booking:cancel_any", None),
            ("audit:read", None),
            ("portal:manage", None),
            ("asset:opname_maintenance", None),
            ("pc_control:manage", None),
            ("pc_session:use", None),
            ("storage:browse", None),
            ("storage:upload", None),
            ("storage:download", None),
            ("storage:manage", None),
            ("storage:share", None),
            ("storage:publish", None),
            ("storage:delete", None),
            ("conf_app:read", None),
            ("conf_app:manage", None),
        ],
    },
    {
        "code": "DEKAN_KAPRODI",
        "name": "Dekan / Kaprodi (Sub-Org)",
        "description": (
            "Pimpinan Fakultas / Program Studi dengan pewarisan scope ke unit lab di bawahnya."
        ),
        "allowed_scope_types": ["faculty", "study_program"],
        "is_system": True,
        "is_locked": False,
        "idp_role_name": "kaprodi",
        "permissions": [
            ("org_unit:manage", None),
            ("member:read", None),
            ("member:manage", None),
            ("member:self", None),
            ("role_request:approve", None),
            ("approval_flow:manage", None),
            ("approval_task:act", None),
            ("letterhead:manage", None),
            ("letter_type:manage", None),
            ("letter:create", None),
            ("letter:read", None),
            ("letter:issue", None),
            ("letter:revoke", None),
            ("research_output:verify", None),
            ("room:manage", None),
            ("room:read", None),
            ("room:read_public", None),
            ("practicum:manage", None),
            ("asset:manage", None),
            ("asset:read", None),
            ("asset:stock_adjust", None),
            ("booking:create", None),
            ("booking:read", None),
            ("booking:handover_return", None),
            ("booking:revise_resources", None),
            ("booking:cancel_any", None),
            ("asset:opname_maintenance", None),
            ("pc_control:manage", None),
            ("pc_session:use", None),
            ("storage:browse", None),
            ("storage:upload", None),
            ("storage:download", None),
            ("storage:manage", None),
            ("storage:share", None),
            ("storage:publish", None),
        ],
    },
    {
        "code": "KALAB",
        "name": "Kepala Laboratorium",
        "description": "Kepala unit laboratorium operasional.",
        "allowed_scope_types": ["laboratory", "department"],
        "is_system": True,
        "is_locked": False,
        "idp_role_name": "kalab",
        "permissions": [
            ("member:read", None),
            ("member:self", None),
            ("role_request:approve", None),
            ("approval_task:act", None),
            ("letter:create", None),
            ("letter:read", None),
            ("letter:issue", None),
            ("letter:revoke", None),
            ("research_output:verify", None),
            ("room:manage", None),
            ("room:read", None),
            ("room:read_public", None),
            ("practicum:manage", None),
            ("asset:manage", None),
            ("asset:read", None),
            ("asset:stock_adjust", None),
            ("booking:create", None),
            ("booking:read", None),
            ("booking:handover_return", None),
            ("booking:revise_resources", None),
            ("booking:cancel_any", None),
            ("asset:opname_maintenance", None),
            ("pc_control:manage", None),
            ("pc_session:use", None),
            ("storage:browse", None),
            ("storage:upload", None),
            ("storage:download", None),
            ("storage:manage", None),
            ("storage:share", None),
            ("storage:publish", None),
        ],
    },
    {
        "code": "ASLAB",
        "name": "Asisten Laboratorium",
        "description": "Asisten lab dengan kewenangan operasional harian pada unit lab.",
        "allowed_scope_types": ["laboratory", "department"],
        "is_system": True,
        "is_locked": False,
        "idp_role_name": "aslab",
        "permissions": [
            ("member:read", None),
            ("member:manage", None),
            ("member:self", None),
            ("approval_task:act", None),
            ("letter:create", None),
            ("letter:read", None),
            ("research_output:verify", None),
            ("room:manage", None),
            ("room:read", None),
            ("room:read_public", None),
            ("practicum:manage", None),
            ("asset:manage", None),
            ("asset:read", None),
            ("asset:stock_adjust", None),
            ("booking:create", None),
            ("booking:read", None),
            ("booking:handover_return", None),
            ("booking:revise_resources", None),
            ("asset:opname_maintenance", None),
            ("pc_control:manage", None),
            ("pc_session:use", None),
            ("storage:browse", None),
            ("storage:upload", None),
            ("storage:download", None),
        ],
    },
    {
        "code": "STAFF_LAB",
        "name": "Staff / Laboran Operasional",
        "description": "Staf teknis/administrasi di bawah Kalab untuk operasional lab, inventaris, dan serah terima.",
        "allowed_scope_types": ["laboratory", "department"],
        "is_system": True,
        "is_locked": False,
        "idp_role_name": "staff_lab",
        "permissions": [
            ("member:read", None),
            ("member:self", None),
            ("approval_task:act", None),
            ("letter:create", None),
            ("letter:read", None),
            ("room:manage", None),
            ("room:read", None),
            ("room:read_public", None),
            ("practicum:manage", None),
            ("asset:manage", None),
            ("asset:read", None),
            ("asset:stock_adjust", None),
            ("booking:create", None),
            ("booking:read", None),
            ("booking:handover_return", None),
            ("booking:revise_resources", None),
            ("asset:opname_maintenance", None),
            ("pc_session:use", None),
            ("storage:browse", None),
            ("storage:upload", None),
            ("storage:download", None),
        ],
    },
    {
        "code": "DOSEN",
        "name": "Dosen",
        "description": "Dosen pengampu praktikum atau pembimbing penelitian.",
        "allowed_scope_types": ["faculty", "study_program", "laboratory"],
        "is_system": True,
        "is_locked": False,
        "idp_role_name": "dosen",
        "permissions": [
            ("member:read", {"own_only": True}),
            ("member:self", None),
            ("approval_task:act", {"own_only": True}),
            ("letter:create", {"own_only": True}),
            ("letter:read", {"own_only": True}),
            ("room:read", None),
            ("asset:read", None),
            ("room:read_public", None),
            ("booking:create", {"own_only": True}),
            ("booking:read", {"own_only": True}),
            ("pc_session:use", {"own_only": True}),
            ("storage:browse", None),
            ("storage:upload", None),
            ("storage:download", None),
        ],
    },
    {
        "code": "MAHASISWA",
        "name": "Mahasiswa",
        "description": "Mahasiswa internal dengan akses pengajuan mandiri.",
        "allowed_scope_types": ["faculty", "study_program", "laboratory"],
        "is_system": True,
        "is_locked": False,
        "idp_role_name": "mahasiswa",
        "permissions": [
            ("member:read", {"own_only": True}),
            ("member:self", None),
            ("role_request:create", {"own_only": True}),
            ("letter:create", {"own_only": True}),
            ("letter:read", {"own_only": True}),
            ("room:read", None),
            ("room:read_public", None),
            ("booking:create", {"own_only": True}),
            ("booking:read", {"own_only": True}),
            ("pc_session:use", {"own_only": True}),
            ("storage:browse", None),
            ("storage:upload", None),
            ("storage:download", None),
        ],
    },
    {
        "code": "EXTERNAL_GUEST",
        "name": "Peserta Eksternal / Guest",
        "description": "Pengguna eksternal terdaftar dengan akses bersyarat.",
        "allowed_scope_types": None,
        "is_system": True,
        "is_locked": False,
        "idp_role_name": "external",
        "permissions": [
            ("member:self", None),
            ("letter:create", {"external_allowed": True}),
            ("letter:read", {"own_only": True}),
            ("room:read", None),
            ("room:read_public", None),
            ("booking:create", {"external_allowed": True}),
            ("booking:read", {"own_only": True}),
            ("pc_session:use", {"scheduled_only": True}),
        ],
    },
]


async def sync_default_role_scopes(session: AsyncSession) -> int:
    """Selaraskan `allowed_scope_types` role sistem seluruh tenant dengan katalog.

    Hanya metadata scope yang disentuh — permission dan role kustom tidak
    berubah. Dipakai supaya role yang mewajibkan unit (mis. MAHASISWA) tidak
    lagi bisa di-assign tanpa unit organisasi.
    """
    scope_by_code = {tpl["code"]: tpl["allowed_scope_types"] for tpl in ROLE_TEMPLATES}
    roles = (
        (
            await session.execute(
                select(Role).where(Role.is_system.is_(True), Role.deleted_at.is_(None))
            )
        )
        .scalars()
        .all()
    )
    changed = 0
    for role in roles:
        expected = scope_by_code.get(role.code)
        if expected is None:
            continue
        if role.allowed_scope_types != expected:
            role.allowed_scope_types = expected
            changed += 1
    if changed:
        await session.commit()
    return changed


async def seed_tenant_default_roles(
    session: AsyncSession,
    tenant_id: uuid.UUID,
    perm_map: dict[str, Permission],
) -> dict[str, Role]:
    """Idempotently seed default roles & role_permissions for a tenant."""
    existing = (
        (
            await session.execute(
                select(Role).where(Role.tenant_id == tenant_id, Role.deleted_at.is_(None))
            )
        )
        .scalars()
        .all()
    )
    role_map: dict[str, Role] = {r.code: r for r in existing}

    for tpl in ROLE_TEMPLATES:
        role = role_map.get(tpl["code"])
        if role is None:
            role = Role(
                tenant_id=tenant_id,
                code=tpl["code"],
                name=tpl["name"],
                description=tpl["description"],
                allowed_scope_types=tpl["allowed_scope_types"],
                is_system=tpl["is_system"],
                is_locked=tpl["is_locked"],
                is_active=True,
                idp_role_name=tpl["idp_role_name"],
            )
            session.add(role)
            await session.flush()
            role_map[role.code] = role
        elif role.is_system and role.allowed_scope_types != tpl["allowed_scope_types"]:
            # Sinkronkan scope role sistem supaya unit yang boleh dipakai selalu
            # sama dengan katalog — role yang di-scope tidak lagi bisa tanpa unit.
            role.allowed_scope_types = tpl["allowed_scope_types"]

        existing_rp = (
            (
                await session.execute(
                    select(RolePermission.permission_id).where(RolePermission.role_id == role.id)
                )
            )
            .scalars()
            .all()
        )
        existing_perm_ids = set(existing_rp)

        for perm_code, conditions in tpl["permissions"]:
            perm = perm_map.get(perm_code)
            if perm and perm.id not in existing_perm_ids:
                session.add(
                    RolePermission(
                        tenant_id=tenant_id,
                        role_id=role.id,
                        permission_id=perm.id,
                        effect="allow",
                        conditions=conditions,
                    )
                )
                existing_perm_ids.add(perm.id)

    await session.flush()
    return role_map
