# Arsitektur Otorisasi Pintas / One Gate (Scoped RBAC + Matriks Role × Permission + Override)

Dokumen ini menjelaskan prinsip pembagian role, scope unit organisasi, dan matriks permission pada sistem **Pintas / One Gate** agar fleksibel untuk berbagai struktur kampus/laboratorium namun tetap mudah ditetapkan.

---

## 1. Prinsip Utama: Pisahkan **Peran (Role)** dari **Lokasi/Unit (OrgUnit Scope)**

Sistem tidak perlu membuat role terpisah untuk setiap laboratorium atau program studi (misalnya `ASLAB_SI`, `ASLAB_BIOLOGI`, `KAPRODI_TI`).

- **Role** mendefinisikan *apa yang boleh dilakukan* (kumpulan permission aksi bisnis).
- **OrgUnit Scope (`user_roles.org_unit_id` + `include_descendants`)** mendefinisikan *di mana role itu berlaku*:
  - **Tenant Admin (`TENANT_ADMIN`)**: `org_unit_id = NULL`, `include_descendants = true` → berlaku di seluruh tenant.
  - **Dekan / Kaprodi (`DEKAN_KAPRODI`)**: `org_unit_id = <Fakultas/Prodi>`, `include_descendants = true` → otomatis mewarisi akses ke seluruh prodi/lab di bawahnya.
  - **Kepala Lab (`KALAB`)**: `org_unit_id = <Unit Lab>`, `include_descendants = true/false` → mengelola unit lab tersebut.
  - **Staff / Laboran (`STAFF_LAB`)**: `org_unit_id = <Unit Lab>` → staf operasional di bawah Kalab (inventaris, ruang, serah terima alat, surat draft).
  - **Asisten Lab (`ASLAB`)**: `org_unit_id = <Unit Lab>`, mendukung batas waktu (`valid_from` – `valid_until`) per semester.

---

## 2. Permission Berbasis Aksi Bisnis (Bukan CRUD Mentah)

Setiap modul menggunakan permission berbasis aksi bisnis agar akurat dengan kebutuhan operasional lab:
- **Peminjaman (`bookings`)**: `booking:create`, `booking:read`, `booking:handover_return` (serah terima alat), `booking:revise_resources`, `booking:cancel_any` (batalkan paksa jadwal bentrok).
- **Persuratan (`letters`)**: `letter:create`, `letter:read`, `letter:issue` (terbit PDF resmi), `letter:revoke` (cabut surat).
- **Ruang & Inventaris**: `room:manage`, `room:read_public`, `asset:manage`, `asset:stock_adjust`, `asset:opname_maintenance`.

---

## 3. Pola 3 Lapis Pengelolaan Hak Akses

1. **Starter Role Template per Tenant (`/iam/roles`)**  
   Setiap tenant baru otomatis mendapatkan 8 role bawaan:
   - `TENANT_ADMIN` *(terkunci)*
   - `DEKAN_KAPRODI`
   - `KALAB`
   - `ASLAB`
   - `STAFF_LAB`
   - `DOSEN` *(ABAC `own_only: true`)*
   - `MAHASISWA` *(ABAC `own_only: true`)*
   - `EXTERNAL_GUEST` *(ABAC `external_allowed: true` / `own_only: true`)*

   Tenant Admin dapat membuat **Role Custom** (atau meng-clone dari template yang ada) dan mencentang/menghapus permission per modul pada **Matriks Role × Permission** (`PUT /api/v1/iam/roles/{role_id}/permissions`).

2. **Multi-Role per User (`user_roles`)**  
   Satu user dapat memegang lebih dari satu role pada unit yang berbeda (misal: seorang mahasiswa memegang role `MAHASISWA` di Prodi SI sekaligus `ASLAB` di Lab SI).

3. **User Permission Override (`user_permission_overrides`)**  
   Untuk pengecualian individual (misal 1 orang staff di bawah Kalab diberi izin tambahan `letter:issue` atau dicabut izin tertentu dengan `effect = 'deny'`), admin cukup menambahkan **User Override** di tab *User Override* pada halaman `/iam/roles` tanpa perlu membuat role baru. Aturan `deny` selalu mengalahkan `allow` di `PolicyEngine`.
