"""Object storage (MinIO / S3) wrapper with two access modes.

The platform uses two buckets with deliberately different access policies:

``PRIVATE_BUCKET`` (``S3_BUCKET_NAME``)
    Tenant-owned documents: issued letters and their attachments, practicum
    module PDFs, research outputs, sample receipts (F-06), avatars, and bulk
    import/export files. Nothing here is readable without a **presigned URL**
    that carries an expiry, so a leaked link stops working on its own.

``PUBLIC_BUCKET`` (``S3_PUBLIC_BUCKET_NAME``)
    Long-lived, shareable media: blog photos, portfolio assets, web assets
    (logo, favicon, illustration) and documentation media (video, audio,
    documents). Objects are readable through a **permanent URL** that never
    expires, so the same link can be embedded on a site or sent to anyone.

Both buckets live behind the same MinIO endpoint and credentials; only the
bucket policy differs. Public reads are restricted to ``s3:GetObject`` so the
bucket listing stays private.
"""

import hashlib
import json
from dataclasses import dataclass, field
from typing import Any

import boto3
from botocore.client import Config as BotoConfig
from botocore.exceptions import ClientError

from app.core.config import settings

#: Zero-byte marker written to an otherwise empty prefix so the folder shows up
#: in the MinIO console tree.
FOLDER_MARKER = ".keep"

#: Folder surat per layanan di halaman landing (10 layanan).
#: Tuple berisi ``(service_code, slug, nama)``. ``service_code`` memakai kode
#: jenis layanan pada modul pengajuan (``P``, ``PM``, ``PD``, ``PAL-EKS``, …)
#: supaya surat yang terbit dari sebuah pengajuan bisa langsung diarahkan ke
#: folder layanannya.
LETTER_SERVICE_FOLDERS: tuple[tuple[str, str, str], ...] = (
    ("P", "praktikum", "Praktikum"),
    ("PM", "penelitian-mahasiswa", "Penelitian Mahasiswa"),
    ("PMK", "penelitian-mahasiswa-kolektif", "Penelitian Mahasiswa Kolektif"),
    ("PD", "penelitian-dosen", "Penelitian Dosen"),
    ("PAL", "peminjaman-alat-lapangan", "Peminjaman Alat ke Lapangan"),
    ("K", "peminjaman-ruang", "Peminjaman Ruang & Fasilitas"),
    ("L", "izin-lembur", "Izin Lembur Individu"),
    ("LK", "izin-lembur-kolektif", "Izin Lembur Kolektif"),
    ("BL", "surat-bebas-tanggungan", "Surat Keterangan Bebas Tanggungan"),
    ("Z-P-EKS", "praktikum-eksternal", "Praktikum Eksternal"),
    ("Z-L-EKS", "penelitian-eksternal", "Penelitian Eksternal"),
    ("Z-UJI", "pengujian", "Pengujian"),
    ("Z-PAL-EKS", "peminjaman-alat-eksternal", "Peminjaman Alat Eksternal"),
)


def compute_sha256(data: bytes) -> str:
    """Compute hexadecimal SHA-256 checksum for uploaded file bytes."""
    return hashlib.sha256(data).hexdigest()


@dataclass(frozen=True, slots=True)
class StorageBucket:
    """A bucket plus its access mode."""

    name: str
    is_public: bool

    @property
    def access_mode(self) -> str:
        return "public-permanent" if self.is_public else "private-presigned"


@dataclass(frozen=True, slots=True)
class StorageFolder:
    """A logical folder (S3 prefix) inside a bucket."""

    bucket: str
    prefix: str
    description: str = ""


@dataclass(frozen=True, slots=True)
class StorageLayout:
    """The folder tree provisioned for the whole platform."""

    buckets: tuple[StorageBucket, ...] = field(default_factory=tuple)
    folders: tuple[StorageFolder, ...] = field(default_factory=tuple)

    def prefixes_for(self, bucket: str) -> list[str]:
        return [f.prefix for f in self.folders if f.bucket == bucket]


def _build_layout() -> StorageLayout:
    """Describe the buckets and folders provisioned for the platform."""
    private = settings.S3_BUCKET_NAME
    public = settings.S3_PUBLIC_BUCKET_NAME

    tenant_folders = (
        ("branding", "Logo organisasi & sumber aset kop surat"),
        ("letters", "PDF surat terbit & token QR"),
        ("letters/attachments", "Lampiran surat"),
        ("letters/templates", "Template surat DOCX"),
        *(("letters/" + slug, f"Surat {name}") for _, slug, name in LETTER_SERVICE_FOLDERS),
        ("letterheads", "Template & aset kop surat"),
        ("media", "Foto & dokumen media umum"),
        ("avatars", "Foto profil pengguna"),
        ("practicums", "Modul PDF praktikum"),
        ("practicums/items", "Foto & daftar alat standar praktikum"),
        ("research-outputs", "Logbook, artikel & sertifikat luaran penelitian"),
        ("samples", "Penerimaan sampel Form F-06"),
        ("imports", "Berkas import massal (CSV/XLSX)"),
        ("exports", "Hasil export tabel & laporan"),
    )

    system_folders = (
        ("system/platform", "Branding & aset platform"),
        ("system/templates", "Template surat bawaan"),
        ("system/seed", "Aset data awal sistem"),
    )

    public_folders = (
        ("blog", "Foto & cover artikel blog"),
        ("blog/attachments", "Lampiran artikel"),
        ("portfolio", "Aset portofolio"),
        ("portfolio/media", "Media pendukung portofolio"),
        ("web-assets", "Logo, favicon, ilustrasi & aset situs"),
        ("web-assets/platform", "Aset merek platform"),
        ("web-assets/tenants", "Logo publik tiap tenant"),
        ("docs", "Dokumentasi: PDF & Markdown"),
        ("docs/media", "Video & audio dokumentasi"),
        ("docs/embed", "Berkas untuk disematkan pada halaman"),
    )

    folders = tuple(
        StorageFolder(bucket=private, prefix=f"tenants/{{tenant_slug}}/{name}", description=desc)
        for name, desc in tenant_folders
    ) + tuple(
        StorageFolder(bucket=private, prefix=prefix, description=desc)
        for prefix, desc in system_folders
    ) + tuple(
        StorageFolder(bucket=public, prefix=prefix, description=desc)
        for prefix, desc in public_folders
    )

    buckets = (
        StorageBucket(name=private, is_public=False),
        StorageBucket(name=public, is_public=True),
    )
    return StorageLayout(buckets=buckets, folders=folders)


storage_layout = _build_layout()
PRIVATE_BUCKET = settings.S3_BUCKET_NAME
PUBLIC_BUCKET = settings.S3_PUBLIC_BUCKET_NAME


def _normalize_endpoint(url: str, use_ssl: bool) -> tuple[str, bool]:
    """Return a scheme-qualified endpoint URL and the matching `use_ssl` flag.

    MinIO is often deployed behind a hostname that is copied into `.env` without
    the scheme. boto3 rejects such a value, so default it to the scheme implied
    by `use_ssl`.
    """
    endpoint = url.strip().rstrip("/")
    if endpoint.startswith(("http://", "https://")):
        return endpoint, endpoint.startswith("https://")
    return f"{'https' if use_ssl else 'http'}://{endpoint}", use_ssl


class StorageClient:
    """S3 / MinIO object storage wrapper with presigned and permanent URL support."""

    def __init__(self) -> None:
        endpoint_url, use_ssl = _normalize_endpoint(settings.S3_ENDPOINT_URL, settings.S3_USE_SSL)
        public_endpoint_url, public_use_ssl = _normalize_endpoint(
            settings.S3_PUBLIC_ENDPOINT_URL, settings.S3_USE_SSL
        )

        client_kwargs: dict[str, Any] = {
            "service_name": "s3",
            "endpoint_url": endpoint_url,
            "aws_access_key_id": settings.S3_ACCESS_KEY,
            "aws_secret_access_key": settings.S3_SECRET_KEY,
            "region_name": settings.S3_REGION,
            "use_ssl": use_ssl,
            "config": BotoConfig(signature_version="s3v4"),
        }
        self._client = boto3.client(**client_kwargs)

        public_kwargs = dict(client_kwargs)
        public_kwargs["endpoint_url"] = public_endpoint_url
        public_kwargs["use_ssl"] = public_use_ssl
        self._public_client = boto3.client(**public_kwargs)

        self.bucket_name = settings.S3_BUCKET_NAME
        self.public_bucket_name = settings.S3_PUBLIC_BUCKET_NAME
        self.endpoint_url = endpoint_url
        self.public_endpoint_url = public_endpoint_url
        self.layout = storage_layout

    # ------------------------------------------------------------------ URLs

    @property
    def public_base_url(self) -> str:
        """Base URL that serves the public bucket over plain (non-signed) HTTP."""
        if settings.PUBLIC_ASSET_BASE_URL:
            return settings.PUBLIC_ASSET_BASE_URL.rstrip("/")
        return f"{self.public_endpoint_url}/{self.public_bucket_name}"

    def public_url(self, object_key: str) -> str:
        """Return a permanent, never-expiring URL for an object in the public bucket."""
        return f"{self.public_base_url}/{object_key.lstrip('/')}"

    def private_url(self, object_key: str) -> str:
        """Return the plain URL of a private object (still requires a signature to read)."""
        endpoint = self.endpoint_url
        return f"{endpoint}/{self.bucket_name}/{object_key.lstrip('/')}"

    # -------------------------------------------------------------- Buckets

    def ensure_bucket_exists(self, bucket: str | None = None, *, is_public: bool = False) -> bool:
        """Create a bucket if missing. Returns True when the bucket was created.

        Bucket publik selalu policies read-anonymous dipasang ulang di sini,
        bukan hanya saat bucket baru dibuat: server S3 bisa kehilangan policy
        (mis. karena bucket dibuat manual atau di-recreate), dan tanpa policy
        permintaan ``GetObject`` anonim akan ditolak dengan ``AccessDenied``
        padahal file privat tetap terbaca lewat presigned URL.
        """
        target = bucket or self.bucket_name
        created = False
        try:
            self._client.head_bucket(Bucket=target)
        except ClientError:
            self._client.create_bucket(Bucket=target)
            created = True
        if is_public and settings.STORAGE_PUBLIC_BUCKET_ENABLED:
            self.set_public_read_policy(target)
        return created

    def set_public_read_policy(self, bucket: str | None = None) -> None:
        """Allow anonymous `GetObject` on the bucket while keeping listing private."""
        target = bucket or self.public_bucket_name
        policy = {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Sid": "PublicReadObjectsOnly",
                    "Effect": "Allow",
                    "Principal": {"AWS": ["*"]},
                    "Action": ["s3:GetObject"],
                    "Resource": [f"arn:aws:s3:::{target}/*"],
                }
            ],
        }
        self._client.put_bucket_policy(Bucket=target, Policy=json.dumps(policy))

    def remove_public_read_policy(self, bucket: str | None = None) -> None:
        """Revoke anonymous read access from the bucket."""
        target = bucket or self.public_bucket_name
        self._client.delete_bucket_policy(Bucket=target)

    def bucket_exists(self, bucket: str | None = None) -> bool:
        target = bucket or self.bucket_name
        try:
            self._client.head_bucket(Bucket=target)
            return True
        except ClientError:
            return False

    def list_buckets(self) -> list[str]:
        return [b["Name"] for b in self._client.list_buckets().get("Buckets", [])]

    # ------------------------------------------------------------- Prefixes

    @staticmethod
    def tenant_prefix(tenant_slug: str, *parts: str) -> str:
        """Build `tenants/<slug>/<parts...>` prefix for tenant-scoped objects."""
        segments = ["tenants", tenant_slug.strip("/"), *[p.strip("/") for p in parts if p]]
        return "/".join(s for s in segments if s)

    def ensure_folder(self, prefix: str, *, bucket: str | None = None) -> str:
        """Create a zero-byte marker so the prefix appears as a folder in the console."""
        target = bucket or self.bucket_name
        marker_key = f"{prefix.rstrip('/')}/{FOLDER_MARKER}"
        if not settings.STORAGE_CREATE_FOLDER_MARKERS:
            return marker_key
        try:
            self._client.head_object(Bucket=target, Key=marker_key)
        except ClientError:
            self._client.put_object(Bucket=target, Key=marker_key, Body=b"")
        return marker_key

    def ensure_tenant_folders(self, tenant_slug: str) -> list[str]:
        """Provision every tenant-scoped folder for a tenant."""
        created: list[str] = []
        for folder in self.layout.folders:
            if "{tenant_slug}" not in folder.prefix:
                continue
            prefix = folder.prefix.format(tenant_slug=tenant_slug.strip("/"))
            self.ensure_folder(prefix)
            created.append(prefix)
        return created

    def list_objects(self, prefix: str = "", *, bucket: str | None = None) -> list[dict[str, Any]]:
        """List objects under a prefix (paginated, up to 1000 keys)."""
        target = bucket or self.bucket_name
        response = self._client.list_objects_v2(Bucket=target, Prefix=prefix)
        return response.get("Contents", [])

    # --------------------------------------------------------------- Upload

    def upload_bytes(
        self,
        object_key: str,
        data: bytes,
        *,
        content_type: str = "application/octet-stream",
        metadata: dict[str, str] | None = None,
        bucket: str | None = None,
    ) -> dict[str, Any]:
        """Upload raw bytes to MinIO/S3 and return key, size, and SHA-256 checksum."""
        target = bucket or self.bucket_name
        checksum = compute_sha256(data)
        extra_args: dict[str, Any] = {"ContentType": content_type}
        if metadata:
            extra_args["Metadata"] = metadata

        self._client.put_object(
            Bucket=target,
            Key=object_key,
            Body=data,
            **extra_args,
        )
        result = {
            "bucket": target,
            "object_key": object_key,
            "size_bytes": len(data),
            "sha256": checksum,
            "content_type": content_type,
        }
        if target == self.public_bucket_name:
            result["public_url"] = self.public_url(object_key)
        else:
            result["presigned_url"] = self.generate_presigned_download_url(
                object_key, bucket=target
            )
        return result

    # ----------------------------------------------------------- URL Signing

    def generate_presigned_download_url(
        self,
        object_key: str,
        *,
        expires_in: int | None = None,
        filename: str | None = None,
        bucket: str | None = None,
        disposition: str = "inline",
        content_type: str | None = None,
    ) -> str:
        """Generate a temporary presigned GET URL using the public S3 endpoint."""
        target = bucket or self.bucket_name
        params: dict[str, Any] = {
            "Bucket": target,
            "Key": object_key,
        }
        disposition_value: str | None
        if disposition == "attachment":
            disposition_value = (
                f'attachment; filename="{filename}"' if filename else "attachment"
            )
        else:
            disposition_value = f'inline; filename="{filename}"' if filename else None
        if disposition_value:
            params["ResponseContentDisposition"] = disposition_value
        if content_type:
            params["ResponseContentType"] = content_type
        return self._public_client.generate_presigned_url(
            "get_object",
            Params=params,
            ExpiresIn=expires_in or settings.PRESIGNED_URL_EXPIRE_SECONDS,
        )

    def generate_presigned_upload_url(
        self,
        object_key: str,
        *,
        content_type: str = "application/octet-stream",
        expires_in: int | None = None,
        bucket: str | None = None,
    ) -> str:
        """Generate a temporary presigned PUT URL for direct client upload."""
        target = bucket or self.bucket_name
        return self._public_client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": target,
                "Key": object_key,
                "ContentType": content_type,
            },
            ExpiresIn=expires_in or settings.PRESIGNED_URL_EXPIRE_SECONDS,
        )

    def delete_object(self, object_key: str, *, bucket: str | None = None) -> None:
        """Delete an object from MinIO/S3."""
        target = bucket or self.bucket_name
        self._client.delete_object(Bucket=target, Key=object_key)

    def read_bytes(self, object_key: str, *, bucket: str | None = None) -> bytes:
        """Read an object's contents into memory.

        Used when a stored file has to be embedded into another document —
        for example a DOCX letter template or a signature image.
        """
        target = bucket or self.bucket_name
        response = self._client.get_object(Bucket=target, Key=object_key)
        try:
            return response["Body"].read()
        finally:
            body = response.get("Body")
            close = getattr(body, "close", None)
            if callable(close):
                close()

    def copy_object(
        self,
        source_key: str,
        destination_key: str,
        *,
        source_bucket: str | None = None,
        destination_bucket: str | None = None,
        content_type: str | None = None,
        metadata: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        """Copy an object between buckets without streaming bytes through this process.

        Used to publish a private object into the anonymously readable public
        bucket while keeping the private original as the master copy.
        """
        src_bucket = source_bucket or self.bucket_name
        dst_bucket = destination_bucket or self.public_bucket_name
        extra_args: dict[str, Any] = {
            "CopySource": {"Bucket": src_bucket, "Key": source_key},
        }
        if content_type:
            extra_args["ContentType"] = content_type
        if metadata:
            extra_args["Metadata"] = metadata
        self._client.copy_object(Bucket=dst_bucket, Key=destination_key, **extra_args)
        return {
            "bucket": dst_bucket,
            "object_key": destination_key,
            "public_url": self.public_url(destination_key),
        }

    def upload_fileobj(
        self,
        fileobj: Any,
        object_key: str,
        *,
        content_type: str = "application/octet-stream",
        metadata: dict[str, str] | None = None,
        bucket: str | None = None,
    ) -> dict[str, Any]:
        """Stream a file-like object to MinIO/S3 without buffering it fully in memory."""
        target = bucket or self.bucket_name
        extra_args: dict[str, Any] = {"ContentType": content_type}
        if metadata:
            extra_args["Metadata"] = metadata
        self._client.upload_fileobj(fileobj, target, object_key, ExtraArgs=extra_args)
        return {"bucket": target, "object_key": object_key, "content_type": content_type}

    def object_exists(self, object_key: str, *, bucket: str | None = None) -> bool:
        target = bucket or self.bucket_name
        try:
            self._client.head_object(Bucket=target, Key=object_key)
            return True
        except ClientError:
            return False


storage_client = StorageClient()
