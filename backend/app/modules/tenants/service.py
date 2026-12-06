import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, TenantContext
from app.common.exceptions import BadRequestError, ConflictError, PermissionDenied, TenantNotFound
from app.core.security import encrypt_secret, hash_password
from app.modules.iam.models import Permission, Role, RolePermission, UserRole
from app.modules.org_units.models import OrgUnit
from app.modules.storage.seed import ensure_tenant_storage
from app.modules.tenants.models import Tenant, TenantIdentityProvider, TenantSubscription
from app.modules.tenants.repository import TenantRepository
from app.modules.tenants.schemas import (
    BulkImportDepartmentItem,
    DepartmentCreateRequest,
    DepartmentUpdateRequest,
    ManagedUserCreateRequest,
    ManagedUserUpdateRequest,
    PlatformTenantUpdateRequest,
    PlatformUserAccessRequest,
    PlatformUserAccessUpdateRequest,
    SubscriptionUpdateRequest,
    TenantCreateRequest,
    TenantSSOUpsertRequest,
    TenantUpdateRequest,
)
from app.modules.users.models import TenantMember, User
from app.modules.users.service import MemberService

PLAN_DEFAULTS: dict[str, dict[str, Any]] = {
    "FREE": {
        "limits": {
            "max_rooms": 5,
            "max_users": 500,
            "max_assets": 2000,
            "max_storage_bytes": 1_073_741_824,
        },
        "features": {"ai_guard": False, "certificates": True, "custom_domain": False},
    },
    "PRO": {
        "limits": {
            "max_rooms": 25,
            "max_users": 5000,
            "max_assets": 20000,
            "max_storage_bytes": 21_474_836_480,
        },
        "features": {"ai_guard": True, "certificates": True, "custom_domain": True},
    },
    "ENTERPRISE": {
        "limits": {
            "max_rooms": 9999,
            "max_users": 999999,
            "max_assets": 999999,
            "max_storage_bytes": 214_748_364_800,
        },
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
        "allowed_scope_types": ["laboratory", "department"],
        "is_system": True,
        "is_locked": False,
        "permission_prefixes": ["letter:", "booking:", "room:", "asset:", "practicum:", "approval:", "member:read"],
        "permission_codes": [
            "member:self",
            "storage:browse",
            "storage:upload",
            "storage:download",
            "storage:manage",
            "storage:share",
            "storage:publish",
        ],
    },
    {
        "code": "ASLAB",
        "name": "Asisten Laboratorium",
        "description": "Membantu serah terima alat, revisi praktikum, dan verifikasi tahap awal.",
        "allowed_scope_types": ["laboratory", "department"],
        "is_system": True,
        "is_locked": False,
        "permission_codes": [
            "member:self",
            "room:read_public",
            "booking:read",
            "booking:checkin",
            "booking:handover_return",
            "booking:revise_resources",
            "asset:stock_adjust",
            "practicum:manage",
            "storage:browse",
            "storage:upload",
            "storage:download",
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
            "member:self",
            "room:read_public",
            "letter:create",
            "letter:read",
            "booking:create",
            "booking:read",
            "approval_task:act",
            "storage:browse",
            "storage:upload",
            "storage:download",
        ],
    },
    {
        "code": "MAHASISWA",
        "name": "Mahasiswa",
        "description": "Mengajukan surat laboratorium, peminjaman ruang/alat, dan luaran penelitian.",
        "allowed_scope_types": ["faculty", "study_program", "laboratory"],
        "is_system": True,
        "is_locked": False,
        "permission_codes": [
            "member:self",
            "room:read_public",
            "letter:create",
            "letter:read",
            "booking:create",
            "booking:read",
            "role_request:create",
            "storage:browse",
            "storage:upload",
            "storage:download",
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
            started_at=datetime.now(UTC),
        )
        self.db.add(subscription)

        roles_map = await self.seed_default_roles(tenant.id)

        await ensure_tenant_storage(self.db, tenant.id, tenant.slug)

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
                started_at=datetime.now(UTC),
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
            "is_active": ou.is_active,
        }

    async def update_platform_tenant(
        self,
        tenant_id: uuid.UUID,
        payload: PlatformTenantUpdateRequest,
    ) -> dict[str, Any]:
        tenant = await self.repo.get_by_id(tenant_id)
        if tenant is None:
            raise TenantNotFound("Tenant not found.")

        updates = payload.model_dump(exclude_unset=True)
        if "code" in updates and updates["code"] and updates["code"].upper() != tenant.code:
            existing = await self.repo.get_by_code_or_slug(updates["code"])
            if existing and existing.id != tenant.id:
                raise ConflictError("Tenant code already exists.")
            tenant.code = updates["code"].upper()
        if "slug" in updates and updates["slug"] and updates["slug"].lower() != tenant.slug:
            existing = await self.repo.get_by_code_or_slug(updates["slug"])
            if existing and existing.id != tenant.id:
                raise ConflictError("Tenant slug already exists.")
            tenant.slug = updates["slug"].lower()

        for field in ("name", "institution_type", "email", "phone", "address", "is_active"):
            if field in updates:
                setattr(tenant, field, updates[field])

        await self.db.commit()
        await self.db.refresh(tenant)
        return self.serialize_tenant(tenant)

    async def soft_delete_tenant(self, tenant_id: uuid.UUID) -> dict[str, Any]:
        tenant = await self.repo.get_by_id(tenant_id)
        if tenant is None:
            raise TenantNotFound("Tenant not found.")
        tenant.deleted_at = datetime.now(UTC)
        tenant.is_active = False
        await self.db.commit()
        return {"id": str(tenant.id), "deleted": True}

    async def update_department(
        self,
        org_unit_id: uuid.UUID,
        payload: DepartmentUpdateRequest,
    ) -> dict[str, Any]:
        ou = await self.repo.get_org_unit_by_id(org_unit_id)
        if ou is None:
            raise BadRequestError("Organization unit / lab not found.")
        updates = payload.model_dump(exclude_unset=True)
        if "code" in updates and updates["code"]:
            ou.code = updates["code"].upper()
        for field in ("type", "name", "color_hex", "is_active"):
            if field in updates and updates[field] is not None:
                setattr(ou, field, updates[field])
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
            "is_active": ou.is_active,
        }

    async def soft_delete_department(self, org_unit_id: uuid.UUID) -> dict[str, Any]:
        ou = await self.repo.get_org_unit_by_id(org_unit_id)
        if ou is None:
            raise BadRequestError("Organization unit / lab not found.")
        now = datetime.now(UTC)
        # Soft-delete this unit and any descendants sharing its materialized path
        all_units = await self.repo.list_org_units(ou.tenant_id)
        affected = 0
        for unit in all_units:
            if unit.id == ou.id or unit.path.startswith(ou.path):
                unit.deleted_at = now
                unit.is_active = False
                affected += 1
        await self.db.commit()
        return {"id": str(ou.id), "deleted": True, "affected_units": affected}

    async def import_tenants(
        self,
        items: list[TenantCreateRequest],
        *,
        actor_user_id: uuid.UUID,
    ) -> dict[str, Any]:
        created = 0
        skipped = 0
        errors: list[dict[str, Any]] = []
        for idx, item in enumerate(items, start=1):
            try:
                if await self.repo.exists_code_or_slug(item.code, item.slug):
                    skipped += 1
                    continue
                await self.onboard_tenant(item, actor_user_id=actor_user_id)
                created += 1
            except Exception as exc:
                errors.append({"row": idx, "slug": item.slug, "error": str(exc)})
        return {"created": created, "skipped": skipped, "errors": errors}

    async def import_departments(
        self,
        items: list[BulkImportDepartmentItem],
    ) -> dict[str, Any]:
        created = 0
        skipped = 0
        errors: list[dict[str, Any]] = []
        for idx, item in enumerate(items, start=1):
            try:
                tenant = None
                if item.tenant_id:
                    tenant = await self.repo.get_by_id(item.tenant_id)
                elif item.tenant_slug:
                    tenant = await self.repo.get_by_code_or_slug(item.tenant_slug)
                elif item.tenant_code:
                    tenant = await self.repo.get_by_code_or_slug(item.tenant_code)

                if tenant is None:
                    errors.append({"row": idx, "code": item.code, "error": "Tenant not found."})
                    continue

                existing = await self.repo.get_org_unit_by_code(tenant.id, item.code)
                if existing is not None:
                    skipped += 1
                    continue

                parent_id = None
                if item.parent_code:
                    parent = await self.repo.get_org_unit_by_code(tenant.id, item.parent_code)
                    if parent is not None:
                        parent_id = parent.id

                await self.create_department(
                    DepartmentCreateRequest(
                        tenant_id=tenant.id,
                        parent_id=parent_id,
                        type=item.type,
                        code=item.code,
                        name=item.name,
                        color_hex=item.color_hex or "#10B981",
                    )
                )
                created += 1
            except Exception as exc:
                errors.append({"row": idx, "code": item.code, "error": str(exc)})
        return {"created": created, "skipped": skipped, "errors": errors}

    async def get_platform_overview(self) -> dict[str, Any]:
        tenants = await self.repo.list_all_active()
        tenant_lookup = {t.id: t for t in tenants}
        org_units = await self.repo.list_org_units()
        users = await self.repo.list_all_users()
        roles = await self._list_platform_roles()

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
            "roles": roles,
        }

    async def _list_platform_roles(self) -> list[dict[str, Any]]:
        """Daftar role seluruh tenant beserta scope unit yang diizinkan.

        `allowed_scope_types` menentukan unit organisasi mana saja yang boleh
        dipakai sebagai scope role tersebut — dipakai frontend untuk menyaring
        pilihan unit dan backend untuk memvalidasi assignment.
        """
        rows = (
            await self.db.execute(
                select(Role)
                .where(Role.deleted_at.is_(None))
                .order_by(Role.tenant_id, Role.code)
            )
        ).scalars().all()
        return [
            {
                "id": str(r.id),
                "tenant_id": str(r.tenant_id),
                "code": r.code,
                "name": r.name,
                "description": r.description,
                "allowed_scope_types": list(r.allowed_scope_types)
                if r.allowed_scope_types
                else None,
                "is_system": r.is_system,
            }
            for r in rows
        ]

    async def get_tenant_overview(self, tenant: Tenant) -> dict[str, Any]:
        org_units = await self.repo.list_org_units(tenant.id)
        member_rows = await self.repo.list_tenant_members(tenant.id)
        phones_by_user = await MemberService(self.db).primary_phones_by_user(tenant.id)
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
                    "phone": phones_by_user.get(u.id),
                    "member_type": m.member_type,
                    "status": u.status,
                }
                for m, u in member_rows
            ],
            "roles": [
                {
                    "id": str(r.id),
                    "tenant_id": str(r.tenant_id),
                    "code": r.code,
                    "name": r.name,
                    "description": r.description,
                    "allowed_scope_types": list(r.allowed_scope_types)
                    if r.allowed_scope_types
                    else None,
                    "is_system": r.is_system,
                }
                for r in (
                    await self.db.execute(
                        select(Role)
                        .where(Role.tenant_id == tenant.id, Role.deleted_at.is_(None))
                        .order_by(Role.code)
                    )
                ).scalars().all()
            ],
        }

    @staticmethod
    def _serialize_managed_user(
        user: User,
        *,
        member: TenantMember | None = None,
        phone: str | None = None,
    ) -> dict[str, Any]:
        return {
            "id": str(user.id),
            "email": user.email,
            "username": user.username,
            "full_name": user.full_name,
            # Nomor telepon berasal dari data anggota (member_phones).
            "phone": phone,
            "status": user.status,
            "member_type": member.member_type if member else None,
        }

    async def list_platform_users(self) -> list[dict[str, Any]]:
        users = await self.repo.list_all_users()
        tenants = await self.repo.list_all_active()
        tenant_map = {t.id: t for t in tenants}

        tm_rows = (
            await self.db.execute(
                select(TenantMember).where(TenantMember.deleted_at.is_(None))
            )
        ).scalars().all()
        ur_rows = (
            await self.db.execute(
                select(UserRole, Role.code, OrgUnit)
                .join(Role, Role.id == UserRole.role_id)
                .outerjoin(OrgUnit, OrgUnit.id == UserRole.org_unit_id)
                .where(UserRole.revoked_at.is_(None))
            )
        ).all()

        roles_map: dict[tuple[uuid.UUID, uuid.UUID], list[dict[str, Any]]] = {}
        grants_by_user: dict[uuid.UUID, list[dict[str, Any]]] = {}
        for ur, rcode, ou in ur_rows:
            roles_map.setdefault((ur.user_id, ur.tenant_id), []).append(
                {
                    "role_code": rcode,
                    "org_unit_id": str(ou.id) if ou else None,
                    "org_unit_code": ou.code if ou else None,
                    "org_unit_name": ou.name if ou else None,
                }
            )
            grants_by_user.setdefault(ur.user_id, []).append(
                {
                    "id": str(ur.id),
                    "tenant_id": str(ur.tenant_id),
                    "role_code": rcode,
                    "org_unit_id": str(ou.id) if ou else None,
                    "org_unit_code": ou.code if ou else None,
                    "org_unit_name": ou.name if ou else None,
                    "include_descendants": bool(ur.include_descendants),
                }
            )

        memberships_by_user: dict[uuid.UUID, list[dict[str, Any]]] = {}
        for tm in tm_rows:
            t = tenant_map.get(tm.tenant_id)
            if t is None:
                continue
            memberships_by_user.setdefault(tm.user_id, []).append(
                {
                    "tenant_id": str(t.id),
                    "tenant_code": t.code,
                    "tenant_slug": t.slug,
                    "tenant_name": t.name,
                    "member_type": tm.member_type,
                    "roles": roles_map.get((tm.user_id, tm.tenant_id), []),
                }
            )

        phones_by_user = await MemberService(self.db).primary_phones_by_user()
        result: list[dict[str, Any]] = []
        for u in users:
            item = self._serialize_managed_user(u, phone=phones_by_user.get(u.id))
            item["memberships"] = memberships_by_user.get(u.id, [])
            item["access_grants"] = grants_by_user.get(u.id, [])
            result.append(item)
        return result

    async def _resolve_role(self, tenant: Tenant, role_code: str) -> Role:
        role = (
            await self.db.execute(
                select(Role).where(
                    Role.tenant_id == tenant.id,
                    Role.code == role_code.upper(),
                    Role.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if role is None:
            raise BadRequestError(f"Role '{role_code}' not found in tenant.")
        return role

    async def _resolve_org_unit_for_role(
        self,
        tenant: Tenant,
        role: Role,
        org_unit_id: uuid.UUID | None,
    ) -> OrgUnit | None:
        """Pastikan unit organisasi sesuai scope yang diizinkan role.

        Tanpa unit berarti scope "seluruh tenant" dan itu tetap boleh dipakai
        role apa pun: banyak tenant tidak punya unit bertipe `faculty` atau
        `study_program`, sehingga DEKAN_KAPRODI hanya bisa di-scope ke seluruh
        tenant. Bila unit dipilih, tipenya harus salah satu dari
        `allowed_scope_types` role.
        """
        allowed = list(role.allowed_scope_types or [])
        if org_unit_id is None:
            return None

        ou = await self.repo.get_org_unit(tenant.id, org_unit_id)
        if ou is None:
            raise BadRequestError("Organization unit not found in selected tenant.")
        if allowed and ou.type not in allowed:
            raise BadRequestError(
                f"Role '{role.code}' tidak dapat dipakai pada unit bertipe "
                f"'{ou.type}'. Unit yang diizinkan: {', '.join(allowed)}."
            )
        return ou

    async def assign_platform_user_access(
        self,
        user_id: uuid.UUID,
        payload: PlatformUserAccessRequest,
    ) -> dict[str, Any]:
        user = await self.repo.get_user_by_id(user_id)
        if user is None:
            raise BadRequestError("User not found.")
        tenant = await self.repo.get_by_id(payload.tenant_id)
        if tenant is None:
            raise TenantNotFound("Tenant not found.")

        role = await self._resolve_role(tenant, payload.role_code)
        await self._resolve_org_unit_for_role(tenant, role, payload.org_unit_id)

        member = await self.repo.get_tenant_member(
            tenant.id, user.id, include_deleted=True
        )
        if member is None:
            member = TenantMember(
                tenant_id=tenant.id,
                user_id=user.id,
                member_type=payload.member_type,
                status="active",
            )
            self.db.add(member)
        else:
            member.deleted_at = None
            member.member_type = payload.member_type
            member.status = "active"

        existing_ur = (
            await self.db.execute(
                select(UserRole).where(
                    UserRole.tenant_id == tenant.id,
                    UserRole.user_id == user.id,
                    UserRole.role_id == role.id,
                    UserRole.org_unit_id == payload.org_unit_id,
                    UserRole.revoked_at.is_(None),
                )
            )
        ).scalar_one_or_none()

        if existing_ur is not None:
            existing_ur.include_descendants = payload.include_descendants
        else:
            conflicting = (
                await self.db.execute(
                    select(UserRole, Role.code)
                    .join(Role, Role.id == UserRole.role_id)
                    .where(
                        UserRole.tenant_id == tenant.id,
                        UserRole.user_id == user.id,
                        UserRole.org_unit_id == payload.org_unit_id,
                        UserRole.revoked_at.is_(None),
                    )
                )
            ).all()
            for _ur, other_code in conflicting:
                if other_code != role.code:
                    raise ConflictError(
                        f"User already holds role '{other_code}' on the same scope. "
                        "Edit that access instead of creating a duplicate."
                    )
            self.db.add(
                UserRole(
                    tenant_id=tenant.id,
                    user_id=user.id,
                    role_id=role.id,
                    org_unit_id=payload.org_unit_id,
                    include_descendants=payload.include_descendants,
                    source="manual",
                )
            )

        await self.db.commit()
        return {"user_id": str(user.id), "tenant_id": str(tenant.id), "role_code": role.code}

    async def update_platform_user_access(
        self,
        user_id: uuid.UUID,
        grant_id: uuid.UUID,
        payload: PlatformUserAccessUpdateRequest,
    ) -> dict[str, Any]:
        """Ubah role/scope dari satu grant akses yang sudah ada."""
        user = await self.repo.get_user_by_id(user_id)
        if user is None:
            raise BadRequestError("User not found.")

        grant = (
            await self.db.execute(
                select(UserRole).where(
                    UserRole.id == grant_id,
                    UserRole.user_id == user.id,
                    UserRole.revoked_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if grant is None:
            raise BadRequestError("Access grant not found.")

        tenant = await self.repo.get_by_id(grant.tenant_id)
        if tenant is None:
            raise TenantNotFound("Tenant not found.")

        role = await self._resolve_role(tenant, payload.role_code)
        await self._resolve_org_unit_for_role(tenant, role, payload.org_unit_id)

        conflicting = (
            await self.db.execute(
                select(UserRole, Role.code)
                .join(Role, Role.id == UserRole.role_id)
                .where(
                    UserRole.tenant_id == grant.tenant_id,
                    UserRole.user_id == user.id,
                    UserRole.org_unit_id == payload.org_unit_id,
                    UserRole.revoked_at.is_(None),
                    UserRole.id != grant.id,
                )
            )
        ).all()
        for _ur, other_code in conflicting:
            if other_code != role.code:
                raise ConflictError(
                    f"User already holds role '{other_code}' on the same scope. "
                    "Revoke that access instead of creating a duplicate."
                )

        grant.role_id = role.id
        grant.org_unit_id = payload.org_unit_id
        grant.include_descendants = payload.include_descendants
        grant.source = "manual"

        member = await self.repo.get_tenant_member(grant.tenant_id, user.id)
        if member is not None:
            member.member_type = payload.member_type
            member.deleted_at = None
            member.status = "active"

        await self.db.commit()
        return {
            "user_id": str(user.id),
            "tenant_id": str(tenant.id),
            "grant_id": str(grant.id),
            "role_code": role.code,
        }

    async def revoke_platform_user_access_grant(
        self,
        user_id: uuid.UUID,
        grant_id: uuid.UUID,
    ) -> dict[str, Any]:
        """Cabut satu grant akses (tanpa menyentuh akses lain di tenant yang sama)."""
        grant = (
            await self.db.execute(
                select(UserRole).where(
                    UserRole.id == grant_id,
                    UserRole.user_id == user_id,
                    UserRole.revoked_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if grant is None:
            raise BadRequestError("Access grant not found.")

        now = datetime.now(UTC)
        grant.revoked_at = now

        remaining = (
            await self.db.execute(
                select(func.count())
                .select_from(UserRole)
                .where(
                    UserRole.tenant_id == grant.tenant_id,
                    UserRole.user_id == user_id,
                    UserRole.revoked_at.is_(None),
                )
            )
        ).scalar_one()
        if not remaining:
            member = await self.repo.get_tenant_member(grant.tenant_id, user_id)
            if member is not None:
                member.status = "suspended"
                member.deleted_at = now

        await self.db.commit()
        return {
            "user_id": str(user_id),
            "tenant_id": str(grant.tenant_id),
            "grant_id": str(grant.id),
            "revoked": True,
        }

    async def revoke_platform_user_access(
        self,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID,
    ) -> dict[str, Any]:
        now = datetime.now(UTC)
        ur_rows = (
            await self.db.execute(
                select(UserRole).where(
                    UserRole.user_id == user_id,
                    UserRole.tenant_id == tenant_id,
                    UserRole.revoked_at.is_(None),
                )
            )
        ).scalars().all()
        for ur in ur_rows:
            ur.revoked_at = now

        member = await self.repo.get_tenant_member(tenant_id, user_id)
        if member is not None:
            member.deleted_at = now
            member.status = "suspended"

        await self.db.commit()
        return {"user_id": str(user_id), "tenant_id": str(tenant_id), "revoked": True}

    async def list_tenant_members(self, tenant: Tenant) -> list[dict[str, Any]]:
        rows = await self.repo.list_tenant_members(tenant.id)
        user_ids = [u.id for _, u in rows]
        roles_by_user: dict[uuid.UUID, list[str]] = {}
        unit_by_user: dict[uuid.UUID, OrgUnit] = {}
        if user_ids:
            ur_stmt = (
                select(UserRole.user_id, Role.code, OrgUnit)
                .join(Role, Role.id == UserRole.role_id)
                .outerjoin(OrgUnit, OrgUnit.id == UserRole.org_unit_id)
                .where(
                    UserRole.tenant_id == tenant.id,
                    UserRole.user_id.in_(user_ids),
                    UserRole.revoked_at.is_(None),
                )
            )
            for uid, rcode, ou in (await self.db.execute(ur_stmt)).all():
                roles_by_user.setdefault(uid, [])
                if rcode not in roles_by_user[uid]:
                    roles_by_user[uid].append(rcode)
                if ou is not None and uid not in unit_by_user:
                    unit_by_user[uid] = ou

        phones_by_user = await MemberService(self.db).primary_phones_by_user(tenant.id)
        result: list[dict[str, Any]] = []
        for m, u in rows:
            item = self._serialize_managed_user(
                u, member=m, phone=phones_by_user.get(u.id)
            )
            ou = unit_by_user.get(u.id)
            item["role_codes"] = roles_by_user.get(u.id, [])
            item["org_unit_id"] = str(ou.id) if ou else None
            item["org_unit_code"] = ou.code if ou else None
            item["org_unit_name"] = ou.name if ou else None
            item["org_unit_type"] = ou.type if ou else None
            result.append(item)
        return result

    async def create_managed_user(
        self,
        payload: ManagedUserCreateRequest,
        *,
        tenant: Tenant | None = None,
    ) -> dict[str, Any]:
        target_tenant = tenant
        if target_tenant is None and payload.tenant_id is not None:
            target_tenant = await self.repo.get_by_id(payload.tenant_id)
            if target_tenant is None:
                raise TenantNotFound("Tenant not found.")

        existing = await self.repo.get_user_by_email(payload.email)
        if existing is not None:
            if target_tenant is None:
                raise ConflictError("Email is already registered.")
            user = existing
        else:
            if payload.username:
                dup_uname = await self.repo.get_user_by_username(payload.username)
                if dup_uname is not None:
                    raise ConflictError("Username is already taken.")
            now = datetime.now(UTC)
            user = User(
                email=payload.email.lower(),
                username=payload.username.lower() if payload.username else None,
                full_name=payload.full_name.strip(),
                password_hash=hash_password(payload.password),
                password_updated_at=now,
                email_verified_at=now,
                status="active",
            )
            self.db.add(user)
            await self.db.flush()

        member: TenantMember | None = None
        if target_tenant is not None:
            member = await self.repo.get_tenant_member(
                target_tenant.id, user.id, include_deleted=True
            )
            if member is None:
                member = TenantMember(
                    tenant_id=target_tenant.id,
                    user_id=user.id,
                    member_type=payload.member_type,
                    status="active",
                )
                self.db.add(member)
                await self.db.flush()
            else:
                member.deleted_at = None
                member.member_type = payload.member_type
                member.status = "active"
                await self.db.flush()

            if payload.role_code:
                role = (
                    await self.db.execute(
                        select(Role).where(
                            Role.tenant_id == target_tenant.id,
                            Role.code == payload.role_code.upper(),
                            Role.deleted_at.is_(None),
                        )
                    )
                ).scalar_one_or_none()
                if role is not None:
                    self.db.add(
                        UserRole(
                            tenant_id=target_tenant.id,
                            user_id=user.id,
                            role_id=role.id,
                            org_unit_id=payload.org_unit_id,
                            include_descendants=True,
                            source="manual",
                        )
                    )

        if payload.phone and target_tenant is not None:
            # Nomor telepon disimpan pada data anggota tenant.
            await MemberService(self.db).set_primary_phone(
                target_tenant.id, user.id, payload.phone
            )

        await self.db.commit()
        await self.db.refresh(user)
        return self._serialize_managed_user(
            user,
            member=member,
            phone=await MemberService(self.db).primary_phone(
                user.id, target_tenant.id if target_tenant else None
            ),
        )

    async def update_managed_user(
        self,
        user_id: uuid.UUID,
        payload: ManagedUserUpdateRequest,
        *,
        tenant: Tenant | None = None,
    ) -> dict[str, Any]:
        user = await self.repo.get_user_by_id(user_id)
        if user is None:
            raise BadRequestError("User not found.")

        member: TenantMember | None = None
        if tenant is not None:
            member = await self.repo.get_tenant_member(tenant.id, user.id)
            if member is None:
                raise PermissionDenied("User is not a member of the active tenant.")

        updates = payload.model_dump(exclude_unset=True)
        if "email" in updates and updates["email"]:
            new_email = updates["email"].lower()
            if new_email != user.email.lower():
                dup = await self.repo.get_user_by_email(new_email)
                if dup and dup.id != user.id:
                    raise ConflictError("Email is already used by another account.")
                user.email = new_email

        if "username" in updates and updates["username"] is not None:
            new_uname = updates["username"].lower()
            if new_uname != (user.username or "").lower():
                dup_u = await self.repo.get_user_by_username(new_uname)
                if dup_u and dup_u.id != user.id:
                    raise ConflictError("Username is already taken.")
                user.username = new_uname

        for field in ("full_name", "status"):
            if field in updates and updates[field] is not None:
                setattr(user, field, updates[field])

        if member is not None and "member_type" in updates and updates["member_type"] is not None:
            member.member_type = updates["member_type"]

        if tenant is not None and (
            updates.get("role_code") is not None or "org_unit_id" in updates
        ):
            await self._apply_member_access_change(
                tenant, user, updates.get("role_code"), updates.get("org_unit_id")
            )

        phone: str | None = None
        if "phone" in updates and updates["phone"] is not None:
            member_service = MemberService(self.db)
            if tenant is not None:
                phone = await member_service.set_primary_phone(
                    tenant.id, user.id, updates["phone"]
                )
            else:
                # Tanpa konteks tenant, nomor diperbarui pada seluruh
                # keanggotaan tenant user tersebut.
                memberships = await self.repo.list_tenant_members_for_user(user.id)
                for m in memberships:
                    await member_service.set_primary_phone(
                        m.tenant_id, user.id, updates["phone"]
                    )
                phone = await member_service.primary_phone(user.id)

        await self.db.commit()
        await self.db.refresh(user)
        if phone is None and tenant is not None:
            phone = await MemberService(self.db).primary_phone(user.id, tenant.id)
        return self._serialize_managed_user(user, member=member, phone=phone)

    async def _apply_member_access_change(
        self,
        tenant: Tenant,
        user: User,
        role_code: str | None,
        org_unit_id: uuid.UUID | None,
    ) -> None:
        """Terapkan perubahan role/scope anggota tenant.

        Jika role berubah, grant lama dicabut dan digantikan role baru pada
        scope yang sama — supaya tidak ada role ganda yang saling bertabrakan.
        """
        now = datetime.now(UTC)
        grants = (
            await self.db.execute(
                select(UserRole).where(
                    UserRole.tenant_id == tenant.id,
                    UserRole.user_id == user.id,
                    UserRole.revoked_at.is_(None),
                )
            )
        ).scalars().all()

        if role_code:
            role = await self._resolve_role(tenant, role_code)
            await self._resolve_org_unit_for_role(tenant, role, org_unit_id)
            for grant in grants:
                grant.revoked_at = now
            self.db.add(
                UserRole(
                    tenant_id=tenant.id,
                    user_id=user.id,
                    role_id=role.id,
                    org_unit_id=org_unit_id,
                    include_descendants=True,
                    source="manual",
                )
            )
            return

        # Hanya scope unit yang berubah — pertahankan role yang ada.
        for grant in grants:
            role = await self.db.get(Role, grant.role_id)
            if role is None:
                continue
            await self._resolve_org_unit_for_role(tenant, role, org_unit_id)
            grant.org_unit_id = org_unit_id

    async def reset_managed_user_password(
        self,
        user_id: uuid.UUID,
        new_password: str,
        *,
        tenant: Tenant | None = None,
    ) -> dict[str, Any]:
        user = await self.repo.get_user_by_id(user_id)
        if user is None:
            raise BadRequestError("User not found.")
        if tenant is not None:
            member = await self.repo.get_tenant_member(tenant.id, user.id)
            if member is None:
                raise PermissionDenied("User is not a member of the active tenant.")
        user.password_hash = hash_password(new_password)
        user.password_updated_at = datetime.now(UTC)
        await self.db.commit()
        return {"id": str(user.id), "password_reset": True}

    async def soft_delete_managed_user(
        self,
        user_id: uuid.UUID,
        *,
        tenant: Tenant | None = None,
    ) -> dict[str, Any]:
        user = await self.repo.get_user_by_id(user_id)
        if user is None:
            raise BadRequestError("User not found.")
        now = datetime.now(UTC)
        if tenant is not None:
            member = await self.repo.get_tenant_member(tenant.id, user.id)
            if member is None:
                raise PermissionDenied("User is not a member of the active tenant.")
            member.deleted_at = now
            member.status = "suspended"
            await self.db.commit()
            return {"id": str(user.id), "deleted": True, "scope": "tenant_member"}

        user.deleted_at = now
        user.status = "suspended"
        await self.db.commit()
        return {"id": str(user.id), "deleted": True, "scope": "global_user"}