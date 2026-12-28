"""Konten halaman landing yang disusun dari database.

Berisi tiga sumber data:

- **Pengaturan** — teks hero, visi/misi, sapaan kalab, statistik, mitra, dan
  kontak diambil dari katalog ``app_config`` (tenant bisa mengoverride).
- **Aset Web** — gambar (logo mitra, foto kalab, dsb.) diambil dari folder
  "Aset Web" di object storage; hanya aset yang sudah dipublish yang punya
  URL permanen.
- **Struktur laboratorium** — unit, ruang, dan tenaga laboratoriun dibaca dari
  ``org_units``, ``rooms``, ``study_programs``, dan ``lab_assignments``.
"""

import uuid
from typing import Any

from sqlalchemy import distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.app_config import runtime_config
from app.core.storage import storage_client
from app.modules.iam.models import Role, UserRole
from app.modules.landing.defaults import DEFAULT_LANDING
from app.modules.org_units.models import OrgUnit
from app.modules.people.models import LabAssignment
from app.modules.practicums.models import StudyProgram, StudyProgramOrgUnit
from app.modules.rooms.models import Room
from app.modules.service_requests.models import ServiceType
from app.modules.storage.models import StorageFolder, StorageObject
from app.modules.storage.seed import WEB_ASSET_CATEGORY
from app.modules.tenants.models import Tenant
from app.modules.users.models import User

#: Semua key konten landing yang diekspos ke halaman publik.
LANDING_CONFIG_KEYS: list[str] = list(DEFAULT_LANDING.keys())


class LandingService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def content(self, tenant_id: uuid.UUID) -> dict[str, Any]:
        """Susun seluruh data yang dibutuhkan halaman landing."""
        tenant = await self.db.get(Tenant, tenant_id)
        values = await runtime_config.effective_map(LANDING_CONFIG_KEYS, tenant_id)

        assets = await self._web_assets(tenant_id)
        labs = await self._lab_structure(tenant_id)

        content = dict(DEFAULT_LANDING)
        content.update(values)

        # Foto kalab & logo mitra: kalau admin belum memilih aset, pakai berkas
        # terbaru di Aset Web dengan kategori yang cocok.
        content["landing.kalab.photo"] = content["landing.kalab.photo"] or _pick_asset(
            assets, ("kalab", "photo", "portrait"), fallback_filename="kalab"
        )
        content["landing.brand.logo"] = content["landing.brand.logo"] or _pick_asset(
            assets, ("logo", "brand"), fallback_filename="logo"
        )
        partners = content["landing.partners.items"]
        if isinstance(partners, list):
            content["landing.partners.items"] = _assign_partner_logos(assets, partners)

        # Statistik: nilai admin dipakai apa adanya; bila masih kosong, diisi
        # dari data laboratory di database.
        stats = content.get("landing.stats.items")
        if isinstance(stats, list):
            content["landing.stats.items"] = _fill_stats(stats, labs["stats"])

        # Kontak: admin boleh mengosongkan, lalu diisi dari profil tenant.
        if not content.get("landing.contact.email") and tenant is not None:
            content["landing.contact.email"] = tenant.email or ""
        if not content.get("landing.contact.phone") and tenant is not None:
            content["landing.contact.phone"] = tenant.phone or ""
        if not content.get("landing.contact.address") and tenant is not None:
            content["landing.contact.address"] = tenant.address or ""

        return {
            "tenant": self._serialize_tenant(tenant),
            "content": content,
            "assets": assets,
            "labs": labs,
        }

    async def web_assets(self, tenant_id: uuid.UUID) -> list[dict[str, Any]]:
        """Daftar aset web yang sudah dipublish (punya URL permanen)."""
        return await self._web_assets(tenant_id)

    # ----------------------------------------------------------- internals

    async def _web_assets(self, tenant_id: uuid.UUID) -> list[dict[str, Any]]:
        """Aset di folder "Aset Web" (beserta turunannya) yang sudah dipublish.

        Objek lama di folder Aset Web belum punya penanda ``is_web_asset``,
        jadi kelayakannya ditentukan dari keanggotaannya di folder web asset.
        """
        folder_stmt = select(StorageFolder).where(
            StorageFolder.tenant_id == tenant_id,
            StorageFolder.deleted_at.is_(None),
        )
        folders = (await self.db.execute(folder_stmt)).scalars().all()

        by_parent: dict[uuid.UUID | None, list[StorageFolder]] = {}
        for folder in folders:
            by_parent.setdefault(folder.parent_id, []).append(folder)

        web_folder_ids: set[uuid.UUID] = set()
        for folder in folders:
            if not folder.is_web_asset and folder.category != WEB_ASSET_CATEGORY:
                continue
            stack = [folder]
            while stack:
                current = stack.pop()
                web_folder_ids.add(current.id)
                stack.extend(by_parent.get(current.id, []))

        stmt = (
            select(StorageObject)
            .where(
                StorageObject.tenant_id == tenant_id,
                StorageObject.deleted_at.is_(None),
                StorageObject.public_object_key.is_not(None),
            )
            .order_by(StorageObject.created_at.desc())
        )
        rows = (await self.db.execute(stmt)).scalars().all()
        return [
            {
                "id": str(row.id),
                "filename": row.filename,
                "content_type": row.content_type,
                "size_bytes": row.size_bytes,
                "asset_category": row.asset_category,
                "public_url": storage_client.public_url(row.public_object_key),
                "created_at": row.created_at.isoformat() if row.created_at else None,
            }
            for row in rows
            if row.is_web_asset or row.folder_id in web_folder_ids
        ]

    async def _lab_structure(self, tenant_id: uuid.UUID) -> dict[str, Any]:
        """Unit kerja, ruang, dan tenaga laboratoriun milik tenant."""
        units_stmt = select(OrgUnit).where(
            OrgUnit.tenant_id == tenant_id,
            OrgUnit.deleted_at.is_(None),
            OrgUnit.is_active.is_(True),
        )
        units = (await self.db.execute(units_stmt)).scalars().all()

        rooms_stmt = select(Room).where(
            Room.tenant_id == tenant_id,
            Room.deleted_at.is_(None),
            Room.is_active.is_(True),
        )
        rooms = (await self.db.execute(rooms_stmt)).scalars().all()

        people_stmt = (
            select(LabAssignment, User)
            .join(User, User.id == LabAssignment.user_id)
            .where(
                LabAssignment.tenant_id == tenant_id,
                LabAssignment.status == "active",
                User.deleted_at.is_(None),
            )
        )
        people_rows = (await self.db.execute(people_stmt)).all()

        # ``lab_assignments`` sering masih kosong; jumlah tenaga laboratory
        # lebih akurat dihitung dari pengguna yang memegang peran berlingkup
        # laboratorium (aslab, kalab, laboran, penanggung jawab).
        staff_stmt = (
            select(func.count(distinct(UserRole.user_id)))
            .join(Role, Role.id == UserRole.role_id)
            .where(
                UserRole.tenant_id == tenant_id,
                UserRole.revoked_at.is_(None),
                Role.allowed_scope_types.any("laboratory"),
            )
        )
        staff_count = int((await self.db.execute(staff_stmt)).scalar() or 0)

        programs_stmt = select(StudyProgram).where(
            StudyProgram.tenant_id == tenant_id,
            StudyProgram.deleted_at.is_(None),
            StudyProgram.is_active.is_(True),
        )
        programs = (await self.db.execute(programs_stmt)).scalars().all()

        # Jumlah jenis layanan yang aktif — sumbernya katalog layanan di
        # database, bukan daftar folder surat statis.
        service_count_stmt = select(func.count(ServiceType.id)).where(
            ServiceType.tenant_id == tenant_id,
            ServiceType.deleted_at.is_(None),
            ServiceType.is_active.is_(True),
        )
        service_count = int((await self.db.execute(service_count_stmt)).scalar() or 0)

        link_stmt = select(StudyProgramOrgUnit).where(StudyProgramOrgUnit.tenant_id == tenant_id)
        links = (await self.db.execute(link_stmt)).scalars().all()

        people_by_unit: dict[uuid.UUID, list[dict[str, Any]]] = {}
        for assignment, user in people_rows:
            people_by_unit.setdefault(assignment.org_unit_id, []).append(
                {
                    "id": str(user.id),
                    "name": user.full_name,
                    "email": user.email,
                    "role": assignment.role_in_lab,
                    "academic_period": assignment.academic_period,
                }
            )

        rooms_by_unit: dict[uuid.UUID, list[dict[str, Any]]] = {}
        for room in rooms:
            rooms_by_unit.setdefault(room.org_unit_id, []).append(
                {
                    "id": str(room.id),
                    "code": room.code,
                    "name": room.name,
                    "room_type": room.room_type,
                    "location": room.location,
                    "capacity": room.capacity,
                    "facilities": room.facilities or {},
                }
            )

        programs_by_unit: dict[uuid.UUID, list[dict[str, Any]]] = {}
        for link in links:
            programs_by_unit.setdefault(link.org_unit_id, []).append(str(link.study_program_id))

        unit_payload: list[dict[str, Any]] = []
        for unit in units:
            unit_people = people_by_unit.get(unit.id, [])
            unit_rooms = rooms_by_unit.get(unit.id, [])
            program_ids = programs_by_unit.get(unit.id, [])
            unit_payload.append(
                {
                    "id": str(unit.id),
                    "code": unit.code,
                    "name": unit.name,
                    "type": unit.type,
                    "color_hex": unit.color_hex,
                    "parent_id": str(unit.parent_id) if unit.parent_id else None,
                    "people": unit_people,
                    "rooms": unit_rooms,
                    "study_program_ids": program_ids,
                }
            )

        program_payload = [
            {
                "id": str(program.id),
                "code": program.code,
                "name": program.name,
                "scope": program.scope,
                "description": program.description,
            }
            for program in programs
        ]

        # Kelompok prodi -> sub-laboratorium, mengikuti tautan study_program_org_units.
        program_ids_by_unit: dict[str, set[str]] = {}
        for link in links:
            program_ids_by_unit.setdefault(str(link.org_unit_id), set()).add(
                str(link.study_program_id)
            )

        groups: list[dict[str, Any]] = []
        for program in program_payload:
            if program["scope"] != "practicum":
                continue
            members = [
                unit
                for unit in unit_payload
                if program["id"] in program_ids_by_unit.get(unit["id"], set())
            ]
            members.sort(key=lambda item: item["code"])
            groups.append(
                {
                    "id": program["id"],
                    "code": program["code"],
                    "name": program["name"],
                    "units": members,
                    "sub_lab_count": len(members),
                    "room_count": sum(len(member["rooms"]) for member in members),
                    "people_count": sum(len(member["people"]) for member in members),
                }
            )
        groups.sort(key=lambda group: group["code"])

        laboratory_units = [u for u in unit_payload if u["type"] == "laboratory"]

        return {
            "units": unit_payload,
            "programs": program_payload,
            "groups": groups,
            "stats": {
                "unit_count": len(laboratory_units),
                "group_count": len(groups),
                "sub_lab_count": sum(group["sub_lab_count"] for group in groups),
                "department_count": len([u for u in unit_payload if u["type"] == "department"]),
                "room_count": len(rooms),
                "people_count": staff_count or len(people_rows),
                "program_count": len(programs),
                "service_count": service_count,
            },
        }

    @staticmethod
    def _serialize_tenant(tenant: Tenant | None) -> dict[str, Any]:
        if tenant is None:
            return {}
        return {
            "id": str(tenant.id),
            "code": tenant.code,
            "slug": tenant.slug,
            "name": tenant.name,
            "institution_type": tenant.institution_type,
            "address": tenant.address,
            "phone": tenant.phone,
            "email": tenant.email,
            "logo_url": tenant.logo_url,
        }


def _fill_stats(stats: list[Any], labs_stats: dict[str, Any]) -> list[dict[str, Any]]:
    """Isi statistik kosong dengan hitungan nyata dari database.

    Nilai yang sudah diisi admin dipakai apa adanya; hanya baris dengan nilai
    ``"0"`` atau kosong yang diganti. Pencocokan label memakai kata kunci
    supaya urutan statistik bebas diubah admin.
    """
    keyword_map: tuple[tuple[str, str], ...] = (
        ("sub", "sub_lab_count"),
        ("asisten", "people_count"),
        ("tenaga", "people_count"),
        ("ruang", "room_count"),
        ("layanan", "service_count"),
        ("unit", "group_count"),
    )

    result: list[dict[str, Any]] = []
    for item in stats:
        if not isinstance(item, dict):
            continue
        row = dict(item)
        value = str(row.get("value") or "").strip()
        if value not in {"", "0"}:
            result.append(row)
            continue
        label = str(row.get("label") or "").strip().lower()
        for keyword, key in keyword_map:
            if keyword in label:
                count = labs_stats.get(key)
                if count:
                    row["value"] = str(count)
                break
        result.append(row)
    return result


def _pick_asset(
    assets: list[dict[str, Any]],
    categories: tuple[str, ...],
    *,
    fallback_filename: str = "",
) -> str | None:
    """Ambil URL aset pertama yang cocok dengan kategori yang diminta."""
    for category in categories:
        for asset in assets:
            if (asset.get("asset_category") or "").lower() == category:
                return asset["public_url"]
    if fallback_filename:
        for asset in assets:
            if fallback_filename in asset["filename"].lower():
                return asset["public_url"]
    return None


def _assign_partner_logos(
    assets: list[dict[str, Any]], partners: list[Any]
) -> list[dict[str, Any]]:
    """Pasang logo mitra dari Aset Web bila admin belum memilihnya.

    Urutan pencocokan: nama mitra cocok dengan nama berkas, lalu kategori
    aset, lalu aset gambar yang belum terpakai (diurutkan nama berkas agar
    hasilnya stabil).
    """
    result: list[dict[str, Any]] = []
    used: set[str] = set()

    for partner in partners:
        if not isinstance(partner, dict):
            continue
        item = dict(partner)
        logo = item.get("logo")
        if logo:
            result.append(item)
            continue

        name = str(item.get("name") or "").strip().lower()
        token = "".join(ch for ch in name if ch.isalnum())
        match = None
        if token:
            for asset in assets:
                filename = asset["filename"].lower().replace("-", "").replace("_", "")
                if token in filename:
                    match = asset
                    break
        if match is None:
            match = _pick_asset(assets, ("mitra", "partner"))
            if match is not None and match["id"] in used:
                match = None
        if match is not None:
            used.add(match["id"])
            item["logo"] = match["public_url"]
        result.append(item)

    # Mitra yang belum punya logo: pakai aset gambar yang tersisa.
    leftovers = [
        asset
        for asset in assets
        if asset["id"] not in used and (asset.get("content_type") or "").startswith("image/")
    ]
    leftovers.sort(key=lambda asset: asset["filename"].lower())
    for item in result:
        if item.get("logo"):
            continue
        if not leftovers:
            break
        asset = leftovers.pop(0)
        item["logo"] = asset["public_url"]

    return result
