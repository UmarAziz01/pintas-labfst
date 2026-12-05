"""Upload policy for object storage.

Single source of truth for what may be uploaded, how large it may be, and what
may be copied into the anonymously readable public bucket. The frontend mirrors
these numbers in `frontend/src/features/storage/utils/limits.ts`.
"""

from app.core.config import settings


def is_allowed_mime(content_type: str | None) -> bool:
    """Return True when `content_type` may be uploaded to the private bucket."""
    if not content_type:
        return False
    normalized = content_type.split(";")[0].strip().lower()
    return normalized in {m.lower() for m in settings.STORAGE_ALLOWED_MIME_TYPES}


def is_publishable_mime(content_type: str | None) -> bool:
    """Return True when `content_type` may be copied into the public bucket.

    The public bucket is readable by anyone, so the allowlist is deliberately
    narrower than the upload allowlist: raster images and PDF only.
    """
    if not content_type:
        return False
    normalized = content_type.split(";")[0].strip().lower()
    return normalized in {m.lower() for m in settings.STORAGE_PUBLISHABLE_MIME_TYPES}


def max_file_bytes() -> int:
    """Maximum accepted size of a single file, in bytes."""
    return settings.STORAGE_MAX_FILE_BYTES
