from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.iam.models import Permission

PERMISSIONS_CATALOG: list[tuple[str, str, str, str, str, str]] = [
    # (code, module, resource, action, level, name)
    (
        "platform:tenants_manage",
        "platform",
        "tenants",
        "manage",
        "platform",
        "Kelola Tenant & Paket SaaS",
    ),
    ("tenant:manage", "tenant", "tenant", "manage", "tenant", "Kelola Profil, Domain & SSO Tenant"),
    (
        "subscription:read",
        "tenant",
        "subscription",
        "read",
        "tenant",
        "Lihat Kuota Paket Langganan",
    ),
    (
        "org_unit:manage",
        "org_unit",
        "org_unit",
        "manage",
        "tenant",
        "Kelola Struktur Organisasi & Warna",
    ),
    (
        "academic_period:manage",
        "org_unit",
        "academic_period",
        "manage",
        "tenant",
        "Kelola Periode Akademik",
    ),
    ("member:read", "member", "member", "read", "tenant", "Lihat Direktori Anggota"),
    ("member:manage", "member", "member", "manage", "tenant", "Kelola Anggota & Profil"),
    # Kode sengaja bukan ":read"/":create": `TenantService.seed_default_roles`
    # menyuntikkan conditions {"own_only": True} pada kode seperti itu, sedangkan
    # `require_permission` tidak pernah mengisi `resource_attributes` sehingga
    # grant tersebut tidak pernah bisa cocok.
    (
        "member:self",
        "member",
        "member",
        "self",
        "tenant",
        "Kelola Identitas Pribadi Sendiri",
    ),
    ("role:read", "role", "role", "read", "tenant", "Lihat Role & Matriks Izin"),
    ("role:manage", "role", "role", "manage", "tenant", "Kelola Role, Matriks & Override"),
    (
        "role_request:create",
        "role",
        "role_request",
        "create",
        "tenant",
        "Ajukan Kenaikan Role Mandiri",
    ),
    ("role_request:approve", "role", "role_request", "approve", "tenant", "Setujui Pengajuan Role"),
    (
        "approval_flow:manage",
        "approval",
        "approval_flow",
        "manage",
        "tenant",
        "Kelola Template Alur Persetujuan",
    ),
    (
        "approval_task:act",
        "approval",
        "approval_task",
        "act",
        "tenant",
        "Setujui / Tolak Tugas Persetujuan",
    ),
    ("letterhead:manage", "letter", "letterhead", "manage", "tenant", "Kelola Kop Surat"),
    (
        "number_format:manage",
        "letter",
        "number_format",
        "manage",
        "tenant",
        "Kelola Pola Nomor Surat",
    ),
    (
        "letter_type:manage",
        "letter",
        "letter_type",
        "manage",
        "tenant",
        "Kelola Template & Form Surat",
    ),
    ("letter:create", "letter", "letter", "create", "tenant", "Ajukan Surat & Sampel F-06"),
    ("letter:read", "letter", "letter", "read", "tenant", "Lihat Daftar & Detail Surat"),
    ("letter:issue", "letter", "letter", "issue", "tenant", "Terbitkan PDF Surat"),
    ("letter:revoke", "letter", "letter", "revoke", "tenant", "Cabut Surat Terbit"),
    (
        "research_output:verify",
        "letter",
        "research_output",
        "verify",
        "tenant",
        "Verifikasi Luaran Penelitian",
    ),
    ("room:manage", "room", "room", "manage", "tenant", "Kelola Ruang Lab & Jadwal Blokir"),
    ("room:read", "room", "room", "read", "tenant", "Lihat Katalog Ruang Lab"),
    ("room:read_public", "room", "room", "read_public", "tenant", "Lihat Kalender Publik Ruang"),
    (
        "practicum:manage",
        "practicum",
        "practicum",
        "manage",
        "tenant",
        "Kelola Mata Kuliah & Modul Praktikum",
    ),
    ("asset:manage", "asset", "asset", "manage", "tenant", "Kelola Katalog Aset & Unit QR"),
    ("asset:read", "asset", "asset", "read", "tenant", "Lihat Katalog & Inventaris Aset"),
    ("asset:stock_adjust", "asset", "asset_stock", "adjust", "tenant", "Mutasi Stok Masuk/Keluar"),
    ("booking:create", "booking", "booking", "create", "tenant", "Ajukan Peminjaman Ruang & Alat"),
    ("booking:read", "booking", "booking", "read", "tenant", "Lihat Tiket & Jadwal Peminjaman"),
    (
        "booking:handover_return",
        "booking",
        "booking",
        "handover_return",
        "tenant",
        "Serah Terima & Pengembalian Alat",
    ),
    (
        "booking:revise_resources",
        "booking",
        "booking",
        "revise_resources",
        "tenant",
        "Revisi Alat Saat Praktikum",
    ),
    (
        "booking:cancel_any",
        "booking",
        "booking",
        "cancel_any",
        "tenant",
        "Batalkan Paksa Jadwal Bentrok",
    ),
    ("audit:read", "audit", "audit", "read", "tenant", "Lihat Jejak Audit Sistem"),
    ("portal:manage", "portal", "portal", "manage", "tenant", "Kelola Launcher Aplikasi Eksternal"),
    (
        "asset:opname_maintenance",
        "asset",
        "opname_maintenance",
        "manage",
        "tenant",
        "Stock Opname & Perbaikan Aset",
    ),
    (
        "pc_control:manage",
        "pc_control",
        "pc_control",
        "manage",
        "tenant",
        "Kendali Workstation PC & Alert AI",
    ),
    (
        "pc_session:use",
        "pc_control",
        "pc_session",
        "use",
        "tenant",
        "Login Sesi Workstation PC Lab",
    ),
    # Object storage. Kode sengaja tidak berakhiran ":read"/":create" karena
    # `TenantService.seed_default_roles` menyuntikkan conditions
    # {"own_only": True} pada kode seperti itu, sedangkan `require_permission`
    # tidak pernah mengisi `resource_attributes` sehingga grant tersebut
    # tidak pernah bisa cocok.
    ("storage:browse", "storage", "file", "browse", "tenant", "Telusuri Object Storage"),
    ("storage:upload", "storage", "file", "upload", "tenant", "Unggah Berkas ke Object Storage"),
    (
        "storage:download",
        "storage",
        "file",
        "download",
        "tenant",
        "Unduh Berkas Sesuai Hak Akses",
    ),
    (
        "storage:manage",
        "storage",
        "file",
        "manage",
        "tenant",
        "Kelola Folder, Metadata & Visibilitas Berkas",
    ),
    (
        "storage:share",
        "storage",
        "share",
        "share",
        "tenant",
        "Kelola Pembagian & Tautan Akses Berkas",
    ),
    (
        "storage:publish",
        "storage",
        "asset",
        "publish",
        "tenant",
        "Publikasikan Aset ke Bucket Publik",
    ),
    (
        "storage:delete",
        "storage",
        "file",
        "delete",
        "tenant",
        "Hapus Berkas dari Object Storage",
    ),
    # Konfigurasi aplikasi (branding, SSO, logging, CORS, SMTP, env).
    # Kode di sini memang berakhiran ":read", tapi hanya diberikan ke
    # TENANT_ADMIN: suntikan conditions {"own_only": True} di
    # `TenantService.seed_default_roles` hanya berlaku untuk role
    # MAHASISWA/DOSEN, sehingga grant ini tetap bisa cocok.
    (
        "conf_app:read",
        "conf_app",
        "app_config",
        "read",
        "tenant",
        "Lihat Konfigurasi Aplikasi",
    ),
    (
        "conf_app:manage",
        "conf_app",
        "app_config",
        "manage",
        "tenant",
        "Kelola Konfigurasi Aplikasi",
    ),
]


async def seed_permissions(session: AsyncSession) -> dict[str, Permission]:
    """Idempotently seed global permissions catalog and return {code: Permission}."""
    existing_rows = (await session.execute(select(Permission))).scalars().all()
    perm_map: dict[str, Permission] = {p.code: p for p in existing_rows}

    for code, module, resource, action, level, name in PERMISSIONS_CATALOG:
        if code not in perm_map:
            perm = Permission(
                code=code,
                module=module,
                resource=resource,
                action=action,
                level=level,
                name=name,
                is_active=True,
            )
            session.add(perm)
            perm_map[code] = perm

    await session.flush()
    return perm_map
