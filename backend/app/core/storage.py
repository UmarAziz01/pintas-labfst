import hashlib
from typing import Any

import boto3
from botocore.client import Config as BotoConfig
from botocore.exceptions import ClientError

from app.core.config import settings


def compute_sha256(data: bytes) -> str:
    """Compute hexadecimal SHA-256 checksum for uploaded file bytes."""
    return hashlib.sha256(data).hexdigest()


class StorageClient:
    """S3 / MinIO object storage wrapper with presigned URL support."""

    def __init__(self) -> None:
        client_kwargs: dict[str, Any] = {
            "service_name": "s3",
            "endpoint_url": settings.S3_ENDPOINT_URL,
            "aws_access_key_id": settings.S3_ACCESS_KEY,
            "aws_secret_access_key": settings.S3_SECRET_KEY,
            "region_name": settings.S3_REGION,
            "use_ssl": settings.S3_USE_SSL,
            "config": BotoConfig(signature_version="s3v4"),
        }
        self._client = boto3.client(**client_kwargs)

        public_kwargs = dict(client_kwargs)
        public_kwargs["endpoint_url"] = settings.S3_PUBLIC_ENDPOINT_URL
        self._public_client = boto3.client(**public_kwargs)
        self.bucket_name = settings.S3_BUCKET_NAME

    def ensure_bucket_exists(self) -> None:
        """Create the configured S3 bucket if it does not already exist."""
        try:
            self._client.head_bucket(Bucket=self.bucket_name)
        except ClientError:
            self._client.create_bucket(Bucket=self.bucket_name)

    def upload_bytes(
        self,
        object_key: str,
        data: bytes,
        *,
        content_type: str = "application/octet-stream",
        metadata: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        """Upload raw bytes to MinIO/S3 and return key, size, and SHA-256 checksum."""
        checksum = compute_sha256(data)
        extra_args: dict[str, Any] = {"ContentType": content_type}
        if metadata:
            extra_args["Metadata"] = metadata

        self._client.put_object(
            Bucket=self.bucket_name,
            Key=object_key,
            Body=data,
            **extra_args,
        )
        return {
            "bucket": self.bucket_name,
            "object_key": object_key,
            "size_bytes": len(data),
            "sha256": checksum,
            "content_type": content_type,
        }

    def generate_presigned_download_url(
        self,
        object_key: str,
        *,
        expires_in: int | None = None,
        filename: str | None = None,
    ) -> str:
        """Generate a temporary presigned GET URL using the public S3 endpoint."""
        params: dict[str, Any] = {
            "Bucket": self.bucket_name,
            "Key": object_key,
        }
        if filename:
            params["ResponseContentDisposition"] = f'inline; filename="{filename}"'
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
    ) -> str:
        """Generate a temporary presigned PUT URL for direct client upload."""
        return self._public_client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": self.bucket_name,
                "Key": object_key,
                "ContentType": content_type,
            },
            ExpiresIn=expires_in or settings.PRESIGNED_URL_EXPIRE_SECONDS,
        )

    def delete_object(self, object_key: str) -> None:
        """Delete an object from MinIO/S3."""
        self._client.delete_object(Bucket=self.bucket_name, Key=object_key)


storage_client = StorageClient()
