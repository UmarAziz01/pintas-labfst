"""Provision the MinIO buckets and folder tree used by the platform.

Run from the ``backend/`` directory:

    python scripts/bootstrap_minio.py                 # buckets + static folders
    python scripts/bootstrap_minio.py --tenant uinsa  # + folders for a tenant
    python scripts/bootstrap_minio.py --dry-run       # show plan without changes

The script is idempotent: running it again only fills in what is missing.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import settings  # noqa: E402
from app.core.storage import PRIVATE_BUCKET, PUBLIC_BUCKET, storage_client, storage_layout  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Bootstrap MinIO buckets and folders.")
    parser.add_argument(
        "--tenant",
        action="append",
        default=[],
        dest="tenants",
        help="Tenant slug to provision folders for (repeatable).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print what would be created without changing anything.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    print("MinIO bootstrap")
    print(f"  endpoint        : {settings.S3_ENDPOINT_URL}")
    print(f"  public endpoint : {settings.S3_PUBLIC_ENDPOINT_URL}")
    print(f"  private bucket  : {PRIVATE_BUCKET}  (presigned only)")
    print(f"  public bucket   : {PUBLIC_BUCKET}  (permanent URL)")
    public_policy = "enabled" if settings.STORAGE_PUBLIC_BUCKET_ENABLED else "disabled"
    print(f"  public policy   : {public_policy}")
    print()

    existing = set(storage_client.list_buckets())
    changed = False

    for bucket in storage_layout.buckets:
        if bucket.name in existing:
            print(f"  [skip] bucket {bucket.name} already exists ({bucket.access_mode})")
        elif args.dry_run:
            print(f"  [plan] create bucket {bucket.name} ({bucket.access_mode})")
        else:
            storage_client.ensure_bucket_exists(bucket.name, is_public=bucket.is_public)
            changed = True
            print(f"  [ok]   created bucket {bucket.name} ({bucket.access_mode})")

    if (
        settings.STORAGE_PUBLIC_BUCKET_ENABLED
        and not args.dry_run
        and (PUBLIC_BUCKET in existing or changed)
    ):
        storage_client.set_public_read_policy(PUBLIC_BUCKET)
        print(f"  [ok]   applied public GetObject policy on {PUBLIC_BUCKET}")

    print()
    for bucket in storage_layout.buckets:
        print(f"  {bucket.name} ({bucket.access_mode})")
        for prefix in storage_layout.prefixes_for(bucket.name):
            if "{tenant_slug}" in prefix:
                continue
            exists = storage_client.object_exists(
                f"{prefix.rstrip('/')}/.keep", bucket=bucket.name
            )
            if exists:
                print(f"    [skip] {prefix}/")
                continue
            if args.dry_run:
                print(f"    [plan] {prefix}/")
                continue
            storage_client.ensure_folder(prefix, bucket=bucket.name)
            changed = True
            print(f"    [ok]   {prefix}/")

    for slug in args.tenants:
        print(f"  tenant: {slug}")
        if args.dry_run:
            for prefix in storage_layout.prefixes_for(PRIVATE_BUCKET):
                if "{tenant_slug}" in prefix:
                    print(f"    [plan] {prefix.format(tenant_slug=slug)}/")
            continue
        for prefix in storage_client.ensure_tenant_folders(slug):
            changed = True
            print(f"    [ok]   {prefix}/")

    print()
    print(f"  public base url  : {storage_client.public_base_url}")
    print("  example permanent link:")
    print(f"    {storage_client.public_base_url}/blog/cover.jpg")
    print("  example presigned link (private bucket):")
    print(
        "    "
        + storage_client.generate_presigned_download_url(
            f"tenants/{args.tenants[0] if args.tenants else '<slug>'}/letters/surat.pdf"
        )
    )

    if args.dry_run:
        print("\nDry run: nothing was changed.")
    else:
        print("\nDone." + (" (changes applied)" if changed else " (already up to date)"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
