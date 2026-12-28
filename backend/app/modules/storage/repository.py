"""Tenant-scoped data access for the storage module.

Every query filters on `tenant_id` explicitly. Row-level security is enabled on
the tables, but the application connects with a role that has BYPASSRLS, so the
policy is a second line of defence rather than the only one.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.iam.models import Role, UserRole
from app.modules.storage.models import (
    StorageDriveConnection,
    StorageFolder,
    StorageObject,
    StorageShare,
    StorageTenantUsage,
)
from app.modules.users.models import TenantMember, User


class StorageRepository:
    """Database access for storage folders, objects, shares, and usage counters."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # ------------------------------------------------------------- folders

    async def list_folders(self, tenant_id: uuid.UUID) -> list[StorageFolder]:
        stmt = (
            select(StorageFolder)
            .where(StorageFolder.tenant_id == tenant_id, StorageFolder.deleted_at.is_(None))
            .order_by(StorageFolder.category, StorageFolder.name)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_folder(self, tenant_id: uuid.UUID, folder_id: uuid.UUID) -> StorageFolder | None:
        stmt = select(StorageFolder).where(
            StorageFolder.id == folder_id,
            StorageFolder.tenant_id == tenant_id,
            StorageFolder.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()
    async def list_child_folders(
        self, tenant_id: uuid.UUID, parent_id: uuid.UUID
    ) -> list[StorageFolder]:
        stmt = select(StorageFolder).where(
            StorageFolder.tenant_id == tenant_id,
            StorageFolder.parent_id == parent_id,
            StorageFolder.deleted_at.is_(None),
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def list_all_objects_in_folder(
        self, tenant_id: uuid.UUID, folder_id: uuid.UUID
    ) -> list[StorageObject]:
        stmt = select(StorageObject).where(
            StorageObject.tenant_id == tenant_id,
            StorageObject.folder_id == folder_id,
            StorageObject.deleted_at.is_(None),
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_folder_by_slug(
        self, tenant_id: uuid.UUID, parent_id: uuid.UUID | None, slug: str
    ) -> StorageFolder | None:
        stmt = select(StorageFolder).where(
            StorageFolder.tenant_id == tenant_id,
            StorageFolder.parent_id == parent_id
            if parent_id is not None
            else StorageFolder.parent_id.is_(None),
            StorageFolder.slug == slug,
            StorageFolder.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def count_folder_objects(
        self, tenant_id: uuid.UUID, folder_id: uuid.UUID
    ) -> int:
        stmt = select(func.count()).select_from(StorageObject).where(
            StorageObject.tenant_id == tenant_id,
            StorageObject.folder_id == folder_id,
            StorageObject.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one())

    # ------------------------------------------------------------- objects

    async def list_objects(
        self,
        tenant_id: uuid.UUID,
        *,
        folder_id: uuid.UUID | None = None,
        folder_ids: list[uuid.UUID] | None = None,
        published_only: bool = False,
        unpublished_only: bool = False,
        visibility: str | None = None,
        is_web_asset: bool | None = None,
        web_asset_folder_ids: list[uuid.UUID] | None = None,
        category: str | None = None,
        asset_category: str | None = None,
        search: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[StorageObject], int]:
        filters = [
            StorageObject.tenant_id == tenant_id,
            StorageObject.deleted_at.is_(None),
        ]
        if folder_id is not None:
            filters.append(StorageObject.folder_id == folder_id)
        if folder_ids:
            filters.append(StorageObject.folder_id.in_(folder_ids))
        if published_only:
            filters.append(StorageObject.public_object_key.is_not(None))
        if unpublished_only:
            filters.append(StorageObject.public_object_key.is_(None))
        if visibility:
            filters.append(StorageObject.visibility == visibility)
        if is_web_asset is not None:
            if web_asset_folder_ids:
                filters.append(
                    or_(
                        StorageObject.is_web_asset.is_(is_web_asset),
                        StorageObject.folder_id.in_(web_asset_folder_ids),
                    )
                )
            else:
                filters.append(StorageObject.is_web_asset.is_(is_web_asset))
        if category:
            filters.append(StorageObject.category == category)
        if asset_category:
            filters.append(StorageObject.asset_category == asset_category)
        if search:
            pattern = f"%{search.lower()}%"
            filters.append(
                func.lower(StorageObject.filename).like(pattern)
                | func.lower(StorageObject.original_filename).like(pattern)
            )

        total_stmt = select(func.count()).select_from(StorageObject).where(*filters)
        total = int((await self.db.execute(total_stmt)).scalar_one())

        stmt = (
            select(StorageObject)
            .where(*filters)
            .order_by(StorageObject.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = list((await self.db.execute(stmt)).scalars().all())
        return rows, total

    async def get_object(
        self, tenant_id: uuid.UUID, object_id: uuid.UUID
    ) -> StorageObject | None:
        stmt = select(StorageObject).where(
            StorageObject.id == object_id,
            StorageObject.tenant_id == tenant_id,
            StorageObject.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_object_by_share_token(self, token: str) -> StorageShare | None:
        stmt = select(StorageShare).where(
            StorageShare.token == token,
            StorageShare.share_type == "link",
            StorageShare.revoked_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def sum_tenant_bytes(self, tenant_id: uuid.UUID) -> int:
        stmt = select(func.coalesce(func.sum(StorageObject.size_bytes), 0)).where(
            StorageObject.tenant_id == tenant_id,
            StorageObject.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one())

    # -------------------------------------------------------------- shares

    async def list_shares(self, tenant_id: uuid.UUID, object_id: uuid.UUID) -> list[StorageShare]:
        stmt = (
            select(StorageShare)
            .where(StorageShare.tenant_id == tenant_id, StorageShare.object_id == object_id)
            .order_by(StorageShare.created_at.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_share(self, tenant_id: uuid.UUID, share_id: uuid.UUID) -> StorageShare | None:
        stmt = select(StorageShare).where(
            StorageShare.id == share_id,
            StorageShare.tenant_id == tenant_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_user_role_ids(self, tenant_id: uuid.UUID, user_id: uuid.UUID) -> list[uuid.UUID]:
        stmt = select(UserRole.role_id).where(
            UserRole.tenant_id == tenant_id,
            UserRole.user_id == user_id,
            UserRole.revoked_at.is_(None),
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def list_share_identities(
        self, tenant_id: uuid.UUID, object_id: uuid.UUID
    ) -> list[tuple[StorageShare, User | None, Role | None]]:
        """Return each share with the resolved user/role for display."""
        stmt = (
            select(StorageShare, User, Role)
            .outerjoin(User, User.id == StorageShare.user_id)
            .outerjoin(Role, Role.id == StorageShare.role_id)
            .where(StorageShare.tenant_id == tenant_id, StorageShare.object_id == object_id)
            .order_by(StorageShare.created_at.desc())
        )
        return list((await self.db.execute(stmt)).all())

    # --------------------------------------------------------------- usage

    async def list_shareable_users(self, tenant_id: uuid.UUID) -> list[dict[str, Any]]:
        """List tenant members that a share grant can target."""
        stmt = (
            select(User.id, User.full_name, User.email, User.status, Role.code)
            .join(TenantMember, TenantMember.user_id == User.id)
            .outerjoin(
                UserRole,
                (UserRole.user_id == User.id)
                & (UserRole.tenant_id == tenant_id)
                & (UserRole.revoked_at.is_(None)),
            )
            .outerjoin(Role, Role.id == UserRole.role_id)
            .where(
                TenantMember.tenant_id == tenant_id,
                TenantMember.deleted_at.is_(None),
                User.deleted_at.is_(None),
            )
            .order_by(User.full_name)
        )
        grouped: dict[uuid.UUID, dict[str, Any]] = {}
        for user_id, full_name, email, status, role_code in (await self.db.execute(stmt)).all():
            entry = grouped.setdefault(
                user_id,
                {
                    "id": str(user_id),
                    "full_name": full_name,
                    "email": email,
                    "status": status,
                    "role_codes": [],
                },
            )
            if role_code and role_code not in entry["role_codes"]:
                entry["role_codes"].append(role_code)
        return list(grouped.values())

    async def list_tenant_roles(self, tenant_id: uuid.UUID) -> list[dict[str, Any]]:
        """List the tenant's roles that a share grant can target."""
        stmt = (
            select(Role.id, Role.code, Role.name)
            .where(Role.tenant_id == tenant_id, Role.deleted_at.is_(None))
            .order_by(Role.code)
        )
        return [
            {"id": str(role_id), "code": code, "name": name}
            for role_id, code, name in (await self.db.execute(stmt)).all()
        ]

    async def get_usage(self, tenant_id: uuid.UUID) -> StorageTenantUsage | None:
        stmt = select(StorageTenantUsage).where(StorageTenantUsage.tenant_id == tenant_id)
        return (await self.db.execute(stmt)).scalar_one_or_none()

    # ---------------------------------------------------------- drive

    async def get_drive_connection(
        self, tenant_id: uuid.UUID
    ) -> StorageDriveConnection | None:
        stmt = select(StorageDriveConnection).where(
            StorageDriveConnection.tenant_id == tenant_id
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def upsert_drive_connection(
        self,
        tenant_id: uuid.UUID,
        *,
        access_token: str,
        refresh_token: str | None = None,
        root_folder_id: str | None = None,
        account_email: str | None = None,
    ) -> StorageDriveConnection:
        """Create or refresh the tenant's Drive connection row."""
        connection = await self.get_drive_connection(tenant_id)
        if connection is None:
            connection = StorageDriveConnection(
                tenant_id=tenant_id,
                access_token=access_token,
                refresh_token=refresh_token,
                root_folder_id=root_folder_id,
                account_email=account_email,
            )
            self.db.add(connection)
        else:
            connection.access_token = access_token
            connection.refresh_token = refresh_token
            connection.root_folder_id = root_folder_id or connection.root_folder_id
            connection.account_email = account_email or connection.account_email
            connection.updated_at = datetime.now(UTC)
        await self.db.flush()
        return connection

    async def delete_drive_connection(self, tenant_id: uuid.UUID) -> None:
        connection = await self.get_drive_connection(tenant_id)
        if connection is not None:
            await self.db.delete(connection)
            await self.db.flush()

    async def count_drive_synced_objects(self, tenant_id: uuid.UUID) -> int:
        stmt = select(func.count()).select_from(StorageObject).where(
            StorageObject.tenant_id == tenant_id,
            StorageObject.drive_file_id.is_not(None),
            StorageObject.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one())

    async def count_drive_synced_folders(self, tenant_id: uuid.UUID) -> int:
        stmt = select(func.count()).select_from(StorageFolder).where(
            StorageFolder.tenant_id == tenant_id,
            StorageFolder.sync_to_drive.is_(True),
            StorageFolder.deleted_at.is_(None),
        )
        return int((await self.db.execute(stmt)).scalar_one())

    async def increment_usage(
        self, tenant_id: uuid.UUID, *, size_delta: int, object_delta: int
    ) -> StorageTenantUsage:
        """Adjust the per-tenant byte/count counters."""
        usage = await self.get_usage(tenant_id)
        if usage is None:
            usage = StorageTenantUsage(
                tenant_id=tenant_id,
                used_bytes=max(0, size_delta),
                object_count=max(0, object_delta),
            )
            self.db.add(usage)
            await self.db.flush()
            return usage
        usage.used_bytes = max(0, usage.used_bytes + size_delta)
        usage.object_count = max(0, usage.object_count + object_delta)
        usage.updated_at = datetime.now(UTC)
        await self.db.flush()
        return usage
