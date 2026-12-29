"""Uji alur pengajuan alat: kunci inventaris, serah terima sebagian, pengembalian.

Skrip ini membuat satu tiket pengajuan alat/bahan, menyetujuinya, lalu
menyerahkan dan mengembalikan barang sebagian demi sebagian — persis alur
yang dipakai petugas lab di halaman pengajuan layanan.
"""

import asyncio
import io
import logging
from datetime import date

from dotenv import load_dotenv

load_dotenv("/data/project/pintas-labfst/backend/.env")

import app.api.v1.router  # noqa: E402,F401
from pypdf import PdfReader  # noqa: E402
from sqlalchemy import select, text  # noqa: E402

from app.api.deps import CurrentUser  # noqa: E402
from app.core.database import async_session_maker  # noqa: E402
from app.modules.assets.service import AssetService  # noqa: E402
from app.modules.letters.pdf_metadata import merge_pdf_documents  # noqa: E402
from app.modules.letters.service import LettersService  # noqa: E402
from app.modules.service_requests.models import ServiceRequestItemUnit  # noqa: E402
from app.modules.service_requests.service import ServiceRequestService  # noqa: E402

logging.basicConfig(level=logging.INFO)

TENANT = "c821ab1d-96dc-47a9-8502-de001bd78bca"


async def print_units(session, assets, allocations) -> None:
    """Tampilkan status siklus hidup unit inventaris yang terpakai tiket ini."""
    for alloc in allocations:
        unit = await assets.get_unit(TENANT, alloc.asset_unit_id)
        print(f"    unit {unit.asset_code}: {unit.lifecycle_status} / {alloc.status}")


async def read_pdf(session, object_id) -> bytes:
    data = await LettersService(session)._read_object(TENANT, object_id)
    if not data:
        raise RuntimeError("PDF surat tidak ditemukan di object storage.")
    return data


async def main() -> None:
    async with async_session_maker() as session:
        svc = ServiceRequestService(session)
        assets = AssetService(session)

        rows = (
            await session.execute(
                text(
                    """
                    select ai.id, ai.name from asset_items ai
                    where ai.tenant_id = :t and ai.tracking_mode = 'individual'
                      and ai.name in ('Access Point WiFi 6', 'Autoclave 30 L')
                    """
                ),
                {"t": TENANT},
            )
        ).all()
        items_by_name = {row.name: row.id for row in rows}
        print("BARANG:", items_by_name)

        service_type = (
            await session.execute(
                text(
                    "select id, code, label, requires_schedule from service_types "
                    "where tenant_id = :t and code = 'PM'"
                ),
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
            user_id=str(issuer_row.id),
            tenant_id=TENANT,
            email=issuer_row.email,
        )
        print("PENERBIT SURAT:", current_user.user_id, current_user.email)

        created = await svc.create_request(
            TENANT,
            {
                "service_type_id": str(service_type.id),
                "title": "Uji alur peminjaman alat",
                "applicant_name": "Uji Coba",
                "applicant_id": "090090090",
                "scheduled_date": date(2026, 12, 30),
                "items": [
                    {
                        "asset_item_id": str(items_by_name["Access Point WiFi 6"]),
                        "item_name": "Access Point WiFi 6",
                        "quantity": 3,
                        "unit": "unit",
                    },
                    {
                        "asset_item_id": str(items_by_name["Autoclave 30 L"]),
                        "item_name": "Autoclave 30 L",
                        "quantity": 1,
                        "unit": "unit",
                    },
                ],
            },
            current_user=current_user,
        )
        request_id = created["id"]
        print("TIKET:", created["ticket_code"], created["letter_no"])

        row = await svc.repo.get_request(TENANT, request_id)
        request = row[0]
        request.approval_status = "pending"
        await session.flush()

        # ------------------------------------------------------------ disetujui
        await svc.approve_request(TENANT, request_id, note="Uji persetujuan.")
        allocations = (
            await session.execute(
                select(ServiceRequestItemUnit).where(
                    ServiceRequestItemUnit.request_id == request_id
                )
            )
        ).scalars().all()
        print("ALOKASI UNIT:", len(allocations))
        for alloc in allocations:
            unit = await assets.get_unit(TENANT, alloc.asset_unit_id)
            print(
                "  ", alloc.item_id, unit.asset_code, unit.lifecycle_status, alloc.status
            )

        detail = await svc.get_request(TENANT, request_id)
        for item in detail["items"]:
            print(
                "ITEM:", item["item_name"],
                "terkunci:", len(item.get("locked_units") or []),
                "status:", item["status"],
            )

        # ------------------------------------------- lampiran & berkas PDF surat
        letters = LettersService(session)
        letter_rows = await letters.repo.list_letters_by_service_request(TENANT, request_id)
        for letter_row in letter_rows:
            atts = await letters.repo.list_attachments(TENANT, letter_row.id)
            print(
                "SURAT:", letter_row.letter_no, letter_row.status,
                "lampiran:", [(a.filename, bool(a.storage_object_id)) for a in atts],
            )
            main_bytes = await letters._read_object(TENANT, letter_row.pdf_object_id)
            print("  berkas surat:", len(main_bytes or b""), "byte,",
                  len(PdfReader(io.BytesIO(main_bytes)).pages), "halaman")
            for att in atts:
                att_bytes = await letters._read_object(TENANT, att.storage_object_id)
                print("  lampiran:", att.filename, len(att_bytes or b""), "byte,",
                      len(PdfReader(io.BytesIO(att_bytes)).pages), "halaman")
                merged = merge_pdf_documents(main_bytes, [att_bytes])
                print("  hasil gabung:", len(PdfReader(io.BytesIO(merged)).pages), "halaman")

        # -------------------------------------------------- serah terima sebagian
        items = await svc.repo.list_items(TENANT, request_id)
        first = items[0]
        await svc.pickup_request(
            TENANT,
            request_id,
            {
                "items": [{"item_id": str(first.id), "quantity": 2}],
                "note": "Serah terima sebagian.",
            },
        )
        detail = await svc.get_request(TENANT, request_id)
        print("SETELAH SERAH TERIMA SEBAGIAN:")
        for item in detail["items"]:
            print(
                "  ", item["item_name"], item["released_qty"], "/", item["quantity"],
                item["status"],
            )
        print("  pickup_status:", detail["pickup_status"], "status:", detail["status"])
        await print_units(session, assets, allocations)

        # ------------------------------------------------------ pengembalian sebagian
        await svc.return_request(
            TENANT,
            request_id,
            {
                "completeness": "returned_incomplete",
                "condition": "good",
                "items": [{"item_id": str(first.id), "returned_qty": 2, "condition": "good"}],
                "note": "Pengembalian sebagian.",
            },
        )
        detail = await svc.get_request(TENANT, request_id)
        print("SETELAH PENGEMBALIAN SEBAGIAN:")
        for item in detail["items"]:
            print(
                "  ", item["item_name"], "kembali", item["returned_qty"],
                "dari", item["quantity"], item["status"],
            )
        print("  return_status:", detail["return_status"], "status:", detail["status"])
        await print_units(session, assets, allocations)

        # ------------------------------------------------------------ surat & lampiran
        letter = detail.get("letter") or {}
        print("SURAT:", letter.get("letter_no"), letter.get("status"))
        if letter.get("pdf_object_id"):
            data = await read_pdf(session, letter["pdf_object_id"])
            reader = PdfReader(io.BytesIO(data))
            pdf_text = "\n".join(page.extract_text() or "" for page in reader.pages)
            print("  halaman PDF:", len(reader.pages))
            print("  memuat nama barang:",
                  all(name in pdf_text for name in ("Access Point", "Autoclave")))

        await session.rollback()


if __name__ == "__main__":
    asyncio.run(main())
