"""Sinkronisasi folder storage ke Google Drive.

Alur sinkronisasi:

1. Folder yang ditandai ``sync_to_drive`` disalin ke tree folder Drive dengan
   struktur yang sama (nama folder sama, anak tetap anak).
2. Berkas di dalam folder itu diunggah ke Drive bila belum punya
   ``drive_file_id``.
3. Pemetaan folder/berkas disimpan di baris ``storage_folders`` dan
   ``storage_objects`` sehingga sinkronisasi berikutnya hanya memproses
   berkas baru.

Token Drive disimpan per tenant (``storage_drive_connections``). Bila tenant
belum punya token, token global dari env (`GOOGLE_DRIVE_TOKEN`) dipakai sebagai
fallback.
"""

import logging
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.exceptions import BadRequestError, NotFoundError
from app.core.config import settings
from app.core.storage import storage_client
from app.modules.storage.google_drive import GoogleDriveClient, GoogleDriveError
from app.modules.storage.models import StorageDriveConnection, StorageFolder, StorageObject
from app.modules.storage.repository import StorageRepository

logger = logging.getLogger(__name__)

#: Nama folder yang dibuat di root Drive bila tenant belum punya folder akar.
DEFAULT_ROOT_FOLDER_NAME = "Pintas Lab FST"


class DriveService:
    """ Orkestrasi integrasi Google Drive untuk satu tenant."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = StorageRepository(db)

    # ------------------------------------------------------------- status

    async def status(self, tenant_id: uuid.UUID) -> dict[str, Any]:
        """Ringkasan koneksi Drive tenant beserta hasil sinkronisasi terakhir."""
        connection = await self.repo.get_drive_connection(tenant_id)
        env_token = settings.GOOGLE_DRIVE_TOKEN.strip()
        connected = bool(connection) or bool(env_token)
        return {
            "enabled": settings.GOOGLE_DRIVE_ENABLED,
            "connected": connected,
            "token_source": (
                "tenant" if connection else ("environment" if env_token else None)
            ),
            "account_email": connection.account_email if connection else None,
            "root_folder_id": (
                connection.root_folder_id
                if connection and connection.root_folder_id
                else settings.GOOGLE_DRIVE_ROOT_FOLDER_ID or None
            ),
            "last_sync_at": (
                connection.last_sync_at.isoformat()
                if connection and connection.last_sync_at
                else None
            ),
            "synced_folders": await self.repo.count_drive_synced_folders(tenant_id),
            "synced_objects": await self.repo.count_drive_synced_objects(tenant_id),
        }

    # ----------------------------------------------------------- connect

    async def connect(
        self,
        tenant_id: uuid.UUID,
        *,
        token: str,
        refresh_token: str | None = None,
        root_folder_id: str | None = None,
    ) -> dict[str, Any]:
        """Validasi token lalu menyimpan koneksi Drive milik tenant."""
        self._assert_enabled()
        if not token.strip() and not (refresh_token or "").strip():
            raise BadRequestError("Token Google Drive wajib diisi.")

        client = self._client(token, refresh_token or "")
        try:
            async with httpx.AsyncClient(timeout=settings.GOOGLE_DRIVE_TIMEOUT_SECONDS) as http:
                about = await client.about(http)
                root_id = root_folder_id or settings.GOOGLE_DRIVE_ROOT_FOLDER_ID or ""
                if not root_id:
                    root = await client.ensure_folder(http, DEFAULT_ROOT_FOLDER_NAME, "")
                    root_id = root.id
        except GoogleDriveError as exc:
            raise BadRequestError(str(exc)) from exc

        user = about.get("user") or {}
        connection = await self.repo.upsert_drive_connection(
            tenant_id,
            access_token=token.strip(),
            refresh_token=(refresh_token or "").strip() or None,
            root_folder_id=root_id or None,
            account_email=user.get("emailAddress"),
        )
        await self.db.flush()
        return {
            "connected": True,
            "account_email": connection.account_email,
            "root_folder_id": connection.root_folder_id,
        }

    async def disconnect(self, tenant_id: uuid.UUID) -> dict[str, Any]:
        """Lepaskan koneksi Drive tenant (berkas di Drive tidak dihapus)."""
        await self.repo.delete_drive_connection(tenant_id)
        return {"connected": False}

    # -------------------------------------------------------------- sync

    async def sync(
        self,
        tenant_id: uuid.UUID,
        *,
        folder_ids: list[uuid.UUID] | None = None,
        force: bool = False,
    ) -> dict[str, Any]:
        """Salin folder bertanda ``sync_to_drive`` (dan turunannya) ke Drive."""
        self._assert_enabled()
        connection = await self._resolve_connection(tenant_id)
        client = self._client(connection.access_token, connection.refresh_token or "")

        folders = await self.repo.list_folders(tenant_id)
        targets = self._collect_sync_targets(folders, folder_ids)

        uploaded = 0
        skipped = 0
        failed = 0
        synced_folders = 0

        try:
            async with httpx.AsyncClient(timeout=settings.GOOGLE_DRIVE_TIMEOUT_SECONDS) as http:
                for folder in targets:
                    try:
                        drive_folder = await self._ensure_drive_folder(
                            http, client, folder, connection.root_folder_id or ""
                        )
                        synced_folders += 1
                        for obj in await self.repo.list_all_objects_in_folder(
                            tenant_id, folder.id
                        ):
                            if obj.drive_file_id and not force:
                                skipped += 1
                                continue
                            try:
                                if obj.drive_file_id:
                                    await client.delete_file(http, obj.drive_file_id)
                                data = storage_client.read_bytes(
                                    obj.object_key, bucket=obj.bucket
                                )
                                drive_file = await client.upload_file(
                                    http,
                                    name=obj.filename,
                                    data=data,
                                    mime_type=obj.content_type,
                                    parent_id=drive_folder.id,
                                )
                                obj.drive_file_id = drive_file.id
                                obj.drive_synced_at = datetime.now(UTC)
                                uploaded += 1
                            except GoogleDriveError as exc:
                                failed += 1
                                logger.warning(
                                    "Gagal sinkronkan berkas %s ke Drive: %s", obj.filename, exc
                                )
                    except GoogleDriveError as exc:
                        failed += 1
                        logger.warning(
                            "Gagal sinkronkan folder %s ke Drive: %s", folder.name, exc
                        )
        except GoogleDriveError as exc:
            raise BadRequestError(str(exc)) from exc

        connection.last_sync_at = datetime.now(UTC)
        await self.db.flush()
        return {
            "uploaded": uploaded,
            "skipped": skipped,
            "failed": failed,
            "folders": synced_folders,
            "last_sync_at": connection.last_sync_at.isoformat(),
        }

    async def unlink_object(self, tenant_id: uuid.UUID, object_id: uuid.UUID) -> dict[str, Any]:
        """Lepas berkas dari Drive (berkas Drive ikut dihapus)."""
        obj = await self.repo.get_object(tenant_id, object_id)
        if obj is None:
            raise NotFoundError("Berkas tidak ditemukan.")
        if not obj.drive_file_id:
            return {"id": str(obj.id), "drive_file_id": None}

        connection = await self._resolve_connection(tenant_id)
        client = self._client(connection.access_token, connection.refresh_token or "")
        try:
            async with httpx.AsyncClient(timeout=settings.GOOGLE_DRIVE_TIMEOUT_SECONDS) as http:
                await client.delete_file(http, obj.drive_file_id)
        except GoogleDriveError as exc:
            raise BadRequestError(str(exc)) from exc

        obj.drive_file_id = None
        obj.drive_synced_at = None
        await self.db.flush()
        return {"id": str(obj.id), "drive_file_id": None}

    # ----------------------------------------------------------- helpers

    def _assert_enabled(self) -> None:
        if not settings.GOOGLE_DRIVE_ENABLED:
            raise BadRequestError("Integrasi Google Drive dinonaktifkan pada konfigurasi server.")

    def _client(self, token: str, refresh_token: str) -> GoogleDriveClient:
        return GoogleDriveClient(
            token,
            refresh_token=refresh_token,
            client_id=settings.GOOGLE_DRIVE_CLIENT_ID,
            client_secret=settings.GOOGLE_DRIVE_CLIENT_SECRET,
        )

    async def _resolve_connection(self, tenant_id: uuid.UUID) -> StorageDriveConnection:
        """Ambil koneksi tenant; bila tidak ada, pakai token global dari env."""
        connection = await self.repo.get_drive_connection(tenant_id)
        if connection is not None:
            return connection
        env_token = settings.GOOGLE_DRIVE_TOKEN.strip()
        if not env_token:
            raise BadRequestError(
                "Belum ada koneksi Google Drive. Hubungkan akun terlebih dahulu."
            )
        return await self.repo.upsert_drive_connection(
            tenant_id,
            access_token=env_token,
            refresh_token=settings.GOOGLE_DRIVE_REFRESH_TOKEN.strip() or None,
            root_folder_id=settings.GOOGLE_DRIVE_ROOT_FOLDER_ID.strip() or None,
        )

    @staticmethod
    def _collect_sync_targets(
        folders: list[StorageFolder], folder_ids: list[uuid.UUID] | None
    ) -> list[StorageFolder]:
        """Pilih folder yang perlu disinkronkan beserta seluruh turunannya.

        Bila ``folder_ids`` diberikan, hanya folder tersebut (dan anak-anaknya)
        yang diproses; bila tidak, semua folder bertanda ``sync_to_drive``.
        """
        by_parent: dict[uuid.UUID | None, list[StorageFolder]] = {}
        for folder in folders:
            by_parent.setdefault(folder.parent_id, []).append(folder)

        def descendants(folder: StorageFolder) -> list[StorageFolder]:
            collected = [folder]
            for child in by_parent.get(folder.id, []):
                collected.extend(descendants(child))
            return collected

        if folder_ids:
            wanted = {folder.id for folder in folders if folder.id in set(folder_ids)}
            targets: list[StorageFolder] = []
            for folder in folders:
                if folder.id in wanted:
                    targets.extend(descendants(folder))
        else:
            # Folder bertanda ikut serta seluruh turunannya: struktur di Drive
            # mengikuti hierarki folder SIMLAB.
            targets = []
            for folder in folders:
                if folder.sync_to_drive:
                    targets.extend(descendants(folder))

        seen: set[uuid.UUID] = set()
        unique: list[StorageFolder] = []
        for folder in targets:
            if folder.id in seen:
                continue
            seen.add(folder.id)
            unique.append(folder)
        return unique

    async def _ensure_drive_folder(
        self,
        http: httpx.AsyncClient,
        client: GoogleDriveClient,
        folder: StorageFolder,
        root_folder_id: str,
    ) -> Any:
        """Buat/pakai folder Drive untuk folder storage ini (struktur sama).

        Ancestor ensured lebih dulu supaya folder anak tetap menjadi anak
        folder induknya di Drive.
        """
        parent_id = root_folder_id
        if folder.parent_id is not None:
            parent = await self.repo.get_folder(folder.tenant_id, folder.parent_id)
            if parent is not None:
                parent_drive = await self._ensure_drive_folder(
                    http, client, parent, root_folder_id
                )
                parent_id = parent_drive.id
        drive_folder = await client.ensure_folder(http, folder.name, parent_id)
        folder.drive_folder_id = drive_folder.id
        return drive_folder
