"""Verifikasi konten landing (CMS) untuk satu tenant.

Menjalankan query yang sama dengan ``GET /public/landing/content`` lalu
menampilkan ringkasan isi konten, aset web, dan struktur laboratorium.

Usage::

    PYTHONPATH=. .venv/bin/python scripts/verify_landing.py [tenant-slug]
"""

from __future__ import annotations

import asyncio
import json
import sys

from app.core.database import async_session_maker, set_tenant_rls
from app.modules.landing.service import LandingService
from app.modules.tenants.models import Tenant
from sqlalchemy import select


async def main() -> None:
    slug = sys.argv[1] if len(sys.argv) > 1 else "fst-uinsa"

    async with async_session_maker() as db:
        tenant = (await db.execute(select(Tenant).where(Tenant.slug == slug))).scalar_one_or_none()
        if tenant is None:
            raise SystemExit(f"tenant '{slug}' tidak ditemukan")

        await set_tenant_rls(db, tenant.id)
        payload = await LandingService(db).content(tenant.id)
        await db.commit()

    content = payload["content"]
    labs = payload["labs"]

    print(f"tenant      : {tenant.slug} ({tenant.id})")
    print(f"brand       : {content['landing.brand.name']} / {content['landing.brand.subtitle']}")
    print(f"logo        : {content['landing.brand.logo']}")
    print(f"kalab photo : {content['landing.kalab.photo']}")
    print(f"contact     : {content['landing.contact.email']} / {content['landing.contact.phone']}")
    print(f"assets      : {len(payload['assets'])} berkas")
    print(f"partners    : {len(content['landing.partners.items'])} mitra")
    print("stats       :")
    for row in content["landing.stats.items"]:
        print(f"  - {row.get('label')}: {row.get('value')}")
    print("lab stats   :")
    print(json.dumps(labs["stats"], indent=2))
    print("groups      :")
    for group in labs["groups"]:
        print(f"  - {group['code']} {group['name']}: {group['sub_lab_count']} sub-lab")


if __name__ == "__main__":
    asyncio.run(main())
