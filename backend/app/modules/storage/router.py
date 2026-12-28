"""HTTP endpoints for object storage.

Everything below `/storage` requires an authenticated user inside a tenant
context. The only anonymous entry point lives in `app/api/v1/public_router.py`
and resolves a share token into a short-lived presigned download.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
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
from app.modules.storage.schemas import (
    DownloadUrlRequest,
    DriveConnectRequest,
    DriveSyncRequest,
    FolderCreateRequest,
    FolderUpdateRequest,
    ObjectUpdateRequest,
    ShareCreateRequest,
)
from app.modules.storage.drive_service import DriveService
from app.modules.storage.service import StorageService

router = APIRouter()


def _service(db: AsyncSession) -> StorageService:
    return StorageService(db)


def _require_tenant_id(tenant_ctx: TenantContext) -> uuid.UUID:
    if tenant_ctx.tenant_id is None:
        raise NotFoundError("Tenant context is required for storage operations.")
    return tenant_ctx.tenant_id


def _require_tenant_slug(tenant_ctx: TenantContext) -> str:
    if not tenant_ctx.tenant_slug:
        raise NotFoundError("Tenant slug is required for storage operations.")
    return tenant_ctx.tenant_slug


@router.get("/folders")
async def list_folders(
    _: Annotated[CurrentUser, Depends(require_permission("storage:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """List the tenant's storage folders with object counts."""
    folders = await _service(db).list_folders(
        _require_tenant_id(tenant_ctx), _require_tenant_slug(tenant_ctx)
    )
    return success_response(data=folders, message="Folders retrieved.")


@router.post("/folders")
async def create_folder(
    payload: FolderCreateRequest,
    user: Annotated[CurrentUser, Depends(require_permission("storage:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Create a sub-folder inside the tenant's storage tree."""
    folder = await _service(db).create_folder(
        _require_tenant_id(tenant_ctx),
        _require_tenant_slug(tenant_ctx),
        parent_id=payload.parent_id,
        name=payload.name,
        category=payload.category,
        default_visibility=payload.default_visibility,
        current_user=user,
    )
    return success_response(data=folder, message="Folder created.")


@router.patch("/folders/{folder_id}")
async def update_folder(
    folder_id: uuid.UUID,
    payload: FolderUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("storage:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Rename, move, or update a storage folder."""
    folder = await _service(db).update_folder(
        _require_tenant_id(tenant_ctx),
        _require_tenant_slug(tenant_ctx),
        folder_id,
        name=payload.name,
        parent_id=payload.parent_id,
        move_to_root=payload.move_to_root,
        default_visibility=payload.default_visibility,
        sync_to_drive=payload.sync_to_drive,
    )
    await db.commit()
    return success_response(data=folder, message="Folder updated.")


@router.delete("/folders/{folder_id}")
async def delete_folder(
    folder_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("storage:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    force: Annotated[bool, Query()] = False,
) -> dict:
    """Delete a custom storage folder."""
    result = await _service(db).delete_folder(
        _require_tenant_id(tenant_ctx), folder_id, force=force
    )
    await db.commit()
    return success_response(data=result, message="Folder deleted.")


@router.get("/objects")
async def list_objects(
    _: Annotated[CurrentUser, Depends(require_permission("storage:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    folder_id: Annotated[uuid.UUID | None, Query()] = None,
    include_descendants: Annotated[bool, Query()] = False,
    visibility: Annotated[str | None, Query()] = None,
    category: Annotated[str | None, Query()] = None,
    asset_category: Annotated[str | None, Query()] = None,
    is_web_asset: Annotated[bool | None, Query()] = None,
    published_only: Annotated[bool, Query()] = False,
    unpublished_only: Annotated[bool, Query()] = False,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """List stored objects with filters and pagination."""
    rows, total = await _service(db).list_objects(
        _require_tenant_id(tenant_ctx),
        folder_id=folder_id,
        include_descendants=include_descendants,
        published_only=published_only,
        unpublished_only=unpublished_only,
        visibility=visibility,
        is_web_asset=is_web_asset,
        category=category,
        asset_category=asset_category,
        search=search,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(data=rows, message="Objects retrieved.", meta=meta.model_dump())


@router.get("/objects/{object_id}")
async def get_object(
    object_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("storage:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Return one object's metadata."""
    detail = await _service(db).get_object_detail(_require_tenant_id(tenant_ctx), object_id)
    return success_response(data=detail, message="Object retrieved.")


@router.post("/objects")
async def upload_object(
    user: Annotated[CurrentUser, Depends(require_permission("storage:upload"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    file: Annotated[UploadFile, File()],
    folder_id: Annotated[uuid.UUID | None, Form()] = None,
    visibility: Annotated[str | None, Form()] = None,
    is_web_asset: Annotated[bool, Form()] = False,
    asset_category: Annotated[str | None, Form()] = None,
) -> dict:
    """Upload a file into the tenant's private storage."""
    data = await file.read()
    obj = await _service(db).upload(
        _require_tenant_id(tenant_ctx),
        _require_tenant_slug(tenant_ctx),
        filename=file.filename or "file",
        content_type=file.content_type or "application/octet-stream",
        data=data,
        folder_id=folder_id,
        visibility=visibility,
        is_web_asset=is_web_asset,
        asset_category=asset_category,
        current_user=user,
    )
    await db.commit()
    return success_response(data=obj, message="File uploaded.")


@router.patch("/objects/{object_id}")
async def update_object(
    object_id: uuid.UUID,
    payload: ObjectUpdateRequest,
    _: Annotated[CurrentUser, Depends(require_permission("storage:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Update an object's name, folder, visibility, or asset metadata."""
    obj = await _service(db).update_object(
        _require_tenant_id(tenant_ctx),
        object_id,
        filename=payload.filename,
        folder_id=payload.folder_id,
        visibility=payload.visibility,
        is_web_asset=payload.is_web_asset,
        asset_category=payload.asset_category,
    )
    await db.commit()
    return success_response(data=obj, message="Object updated.")


@router.delete("/objects/{object_id}")
async def delete_object(
    object_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("storage:delete"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Delete an object from storage and soft-delete its registry row."""
    result = await _service(db).delete_object(_require_tenant_id(tenant_ctx), object_id)
    await db.commit()
    return success_response(data=result, message="Object deleted.")


@router.post("/objects/{object_id}/download-url")
async def download_url(
    object_id: uuid.UUID,
    user: Annotated[CurrentUser, Depends(require_permission("storage:download"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: DownloadUrlRequest | None = None,
) -> dict:
    """Resolve access and return a permanent (public) or presigned URL."""
    disposition = payload.disposition if payload else "attachment"
    result = await _service(db).download_url(
        _require_tenant_id(tenant_ctx), object_id, user, disposition=disposition
    )
    return success_response(data=result, message="Download URL generated.")


@router.post("/objects/{object_id}/publish")
async def publish_object(
    object_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("storage:publish"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Copy the object into the public bucket and return its permanent URL."""
    result = await _service(db).publish(
        _require_tenant_id(tenant_ctx), _require_tenant_slug(tenant_ctx), object_id
    )
    await db.commit()
    return success_response(data=result, message="Object published.")


@router.post("/objects/{object_id}/unpublish")
async def unpublish_object(
    object_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("storage:publish"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Remove the public copy while keeping the private master."""
    result = await _service(db).unpublish(_require_tenant_id(tenant_ctx), object_id)
    await db.commit()
    return success_response(data=result, message="Object unpublished.")


@router.get("/objects/{object_id}/shares")
async def list_shares(
    object_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("storage:share"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """List every access grant attached to an object."""
    shares = await _service(db).list_shares(_require_tenant_id(tenant_ctx), object_id)
    return success_response(data=shares, message="Shares retrieved.")


@router.post("/objects/{object_id}/shares")
async def create_share(
    object_id: uuid.UUID,
    payload: ShareCreateRequest,
    user: Annotated[CurrentUser, Depends(require_permission("storage:share"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Grant access to a user, a role, or anyone holding the link."""
    share = await _service(db).create_share(
        _require_tenant_id(tenant_ctx),
        object_id,
        share_type=payload.share_type,
        user_id=payload.user_id,
        role_id=payload.role_id,
        can_download=payload.can_download,
        expires_in_hours=payload.expires_in_hours,
        max_downloads=payload.max_downloads,
        current_user=user,
    )
    await db.commit()
    return success_response(data=share, message="Share created.")


@router.delete("/shares/{share_id}")
async def revoke_share(
    share_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("storage:share"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Revoke an access grant."""
    result = await _service(db).revoke_share(_require_tenant_id(tenant_ctx), share_id)
    await db.commit()
    return success_response(data=result, message="Share revoked.")


@router.get("/assets")
async def list_web_assets(
    _: Annotated[CurrentUser, Depends(require_permission("storage:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination)],
    asset_category: Annotated[str | None, Query()] = None,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> dict:
    """List the tenant's web assets (site imagery)."""
    rows, total = await _service(db).list_objects(
        _require_tenant_id(tenant_ctx),
        is_web_asset=True,
        asset_category=asset_category,
        search=search,
        page=pagination.page,
        per_page=pagination.per_page,
    )
    meta = PaginationMeta.from_total(
        page=pagination.page, per_page=pagination.per_page, total=total
    )
    return success_response(data=rows, message="Web assets retrieved.", meta=meta.model_dump())


@router.get("/share-targets")
async def list_share_targets(
    _: Annotated[CurrentUser, Depends(require_permission("storage:share"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """List the users and roles that an access grant can target."""
    targets = await _service(db).list_share_targets(_require_tenant_id(tenant_ctx))
    return success_response(data=targets, message="Share targets retrieved.")


@router.get("/usage")
async def usage(
    _: Annotated[CurrentUser, Depends(require_permission("storage:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Return the tenant's storage quota meter."""
    stats = await _service(db).usage(_require_tenant_id(tenant_ctx))
    return success_response(data=stats, message="Usage retrieved.")


# ------------------------------------------------------------- Google Drive


@router.get("/drive/status")
async def drive_status(
    _: Annotated[CurrentUser, Depends(require_permission("storage:browse"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Return the tenant's Google Drive connection and sync counters."""
    stats = await DriveService(db).status(_require_tenant_id(tenant_ctx))
    return success_response(data=stats, message="Drive status retrieved.")


@router.post("/drive/connect")
async def drive_connect(
    payload: DriveConnectRequest,
    _: Annotated[CurrentUser, Depends(require_permission("storage:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Connect the tenant's Google account using an API token."""
    result = await DriveService(db).connect(
        _require_tenant_id(tenant_ctx),
        token=payload.token,
        refresh_token=payload.refresh_token,
        root_folder_id=payload.root_folder_id,
    )
    await db.commit()
    return success_response(data=result, message="Google Drive connected.")


@router.post("/drive/disconnect")
async def drive_disconnect(
    _: Annotated[CurrentUser, Depends(require_permission("storage:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Disconnect the tenant's Google account (files in Drive are kept)."""
    result = await DriveService(db).disconnect(_require_tenant_id(tenant_ctx))
    await db.commit()
    return success_response(data=result, message="Google Drive disconnected.")


@router.post("/drive/sync")
async def drive_sync(
    payload: DriveSyncRequest,
    _: Annotated[CurrentUser, Depends(require_permission("storage:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Copy the tenant's folders marked for sync into Google Drive."""
    result = await DriveService(db).sync(
        _require_tenant_id(tenant_ctx),
        folder_ids=payload.folder_ids,
        force=payload.force,
    )
    await db.commit()
    return success_response(data=result, message="Drive sync finished.")


@router.delete("/objects/{object_id}/drive-link")
async def drive_unlink_object(
    object_id: uuid.UUID,
    _: Annotated[CurrentUser, Depends(require_permission("storage:manage"))],
    tenant_ctx: Annotated[TenantContext, Depends(resolve_tenant)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Remove the Drive copy of an object and clear its mapping."""
    result = await DriveService(db).unlink_object(
        _require_tenant_id(tenant_ctx), object_id
    )
    await db.commit()
    return success_response(data=result, message="Object unlinked from Drive.")
