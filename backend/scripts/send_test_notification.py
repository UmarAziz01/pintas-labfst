"""Kirim notifikasi uji ke pengguna tertentu.

Dipakai untuk memeriksa alur notifikasi: in-app (SSE), email, dan Web Push.

Contoh::

    # Semua pengguna pada satu tenant
    python scripts/send_test_notification.py --tenant fst-uinsa

    # Pengguna tertentu
    python scripts/send_test_notification.py --tenant fst-uinsa --user radinal

    # Kirim email uji juga
    python scripts/send_test_notification.py --tenant fst-uinsa --user radinal --email
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

# Supaya modul ``app`` bisa diimpor ketika skrip dijalankan dari mana saja.
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import app.main  # noqa: E402,F401  — mendaftarkan seluruh model ke metadata
from app.core.database import async_session_maker  # noqa: E402
from app.modules.notifications.service import NotificationService  # noqa: E402
from app.modules.tenants.models import Tenant  # noqa: E402
from app.modules.users.models import TenantMember, User  # noqa: E402
from sqlalchemy import select  # noqa: E402


async def run(
    tenant_slug: str,
    usernames: list[str] | None,
    send_email: bool,
) -> int:
    """Kirim notifikasi uji. mengembalikan jumlah penerima yang berhasil."""
    async with async_session_maker() as db:
        tenant = (
            await db.execute(select(Tenant).where(Tenant.slug == tenant_slug))
        ).scalar_one_or_none()
        if tenant is None:
            print(f"Tenant '{tenant_slug}' tidak ditemukan.")
            return 0

        stmt = (
            select(User)
            .select_from(TenantMember)
            .join(User, User.id == TenantMember.user_id)
            .where(TenantMember.tenant_id == tenant.id)
        )
        if usernames:
            stmt = stmt.where(User.username.in_(usernames))
        users = list((await db.execute(stmt)).scalars().all())
        if not users:
            print(f"Tidak ada pengguna yang cocok pada tenant '{tenant_slug}'.")
            return 0

        service = NotificationService(db)
        sent = 0
        for user in users:
            label = user.full_name or user.username
            ok = await service.notify_in_app(
                tenant.id,
                user_id=user.id,
                title="Notifikasi uji coba",
                body=f"Halo {label}, ini notifikasi uji dari PINTAS.",
                category="general",
                link="/beranda",
            )
            print(f"in-app  {user.username:<12} -> {ok}")

            if send_email and user.email:
                mailed = await service.send_test(tenant.id, recipient=user.email)
                print(f"email   {user.username:<12} -> {mailed} ({user.email})")

            if ok:
                sent += 1

        await db.commit()

    print(f"\nSelesai: {sent} dari {len(users)} pengguna menerima notifikasi in-app.")
    return sent


def main() -> int:
    parser = argparse.ArgumentParser(description="Kirim notifikasi uji ke pengguna.")
    parser.add_argument("--tenant", required=True, help="Slug tenant, mis. fst-uinsa")
    parser.add_argument(
        "--user",
        action="append",
        dest="users",
        help="Username tujuan (bisa diulang). Kosongkan untuk semua pengguna tenant.",
    )
    parser.add_argument(
        "--email",
        action="store_true",
        help="Kirim email uji coba juga, bukan hanya notifikasi in-app.",
    )
    args = parser.parse_args()

    sent = asyncio.run(run(args.tenant, args.users, args.email))
    return 0 if sent else 1


if __name__ == "__main__":
    raise SystemExit(main())
