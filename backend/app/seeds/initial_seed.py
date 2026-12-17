import asyncio
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import async_session_maker
from app.core.security import encrypt_secret, hash_password
from app.modules.iam.models import UserRole
from app.modules.org_units.models import OrgUnit
from app.modules.tenants.models import Tenant, TenantIdentityProvider
from app.modules.users.models import PlatformAdmin, TenantMember, User
from app.modules.users.service import MemberService
from app.seeds.permissions_seed import seed_permissions
from app.seeds.tenant_defaults_seed import (
    seed_tenant_default_roles,
    sync_default_role_grants,
    sync_default_role_scopes,
)

DEFAULT_SEED_PASSWORD = "Sinflab123!"

TENANTS_SEED = [
    {
        "code": "SINF",
        "slug": "sinflab",
        "name": "Laboratorium Sistem Informasi (SINF Lab)",
        "institution_type": "university",
        "email": "sinflab@gmail.com",
        "phone": "031-8410298",
        "address": "Fakultas Sains dan Teknologi, UIN Sunan Ampel Surabaya",
        "settings": {"timezone": "Asia/Jakarta", "theme": "light"},
    },
    {
        "code": "FST-SI",
        "slug": "labsifst",
        "name": "Laboratorium FST UINSA",
        "institution_type": "university",
        "email": "labsifst@gmail.com",
        "phone": "031-8410299",
        "address": "Gedung FST Lt. 2, UIN Sunan Ampel Surabaya",
        "settings": {"timezone": "Asia/Jakarta", "theme": "light"},
    },
]

USERS_SEED = [
    {
        "email": "sinflab@gmail.com",
        "username": "sinflab",
        "full_name": "Admin SINF Lab",
        "phone": "081200000001",
        "tenants": [("sinflab", "internal")],
    },
    {
        "email": "labsifst@gmail.com",
        "username": "labsifst",
        "full_name": "Admin Lab FST",
        "phone": "081200000002",
        "tenants": [("labsifst", "internal")],
    },
    {
        "email": "kalab.si@gmail.com",
        "username": "kalab_si",
        "full_name": "Kepala Lab Sistem Informasi",
        "phone": "081200000003",
        "tenants": [("sinflab", "internal"), ("labsifst", "internal")],
    },
    {
        "email": "aslab.si@gmail.com",
        "username": "aslab_si",
        "full_name": "Koordinator Asisten Lab",
        "phone": "081200000004",
        "tenants": [("sinflab", "internal")],
    },
    {
        "email": "dosen.si@gmail.com",
        "username": "dosen_si",
        "full_name": "Dosen Pengampu Lab",
        "phone": "081200000005",
        "tenants": [("sinflab", "internal")],
    },
    {
        "email": "mahasiswa.si@gmail.com",
        "username": "mahasiswa_si",
        "full_name": "Mahasiswa Praktikan",
        "phone": "081200000006",
        "tenants": [("sinflab", "internal")],
    },
    {
        "email": "eksternal@gmail.com",
        "username": "eksternal_user",
        "full_name": "Peserta Eksternal",
        "phone": "081200000007",
        "tenants": [("sinflab", "external")],
    },
]


async def _get_or_create_tenant(session: AsyncSession, data: dict) -> Tenant:
    stmt = select(Tenant).where(Tenant.slug == data["slug"], Tenant.deleted_at.is_(None))
    tenant = (await session.execute(stmt)).scalar_one_or_none()
    if tenant is not None:
        return tenant

    tenant = Tenant(**data, is_active=True)
    session.add(tenant)
    await session.flush()
    return tenant


async def _get_or_create_user(
    session: AsyncSession,
    *,
    email: str,
    username: str | None,
    full_name: str,
    password: str,
) -> User:
    stmt = select(User).where(
        func.lower(User.email) == email.lower(),
        User.deleted_at.is_(None),
    )
    user = (await session.execute(stmt)).scalar_one_or_none()
    if user is not None:
        return user

    now = datetime.now(UTC)
    user = User(
        email=email.lower(),
        username=username.lower() if username else None,
        full_name=full_name,
        password_hash=hash_password(password),
        password_updated_at=now,
        email_verified_at=now,
        status="active",
    )
    session.add(user)
    await session.flush()
    return user


async def _ensure_tenant_member(
    session: AsyncSession,
    *,
    tenant: Tenant,
    user: User,
    member_type: str,
) -> None:
    stmt = select(TenantMember).where(
        TenantMember.tenant_id == tenant.id,
        TenantMember.user_id == user.id,
        TenantMember.deleted_at.is_(None),
    )
    existing = (await session.execute(stmt)).scalar_one_or_none()
    if existing is None:
        session.add(
            TenantMember(
                tenant_id=tenant.id,
                user_id=user.id,
                member_type=member_type,
                status="active",
            )
        )


async def run_seed() -> None:
    """Seed initial tenants, OIDC IdP, platform admin, and sample users."""
    async with async_session_maker() as session:
        # 0. Seed Global Permissions Catalog
        perm_map = await seed_permissions(session)

        # 1. Seed Tenants & Default Roles
        tenant_map: dict[str, Tenant] = {}
        tenant_roles_map: dict[str, dict] = {}
        for t_data in TENANTS_SEED:
            tenant = await _get_or_create_tenant(session, t_data)
            tenant_map[tenant.slug] = tenant
            tenant_roles_map[tenant.slug] = await seed_tenant_default_roles(
                session, tenant.id, perm_map
            )

        # 1b. Seed Sample OrgUnits / Departments per Tenant
        org_unit_defs = {
            "sinflab": [
                ("FST", "Fakultas Sains dan Teknologi", "faculty", "#3B82F6", None),
                ("SI", "Prodi Sistem Informasi", "study_program", "#8B5CF6", "FST"),
                ("LAB-SI", "Lab Sistem Informasi", "laboratory", "#10B981", "SI"),
            ],
            "labsifst": [
                ("FST", "Fakultas Sains dan Teknologi", "faculty", "#3B82F6", None),
                ("LAB-FST", "Laboratorium Terpadu FST", "department", "#F59E0B", "FST"),
            ],
        }
        tenant_units_map: dict[str, dict[str, OrgUnit]] = {}
        for slug, units in org_unit_defs.items():
            t = tenant_map[slug]
            created_units: dict[str, OrgUnit] = {}
            for code, name, utype, color, parent_code in units:
                existing_ou = (
                    await session.execute(
                        select(OrgUnit).where(
                            OrgUnit.tenant_id == t.id,
                            OrgUnit.code == code,
                            OrgUnit.deleted_at.is_(None),
                        )
                    )
                ).scalar_one_or_none()
                if existing_ou is not None:
                    created_units[code] = existing_ou
                    continue
                parent = created_units.get(parent_code) if parent_code else None
                ou = OrgUnit(
                    tenant_id=t.id,
                    parent_id=parent.id if parent else None,
                    type=utype,
                    code=code,
                    name=name,
                    color_hex=color,
                    path="/",
                    is_active=True,
                )
                session.add(ou)
                await session.flush()
                ou.path = f"{parent.path}{ou.id}/" if parent else f"/{ou.id}/"
                await session.flush()
                created_units[code] = ou
            tenant_units_map[slug] = created_units

        # 2. Seed Default OIDC Identity Provider for sinflab (if configured)
        sinflab_tenant = tenant_map["sinflab"]
        if settings.OIDC_ISSUER_URL and settings.OIDC_CLIENT_ID:
            idp_stmt = select(TenantIdentityProvider).where(
                TenantIdentityProvider.tenant_id == sinflab_tenant.id,
                TenantIdentityProvider.provider == settings.OIDC_PROVIDER_NAME,
                TenantIdentityProvider.issuer_url == settings.OIDC_ISSUER_URL,
            )
            if (await session.execute(idp_stmt)).scalar_one_or_none() is None:
                secret_enc: str | None = None
                if settings.OIDC_CLIENT_SECRET:
                    try:
                        secret_enc = encrypt_secret(settings.OIDC_CLIENT_SECRET)
                    except ValueError:
                        print(
                            "Warning: ENCRYPTION_FERNET_KEY is not a valid Fernet key; "
                            "skipping client_secret_enc for seeded OIDC IdP."
                        )
                session.add(
                    TenantIdentityProvider(
                        tenant_id=sinflab_tenant.id,
                        provider=settings.OIDC_PROVIDER_NAME,
                        display_name="SSO SINF-UINSA",
                        issuer_url=settings.OIDC_ISSUER_URL,
                        client_id=settings.OIDC_CLIENT_ID,
                        client_secret_enc=secret_enc,
                        scopes=settings.OIDC_SCOPES,
                        auto_provision_user=True,
                        is_active=True,
                    )
                )

        # 3. Seed Platform Super Admin from .env
        admin_user = await _get_or_create_user(
            session,
            email=settings.PLATFORM_ADMIN_EMAIL,
            username="superadmin",
            full_name=settings.PLATFORM_ADMIN_NAME,
            password=settings.PLATFORM_ADMIN_PASSWORD,
        )
        pa_stmt = select(PlatformAdmin).where(PlatformAdmin.user_id == admin_user.id)
        if (await session.execute(pa_stmt)).scalar_one_or_none() is None:
            session.add(PlatformAdmin(user_id=admin_user.id))

        # 4. Seed Sample Users, Tenant Memberships & Scoped UserRoles
        role_assignments = {
            "sinflab@gmail.com": [("sinflab", "TENANT_ADMIN", None, True)],
            "labsifst@gmail.com": [("labsifst", "TENANT_ADMIN", None, True)],
            "kalab.si@gmail.com": [
                ("sinflab", "KALAB", "LAB-SI", True),
                ("labsifst", "KALAB", "LAB-FST", True),
            ],
            "aslab.si@gmail.com": [("sinflab", "ASLAB", "LAB-SI", False)],
            "dosen.si@gmail.com": [("sinflab", "DOSEN", "SI", True)],
            "mahasiswa.si@gmail.com": [("sinflab", "MAHASISWA", "SI", True)],
            "eksternal@gmail.com": [("sinflab", "EXTERNAL_GUEST", None, False)],
        }

        for u_data in USERS_SEED:
            user = await _get_or_create_user(
                session,
                email=u_data["email"],
                username=u_data["username"],
                full_name=u_data["full_name"],
                password=DEFAULT_SEED_PASSWORD,
            )
            for slug, member_type in u_data["tenants"]:
                tenant = tenant_map[slug]
                await _ensure_tenant_member(
                    session,
                    tenant=tenant,
                    user=user,
                    member_type=member_type,
                )
                # Nomor telepon disimpan pada data anggota (member_phones).
                phone = u_data.get("phone")
                if phone:
                    await MemberService(session).set_primary_phone(
                        tenant.id, user.id, phone
                    )
            for slug, role_code, unit_code, inc_desc in role_assignments.get(
                u_data["email"].lower(), []
            ):
                t = tenant_map[slug]
                role = tenant_roles_map[slug][role_code]
                ou = tenant_units_map[slug].get(unit_code) if unit_code else None
                ur_stmt = select(UserRole).where(
                    UserRole.tenant_id == t.id,
                    UserRole.user_id == user.id,
                    UserRole.role_id == role.id,
                    UserRole.revoked_at.is_(None),
                )
                if (await session.execute(ur_stmt)).scalar_one_or_none() is None:
                    session.add(
                        UserRole(
                            tenant_id=t.id,
                            user_id=user.id,
                            role_id=role.id,
                            org_unit_id=ou.id if ou else None,
                            include_descendants=inc_desc,
                            source="manual",
                        )
                    )

        await session.commit()

    # Selaraskan scope role sistem di seluruh tenant (termasuk tenant nyata,
    # bukan hanya tenant contoh) supaya aturan scope konsisten.
    async with async_session_maker() as session:
        synced = await sync_default_role_scopes(session)
    print(f"Synced allowed_scope_types for {synced} system role(s).")

    # Grant permission role sistem ikut diselaraskan untuk seluruh tenant —
    # permission yang ditambahkan setelah seed (mis. `request:*`) tidak akan
    # masuk ke tenant lama tanpa langkah ini.
    async with async_session_maker() as session:
        perm_map = await seed_permissions(session)
        await session.commit()
        granted = await sync_default_role_grants(session, perm_map)
    print(f"Synced {granted} role permission grant(s) across all tenants.")

    print("Initial seed completed successfully.")

if __name__ == "__main__":
    asyncio.run(run_seed())
