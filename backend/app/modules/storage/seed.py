"""Provisioning of the per-tenant storage folder tree.

Each tenant gets a fixed set of system folders mirroring the prefixes that
`app/core/storage.py` provisions in MinIO, plus a `web-assets` home for the
private master copy of site imagery.
"""

import logging
import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.storage import LETTER_SERVICE_FOLDERS, storage_client
from app.modules.storage.models import StorageFolder

logger = logging.getLogger(__name__)

#: (relative path, display name, category). Parent folders are derived from the
#: path so the tree stays in sync with the prefix layout.
SYSTEM_FOLDER_SPECS: tuple[tuple[str, str, str], ...] = (
    ("branding", "Branding", "branding"),
    ("letters", "Surat", "letters"),
    ("letters/attachments", "Lampiran Surat", "letters"),
    ("letters/templates", "Template Surat", "letters"),
    # Satu folder per layanan di halaman landing (10 layanan).
    *(("letters/" + slug, name, "letters") for _, slug, name in LETTER_SERVICE_FOLDERS),
    ("letterheads", "Kop Surat", "letterheads"),
    ("media", "Media", "media"),
    ("avatars", "Avatar", "avatars"),
    ("practicums", "Praktikum", "practicums"),
    ("practicums/items", "Alat & Modul Praktikum", "practicums"),
    ("research-outputs", "Luaran Penelitian", "research_outputs"),
    ("service-request-uploads", "Unggahan Pengajuan", "service_requests"),
    ("samples", "Sampel", "samples"),
    ("imports", "Import", "imports"),
    ("exports", "Export", "exports"),
    ("web-assets", "Aset Web", "web_assets"),
)

#: Folder category whose objects are treated as site imagery.
WEB_ASSET_CATEGORY = "web_assets"


def slugify_segment(segment: str) -> str:
    """Turn a path segment into a URL-safe folder slug."""
    slug = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in segment.strip().lower())
    while "--" in slug:
        slug = slug.replace("--", "-")
    return slug.strip("-") or "folder"


async def ensure_system_folders(
    session: AsyncSession,
    tenant_id: uuid.UUID,
    tenant_slug: str,
) -> list[StorageFolder]:
    """Idempotently create the tenant's system folders and return them.

    Folders are matched by tenant, parent and slug so re-running the function
    for an existing tenant reuses the rows it already has.
    """
    existing = (
        (
            await session.execute(
                select(StorageFolder).where(
                    StorageFolder.tenant_id == tenant_id,
                    StorageFolder.deleted_at.is_(None),
                )
            )
        )
        .scalars()
        .all()
    )
    by_path: dict[tuple[uuid.UUID | None, str], StorageFolder] = {}
    for folder in existing:
        by_path[(folder.parent_id, folder.slug)] = folder

    leaves: list[StorageFolder] = []
    for relative_path, display_name, category in SYSTEM_FOLDER_SPECS:
        parts = [p for p in relative_path.split("/") if p]
        parent_id: uuid.UUID | None = None
        node: StorageFolder | None = None
        for depth, part in enumerate(parts):
            is_leaf = depth == len(parts) - 1
            slug = slugify_segment(part)
            node = by_path.get((parent_id, slug))
            if node is None:
                prefix = storage_client.tenant_prefix(tenant_slug, *parts[: depth + 1])
                node = StorageFolder(
                    tenant_id=tenant_id,
                    parent_id=parent_id,
                    name=display_name if is_leaf else part.replace("-", " ").title(),
                    slug=slug,
                    category=category,
                    prefix=prefix,
                    is_system=True,
                    is_web_asset=category == WEB_ASSET_CATEGORY,
                    default_visibility="private",
                )
                session.add(node)
                await session.flush()
                by_path[(parent_id, slug)] = node
            parent_id = node.id
        if node is not None:
            leaves.append(node)

    await session.flush()
    return leaves


async def ensure_tenant_storage(
    session: AsyncSession,
    tenant_id: uuid.UUID,
    tenant_slug: str,
) -> list[StorageFolder]:
    """Make sure the tenant has both its MinIO prefixes and its folder rows.

    The MinIO markers are only written the first time the tenant is seen, so
    repeat calls cost a single SELECT.
    """
    count_stmt = select(func.count()).select_from(StorageFolder).where(
        StorageFolder.tenant_id == tenant_id
    )
    if (await session.execute(count_stmt)).scalar_one() == 0 and (
        settings.STORAGE_CREATE_FOLDER_MARKERS
    ):
        try:
            storage_client.ensure_tenant_folders(tenant_slug)
        except Exception:  # pragma: no cover - storage outage must not block browsing
            logger.warning("Could not ensure MinIO folders for tenant %s", tenant_slug)
    return await ensure_system_folders(session, tenant_id, tenant_slug)
