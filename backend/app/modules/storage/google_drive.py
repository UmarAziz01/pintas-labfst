"""Klien Google Drive REST API (v3) tanpa dependensi google-api-python-client.

Integrasi memakai token OAuth2 yang disimpan per tenant. Token dapat berupa:

* ``access_token`` — langsung dipakai apa adanya.
* ``refresh_token`` — ditukar menjadi access token baru setiap kedaluwarsa.

Pemakaian token mentah (bearer) membuat modul ini tetap memakai ``httpx``
yang sudah ada di proyek, tanpa menambah dependensi baru.
"""

import json
import uuid
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import settings

DRIVE_API = "https://www.googleapis.com/drive/v3"
DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3"
OAUTH_TOKEN_API = "https://oauth2.googleapis.com/token"

FOLDER_MIME = "application/vnd.google-apps.folder"


class GoogleDriveError(RuntimeError):
    """Permintaan ke Google Drive ditolak atau gagal."""


@dataclass
class DriveFile:
    """Ringkasan berkas di Drive."""

    id: str
    name: str
    mime_type: str
    size: int | None = None
    modified_time: str | None = None
    web_view_link: str | None = None

    @property
    def is_folder(self) -> bool:
        return self.mime_type == FOLDER_MIME


class GoogleDriveClient:
    """Pembungkus tipis atas endpoint Drive yang dipakai modul storage."""

    def __init__(
        self,
        token: str,
        *,
        refresh_token: str = "",
        client_id: str = "",
        client_secret: str = "",
        timeout: float | None = None,
    ) -> None:
        self._token = token.strip()
        self._refresh_token = refresh_token.strip()
        self._client_id = client_id
        self._client_secret = client_secret
        self._timeout = timeout or float(settings.GOOGLE_DRIVE_TIMEOUT_SECONDS)

    # ---------------------------------------------------------------- token

    async def _access_token(self, client: httpx.AsyncClient) -> str:
        """Pakai token langsung, atau tukar refresh token jadi access token."""
        if not self._refresh_token:
            if not self._token:
                raise GoogleDriveError("Token Google Drive belum dikonfigurasi.")
            return self._token

        response = await client.post(
            OAUTH_TOKEN_API,
            data={
                "grant_type": "refresh_token",
                "refresh_token": self._refresh_token,
                "client_id": self._client_id,
                "client_secret": self._client_secret,
            },
        )
        if response.status_code >= 400:
            raise GoogleDriveError(
                f"Refresh token Google Drive ditolak ({response.status_code}). "
                "Hubungkan ulang akun Google."
            )
        payload = response.json()
        access_token = payload.get("access_token")
        if not access_token:
            raise GoogleDriveError("Google Drive tidak mengembalikan access token.")
        return str(access_token)

    # ------------------------------------------------------------- requests

    async def _request(
        self,
        method: str,
        url: str,
        *,
        client: httpx.AsyncClient,
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
        content: bytes | None = None,
        headers: dict[str, str] | None = None,
    ) -> Any:
        token = await self._access_token(client)
        request_headers = {"Authorization": f"Bearer {token}", **(headers or {})}
        try:
            response = await client.request(
                method,
                url,
                params=params,
                json=json_body,
                content=content,
                headers=request_headers,
            )
        except httpx.HTTPError as exc:  # pragma: no cover - network failure
            raise GoogleDriveError(f"Gagal menghubungi Google Drive: {exc}") from exc

        if response.status_code >= 400:
            raise GoogleDriveError(self._error_message(response))
        if response.status_code == 204 or not response.content:
            return None
        try:
            return response.json()
        except json.JSONDecodeError:  # pragma: no cover - respons non-JSON
            raise GoogleDriveError("Respons Google Drive tidak dapat dibaca.")

    @staticmethod
    def _error_message(response: httpx.Response) -> str:
        try:
            payload = response.json()
        except json.JSONDecodeError:
            return f"Google Drive menolak permintaan ({response.status_code})."
        error = payload.get("error")
        if isinstance(error, dict):
            message = error.get("message") or error.get("status") or ""
            return f"Google Drive: {message}".strip()
        return f"Google Drive menolak permintaan ({response.status_code})."

    # -------------------------------------------------------------- queries

    async def about(self, client: httpx.AsyncClient) -> dict[str, Any]:
        """Identitas akun yang dipakai token (dipakai untuk validasi koneksi)."""
        payload = await self._request(
            "GET",
            f"{DRIVE_API}/about",
            client=client,
            params={"fields": "user,storageQuota"},
        )
        return payload or {}

    async def list_children(
        self, client: httpx.AsyncClient, parent_id: str
    ) -> list[DriveFile]:
        """Daftar berkas & folder di dalam satu folder Drive."""
        if not parent_id:
            return []
        files: list[DriveFile] = []
        page_token: str | None = None
        while True:
            params: dict[str, Any] = {
                "q": f"'{parent_id}' in parents and trashed = false",
                "fields": "nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink)",
                "pageSize": 200,
                "supportsAllDrives": "true",
                "includeItemsFromAllDrives": "true",
            }
            if page_token:
                params["pageToken"] = page_token
            payload = await self._request("GET", f"{DRIVE_API}/files", client=client, params=params)
            payload = payload or {}
            for item in payload.get("files", []):
                files.append(
                    DriveFile(
                        id=item["id"],
                        name=item.get("name", ""),
                        mime_type=item.get("mimeType", ""),
                        size=int(item["size"]) if item.get("size") else None,
                        modified_time=item.get("modifiedTime"),
                        web_view_link=item.get("webViewLink"),
                    )
                )
            page_token = payload.get("nextPageToken")
            if not page_token:
                break
        return files

    async def find_child_folder(
        self, client: httpx.AsyncClient, parent_id: str, name: str
    ) -> DriveFile | None:
        """Cari folder dengan nama persis di dalam folder induk."""
        for item in await self.list_children(client, parent_id):
            if item.is_folder and item.name == name:
                return item
        return None

    # ------------------------------------------------------------ mutations

    async def create_folder(
        self, client: httpx.AsyncClient, name: str, parent_id: str
    ) -> DriveFile:
        """Buat folder baru di dalam folder induk."""
        body: dict[str, Any] = {"name": name, "mimeType": FOLDER_MIME}
        if parent_id:
            body["parents"] = [parent_id]
        payload = await self._request(
            "POST",
            f"{DRIVE_API}/files",
            client=client,
            json_body=body,
            params={"fields": "id,name,mimeType,webViewLink"},
        )
        payload = payload or {}
        return DriveFile(
            id=payload["id"],
            name=payload.get("name", name),
            mime_type=payload.get("mimeType", FOLDER_MIME),
            web_view_link=payload.get("webViewLink"),
        )

    async def ensure_folder(
        self, client: httpx.AsyncClient, name: str, parent_id: str
    ) -> DriveFile:
        """Ambil folder bila ada, buat bila belum."""
        existing = await self.find_child_folder(client, parent_id, name)
        if existing is not None:
            return existing
        return await self.create_folder(client, name, parent_id)

    async def upload_file(
        self,
        client: httpx.AsyncClient,
        *,
        name: str,
        data: bytes,
        mime_type: str,
        parent_id: str,
    ) -> DriveFile:
        """Unggah satu berkas ke folder Drive (multipart upload)."""
        boundary = uuid.uuid4().hex
        metadata = {"name": name}
        if parent_id:
            metadata["parents"] = [parent_id]
        body = b"".join(
            [
                f"--{boundary}\r\n".encode(),
                b"Content-Type: application/json; charset=UTF-8\r\n\r\n",
                json.dumps(metadata).encode(),
                f"\r\n--{boundary}\r\n".encode(),
                f"Content-Type: {mime_type}\r\n\r\n".encode(),
                data,
                f"\r\n--{boundary}--\r\n".encode(),
            ]
        )
        payload = await self._request(
            "POST",
            f"{DRIVE_UPLOAD_API}/files",
            client=client,
            params={"uploadType": "multipart", "fields": "id,name,mimeType,webViewLink"},
            content=body,
            headers={
                "Content-Type": f"multipart/related; boundary={boundary}",
                "Content-Length": str(len(body)),
            },
        )
        payload = payload or {}
        return DriveFile(
            id=payload["id"],
            name=payload.get("name", name),
            mime_type=payload.get("mimeType", mime_type),
            size=len(data),
            web_view_link=payload.get("webViewLink"),
        )

    async def delete_file(self, client: httpx.AsyncClient, file_id: str) -> None:
        """Hapus berkas dari Drive."""
        await self._request("DELETE", f"{DRIVE_API}/files/{file_id}", client=client)

    async def download_file(self, client: httpx.AsyncClient, file_id: str) -> bytes:
        """Unduh isi berkas Drive."""
        token = await self._access_token(client)
        try:
            response = await client.get(
                f"{DRIVE_API}/files/{file_id}",
                params={"alt": "media"},
                headers={"Authorization": f"Bearer {token}"},
            )
        except httpx.HTTPError as exc:  # pragma: no cover - network failure
            raise GoogleDriveError(f"Gagal mengunduh dari Google Drive: {exc}") from exc
        if response.status_code >= 400:
            raise GoogleDriveError(self._error_message(response))
        return response.content
