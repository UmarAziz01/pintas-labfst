import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.iam.models import Permission, Role, RolePermission
from app.modules.iam.role_templates import ROLE_TEMPLATES, resolve_grants

__all__ = ["ROLE_TEMPLATES"]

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


async def sync_default_role_grants(
    session: AsyncSession,
    perm_map: dict[str, Permission],
) -> int:
    """Selaraskan grant permission role sistem di seluruh tenant dengan katalog.

    `seed_tenant_default_roles` hanya menyalin grant yang kodenya sudah ada di
    katalog global. Permission baru (mis. `request:*`) yang ditambahkan
    kemudian tidak akan masuk ke tenant yang sudah ada — hasilinya menu/endpoint
    baru tidak terlihat padahal seed sudah dijalankan. Fungsi ini menutup celah
    itu: setiap role sistem di semua tenant diberi grant yang hilang.
    """
    roles = (
        (
            await session.execute(
                select(Role).where(Role.is_system.is_(True), Role.deleted_at.is_(None))
            )
        )
        .scalars()
        .all()
    )
    templates = {tpl["code"]: tpl for tpl in ROLE_TEMPLATES}
    granted = 0
    for role in roles:
        tpl = templates.get(role.code)
        if tpl is None:
            continue
        existing = set(
            (
                await session.execute(
                    select(RolePermission.permission_id).where(
                        RolePermission.role_id == role.id
                    )
                )
            )
            .scalars()
            .all()
        )
        for perm_code, conditions in resolve_grants(tpl, perm_map.values()):
            perm = perm_map.get(perm_code)
            if perm is None or perm.id in existing:
                continue
            session.add(
                RolePermission(
                    tenant_id=role.tenant_id,
                    role_id=role.id,
                    permission_id=perm.id,
                    effect="allow",
                    conditions=conditions,
                )
            )
            existing.add(perm.id)
            granted += 1
    if granted:
        await session.commit()
    return granted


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

        for perm_code, conditions in resolve_grants(tpl, perm_map.values()):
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
