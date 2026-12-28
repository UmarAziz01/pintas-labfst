"""Business logic for object storage.

Visibility ladder:

``private``
    Only the uploader, holders of ``storage:manage``, and explicitly shared
    users/roles may download. The bytes live in the private bucket and are
    served through a short-lived presigned URL minted after the access check.

``restricted``
    Same physical location as ``private``; the difference is that at least one
    access grant exists for the object, so the file is meant to be reachable by
    a chosen set of people.

``public``
    A copy of the object lives in the anonymously readable public bucket, so it
    is reachable through a permanent URL without any login. The private master
    copy is kept, which makes publishing and unpublishing lossless.
"""

import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.common.exceptions import BadRequestError, ConflictError, NotFoundError, PermissionDenied
from app.common.utils import generate_qr_token
from app.core.config import settings
from app.core.storage import PUBLIC_BUCKET, storage_client
from app.modules.iam.models import Role
from app.modules.iam.service import load_user_grants_and_roles
from app.modules.storage.models import (
    SHARE_LINK,
    SHARE_ROLE,
    SHARE_USER,
    VISIBILITY_PRIVATE,
    VISIBILITY_PUBLIC,
    VISIBILITY_RESTRICTED,
    StorageFolder,
    StorageObject,
    StorageShare,
)
from app.modules.storage.policy import is_allowed_mime, is_publishable_mime, max_file_bytes
from app.modules.storage.repository import StorageRepository
from app.modules.storage.seed import WEB_ASSET_CATEGORY, ensure_tenant_storage, slugify_segment
from app.modules.tenants.models import TenantSubscription
from app.modules.users.models import TenantMember, User

#: Fallback tenant byte quota when the subscription carries no explicit limit.
DEFAULT_QUOTA_BYTES = 1_073_741_824

_UNSAFE_FILENAME = re.compile(r"[^A-Za-z0-9._-]+")


def _safe_filename(filename: str) -> str:
    """Strip path separators and unusual characters from an uploaded filename."""
    base = filename.replace("\\", "/").split("/")[-1].strip()
    cleaned = _UNSAFE_FILENAME.sub("-", base).strip("-.")
    return cleaned[:180] or "file"


def _has_code(codes: list[str], required: str) -> bool:
    """Wildcard-aware permission check, mirroring the frontend `hasPermission`."""
    if required in codes or "*" in codes:
        return True
    return any(code.endswith(":*") and required.startswith(code[:-1]) for code in codes)


class StorageService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = StorageRepository(db)

    # ------------------------------------------------------------- folders

    async def list_folders(
        self, tenant_id: uuid.UUID, tenant_slug: str
    ) -> list[dict[str, Any]]:
        """Return the tenant's folder tree with object counts."""
        await ensure_tenant_storage(self.db, tenant_id, tenant_slug)
        folders = await self.repo.list_folders(tenant_id)
        counts: dict[uuid.UUID, int] = {}
        for folder in folders:
            counts[folder.id] = await self.repo.count_folder_objects(tenant_id, folder.id)
        return [self._serialize_folder(f, counts.get(f.id, 0)) for f in folders]

    async def create_folder(
        self,
        tenant_id: uuid.UUID,
        tenant_slug: str,
        *,
        parent_id: uuid.UUID | None,
        name: str,
        category: str,
        default_visibility: str,
        current_user: CurrentUser,
    ) -> dict[str, Any]:
        parent: StorageFolder | None = None
        if parent_id is not None:
            parent = await self.repo.get_folder(tenant_id, parent_id)
            if parent is None:
                raise NotFoundError("Parent folder not found.")

        slug = slugify_segment(name)
        duplicate = await self.repo.get_folder_by_slug(tenant_id, parent_id, slug)
        if duplicate is not None:
            raise ConflictError(f"Folder '{name}' already exists in this location.")

        prefix = (
            f"{parent.prefix}/{slug}"
            if parent
            else storage_client.tenant_prefix(tenant_slug, slug)
        )
        folder = StorageFolder(
            tenant_id=tenant_id,
            parent_id=parent_id,
            name=name.strip(),
            slug=slug,
            category=category,
            prefix=prefix,
            is_system=False,
            is_web_asset=parent.is_web_asset if parent else False,
            default_visibility=default_visibility,
            created_by=uuid.UUID(current_user.user_id),
        )
        self.db.add(folder)
        await self.db.flush()
        return self._serialize_folder(folder, 0)

    async def rename_folder(
        self, tenant_id: uuid.UUID, folder_id: uuid.UUID, name: str
    ) -> dict[str, Any]:
        folder = await self.repo.get_folder(tenant_id, folder_id)
        if folder is None:
            raise NotFoundError("Folder not found.")
        folder.name = name.strip()
        await self.db.flush()
        count = await self.repo.count_folder_objects(tenant_id, folder.id)
        return self._serialize_folder(folder, count)

    # Perbarui/tambahkan method berikut pada class StorageService di app/modules/storage/service.py

    async def update_folder(
        self,
        tenant_id: uuid.UUID,
        tenant_slug: str,
        folder_id: uuid.UUID,
        *,
        name: str | None = None,
        parent_id: uuid.UUID | None = None,
        move_to_root: bool = False,
        default_visibility: str | None = None,
        sync_to_drive: bool | None = None,
    ) -> dict[str, Any]:
        folder = await self.repo.get_folder(tenant_id, folder_id)
        if folder is None:
            raise NotFoundError("Folder not found.")

        is_moving = move_to_root or (parent_id is not None and parent_id != folder.parent_id)
        if is_moving and folder.is_system:
            raise BadRequestError("Folder sistem tidak dapat dipindahkan.")

        target_parent_id = (
            None if move_to_root else (parent_id if parent_id is not None else folder.parent_id)
        )
        target_parent: StorageFolder | None = None

        if target_parent_id is not None:
            if target_parent_id == folder.id:
                raise BadRequestError("Folder tidak dapat dipindahkan ke dalam dirinya sendiri.")
            target_parent = await self.repo.get_folder(tenant_id, target_parent_id)
            if target_parent is None:
                raise NotFoundError("Folder tujuan tidak ditemukan.")
            # Cegah circular reference (pindah ke dalam sub-folder sendiri)
            await self._assert_not_descendant(tenant_id, folder.id, target_parent.id)

        new_name = name.strip() if name is not None else folder.name
        new_slug = slugify_segment(new_name) if (name is not None or is_moving) else folder.slug

        if new_slug != folder.slug or is_moving:
            duplicate = await self.repo.get_folder_by_slug(tenant_id, target_parent_id, new_slug)
            if duplicate is not None and duplicate.id != folder.id:
                raise ConflictError(f"Folder '{new_name}' sudah ada di lokasi tujuan.")

        old_prefix = folder.prefix
        new_prefix = (
            f"{target_parent.prefix}/{new_slug}"
            if target_parent
            else storage_client.tenant_prefix(tenant_slug, new_slug)
        )

        folder.name = new_name
        folder.slug = new_slug
        folder.parent_id = target_parent_id
        folder.prefix = new_prefix
        if target_parent is not None:
            folder.is_web_asset = target_parent.is_web_asset
        if default_visibility is not None:
            folder.default_visibility = default_visibility
        if sync_to_drive is not None:
            folder.sync_to_drive = sync_to_drive

        # Perbarui prefix seluruh sub-folder turunan secara rekursif
        if old_prefix != new_prefix:
            await self._rewrite_descendant_prefixes(tenant_id, folder.id, old_prefix, new_prefix)

        await self.db.flush()
        count = await self.repo.count_folder_objects(tenant_id, folder.id)
        return self._serialize_folder(folder, count)

    async def delete_folder(
        self, tenant_id: uuid.UUID, folder_id: uuid.UUID, *, force: bool = False
    ) -> dict[str, Any]:
        folder = await self.repo.get_folder(tenant_id, folder_id)
        if folder is None:
            raise NotFoundError("Folder not found.")
        if folder.is_system:
            raise BadRequestError("Folder sistem tidak dapat dihapus.")

        children = await self.repo.list_child_folders(tenant_id, folder.id)
        obj_count = await self.repo.count_folder_objects(tenant_id, folder.id)

        if not force and (children or obj_count > 0):
            raise ConflictError(
                "Folder masih berisi berkas atau sub-folder. "
                "Kosongkan terlebih dahulu atau gunakan hapus paksa."
            )

        deleted_objects, freed_bytes = await self._delete_folder_recursive(tenant_id, folder)
        if deleted_objects > 0:
            await self.repo.increment_usage(
                tenant_id, size_delta=-freed_bytes, object_delta=-deleted_objects
            )
        await self.db.flush()
        return {"id": str(folder.id), "deleted": True, "deleted_objects": deleted_objects}

    async def download_url(
        self,
        tenant_id: uuid.UUID,
        object_id: uuid.UUID,
        current_user: CurrentUser,
        *,
        disposition: str = "attachment",
    ) -> dict[str, Any]:
        """Resolve access, then return either a permanent or a presigned URL."""
        obj = await self._get_object(tenant_id, object_id)
        if obj.public_object_key:
            return {
                "id": str(obj.id),
                "url": storage_client.public_url(obj.public_object_key),
                "kind": "public",
                "expires_in": None,
            }

        await self._assert_can_access(tenant_id, obj, current_user)
        # Saat inline, header disposition dibiarkan kosong agar browser merender berkas apa adanya.
        url = storage_client.generate_presigned_download_url(
            obj.object_key,
            bucket=obj.bucket,
            filename=None if disposition == "inline" else obj.filename,
            disposition=disposition,
            content_type=obj.content_type,
            expires_in=settings.PRESIGNED_URL_EXPIRE_SECONDS,
        )
        return {
            "id": str(obj.id),
            "url": url,
            "kind": "presigned",
            "expires_in": settings.PRESIGNED_URL_EXPIRE_SECONDS,
        }

    # --- Helpers baru untuk folder ---

    async def _assert_not_descendant(
        self, tenant_id: uuid.UUID, source_id: uuid.UUID, target_id: uuid.UUID
    ) -> None:
        current_id: uuid.UUID | None = target_id
        visited: set[uuid.UUID] = set()
        while current_id is not None:
            if current_id == source_id:
                raise BadRequestError(
                    "Tidak dapat memindahkan folder ke dalam sub-foldernya sendiri."
                )
            if current_id in visited:
                break
            visited.add(current_id)
            curr = await self.repo.get_folder(tenant_id, current_id)
            current_id = curr.parent_id if curr else None

    async def _rewrite_descendant_prefixes(
        self, tenant_id: uuid.UUID, parent_id: uuid.UUID, old_prefix: str, new_prefix: str
    ) -> None:
        children = await self.repo.list_child_folders(tenant_id, parent_id)
        for child in children:
            if child.prefix.startswith(old_prefix):
                child.prefix = new_prefix + child.prefix[len(old_prefix):]
            await self._rewrite_descendant_prefixes(tenant_id, child.id, old_prefix, new_prefix)

    async def _delete_folder_recursive(
        self, tenant_id: uuid.UUID, folder: StorageFolder
    ) -> tuple[int, int]:
        total_objs = 0
        total_bytes = 0
        now = datetime.now(UTC)

        for child in await self.repo.list_child_folders(tenant_id, folder.id):
            c_objs, c_bytes = await self._delete_folder_recursive(tenant_id, child)
            total_objs += c_objs
            total_bytes += c_bytes

        for obj in await self.repo.list_all_objects_in_folder(tenant_id, folder.id):
            if obj.public_object_key:
                storage_client.delete_object(obj.public_object_key, bucket=PUBLIC_BUCKET)
            storage_client.delete_object(obj.object_key, bucket=obj.bucket)
            obj.deleted_at = now
            total_objs += 1
            total_bytes += obj.size_bytes

        folder.deleted_at = now
        return total_objs, total_bytes

    # ------------------------------------------------------------- objects

    async def list_objects(
        self,
        tenant_id: uuid.UUID,
        *,
        folder_id: uuid.UUID | None = None,
        include_descendants: bool = False,
        published_only: bool = False,
        unpublished_only: bool = False,
        visibility: str | None = None,
        is_web_asset: bool | None = None,
        category: str | None = None,
        asset_category: str | None = None,
        search: str | None = None,
        page: int = 1,
        per_page: int = 20,
    ) -> tuple[list[dict[str, Any]], int]:
        rows, total = await self.repo.list_objects(
            tenant_id,
            folder_id=None if include_descendants else folder_id,
            folder_ids=(
                await self._descendant_folder_ids(tenant_id, folder_id)
                if include_descendants and folder_id is not None
                else None
            ),
            published_only=published_only,
            unpublished_only=unpublished_only,
            visibility=visibility,
            is_web_asset=is_web_asset,
            web_asset_folder_ids=(
                await self._web_asset_folder_ids(tenant_id) if is_web_asset else None
            ),
            category=category,
            asset_category=asset_category,
            search=search,
            limit=per_page,
            offset=(page - 1) * per_page,
        )
        return [self._serialize_object(row) for row in rows], total

    async def get_object_detail(
        self, tenant_id: uuid.UUID, object_id: uuid.UUID
    ) -> dict[str, Any]:
        obj = await self._get_object(tenant_id, object_id)
        shares = await self.repo.list_shares(tenant_id, obj.id)
        detail = self._serialize_object(obj)
        detail["share_count"] = sum(1 for s in shares if s.revoked_at is None)
        return detail

    async def upload(
        self,
        tenant_id: uuid.UUID,
        tenant_slug: str,
        *,
        filename: str,
        content_type: str,
        data: bytes,
        folder_id: uuid.UUID | None,
        visibility: str | None,
        is_web_asset: bool,
        asset_category: str | None,
        current_user: CurrentUser | None = None,
    ) -> dict[str, Any]:
        if len(data) > max_file_bytes():
            raise BadRequestError(
                f"Ukuran berkas melebihi batas {max_file_bytes() // (1024 * 1024)} MB."
            )
        if not is_allowed_mime(content_type):
            raise BadRequestError(f"Tipe berkas '{content_type}' tidak diizinkan.")

        folder = await self._resolve_upload_folder(tenant_id, tenant_slug, folder_id)
        await self._assert_quota(tenant_id, len(data))

        safe_name = _safe_filename(filename)
        object_key = f"{folder.prefix}/{uuid.uuid4().hex[:8]}-{safe_name}"
        upload_result = storage_client.upload_bytes(
            object_key,
            data,
            content_type=content_type,
            metadata={
                "tenant": tenant_slug,
                "uploaded-by": current_user.user_id if current_user else "public",
            },
        )

        resolved_visibility = visibility or folder.default_visibility or VISIBILITY_PRIVATE
        obj = StorageObject(
            tenant_id=tenant_id,
            tenant_slug=tenant_slug,
            bucket=storage_client.bucket_name,
            object_key=object_key,
            visibility=resolved_visibility,
            category=folder.category,
            folder_id=folder.id,
            filename=safe_name,
            original_filename=filename,
            content_type=content_type,
            size_bytes=len(data),
            sha256=upload_result.get("sha256"),
            is_web_asset=is_web_asset or folder.is_web_asset,
            asset_category=asset_category,
            uploaded_by=uuid.UUID(current_user.user_id) if current_user else None,
        )
        self.db.add(obj)
        await self.db.flush()
        await self.repo.increment_usage(tenant_id, size_delta=len(data), object_delta=1)
        return self._serialize_object(obj)

    async def update_object(
        self,
        tenant_id: uuid.UUID,
        object_id: uuid.UUID,
        *,
        filename: str | None,
        folder_id: uuid.UUID | None,
        visibility: str | None,
        is_web_asset: bool | None,
        asset_category: str | None,
    ) -> dict[str, Any]:
        obj = await self._get_object(tenant_id, object_id)
        if filename is not None:
            obj.filename = _safe_filename(filename)
        if folder_id is not None:
            folder = await self.repo.get_folder(tenant_id, folder_id)
            if folder is None:
                raise NotFoundError("Target folder not found.")
            obj.folder_id = folder.id
            obj.category = folder.category
        if visibility is not None:
            if visibility == VISIBILITY_PUBLIC and obj.public_object_key is None:
                raise BadRequestError(
                    "Berkas belum dipublikasikan. Gunakan endpoint publish terlebih dahulu."
                )
            if visibility != VISIBILITY_PUBLIC and obj.public_object_key is not None:
                raise BadRequestError(
                    "Berkas yang sudah dipublikasikan hanya bisa diubah lewat unpublish."
                )
            obj.visibility = visibility
        if is_web_asset is not None:
            obj.is_web_asset = is_web_asset
        if asset_category is not None:
            obj.asset_category = asset_category
        await self.db.flush()
        return self._serialize_object(obj)

    async def delete_object(self, tenant_id: uuid.UUID, object_id: uuid.UUID) -> dict[str, Any]:
        obj = await self._get_object(tenant_id, object_id)
        if obj.public_object_key:
            storage_client.delete_object(obj.public_object_key, bucket=PUBLIC_BUCKET)
        storage_client.delete_object(obj.object_key, bucket=obj.bucket)
        obj.deleted_at = datetime.now(UTC)
        await self.db.flush()
        await self.repo.increment_usage(tenant_id, size_delta=-obj.size_bytes, object_delta=-1)
        return {"id": str(obj.id), "deleted": True}

    # ------------------------------------------------------------- publish

    async def publish(
        self, tenant_id: uuid.UUID, tenant_slug: str, object_id: uuid.UUID
    ) -> dict[str, Any]:
        """Copy the object into the public bucket so it gets a permanent URL."""
        obj = await self._get_object(tenant_id, object_id)
        if not is_publishable_mime(obj.content_type):
            raise BadRequestError(
                f"Tipe berkas '{obj.content_type}' tidak boleh dipublikasikan ke bucket publik."
            )
        if obj.public_object_key:
            # Salinan publik bisa hilang (mis. bucket dibuat ulang di server S3
            # baru). Kalau begitu, publish ulang dari master privat alih-alih
            # mengembalikan URL yang pasti ditolak.
            if storage_client.object_exists(obj.public_object_key, bucket=PUBLIC_BUCKET):
                return {
                    "id": str(obj.id),
                    "public_url": storage_client.public_url(obj.public_object_key),
                    "already_published": True,
                }
            obj.public_object_key = None
            obj.public_bucket = None

        category = obj.asset_category or obj.category
        safe_name = _safe_filename(obj.filename)
        if obj.is_web_asset:
            destination_key = (
                f"web-assets/tenants/{tenant_slug}/{category}/"
                f"{uuid.uuid4().hex[:8]}-{safe_name}"
            )
        else:
            destination_key = (
                f"docs/tenants/{tenant_slug}/{category}/{uuid.uuid4().hex[:8]}-{safe_name}"
            )
        result = storage_client.copy_object(
            obj.object_key,
            destination_key,
            source_bucket=obj.bucket,
            destination_bucket=PUBLIC_BUCKET,
            content_type=obj.content_type,
        )
        obj.public_bucket = PUBLIC_BUCKET
        obj.public_object_key = destination_key
        obj.visibility = VISIBILITY_PUBLIC
        await self.db.flush()
        return {
            "id": str(obj.id),
            "public_url": result["public_url"],
            "already_published": False,
        }

    async def unpublish(self, tenant_id: uuid.UUID, object_id: uuid.UUID) -> dict[str, Any]:
        """Remove the public copy; the private master is kept."""
        obj = await self._get_object(tenant_id, object_id)
        if not obj.public_object_key:
            return {"id": str(obj.id), "public_url": None, "already_published": False}
        # Hapus hanya bila salinannya benar-benar ada; S3 balasan 404 kalau
        # kunci hilang dan itu tidak boleh menggagalkan-switch ke private.
        if storage_client.object_exists(obj.public_object_key, bucket=PUBLIC_BUCKET):
            storage_client.delete_object(obj.public_object_key, bucket=PUBLIC_BUCKET)
        obj.public_bucket = None
        obj.public_object_key = None
        obj.visibility = (
            VISIBILITY_RESTRICTED
            if await self._has_shares(tenant_id, obj)
            else VISIBILITY_PRIVATE
        )
        await self.db.flush()
        return {"id": str(obj.id), "public_url": None, "already_published": True}

    # -------------------------------------------------------------- shares

    async def list_shares(
        self, tenant_id: uuid.UUID, object_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        await self._get_object(tenant_id, object_id)
        rows = await self.repo.list_share_identities(tenant_id, object_id)
        return [self._serialize_share(share, user, role) for share, user, role in rows]

    async def create_share(
        self,
        tenant_id: uuid.UUID,
        object_id: uuid.UUID,
        *,
        share_type: str,
        user_id: uuid.UUID | None,
        role_id: uuid.UUID | None,
        can_download: bool,
        expires_in_hours: int | None,
        max_downloads: int | None,
        current_user: CurrentUser,
    ) -> dict[str, Any]:
        obj = await self._get_object(tenant_id, object_id)
        if share_type == SHARE_USER:
            if user_id is None:
                raise BadRequestError("user_id wajib diisi untuk share ke pengguna.")
            await self._assert_tenant_member(tenant_id, user_id)
        elif share_type == SHARE_ROLE:
            if role_id is None:
                raise BadRequestError("role_id wajib diisi untuk share ke role.")
            await self._assert_tenant_role(tenant_id, role_id)
        elif share_type == SHARE_LINK:
            if not settings.STORAGE_PUBLIC_BUCKET_ENABLED:
                raise BadRequestError("Bucket publik dinonaktifkan pada konfigurasi server.")
        else:
            raise BadRequestError(f"Tipe share '{share_type}' tidak dikenal.")

        expires_at = (
            datetime.now(UTC) + timedelta(hours=expires_in_hours)
            if expires_in_hours is not None
            else None
        )
        share = StorageShare(
            tenant_id=tenant_id,
            object_id=obj.id,
            share_type=share_type,
            user_id=user_id if share_type == SHARE_USER else None,
            role_id=role_id if share_type == SHARE_ROLE else None,
            token=generate_qr_token(32) if share_type == SHARE_LINK else None,
            can_download=can_download,
            expires_at=expires_at,
            max_downloads=max_downloads,
            created_by=uuid.UUID(current_user.user_id),
        )
        self.db.add(share)
        if obj.visibility == VISIBILITY_PRIVATE:
            obj.visibility = VISIBILITY_RESTRICTED
        await self.db.flush()
        return self._serialize_share(share, None, None)

    async def revoke_share(self, tenant_id: uuid.UUID, share_id: uuid.UUID) -> dict[str, Any]:
        share = await self.repo.get_share(tenant_id, share_id)
        if share is None:
            raise NotFoundError("Share not found.")
        share.revoked_at = datetime.now(UTC)
        await self.db.flush()
        obj = await self.repo.get_object(tenant_id, share.object_id)
        if (
            obj is not None
            and obj.visibility == VISIBILITY_RESTRICTED
            and not await self._has_shares(tenant_id, obj)
        ):
            obj.visibility = VISIBILITY_PRIVATE
            await self.db.flush()
        return {"id": str(share.id), "revoked": True}

    async def resolve_link_share(self, token: str) -> StorageObject:
        """Validate an anonymous share link and consume one download."""
        share = await self.repo.get_object_by_share_token(token)
        if share is None:
            raise NotFoundError("Tautan berbagi tidak ditemukan atau sudah dicabut.")

        now = datetime.now(UTC)
        consumed = (
            await self.db.execute(
                update(StorageShare)
                .where(
                    StorageShare.id == share.id,
                    StorageShare.revoked_at.is_(None),
                    (StorageShare.expires_at.is_(None)) | (StorageShare.expires_at > now),
                    (StorageShare.max_downloads.is_(None))
                    | (StorageShare.download_count < StorageShare.max_downloads),
                )
                .values(download_count=StorageShare.download_count + 1)
                .returning(StorageShare.id)
            )
        ).scalar_one_or_none()
        if consumed is None:
            raise BadRequestError("Tautan berbagi sudah kedaluwarsa atau kuota unduh habis.")

        obj = await self.repo.get_object(share.tenant_id, share.object_id)
        if obj is None:
            raise NotFoundError("Berkas tidak ditemukan.")
        obj.download_count += 1
        obj.last_downloaded_at = now
        await self.db.flush()
        return obj

    async def list_share_targets(self, tenant_id: uuid.UUID) -> dict[str, Any]:
        """Return the users and roles a share grant can target.

        The storage module owns this directory so that granting access only
        needs `storage:share`, not the broader `member:read`.
        """
        return {
            "users": await self.repo.list_shareable_users(tenant_id),
            "roles": await self.repo.list_tenant_roles(tenant_id),
        }

    # --------------------------------------------------------------- usage

    async def usage(self, tenant_id: uuid.UUID) -> dict[str, Any]:
        subscription = await self._active_subscription(tenant_id)
        limits = subscription.limits if subscription else {}
        max_bytes = limits.get("max_storage_bytes")
        if not isinstance(max_bytes, int) or max_bytes <= 0:
            max_bytes = DEFAULT_QUOTA_BYTES
        usage_row = await self.repo.get_usage(tenant_id)
        used = usage_row.used_bytes if usage_row else await self.repo.sum_tenant_bytes(tenant_id)
        count = usage_row.object_count if usage_row else 0
        return {
            "used_bytes": used,
            "max_bytes": max_bytes,
            "object_count": count,
            "plan_code": subscription.plan_code if subscription else "FREE",
            "max_file_bytes": max_file_bytes(),
        }

    # ------------------------------------------------------------ internals

    async def _resolve_upload_folder(
        self, tenant_id: uuid.UUID, tenant_slug: str, folder_id: uuid.UUID | None
    ) -> StorageFolder:
        if folder_id is None:
            await ensure_tenant_storage(self.db, tenant_id, tenant_slug)
            folders = await self.repo.list_folders(tenant_id)
            if not folders:
                raise NotFoundError("Folder penyimpanan tenant belum tersedia.")
            general = next(
                (f for f in folders if not f.is_web_asset and f.category == "media"), None
            ) or next((f for f in folders if not f.is_web_asset), None)
            web_asset = next((f for f in folders if f.is_web_asset), None)
            return general or web_asset or folders[0]
        folder = await self.repo.get_folder(tenant_id, folder_id)
        if folder is None:
            raise NotFoundError("Folder not found.")
        return folder

    async def _descendant_folder_ids(
        self, tenant_id: uuid.UUID, folder_id: uuid.UUID
    ) -> list[uuid.UUID]:
        """ID folder beserta seluruh turunannya (untuk tampilan subtree)."""
        folders = await self.repo.list_folders(tenant_id)
        by_parent: dict[uuid.UUID | None, list[StorageFolder]] = {}
        for folder in folders:
            by_parent.setdefault(folder.parent_id, []).append(folder)

        collected: list[uuid.UUID] = [folder_id]
        stack = [folder_id]
        while stack:
            current = stack.pop()
            for child in by_parent.get(current, []):
                collected.append(child.id)
                stack.append(child.id)
        return collected

    async def _web_asset_folder_ids(self, tenant_id: uuid.UUID) -> list[uuid.UUID]:
        """ID folder web asset beserta seluruh turunannya."""
        folders = await self.repo.list_folders(tenant_id)
        by_parent: dict[uuid.UUID | None, list[StorageFolder]] = {}
        for folder in folders:
            by_parent.setdefault(folder.parent_id, []).append(folder)

        collected: list[uuid.UUID] = []
        stack = [
            folder
            for folder in folders
            if folder.is_web_asset or folder.category == WEB_ASSET_CATEGORY
        ]
        while stack:
            current = stack.pop()
            collected.append(current.id)
            stack.extend(by_parent.get(current.id, []))
        return collected

    async def _get_object(self, tenant_id: uuid.UUID, object_id: uuid.UUID) -> StorageObject:
        obj = await self.repo.get_object(tenant_id, object_id)
        if obj is None:
            raise NotFoundError("Berkas tidak ditemukan.")
        return obj

    async def _has_shares(self, tenant_id: uuid.UUID, obj: StorageObject) -> bool:
        shares = await self.repo.list_shares(tenant_id, obj.id)
        return any(s.revoked_at is None for s in shares)

    async def _active_subscription(self, tenant_id: uuid.UUID) -> TenantSubscription | None:
        stmt = (
            select(TenantSubscription)
            .where(TenantSubscription.tenant_id == tenant_id)
            .order_by(TenantSubscription.created_at.desc())
            .limit(1)
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def _assert_quota(self, tenant_id: uuid.UUID, incoming_bytes: int) -> None:
        stats = await self.usage(tenant_id)
        if stats["used_bytes"] + incoming_bytes > stats["max_bytes"]:
            raise ConflictError(
                "Kuota penyimpanan tenant sudah tercapai. Hapus berkas lama atau naikkan paket."
            )

    async def _assert_can_access(
        self, tenant_id: uuid.UUID, obj: StorageObject, current_user: CurrentUser
    ) -> None:
        """Raise PermissionDenied unless the caller may download the object."""
        user_id = uuid.UUID(current_user.user_id)
        if current_user.is_platform_admin:
            return
        if obj.uploaded_by == user_id:
            return

        role_ids = await self.repo.get_user_role_ids(tenant_id, user_id)
        _, _, allowed_codes = await load_user_grants_and_roles(self.db, user_id, tenant_id)
        if _has_code(allowed_codes, "storage:manage"):
            return

        shares = await self.repo.list_shares(tenant_id, obj.id)
        now = datetime.now(UTC)
        for share in shares:
            if share.revoked_at is not None:
                continue
            if share.expires_at is not None and share.expires_at <= now:
                continue
            if share.share_type == SHARE_USER and share.user_id == user_id:
                return
            if share.share_type == SHARE_ROLE and share.role_id in role_ids:
                return
        raise PermissionDenied("Berkas ini tidak dibagikan dengan Anda.")

    async def _assert_tenant_member(self, tenant_id: uuid.UUID, user_id: uuid.UUID) -> None:
        stmt = select(TenantMember.id).where(
            TenantMember.tenant_id == tenant_id, TenantMember.user_id == user_id
        )
        if (await self.db.execute(stmt)).scalar_one_or_none() is None:
            raise BadRequestError("Pengguna tersebut bukan anggota tenant ini.")

    async def _assert_tenant_role(self, tenant_id: uuid.UUID, role_id: uuid.UUID) -> None:
        stmt = select(Role.id).where(Role.tenant_id == tenant_id, Role.id == role_id)
        if (await self.db.execute(stmt)).scalar_one_or_none() is None:
            raise BadRequestError("Role tersebut bukan milik tenant ini.")

    # ---------------------------------------------------------- serializers

    def _serialize_folder(self, folder: StorageFolder, object_count: int) -> dict[str, Any]:
        return {
            "id": str(folder.id),
            "parent_id": str(folder.parent_id) if folder.parent_id else None,
            "name": folder.name,
            "slug": folder.slug,
            "category": folder.category,
            "prefix": folder.prefix,
            "is_system": folder.is_system,
            "is_web_asset": folder.is_web_asset,
            "default_visibility": folder.default_visibility,
            "sync_to_drive": folder.sync_to_drive,
            "drive_folder_id": folder.drive_folder_id,
            "object_count": object_count,
        }

    def _serialize_object(self, obj: StorageObject) -> dict[str, Any]:
        return {
            "id": str(obj.id),
            "folder_id": str(obj.folder_id) if obj.folder_id else None,
            "filename": obj.filename,
            "original_filename": obj.original_filename,
            "content_type": obj.content_type,
            "size_bytes": obj.size_bytes,
            "sha256": obj.sha256,
            "visibility": obj.visibility,
            "category": obj.category,
            "is_web_asset": obj.is_web_asset,
            "asset_category": obj.asset_category,
            "object_key": obj.object_key,
            "public_object_key": obj.public_object_key,
            "public_url": (
                storage_client.public_url(obj.public_object_key) if obj.public_object_key else None
            ),
            "download_count": obj.download_count,
            "drive_file_id": obj.drive_file_id,
            "drive_synced_at": obj.drive_synced_at.isoformat() if obj.drive_synced_at else None,
            "uploaded_by": str(obj.uploaded_by) if obj.uploaded_by else None,
            "created_at": obj.created_at.isoformat() if obj.created_at else None,
            "updated_at": obj.updated_at.isoformat() if obj.updated_at else None,
        }

    def _serialize_share(
        self, share: StorageShare, user: User | None, role: Role | None
    ) -> dict[str, Any]:
        share_url = None
        if share.share_type == SHARE_LINK and share.token:
            share_url = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/s/{share.token}"
        return {
            "id": str(share.id),
            "object_id": str(share.object_id),
            "share_type": share.share_type,
            "user_id": str(share.user_id) if share.user_id else None,
            "user_name": getattr(user, "full_name", None),
            "user_email": getattr(user, "email", None),
            "role_id": str(share.role_id) if share.role_id else None,
            "role_code": getattr(role, "code", None),
            "role_name": getattr(role, "name", None),
            "token": share.token,
            "share_url": share_url,
            "can_download": share.can_download,
            "expires_at": share.expires_at.isoformat() if share.expires_at else None,
            "max_downloads": share.max_downloads,
            "download_count": share.download_count,
            "revoked_at": share.revoked_at.isoformat() if share.revoked_at else None,
            "created_at": share.created_at.isoformat() if share.created_at else None,
        }
