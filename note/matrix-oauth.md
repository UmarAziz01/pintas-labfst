Berdasarkan arsitektur **One Gate (`Skema_DB_v1`)** yang Anda lampirkan, hierarki `platform > org > tenant > department > member > guest` sebenarnya sudah terpetakan ke dalam struktur relasional database dengan istilah spesifik:

* **Platform**: `platform_admins` (lintas seluruh sistem)


* **Org (Induk Institusi)**: `tenants` (tingkat kampus/institusi pusat, misal: UINSA)


* **Tenant / Sub-Org (Fakultas / Prodi / Unit Utama)**: `org_units` (`type = faculty` atau `study_program` dengan *materialized path* `/uuidFakultas/uuidProdi/`)


* **Department (Unit Operasional / Lab)**: `org_units` (`type = laboratory` atau `department` di bawah parent-nya)


* **Member (Civitas Internal)**: `tenant_members` dengan `member_type = 'internal'` (Admin Tenant, Kalab, Aslab, Dosen, Mahasiswa)


* **Guest (Eksternal / Publik)**: `tenant_members` dengan `member_type = 'external'` (Peserta luar/Alumni) + Pengguna *Unauthenticated* (akses via QR Token / One-Click Email Token).



---

### 1. Mekanisme Autentikasi & OAuth2/OIDC Flow per Layer

| Layer / Aktor | Metode Autentikasi & OAuth2 Flow | Token & Session Context (`JWT` / `Redis`) | Mekanisme Resolusi Scope (`policy_engine.py`) |
| --- | --- | --- | --- |
| **Platform** (`Platform Admin`) | Local Auth + Wajib TOTP MFA atau IdP Khusus Internal (`tenant_id = NULL` di `user_identities`) | JWT dengan klaim `is_platform_admin: true`, tanpa terikat `X-Tenant-Slug` | Bypass RLS PostgreSQL (atau akses lintas tenant) khusus permission dengan `level = 'platform'`.

 |
| **Org / Tenant** (`Tenant Admin`) | OIDC **Authorization Code + PKCE** (`sso.sinflab.my.id` / IdP Kampus) atau Local Auth + MFA | JWT memuat `sub`, `tenant_id`, dan `sid` (untuk *Back-Channel SLO*) | `user_roles` dengan `org_unit_id = NULL` (berlaku untuk seluruh *materialized path* `/` di dalam tenant).

 |
| **Sub-Tenant** (`Dekan / Kaprodi`) | OIDC **Authorization Code + PKCE** (Auto-provisioning via `claim_mapping`) | JWT + Header `X-Tenant-Slug` (`uinsa`) + `SET LOCAL app.tenant_id` | `user_roles` terikat pada `org_unit_id` (Fakultas/Prodi) dengan `include_descendants = true` (mewarisi akses ke semua lab di bawahnya).

 |
| **Department** (`Kalab / Laboran / Aslab`) | OIDC **Authorization Code + PKCE** atau Local Auth | JWT + `user_roles` berbatas waktu (`valid_from` – `valid_until`) | `user_roles` terikat spesifik pada `org_unit_id` bertipe `laboratory`/`department`.

 |
| **Member** (`Dosen / Mahasiswa`) | OIDC **Authorization Code + PKCE** (`auto_role_rule`: profil mahasiswa $\rightarrow$ role `MAHASISWA`) | JWT + ABAC condition (`{"own_only": true}`) | Akses dibatasi pada sumber daya milik sendiri (`requester_id = user.id`) atau unit terkait.

 |
| **Guest (Terdaftar)** (`Peserta Eksternal / Alumni`) | **Local Auth** (Email + Argon2id Password + MFA) atau Google OAuth2 | JWT dengan `member_type = 'external'` | Difilter oleh `booking_rules.allowed_member_types` (hanya bisa pinjam ruang/alat yang mengizinkan `external`).

 |
| **Guest (Publik / Tanpa Login)** | **Stateless Cryptographic Token** (`qr_token` & `approval_action_tokens`) | Tanpa JWT/Sesi; validasi via hash token satu kali pakai (*idempotent*) di endpoint `/public/*` | Akses sangat terbatas: hanya membaca kalender publik, verifikasi PDF/QR, check-in, atau klik Approve/Reject dari email Dosen PJ.

 |

---

### 2. Matriks Lengkap Otorisasi (OAuth Scopes & RBAC Permissions)

Matriks di bawah ini memetakan seluruh katalog `permissions` (Fase 1 & Fase 2) terhadap 6 tingkatan hierarki dalam arsitektur **One Gate**:

* **Legenda Akses:**
* **ALL**: Akses penuh di seluruh tenant / platform.
* **DESC**: Akses mencakup unit miliknya dan seluruh unit turunannya (`include_descendants = true`).
* **UNIT**: Hanya berlaku di unit/lab tempat ia ditugaskan (`org_unit_id`).
* **OWN**: Hanya berlaku untuk data/transaksi miliknya sendiri (`ABAC: own_only = true`).
* **COND**: Bersyarat (misal: hanya jika `allowed_member_types` mencakup `external` atau via token khusus).
* **—**: Ditolak (*Deny*).



| Modul & OAuth Scope / Permission Code | Platform (`Platform Admin`) | Org / Tenant (`Tenant Admin`) | Sub-Org (`Fakultas / Prodi`) | Department (`Kalab / Aslab`) | Member (`Dosen / Mhs`) | Guest (`Eksternal / Publik`) |
| --- | --- | --- | --- | --- | --- | --- |
| **1. Manajemen SaaS & Tenant** |  |  |  |  |  |  |
| `platform:tenants_manage` *(CRUD Tenant & Paket)* | **ALL** | — | — | — | — | — |
| `tenant:manage` *(Profil, Logo, Domain, SSO IdP)* | ALL | **ALL** | — | — | — | — |
| `subscription:read` *(Cek kuota paket & fitur)* | ALL | **ALL** | — | — | — | — |
| **2. Identitas, Organisasi & IAM** |  |  |  |  |  |  |
| `org_unit:manage` *(Pohon Fakultas/Prodi/Lab & Warna)* | — | **ALL** | **DESC** | — | — | — |
| `academic_period:manage` *(Semester aktif)* | — | **ALL** | — | — | — | — |
| `member:read` *(Direktori civitas & profil)* | — | **ALL** | **DESC** | **UNIT** | OWN | — |
| `member:manage` *(Undang, suspend, koreksi email)* | — | **ALL** | **DESC** | **UNIT** *(Aslab)* | — | — |
| `role:read` & `role:manage` *(Matriks Role & Override)* | — | **ALL** | — | — | — | — |
| `role_request:create` *(Daftar Aslab mandiri)* | — | — | — | — | **OWN** | — |
| `role_request:approve` *(Setujui SK Aslab)* | — | **ALL** | **DESC** | **UNIT** *(Kalab)* | — | — |
| **3. Approval Engine** |  |  |  |  |  |  |
| `approval_flow:manage` *(Desainer alur berjenjang)* | — | **ALL** | **DESC** | — | — | — |
| `approval_task:act` *(Approve/Reject/Return di Inbox)* | — | **ALL** | **DESC** | **UNIT** | **OWN** *(Dosen PJ)* | **COND** *(1-Click Token)* |
| **4. Persuratan Dinamis & Sampel** |  |  |  |  |  |  |
| `letterhead:manage` *(Kop surat institusi/fakultas)* | — | **ALL** | **DESC** | — | — | — |
| `number_format:manage` *(Pola nomor surat atomik)* | — | **ALL** | — | — | — | — |
| `letter_type:manage` *(Template HTML & Form Schema)* | — | **ALL** | **DESC** | — | — | — |
| `letter:create` *(Ajukan surat & F-06 sampel)* | — | **ALL** | **DESC** | **UNIT** | **OWN** | **COND** *(F-06 / Pelatihan)* |
| `letter:read` *(Lihat daftar & detail surat)* | — | **ALL** | **DESC** | **UNIT** | **OWN** | **COND** *(Public QR Verify)* |
| `letter:issue` & `letter:revoke` *(Terbit PDF / Cabut)* | — | **ALL** | **DESC** | **UNIT** *(Kalab)* | — | — |
| `research_output:verify` *(Verifikasi syarat Bebas Lab)* | — | **ALL** | **DESC** | **UNIT** | — | — |
| **5. Ruang Lab & Praktikum** |  |  |  |  |  |  |
| `room:manage` *(Master ruang, rules & room_blocks)* | — | **ALL** | **DESC** | **UNIT** | — | — |
| `room:read_public` *(Kalender jadwal warna prodi)* | — | **ALL** | **ALL** | **ALL** | **ALL** | **ALL** *(Publik)* |
| `practicum:manage` *(Mata kuliah, modul PDF & alat)* | — | **ALL** | **DESC** | **UNIT** | — | — |
| **6. Inventaris & Peminjaman (Booking)** |  |  |  |  |  |  |
| `asset:manage` *(Katalog barang, unit QR & kategori)* | — | **ALL** | **DESC** | **UNIT** | — | — |
| `asset:stock_adjust` *(Mutasi stok masuk/keluar)* | — | **ALL** | **DESC** | **UNIT** | — | — |
| `booking:create` *(Pinjam ruang & alat multi-item)* | — | **ALL** | **DESC** | **UNIT** | **OWN** | **COND** *(External Allowed)* |
| `booking:read` *(Lihat tiket & jadwal peminjaman)* | — | **ALL** | **DESC** | **UNIT** | **OWN** | **COND** *(Public QR Checkin)* |
| `booking:handover_return` *(Serah terima & tanggungan)* | — | **ALL** | **DESC** | **UNIT** | — | — |
| `booking:revise_resources` *(Addendum alat saat praktik)* | — | **ALL** | **DESC** | **UNIT** | — | — |
| `booking:cancel_any` *(Batalkan paksa jadwal bentrok)* | — | **ALL** | **DESC** | **UNIT** *(Kalab)* | — | — |
| **7. Audit, Portal & Fase 2 (PC / AI Guard)** |  |  |  |  |  |  |
| `audit:read` *(Log before/after JSONB immutable)* | **ALL** *(Platform)* | **ALL** *(Tenant)* | — | — | — | — |
| `portal:manage` *(CRUD launcher aplikasi eksternal)* | — | **ALL** | — | — | — | — |
| `asset:opname_maintenance` *(Stock opname & perbaikan)* | — | **ALL** | **DESC** | **UNIT** | — | — |
| `pc_control:manage` *(Lock/unlock workstation & alert)* | — | **ALL** | **DESC** | **UNIT** | — | — |
| `pc_session:use` *(Login fisik di komputer lab)* | — | **ALL** | **DESC** | **UNIT** | **OWN** *(Sesuai Jadwal)* | **COND** *(Sesuai Jadwal)* |

---

### 3. Mekanisme Penegakan Otorisasi di Backend (`policy_engine.py` & PostgreSQL)

Setiap *request* API melewati 4 lapis validasi berurutan untuk menjamin tidak ada kebocoran hak akses antar-hierarki:

1. **Resolusi Tenant & Isolasi DB (`middleware.py` + `database.py`)**:
Subdomain (`uinsa.sinflab.my.id`) atau header `X-Tenant-Slug` dipetakan ke `tenant_id`, lalu sistem mengeksekusi `SET LOCAL app.tenant_id = '<uuid>'` pada transaksi PostgreSQL agar kebijakan **Row-Level Security (RLS)** memblokir baris milik tenant lain secara otomatis.


2. **Evaluasi *Explicit Deny* (`role_permissions` & `user_permission_overrides`)**:
Jika pengguna memiliki aturan `effect = 'deny'` pada level peran maupun pengecualian individu di *materialized path* target, akses langsung ditolak (`403 PermissionDenied`) meskipun peran lain memberikan `allow`.


3. **Pewarisan *Materialized Path* (`org_units.path`)**:
Untuk objek yang berada di suatu unit $X$ (misal `/uuidFak/uuidProdi/uuidLab/`), sistem memeriksa apakah pengguna memiliki `user_roles` aktif (`revoked_at IS NULL` dan `now()` berada di antara `valid_from` dan `valid_until`) di mana `X.path LIKE role_unit.path || '%'`.


4. **Evaluasi Atribut ABAC (`conditions` JSONB)**:
Jika izin diberikan dengan syarat (misal `{"own_only": true}` pada `MAHASISWA` atau `{"max_duration_hours": 4}` pada `ASLAB`), mesin kebijakan memverifikasi atribut objek terhadap identitas pemohon sebelum meneruskan eksekusi ke *service layer*.