"""Request & response DTOs for the storage module."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

Visibility = Literal["private", "restricted", "public"]
Purpose = Literal["user_file", "web_asset"]
ShareType = Literal["user", "role", "link"]
AssetCategory = Literal["logo", "favicon", "illustration", "banner", "photo", "icon", "document"]
Disposition = Literal["inline", "attachment"]


class FolderCreateRequest(BaseModel):
    """Create a sub-folder inside an existing storage folder."""

    parent_id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=150)
    category: str = Field(default="general", max_length=40)
    default_visibility: Visibility = "private"


class FolderUpdateRequest(BaseModel):
    """Rename, move, or update visibility of a storage folder."""

    name: str | None = Field(default=None, min_length=1, max_length=150)
    parent_id: uuid.UUID | None = None
    move_to_root: bool = False
    default_visibility: Visibility | None = None
    sync_to_drive: bool | None = None


class DriveConnectRequest(BaseModel):
    """Hubungkan akun Google Drive tenant memakai token API."""

    token: str = Field(default="", max_length=4000)
    refresh_token: str | None = Field(default=None, max_length=4000)
    root_folder_id: str | None = Field(default=None, max_length=150)


class DriveSyncRequest(BaseModel):
    """Jalankan sinkronisasi folder bertanda ``sync_to_drive`` ke Google Drive."""

    folder_ids: list[uuid.UUID] | None = None
    force: bool = False


class DownloadUrlRequest(BaseModel):
    """Options when generating an access URL."""

    disposition: Disposition = "attachment"


class ObjectUpdateRequest(BaseModel):
    """Update the mutable metadata of a stored object."""

    filename: str | None = Field(default=None, min_length=1, max_length=255)
    folder_id: uuid.UUID | None = None
    visibility: Visibility | None = None
    is_web_asset: bool | None = None
    asset_category: AssetCategory | None = None


class ShareCreateRequest(BaseModel):
    """Create an access grant for a stored object."""

    share_type: ShareType
    user_id: uuid.UUID | None = None
    role_id: uuid.UUID | None = None
    can_download: bool = True
    expires_in_hours: int | None = Field(default=None, ge=1, le=24 * 365)
    max_downloads: int | None = Field(default=None, ge=1)


class ShareOut(BaseModel):
    """A single access grant."""

    id: str
    object_id: str
    share_type: ShareType
    user_id: str | None = None
    user_name: str | None = None
    user_email: str | None = None
    role_id: str | None = None
    role_code: str | None = None
    role_name: str | None = None
    token: str | None = None
    share_url: str | None = None
    can_download: bool = True
    expires_at: datetime | None = None
    max_downloads: int | None = None
    download_count: int = 0
    revoked_at: datetime | None = None
    created_at: datetime | None = None
