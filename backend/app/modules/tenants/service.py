import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, TenantContext
from app.common.exceptions import BadRequestError, ConflictError, PermissionDenied, TenantNotFound
from app.core.security import encrypt_secret, hash_password
from app.modules.iam.models import Permission, Role, RolePermission, UserRole
from app.modules.org_units.models import OrgUnit
from app.modules.tenants.models import Tenant, TenantIdentityProvider, TenantSubscription
from app.modules.tenants.repository import TenantRepository
from app.modules.tenants.schemas import (
    DepartmentCreateRequest,
    SubscriptionUpdateRequest,
    TenantCreateRequest,
    TenantSSOUpsertRequest,
    TenantUpdateRequest,
)
from app.modules.users.models import TenantMember, User

PLAN_DEFAULTS: dict[str, dict[str, Any]] = {
    "FREE": {
        "limits": {"max_rooms": 5, "max_users": 500, "max_assets": 2000},
        "features": {"ai_guard": False, "certificates": True, "custom_domain": False},
    },
    "PRO": {
        "limits": {"max_rooms": 25, "max_users": 5000, "max_assets": 20000},
        "features": {"ai_guard": True, "certificates": True, "custom_domain": True},
    },
    "ENTERPRISE": {
        "limits": {"max_rooms": 9999, "max_users": 999999, "max_assets": 999999},
        "features": {"ai_guard": True, "certificates": True, "custom_domain": True},
    },
}

DEFAULT_ROLE_TEMPLATES: list[dict[str, Any]] = [
    {
        "code": "TENANT_ADMIN",
        "name": "Administrator Institusi",
        "description": "Akses penuh mengelola organisasi, departemen/lab, anggota, dan konfigurasi tenant.",
        "allowed_scope_types": None,
        "is_system": True,
        "is_locked": True,
        "grant_all_tenant_permissions": True,
    },
    {
        "code": "KALAB",
        "name": "Kepala Laboratorium",
        "description": "Mengelola operasional lab, persetujuan surat/peminjaman, dan kepengurusan aslab.",
        "allowed_scope_types": ["faculty", "study_program", "laboratory", "department"],
        "is_system": True,
        "is_locked": False,
        "permission_prefixes": ["letter:", "booking:", "room:", "asset:", "practicum:", "approval:", "member:read"],
    },
    {
        "code": "ASLAB",
        "name": "Asisten Laboratorium",
        "description": "Membantu serah terima alat, revisi praktikum, dan verifikasi tahap awal.",
        "allowed_scope_types": ["laboratory", "department"],
        "is_system": True,
        "is_locked": False,
        "permission_codes": [
            "room:read_public",
            "booking:read",
            "booking:checkin",
            "booking:handover_return",
            "booking:revise_resources",
            "asset:stock_adjust",
            "practicum:manage",
        ],
    },
    {
        "code": "DOSEN",
        "name": "Dosen / Penanggung Jawab",
        "description": "Menyetujui pengajuan praktikum/penelitian dan mengajukan peminjaman.",
        "allowed_scope_types": ["faculty", "study_program", "laboratory"],
        "is_system": True,
        "is_locked": False,
        "permission_codes": [
            "room:read_public",
            "letter:create",
            "letter:read",
            "booking:create",
            "booking:read",
            "approval_task:act",
        ],
    },
    {
        "code": "MAHASISWA",
        "name": "Mahasiswa",
        "description": "Mengajukan surat laboratorium, peminjaman ruang/alat, dan luaran penelitian.",
        "allowed_scope_types": None,
        "is_system": True,
        "is_locked": False,
        "permission_codes": [
            "room:read_public",
            "letter:create",
            "letter:read",
            "booking:create",
            "booking:read",
            "role_request:create",
        ],
    },
]


class TenantService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = TenantRepository(db)

    async def assert_platform_admin(self, current_user: CurrentUser) -> None:
        if current_user.is_platform_admin:
            return
        user_uuid = uuid.UUID(current_user.user_id)
        if not await self.repo.is_platform_admin(user_uuid):
            raise PermissionDenied("Only Platform Admin can perform this action.")

    async def resolve_active_tenant(self, tenant_ctx: TenantContext) -> Tenant:
        tenant: Tenant | None = None
        if tenant_ctx.tenant_id:
            tenant = await self.repo.get_by_id(uuid.UUID(str(tenant_ctx.tenant_id)))
        elif tenant_ctx.tenant_slug:
            tenant = await self.repo.get_by_slug(tenant_ctx.tenant_slug)
        if tenant is None:
            raise TenantNotFound("Active tenant not found.")
        return tenant

    async def seed_default_roles(self, tenant_id: uuid.UUID) -> dict[str, Role]:
        """Salin template role standar ke tenant baru & petakan ke katalog permissions global."""
        perms = list(
            (
                await self.db.execute(
                    select(Permission).where(
                        Permission.level == "tenant",
                        Permission.is_active.is_(True),
                    )
                )
            )
            .scalars()
            .all()
        )

        created_roles: dict[str, Role] = {}
        for tpl in DEFAULT_ROLE_TEMPLATES:
            role = Role(
                tenant_id=tenant_id,
                code=tpl["code"],
                name=tpl["name"],
                description=tpl["description"],
                allowed_scope_types=tpl["allowed_scope_types"],
                is_system=tpl["is_system"],
                is_locked=tpl["is_locked"],
                is_active=True,
            )
            self.db.add(role)
            await self.db.flush()
            created_roles[role.code] = role

            matched_perms: list[Permission] = []
            if tpl.get("grant_all_tenant_permissions"):
                matched_perms = perms
            else:
                prefixes = tuple(tpl.get("permission_prefixes", []))
                exact_codes = set(tpl.get("permission_codes", []))
                matched_perms = [
                    p
                    for p in perms
                    if (prefixes and p.code.startswith(prefixes)) or (p.code in exact_codes)
                ]

            for perm in matched_perms:
                conditions = (
                    {"own_only": True}
                    if role.code in {"MAHASISWA", "DOSEN"} and perm.code.endswith((":read", ":create"))
                    else None
                )
                self.db.add(
                    RolePermission(
                        tenant_id=tenant_id,
                        role_id=role.id,
                        permission_id=perm.id,
                        effect="allow",
                        conditions=conditions,
                    )
                )

        await self.db.flush()
        return created_roles

    async def onboard_tenant(
        self,
        payload: TenantCreateRequest,
        actor_user_id: uuid.UUID,
    ) -> dict[str, Any]:
        """Onboarding tenant baru: buat tenant, subscription, default roles, & optional TENANT_ADMIN."""
        if await self.repo.exists_code_or_slug(payload.code, payload.slug):
            raise ConflictError("Tenant code or slug already exists.")

        tenant = Tenant(
            code=payload.code.upper(),
            slug=payload.slug.lower(),
            name=payload.name,
            institution_type=payload.institution_type,
            email=str(payload.email) if payload.email else None,
            phone=payload.phone,
            address=payload.address,
            settings={"timezone": "Asia/Jakarta", "theme": "light"},
            is_active=True,
        )
        self.db.add(tenant)
        await self.db.flush()

        plan_cfg = PLAN_DEFAULTS[payload.plan_code]
        subscription = TenantSubscription(
            tenant_id=tenant.id,
            plan_code=payload.plan_code,
            limits=plan_cfg["limits"],
            features=plan_cfg["features"],
            status="active",
            started_at=datetime.now(timezone.utc),
        )
        self.db.add(subscription)

        roles_map = await self.seed_default_roles(tenant.id)

        assigned_admin_email: str | None = None
        if payload.initial_admin_email:
            admin_email = str(payload.initial_admin_email).lower()
            user = (
                await self.db.execute(
                    select(User).where(User.email == admin_email, User.deleted_at.is_(None))
                )
            ).scalar_one_or_none()

            if user is None:
                user = User(
                    email=admin_email,
                    full_name=payload.initial_admin_full_name or f"Admin {tenant.code}",
                    password_hash=(
                        hash_password(payload.initial_admin_password)
                        if payload.initial_admin_password
                        else None
                    ),
                    status="active",
                )
                self.db.add(user)
                await self.db.flush()

            self.db.add(
                TenantMember(
                    tenant_id=tenant.id,
                    user_id=user.id,
                    member_type="internal",
                    status="active",
                )
            )
            # org_unit_id=None + include_descendants=True memberi akses penuh lintas org/dept/member di tenant ini
            self.db.add(
                UserRole(
                    tenant_id=tenant.id,
                    user_id=user.id,
                    role_id=roles_map["TENANT_ADMIN"].id,
                    org_unit_id=None,
                    include_descendants=True,
                    source="manual",
                    granted_by=actor_user_id,
                )
            )
            assigned_admin_email = user.email

        await self.db.commit()
        await self.db.refresh(tenant)

        return {
            "id": str(tenant.id),
            "code": tenant.code,
            "slug": tenant.slug,
            "name": tenant.name,
            "institution_type": tenant.institution_type,
            "email": tenant.email,
            "plan_code": subscription.plan_code,
            "initial_admin_email": assigned_admin_email,
            "is_active": tenant.is_active,
        }

    async def update_tenant_settings(
        self,
        tenant: Tenant,
        payload: TenantUpdateRequest,
    ) -> dict[str, Any]:
        update_data = payload.model_dump(exclude_unset=True)
        if "custom_domain" in update_data and update_data["custom_domain"]:
            existing = await self.repo.get_by_custom_domain(update_data["custom_domain"])
            if existing and existing.id != tenant.id:
                raise ConflictError("Custom domain is already used by another tenant.")

        if "settings" in update_data and update_data["settings"] is not None:
            merged_settings = dict(tenant.settings or {})
            merged_settings.update(update_data.pop("settings"))
            tenant.settings = merged_settings

        for key, value in update_data.items():
            setattr(tenant, key, str(value) if key == "email" and value is not None else value)

        await self.db.commit()
        await self.db.refresh(tenant)
        return self.serialize_tenant(tenant)

    async def get_subscription_usage(self, tenant: Tenant) -> dict[str, Any]:
        sub = await self.repo.get_active_subscription(tenant.id)
        member_count = await self.repo.count_members(tenant.id)
        org_unit_count = await self.repo.count_org_units(tenant.id)
        return {
            "tenant_id": str(tenant.id),
            "plan_code": sub.plan_code if sub else "FREE",
            "status": sub.status if sub else "active",
            "limits": sub.limits if sub else PLAN_DEFAULTS["FREE"]["limits"],
            "features": sub.features if sub else PLAN_DEFAULTS["FREE"]["features"],
            "expires_at": sub.expires_at.isoformat() if sub and sub.expires_at else None,
            "usage": {
                "users": member_count,
                "org_units": org_unit_count,
            },
        }

    async def update_subscription(
        self,
        tenant_id: uuid.UUID,
        payload: SubscriptionUpdateRequest,
    ) -> dict[str, Any]:
        tenant = await self.repo.get_by_id(tenant_id)
        if tenant is None:
            raise TenantNotFound("Tenant not found.")

        sub = await self.repo.get_active_subscription(tenant.id)
        defaults = PLAN_DEFAULTS[payload.plan_code]
        if sub is None:
            sub = TenantSubscription(
                tenant_id=tenant.id,
                plan_code=payload.plan_code,
                limits=payload.limits or defaults["limits"],
                features=payload.features or defaults["features"],
                status=payload.status,
                started_at=datetime.now(timezone.utc),
                expires_at=payload.expires_at,
            )
            self.db.add(sub)
        else:
            sub.plan_code = payload.plan_code
            if payload.limits is not None:
                sub.limits = payload.limits
            if payload.features is not None:
                sub.features = payload.features
            sub.status = payload.status
            sub.expires_at = payload.expires_at

        await self.db.commit()
        return await self.get_subscription_usage(tenant)

    async def check_quota(self, tenant_id: uuid.UUID, resource_key: str, current_count: int) -> None:
        """Validasi kuota SaaS sebelum membuat user/ruang/aset baru."""
        sub = await self.repo.get_active_subscription(tenant_id)
        if sub is None:
            return
        max_limit = sub.limits.get(resource_key)
        if isinstance(max_limit, int) and current_count >= max_limit:
            raise BadRequestError(
                f"Kuota paket {sub.plan_code} untuk '{resource_key}' telah mencapai batas maksimal ({max_limit})."
            )

    def serialize_tenant(self, tenant: Tenant) -> dict[str, Any]:
        return {
            "id": str(tenant.id),
            "code": tenant.code,
            "slug": tenant.slug,
            "name": tenant.name,
            "institution_type": tenant.institution_type,
            "address": tenant.address,
            "phone": tenant.phone,
            "email": tenant.email,
            "logo_url": tenant.logo_url,
            "custom_domain": tenant.custom_domain,
            "settings": tenant.settings,
            "is_active": tenant.is_active,
        }

    def serialize_idp(self, idp: TenantIdentityProvider | None, tenant: Tenant) -> dict[str, Any]:
        if idp is None:
            return {
                "configured": False,
                "tenant_id": str(tenant.id),
                "tenant_slug": tenant.slug,
                "tenant_name": tenant.name,
                "provider": "keycloak",
                "display_name": f"SSO {tenant.name}",
                "issuer_url": "",
                "client_id": "",
                "has_client_secret": False,
                "scopes": "openid profile email",
                "claim_mapping": {
                    "role_claim": "realm_access.roles",
                    "username_claim": "preferred_username",
                },
                "auto_provision_user": True,
                "is_active": False,
            }
        return {
            "configured": True,
            "id": str(idp.id),
            "tenant_id": str(tenant.id),
            "tenant_slug": tenant.slug,
            "tenant_name": tenant.name,
            "provider": idp.provider,
            "display_name": idp.display_name,
            "issuer_url": idp.issuer_url,
            "client_id": idp.client_id,
            "has_client_secret": bool(idp.client_secret_enc),
            "scopes": idp.scopes,
            "claim_mapping": idp.claim_mapping,
            "auto_provision_user": idp.auto_provision_user,
            "is_active": idp.is_active,
        }

    async def upsert_sso(
        self,
        tenant: Tenant,
        payload: TenantSSOUpsertRequest,
    ) -> dict[str, Any]:
        idp = await self.repo.get_idp(tenant.id)
        secret_enc: str | None = None
        if payload.client_secret:
            try:
                secret_enc = encrypt_secret(payload.client_secret)
            except ValueError as exc:
                raise BadRequestError(
                    "ENCRYPTION_FERNET_KEY on server is not a valid 32-byte Fernet key."
                ) from exc

        if idp is None:
            idp = TenantIdentityProvider(
                tenant_id=tenant.id,
                provider=payload.provider,
                display_name=payload.display_name,
                issuer_url=payload.issuer_url.rstrip("/"),
                client_id=payload.client_id,
                client_secret_enc=secret_enc,
                scopes=payload.scopes,
                claim_mapping=payload.claim_mapping,
                auto_provision_user=payload.auto_provision_user,
                is_active=payload.is_active,
            )
            self.db.add(idp)
        else:
            idp.provider = payload.provider
            idp.display_name = payload.display_name
            idp.issuer_url = payload.issuer_url.rstrip("/")
            idp.client_id = payload.client_id
            if secret_enc is not None:
                idp.client_secret_enc = secret_enc
            idp.scopes = payload.scopes
            idp.claim_mapping = payload.claim_mapping
            idp.auto_provision_user = payload.auto_provision_user
            idp.is_active = payload.is_active

        await self.db.commit()
        await self.db.refresh(idp)
        return self.serialize_idp(idp, tenant)

    async def create_department(self, payload: DepartmentCreateRequest) -> dict[str, Any]:
        if payload.tenant_id is None:
            raise BadRequestError("tenant_id is required.")

        tenant = await self.repo.get_by_id(payload.tenant_id)
        if tenant is None:
            raise TenantNotFound("Tenant not found.")

        parent_path = "/"
        if payload.parent_id is not None:
            parent = await self.repo.get_org_unit(tenant.id, payload.parent_id)
            if parent is None:
                raise BadRequestError("Parent unit not found in this tenant.")
            parent_path = parent.path

        ou = OrgUnit(
            tenant_id=tenant.id,
            parent_id=payload.parent_id,
            type=payload.type,
            code=payload.code.upper(),
            name=payload.name,
            color_hex=payload.color_hex,
            path=parent_path,
            is_active=True,
        )
        self.db.add(ou)
        await self.db.flush()
        ou.path = f"{parent_path}{ou.id}/"
        await self.db.commit()
        await self.db.refresh(ou)

        return {
            "id": str(ou.id),
            "tenant_id": str(ou.tenant_id),
            "parent_id": str(ou.parent_id) if ou.parent_id else None,
            "type": ou.type,
            "code": ou.code,
            "name": ou.name,
            "color_hex": ou.color_hex,
            "path": ou.path,
        }

    async def get_platform_overview(self) -> dict[str, Any]:
        tenants = await self.repo.list_all_active()
        tenant_lookup = {t.id: t for t in tenants}
        org_units = await self.repo.list_org_units()
        users = await self.repo.list_all_users()

        return {
            "tenants": [
                {
                    "id": str(t.id),
                    "code": t.code,
                    "slug": t.slug,
                    "name": t.name,
                    "email": t.email,
                    "institution_type": t.institution_type,
                    "is_active": t.is_active,
                }
                for t in tenants
            ],
            "departments": [
                {
                    "id": str(ou.id),
                    "tenant_id": str(ou.tenant_id),
                    "tenant_slug": tenant_lookup[ou.tenant_id].slug
                    if ou.tenant_id in tenant_lookup
                    else None,
                    "tenant_name": tenant_lookup[ou.tenant_id].name
                    if ou.tenant_id in tenant_lookup
                    else None,
                    "parent_id": str(ou.parent_id) if ou.parent_id else None,
                    "type": ou.type,
                    "code": ou.code,
                    "name": ou.name,
                    "color_hex": ou.color_hex,
                    "path": ou.path,
                }
                for ou in org_units
            ],
            "users": [
                {
                    "id": str(u.id),
                    "email": u.email,
                    "username": u.username,
                    "full_name": u.full_name,
                    "status": u.status,
                }
                for u in users
            ],
        }

    async def get_tenant_overview(self, tenant: Tenant) -> dict[str, Any]:
        org_units = await self.repo.list_org_units(tenant.id)
        member_rows = await self.repo.list_tenant_members(tenant.id)
        return {
            "tenant": {
                "id": str(tenant.id),
                "code": tenant.code,
                "slug": tenant.slug,
                "name": tenant.name,
            },
            "departments": [
                {
                    "id": str(ou.id),
                    "parent_id": str(ou.parent_id) if ou.parent_id else None,
                    "type": ou.type,
                    "code": ou.code,
                    "name": ou.name,
                    "color_hex": ou.color_hex,
                    "path": ou.path,
                }
                for ou in org_units
            ],
            "members": [
                {
                    "id": str(u.id),
                    "email": u.email,
                    "username": u.username,
                    "full_name": u.full_name,
                    "member_type": m.member_type,
                    "status": m.status,
                }
                for m, u in member_rows
            ],
        }