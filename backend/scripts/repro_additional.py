"""Uji alur penambahan alat/bahan setelah pengajuan disetujui."""

import asyncio
import io
import logging
from datetime import date

from dotenv import load_dotenv

load_dotenv("/data/project/pintas-labfst/backend/.env")

import app.api.v1.router  # noqa: E402,F401
from pypdf import PdfReader  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.api.deps import CurrentUser  # noqa: E402
from app.core.database import async_session_maker  # noqa: E402
from app.modules.assets.service import AssetService  # noqa: E402
from app.modules.letters.service import LettersService  # noqa: E402
from app.modules.service_requests.service import ServiceRequestService  # noqa: E402

logging.basicConfig(level=logging.WARNING)
for name in ("httpcore", "httpx", "botocore", "s3"):
    logging.getLogger(name).setLevel(logging.WARNING)

TENANT = "c821ab1d-96dc-47a9-8502-de001bd78bca"


async def main() -> None:
    async with async_session_maker() as session:
        svc = ServiceRequestService(session)
        assets = AssetService(session)

        tersedia = (
            await session.execute(
                text(
                    """
                    select ai.id, ai.name from asset_items ai
                    where ai.tenant_id = :t and ai.name = 'Autoclave 30 L'
                    """
                ),
                {"t": TENANT},
            )
        ).first()

        kosong = (
            await session.execute(
                text(
                    """
                    select ai.id, ai.name from asset_items ai
                    where ai.tenant_id = :t
                      and not exists (
                        select 1 from asset_units u where u.item_id = ai.id
                          and u.lifecycle_status = 'available'
                      )
                    limit 1
                    """
                ),
                {"t": TENANT},
            )
        ).first()
        print("BARANG TERSEDIA:", tersedia)
        print("BARANG KOSONG:", kosong)

        service_type = (
            await session.execute(
                text("select id, code, label, pool from service_types "
                     "where tenant_id = :t and code = 'PM'"),
                {"t": TENANT},
            )
        ).first()
        print("JENIS LAYANAN:", service_type)

        issuer_row = (
            await session.execute(
                text(
                    "select u.id, u.email from tenant_members tm "
                    "join users u on u.id = tm.user_id "
                    "where tm.tenant_id = :t and u.deleted_at is null limit 1"
                ),
                {"t": TENANT},
            )
        ).first()
        current_user = CurrentUser(
            user_id=str(issuer_row.id), tenant_id=TENANT, email=issuer_row.email
        )

        created = await svc.create_request(
            TENANT,
            {
                "service_type_id": str(service_type.id),
                "title": "Uji tambahan alat",
                "applicant_name": "Uji Coba",
                "applicant_id": "090090090",
                "scheduled_date": date(2026, 12, 30),
                "items": [
                    {
                        "asset_item_id": str(tersedia.id),
                        "item_name": tersedia.name,
                        "quantity": 1,
                        "unit": "unit",
                    }
                ],
            },
            current_user=current_user,
            include_tracking_token=True,
        )
        request_id = created["id"]
        token = created["tracking_token"]
        print("TIKET:", created["ticket_code"], created["letter_no"])

        await svc.approve_request(TENANT, request_id, note="Uji persetujuan.")

        result = await svc.add_items_public(
            TENANT,
            ticket_code=created["ticket_code"],
            tracking_token=token,
            applicant_id="090090090",
            reason="Pengujian tambahan butuh alat kedua.",
            items=[
                {
                    "asset_item_id": str(tersedia.id),
                    "item_name": tersedia.name,
                    "quantity": 1,
                    "unit": "unit",
                },
                {
                    "asset_item_id": str(kosong.id),
                    "item_name": kosong.name,
                    "quantity": 2,
                    "unit": "unit",
                },
            ],
        )
        print("HASIL TAMBAHAN:", result)

        detail = await svc.get_request(TENANT, request_id)
        print("REVISI:", detail["revision_no"],
              "STATUS TAMBAHAN:", detail["additional_status"],
              "STATUS TIKET:", detail["status"])
        for item in detail["items"]:
            print("  ITEM:", item["item_name"], item["quantity"], item["status"],
                  "terkunci:", len(item.get("locked_units") or []))

        letter = detail.get("letter") or {}
        print("SURAT:", letter.get("letter_no"), letter.get("status"))
        if letter.get("pdf_object_id"):
            data = await LettersService(session)._read_object(TENANT, letter["pdf_object_id"])
            reader = PdfReader(io.BytesIO(data))
            teks = "\n".join(page.extract_text() or "" for page in reader.pages)
            print("  halaman PDF:", len(reader.pages))
            print("  memuat 'Revisi':", "Revisi" in teks)
            print("  memuat nama barang:", kosong.name in teks)

        allocations = await session.execute(
            text(
                "select u.asset_code, u.lifecycle_status from service_request_item_units s "
                "join asset_units u on u.id = s.asset_unit_id where s.request_id = :r"
            ),
            {"r": request_id},
        )
        for row in allocations:
            print("  UNIT:", row.asset_code, row.lifecycle_status)

        await session.rollback()


if __name__ == "__main__":
    asyncio.run(main())
