# Checklist Implementasi & Urutan Pembuatan File — One Gate / Pintas (SIM Lab SaaS)

Dokumen ini merupakan hasil penggabungan (*merge*) panduan langkah demi langkah (*step-by-step*) untuk membangun aplikasi **One Gate / Pintas** (`sinflab.my.id`) dari persiapan infrastruktur hingga integrasi Backend (FastAPI) dan Frontend (React + TypeScript + Vite + TanStack Query), termasuk seluruh penyesuaian operasional layanan laboratorium (Katalog Modul Praktikum, *One-Click Email Approval*, Logistik Pengambilan/Pengembalian & Tanggungan Alat, Revisi Alat Saat Praktikum, Luaran Penelitian/Bebas Lab, serta Penerimaan Sampel F-06).

---

## Tahap 0: Persiapan Infrastruktur, Database & IdP (Wajib Pertama)

Sebelum menulis kode aplikasi, pastikan layanan pendukung berjalan dan terkonfigurasi dengan benar:

- [x] **Setup PostgreSQL 16+**:
  - Buat database utama (misal: `onegate_db` / `pintaslabfstv1_db`).
  - **Penting untuk RLS**: Buat *role/user* khusus aplikasi (`onegate_app_user`) yang **bukan `SUPERUSER`** dan tidak memiliki atribut `BYPASSRLS`, agar kebijakan *Row-Level Security* (`RLS`) aktif mengisolasi data antar-tenant.
  - Aktifkan ekstensi wajib melalui SQL superuser:
    ```sql
    CREATE EXTENSION IF NOT EXISTS "pgcrypto";
    CREATE EXTENSION IF NOT EXISTS "btree_gist";
    CREATE EXTENSION IF NOT EXISTS "citext";
    ```
- [x] **Setup Redis 7+**:
  - Aktifkan autentikasi password (`requirepass`) untuk penyimpanan *rate-limit*, *cache* sesi, dan status *real-time* PC (Fase 2).
- [x] **Setup MinIO / S3 Object Storage**:
  - Dua bucket dengan kebijakan berbeda sudah dibuat di `https://api-minio.sinflab.my.id`:
    - `pintas-storage-labfst` — *Private*, **hanya bisa diakses lewat Presigned URL** (surat, lampiran, modul praktikum, avatar, import/export).
    - `pintas-media-public` — *Public read*, **link permanen tanpa kedaluwarsa** (foto blog, portofolio, aset web, dokumentasi video/audio/dokumen).
  - Pohon folder dibuat oleh `backend/scripts/bootstrap_minio.py` (idempoten). Rincian lengkap di [storage-layout.md](storage-layout.md).
  - Terverifikasi: link permanen → `200` tanpa login, URL polos bucket privat → `403`, presigned → `200`, listing bucket publik → `403`.
- [ ] **Setup Generic OIDC / SSO Provider (`sso.sinflab.my.id`)**:
  - Konfigurasi sisi server sudah ada di `backend/.env` (`OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`) dan alur OIDC di backend sudah berfungsi — yang belum adalah pembuatan Realm/Client + registrasi *Redirect URI* di sisi Keycloak/Authentik.
  - Buat Realm (misal: `SINF-UINSA`) dan Client OIDC (`sinf-web-client`) dengan *Standard Flow (Authorization Code + PKCE)* pada Keycloak / Authentik / Cloudflare Access.
  - Daftarkan *Valid Redirect URIs*: `https://api.sinflab.my.id/api/v1/auth/sso/callback` dan `http://localhost:3008/auth/oidc/callback`.
  - Pastikan klaim `email`, `email_verified`, `preferred_username`, dan `groups` / `realm_access.roles` dikirimkan dalam *ID Token / UserInfo*.
- [ ] **Setup DNS Lokal / Reverse Proxy**:
  - Tambahkan entri `127.0.0.1 sinflab.my.id api.sinflab.my.id uinsa.sinflab.my.id` di file `hosts` untuk pengujian *subdomain multi-tenant*.

---

## Tahap 1: Fondasi Backend (`backend/`)

Bangun kerangka inti FastAPI dan koneksi database terlebih dahulu sebelum membuat modul fitur.

### 1.1 Konfigurasi Root & Environment
- [x] `backend/requirements.txt` — Daftar pustaka utama (`fastapi`, `uvicorn[standard]`, `sqlalchemy[asyncio]`, `asyncpg`, `alembic`, `pydantic-settings`, `email-validator`, `pyjwt[crypto]`, `argon2-cffi`, `cryptography`, `pyotp`, `httpx`, `boto3`, `redis`, `qrcode[pil]`, `jinja2`, `pytest`, `pytest-asyncio`, `ruff`, `mypy`).
- [x] `backend/.env.example` & `backend/.env` — Konfigurasi server, kredensial DB, Redis, MinIO, kunci enkripsi `ENCRYPTION_FERNET_KEY`, dan konfigurasi OIDC.
- [x] `backend/pyproject.toml` — Konfigurasi standar `pytest`, `ruff` (linter/formatter), dan `mypy`.
- [x] `backend/Dockerfile`, `backend/.dockerignore`, & `backend/docker-entrypoint.sh` — Skrip containerisasi untuk menjalankan `alembic upgrade head` otomatis sebelum `uvicorn` menyala.

### 1.2 Core & Common Layer
- [x] `backend/app/core/config.py` — Class `Settings(BaseSettings)` untuk memvalidasi seluruh variabel `.env`.
- [x] `backend/app/core/database.py` — Konfigurasi `create_async_engine`, `async_sessionmaker`, serta fungsi injeksi `set_config('app.tenant_id', ...)` di setiap transaksi database.
- [x] `backend/app/common/base_model.py` — `DeclarativeBase` beserta *Mixin* standar (`UUIDMixin`, `TimestampMixin`, `SoftDeleteMixin`, `TenantMixin`).
- [ ] `backend/app/common/exceptions.py` — Definisi *custom exception* (`AppException`, `TenantNotFound`, `ScheduleConflict`, `PermissionDenied` sudah ada; tinggal tambah `LiabilityPendingError` saat modul `bookings`/`letters` dibuat).
  - Catatan audit: `ScheduleConflict` juga belum ada (akan dipakai saat modul `bookings` menangani bentrok jadwal).
- [x] `backend/app/common/responses.py` & `backend/app/common/pagination.py` — Format pembungkus JSON API (`{ success, message, data, meta }`) dan helper paginasi.
- [ ] `backend/app/common/utils.py` — Helper konversi angka ke bulan Romawi & generator token QR/token kriptografis sudah ada; tinggal tambah generator kalimat deskripsi logistik alat otomatis & *slugifier*.
- [x] `backend/app/core/security.py` — Hashing password Argon2id, generator/verifier JWT internal, dan utilitas TOTP MFA + Fernet encryption.
- [x] `backend/app/core/redis.py` & `backend/app/core/storage.py` — Koneksi *async* Redis (rate-limit, cache izin, state PC) dan *wrapper* MinIO/S3 (upload + SHA-256 + *presigned URL*).
  - `storage.py` kini mendukung dua mode akses: presigned URL (bucket privat) dan link permanen (bucket publik), plus definisi pohon folder. Lihat [storage-layout.md](storage-layout.md).
- [x] `backend/app/core/oidc.py` — Client generik OIDC Discovery (`/.well-known/openid-configuration`) yang mendukung Keycloak, Authentik, Cloudflare Access, maupun Google Workspace.
- [x] `backend/app/core/middleware.py` — `RequestContextMiddleware` (membaca subdomain atau header `X-Tenant-ID`/`X-Tenant-Slug`), injeksi `X-Request-ID`, dan konteks audit.
- [x] `backend/app/core/health.py` — Deep health check konkuren untuk `backend`, `db` (PostgreSQL), `redis`, `minio`, `smtp`, dan `sso` (OIDC).

---

## Tahap 2: Model Database & Migrasi Alembic (`backend/alembic/`)

Buat seluruh model SQLAlchemy terlebih dahulu agar *autogenerate* Alembic dapat mendeteksi skema tabel dengan akurat:

- [x] `backend/app/modules/tenants/models.py` — Tabel `tenants`, `tenant_identity_providers`, dan `tenant_subscriptions` (migrasi `73027d8ba47e`).
- [ ] `backend/app/modules/users/models.py` — Tabel `users` (termasuk `username`), `platform_admins`, `tenant_members`, `user_identities` sudah dibuat.
  - [x] `preferences` — sudah ada sebagai **kolom JSONB** `users.preferences` (migrasi `ed2800d8708a`), bukan tabel terpisah.
  - [ ] 5 tabel profil (`student_profiles`, `lecturer_profiles`, `staff_profiles`, `alumni_profiles`, `external_participant_profiles`) — belum ada.
- [ ] `backend/app/modules/auth/models.py` — Tabel `sessions` & `login_history` sudah dibuat; tinggal tambah `password_reset_tokens`, `mfa`, `api_keys`.
- [ ] `backend/app/modules/org_units/models.py` —
  - [x] `org_units` (*materialized path* `path` + `color_hex` kalender prodi + `settings`) — sudah ada (migrasi `f796f2f05a85`).
  - [ ] `academic_periods`, `organizations`, `user_organizations`, `lab_assignments` — belum ada.
- [ ] `backend/app/modules/iam/models.py` —
  - [x] `permissions`, `roles`, `role_permissions`, `user_roles`, `user_permission_overrides` — sudah ada (migrasi `4c8ba6d95df1`).
  - [ ] `role_assignment_rules`, `role_requests` — belum ada.
- [ ] `backend/app/modules/approvals/models.py` — Tabel `approval_flows`, `approval_flow_steps`, `approval_requests`, `approval_tasks`, serta `approval_action_tokens` (untuk *one-click email approval* Dosen PJ).
- [x] `backend/app/modules/storage/models.py` — Tabel `storage_folders`, `storage_objects`, `storage_shares`, `storage_tenant_usage`.
  - [x] Modul `media` yang pernah dirancang **tidak** diimplementasikan; digantikan modul `storage`.
  - [x] Publish = *copy*: master privat tetap ada di bucket privat, publish menyalin byte ke bucket publik (`public_bucket`/`public_object_key`), unpublish menghapus salinannya tanpa kehilangan master.
- [ ] `backend/app/modules/practicums/models.py` — Tabel `practicum_courses` & `practicum_modules` (master mata kuliah, file modul PDF tunggal, & `default_items` JSONB).
- [ ] `backend/app/modules/letters/models.py` — Tabel `tenant_letterheads`, `document_number_formats`, `document_sequences`, `letter_types`, `letter_type_versions`, `letters`, `letter_attachments`, serta `research_outputs` (logbook/artikel/sertifikat syarat bebas lab) & `sample_submissions` (Form F-06).
- [ ] `backend/app/modules/rooms/models.py` — Tabel `rooms`, `room_blocks`.
- [ ] `backend/app/modules/inventory/models.py` — Tabel `asset_categories`, `storage_locations`, `asset_items`, `asset_units`, `asset_stocks`, `asset_stock_logs`, serta tabel Fase 2 (`asset_transfers`, `stock_opnames`, `stock_opname_lines`, `asset_damage_reports`, `asset_maintenance_logs`).
- [ ] `backend/app/modules/bookings/models.py` — Tabel `bookings` (dilengkapi `overtime_letter_id`, `practicum_module_id`, `liability_status`, `liability_note`, `auto_description`), `booking_resources` (dilengkapi `handover_status`, `handover_note`, `return_completeness`), serta `booking_resource_revisions` (log perubahan alat saat praktikum).
- [ ] `backend/app/modules/notifications/models.py` & `backend/app/modules/audit/models.py` — Tabel `notifications`, `notification_outbox`, `audit_logs`.
- [ ] `backend/app/modules/portal/models.py` & `backend/app/modules/pc_control/models.py` — Tabel `external_applications`, `application_roles`, serta tabel Fase 2 (`pc_assets`, `pc_sessions`, `pc_connection_logs`, `security_alerts`, `ai_telemetry_logs`).
- [ ] **Konfigurasi Alembic**:
  - [x] `backend/alembic/env.py` — Konfigurasi async SQLAlchemy & migrasi awal `799baee59274_init_tenants_users_auth.py` (`tenants`, `tenant_identity_providers`, `users`, `platform_admins`, `tenant_members`, `user_identities`, `sessions`, `login_history`) sudah dijalankan (`alembic upgrade head`).
  - [x] Seluruh `models.py` yang ada sudah di-import ke `alembic/env.py` (`auth`, `iam`, `org_units`, `tenants`, `users`). Modul baru wajib ditambahkan ke sini agar ikut ter-*autogenerate*.
  - [ ] Jalankan `alembic revision --autogenerate -m "init_schema_v2"` setelah modul domain baru tersedia.
  - [ ] **Edit manual file migrasi hasil generate** untuk menambahkan:
    1. [ ] *Exclusion constraint* `EXCLUDE USING gist` pada `booking_resources` (`room_id` dan `unit_id`).
    2. [ ] *Partial unique index* (`WHERE deleted_at IS NULL` dan `NULLS NOT DISTINCT`).
    3. [x] Kebijakan `ENABLE ROW LEVEL SECURITY` dan `CREATE POLICY tenant_isolation` — sudah ada untuk 7 tabel bertenant (`org_units`, `roles`, `role_permissions`, `user_roles`, `user_permission_overrides`, `tenant_members`, `tenant_identity_providers`) pada migrasi `4c8ba6d95df1`.
       - ⚠️ Belum berlaku untuk `tenant_subscriptions` dan tabel domain yang akan datang.
       - ⚠️ **Policy tidak membatasi apa pun selama aplikasi terhubung sebagai role ber-`BYPASSRLS`** — lihat Catatan Audit butir 1.
    4. [ ] Trigger PostgreSQL `set_updated_at()` dan pencabutan hak `UPDATE, DELETE` pada `audit_logs`.
  - [x] `alembic upgrade head` sudah dijalankan — versi DB saat ini `73027d8ba47e`, 16 tabel terpasang di PostgreSQL.

---

## Tahap 3: Modul Bisnis & API Backend (`backend/app/modules/`)

Kerjakan modul secara berurutan mengikuti rantai ketergantungan (*dependency chain*):

### 3.1 Seeder, Tenant, Auth & IAM (Fondasi Akses)
- [x] `backend/app/seeds/` — `initial_seed.py` (tenant `sinflab`, `labsifst`, `uinsa`, `fst-uinsa`, user admin & Platform Admin), `permissions_seed.py` (36 permission), dan `tenant_defaults_seed.py` (8 role template: `TENANT_ADMIN`, `DEKAN_KAPRODI`, `KALAB`, `ASLAB`, `STAFF_LAB`, `DOSEN`, `MAHASISWA`, `EXTERNAL_GUEST`) — semuanya sudah dibuat **dan dijalankan** (terverifikasi di database).
- [x] `backend/app/core/policy_engine.py` — Mesin evaluasi izin (*Scoped RBAC* + *Materialized Path* + *User Override* + *ABAC JSON conditions*).
- [x] `backend/app/api/deps.py` — Dependency `get_db`, `get_current_user`, `resolve_tenant`, `resolve_optional_tenant`, `require_permission("...")`, dan `get_pagination`.
- [x] `backend/app/modules/tenants/` (`schemas.py`, `repository.py`, `service.py`, `router.py`) — CRUD tenant, konfigurasi IdP SSO per tenant (dengan `claim_mapping`), validasi kuota paket langganan, overview platform/tenant, bulk import/export, dan manajemen anggota (platform & tenant scope).
- [ ] `backend/app/modules/users/` (`schemas.py`, `repository.py`, `service.py`, `router.py`).
  - [x] Manajemen keanggotaan tenant sudah ada, tetapi ditempatkan di `modules/tenants/` (`/platform/users`, `/tenant/members`) — belum dipisah ke modul `users`.
  - [ ] Profil akademik, dropdown dosen tervalidasi (NIP & email terkunci), dan koreksi email pemohon sebelum *approval*.
- [ ] `backend/app/modules/auth/` (`schemas.py`, `repository.py`, `service.py`, `router.py`).
  - [x] Register, Login (email & username), Refresh token, Logout, OIDC PKCE (`/sso/login`, `/sso/callback`), `/auth/me`, join-tenant, dan preferensi pengguna — selesai dan teruji.
  - [ ] MFA (TOTP enroll/verify) — util TOTP sudah ada di `core/security.py` tetapi belum dipakai modul auth.
  - [ ] *Password reset* — halaman FE sudah ada (`/reset-password`) tetapi endpoint backend belum.
  - [ ] *Back-Channel Logout* endpoint.
- [ ] `backend/app/modules/org_units/` & `backend/app/modules/iam/` —
  - [x] Matriks *role-permission* (CRUD role, clone role, update permission per role) dan *user permission override* (allow/deny) — `modules/iam/router.py`.
  - [ ] CRUD pohon unit organisasi sebagai **backend endpoint** — model `org_units` sudah ada dan FE sudah memakai `/tenant/departments`, tetapi modul `org_units` belum punya `service.py`/`router.py` sendiri.
  - [ ] Periode akademik (`academic_periods`).
  - [ ] Persetujuan pengajuan peran (`role_requests`) & aturan auto-assignment (`role_assignment_rules`).
- [ ] `backend/app/modules/audit/` — Helper pencatatan `audit_logs` setiap kali terjadi perubahan peran, izin, revisi alat, atau persetujuan.

### 3.2 Mesin Persetujuan, Praktikum, Persuratan & Peminjaman (Core Fase 1)
- [ ] `backend/app/modules/approvals/` (`models.py`, `schemas.py`, `repository.py`, `service.py`, `router.py`) — Mesin workflow generik (`approval_flows` $\rightarrow$ `approval_requests` $\rightarrow$ `approval_tasks`) serta penerbitan & validasi idempoten `approval_action_tokens` untuk klik Setujui/Tolak langsung dari email Dosen PJ.
- [x] `backend/app/modules/storage/` (`models.py`, `schemas.py`, `repository.py`, `policy.py`, `service.py`, `router.py`, `seed.py`) — Object Storage MinIO: visibilitas `private`/`restricted`/`public`, share per objek (user/role/link bertoken), publish/unpublish, aset web, & meter kuota.
- [ ] `backend/app/modules/notifications/` — Helper *enqueue* notifikasi ke `notification_outbox` (termasuk formatter tautan pesan WhatsApp `wa.me` untuk penagihan tanggungan).
- [ ] `backend/app/modules/practicums/` (`models.py`, `schemas.py`, `repository.py`, `service.py`, `router.py`) — CRUD mata kuliah & acara praktikum beserta lampiran modul PDF tunggal dan daftar alat standar (`default_items`).
- [ ] `backend/app/modules/letters/` (`number_generator.py`, `pdf_renderer.py`, `schemas.py`, `repository.py`, `service.py`, `router.py`) — Parser nomor surat atomik (`SELECT ... FOR UPDATE`), versioning template, penerimaan sampel Form F-06 (`sample_submissions`), pengajuan luaran penelitian (`research_outputs`), validasi otomatis prasyarat **Surat Bebas Lab** (cek luaran terverifikasi & `liability_status == 'cleared'`), render PDF + QR, dan pencabutan surat.
- [ ] `backend/app/modules/rooms/` & `backend/app/modules/inventory/` — CRUD ruang lab, jadwal blokir (`room_blocks`), katalog aset, unit ber-QR, dan kartu stok.
- [ ] `backend/app/modules/bookings/` (`models.py`, `schemas.py`, `repository.py`, `service.py`, `logistics_service.py`, `router.py`) — Pengajuan peminjaman multi-sumber daya (dengan deteksi otomatis jam lembur wajib `overtime_letter_id` dan *auto-fill* item dari `practicum_module_id`), penanganan error bentrok jadwal `409 Conflict`, *check-in* QR, alur logistik serah terima (`Taken` / `Not Required`), pengembalian (`Returned - Complete/Incomplete`), status tanggungan (`Selesai` / `Belum Selesai`), serta addendum revisi alat saat praktikum (`booking_resource_revisions`) dengan kirim ulang email daftar alat terbaru ke mahasiswa.
- [ ] `backend/app/modules/portal/` — Endpoint launcher aplikasi eksternal terfilter per role.
- [x] `backend/app/api/v1/router.py`, `public_router.py`, & `backend/app/main.py` — Fondasi router, `/health`, `/auth/*`, stub endpoint publik (`/public/calendar`, `/public/approvals/one-click`, `/public/letters/verify/{qr_token}`, `/public/bookings/checkin/{qr_token}`), CORS, dan *exception handler* global sudah dibuat.
  - [x] Router `iam` sudah ter-mount (`/api/v1/iam`).
  - [x] Router `storage` sudah ter-mount (`/api/v1/storage`) + endpoint publik `/api/v1/public/storage/shares/{token}`.
  - [ ] Modul domain lain (`approvals`, `letters`, `rooms`, `inventory`, `bookings`, `practicums`, `portal`) masih dikomentari di `router.py` — akan dipasang setelah modulnya selesai.
- [ ] `backend/app/workers/` (`outbox_worker.py`, `booking_scheduler.py`, `cleanup_worker.py`) — Worker latar belakang pengirim Email/WA/Telegram, **auto-reminder H-3 berakhirnya izin penelitian**, penanda `no_show`/`expired`, dan pembersih sesi.

---

## Tahap 4: Fondasi Frontend (`frontend/`)

Setelah endpoint autentikasi dan tenant di backend siap diuji (`http://localhost:8001/docs`), mulai bangun frontend React + TypeScript + Vite:

### 4.1 Setup Proyek & Infrastruktur Inti
- [ ] `frontend/package.json`, `tsconfig.json`, `vite.config.ts` —
  - [x] Path alias `@/*`, serta instalasi `@tanstack/react-query`, `react-router-dom`, `zustand`, `react-hook-form`, `zod`, `lucide-react`, `tailwindcss`, `xlsx`.
  - [ ] Port dev: `vite.config.ts` memakai `8004` (port `3008` hanya untuk `preview`) — checklist menyebut `3008`, perlu diseragamkan.
  - [ ] `allowedHosts`: saat ini `pintas.sinflab.my.id` & `www.pintas.sinflab.my.id`, **belum memuat `sinflab.my.id`** — subdomain tenant seperti `uinsa.sinflab.my.id` akan ditolak dev server.
  - [ ] ⚠️ Proxy `/api` diarahkan ke `http://localhost:8003`, sedangkan backend berjalan di `PORT=8002` — dev API tidak akan sampai ke backend (lihat Catatan Audit butir 2).
- [x] `frontend/.env.example` & `frontend/.env` — `VITE_API_BASE_URL=/api/v1`, `VITE_ROOT_DOMAIN=sinflab.my.id`, `VITE_DEFAULT_TENANT_SLUG=sinflab` (plus `PORT_FE` & `VITE_API_TARGET`).
- [x] Konfigurasi Tailwind CSS dan variabel tema (*light/dark mode* + preset warna).
  - Catatan: implementasinya berada di `frontend/src/index.css` (bukan `src/styles/globals.css` & `themes.css`) dengan token `@theme inline` dan mode gelap via `@custom-variant dark`; preset warna di `frontend/src/hooks/use-custom-theme.ts`.
- [x] `frontend/src/core/tenant/tenantResolver.ts` & `useTenantContext.ts` — Deteksi otomatis *slug* tenant dari subdomain URL (`uinsa.sinflab.my.id`), plus `switchTenant` & penguncian subdomain.
- [x] `frontend/src/core/auth/authStore.ts`, `pkce.ts`, & `RouteGuards.tsx` — Penyimpanan token (zustand + multi-akun), generator PKCE OIDC (SHA-256), dan komponen `<ProtectedRoute />` serta `<PermissionGuard />` (nama persis sesuai checklist; ada pula `GuestOnlyRoute` & `PlatformAdminRoute`).
- [x] `frontend/src/core/api/client.ts`, `queryKeys.ts`, & `errorHandler.ts` — HTTP client dengan injeksi header `Authorization` & `X-Tenant-Slug` (plus `X-Org-Unit-Path`), auto-refresh token `401` dengan dedupe `refreshPromise`, *Query Keys* terisolasi per tenant, dan normalisasi error 422/Axios.
- [ ] Jalankan `npx openapi-typescript http://localhost:8001/openapi.json -o src/core/api/generated.d.ts` untuk menghasilkan tipe TypeScript otomatis dari backend.
- [x] `frontend/src/app/providers.tsx`, `router.tsx`, & `App.tsx` — Setup `QueryClientProvider` (beserta theme/language/notification/upload provider) dan struktur rute aplikasi termasuk rute publik tanpa login.

### 4.2 Komponen Layout & Mesin Dinamis Bersama
- [ ] `frontend/src/components/ui/` — Instal komponen dasar `shadcn/ui`.
  - [x] Sudah ada: `button`, `input`, `label`, `badge`, `card`, `avatar`, `breadcrumb`, `collapsible`, `dialog`, `dropdown-menu`, `separator`, `switch`.
  - [ ] Belum: `select`, `sheet`, `table`, `tabs`, `calendar`.
  - [x] `toast` digantikan store notifikasi sendiri (`core/feedback/feedbackStore.ts` + `components/feedback/FeedbackOverlay.tsx`) dan berfungsi.
- [x] Kerangka dashboard — implementasi berada di `components/layouts/MainLayout.tsx` (AppShell + topbar inline), `components/navigation/Sidebar.tsx`, `components/mode-toggle.tsx`, `components/language-toggle.tsx`, dan pemilih tema di `pages/GeneralSettingsPage.tsx`.
  - ⚠️ Menu sidebar saat ini Visibility berbasis `role_codes`/`member_type`; daftar `permissions` hanya dipakai sebagai gerbang menu admin — belum "otomatis menyesuaikan daftar *permissions*" seperti diminta checklist.
  - ⚠️ `ModeToggle` & `LanguageToggle` masih dikomentari di `Sidebar.tsx` sehingga tidak terjangkau dari sidebar.
- [ ] `frontend/src/components/shared/` —
  - [x] `DataTable.tsx` (846 baris: sort, pencarian, inline create/edit/delete, bulk selection, import/export CSV-JSON-XLSX) dan `StatusBadge.tsx`.
  - [ ] `OrgUnitTreeSelect.tsx`, `QrCodeViewer.tsx`, `QrScannerModal.tsx` — belum ada.
  - [x] Setara `FileUploader` tersedia di `components/upload/` (`GlobalDropZone`, `UploadProvider`, `UploadToaster`) dan `components/dokumen/DocumentPreview.tsx` untuk pratinjau PDF/gambar.
- [ ] `frontend/src/components/dynamic-form/` (`schemaToZod.ts`, `fieldRegistry.tsx`, `DynamicFormRenderer.tsx`) — Mesin perender form pengajuan surat otomatis dari `form_schema` JSON (mendukung field *lookup* dosen terkunci dan pilihan unit).
- [ ] `frontend/src/components/workflow-builder/` (`ApprovalFlowEditor.tsx`, `ApprovalTimeline.tsx`) — Komponen penyusun dan penampil progres persetujuan berjenjang.

---

## Tahap 5: Halaman Fitur Frontend (`frontend/src/features/`)

Bangun halaman fitur mengikuti urutan alur pengguna dari login hingga transaksi harian:

- [x] `features/auth/` — `LoginPage.tsx` (login lokal + tombol SSO dinamis per tenant), `OidcCallbackPage.tsx`, dan `ResetPasswordPage.tsx` (OTP + password) sudah berfungsi.
  - Catatan: `LoginForm.tsx` & `MfaChallengeForm.tsx` tidak dipisah sebagai file terpisah (form menyatu di dalam halaman).
  - ⚠️ Halaman reset-password sudah ada tetapi endpoint backend-nya belum — lihat Tahap 3.1.
- [x] `features/public-verify/` (`VerifyDocumentPage.tsx`, `PublicCalendarPage.tsx`, `OneClickApprovalPage.tsx`) — ketiganya sudah memanggil API publik nyata (`/public/letters/verify/{qr_token}`, `/public/calendar`, `/public/approvals/one-click`).
  - ⚠️ Endpoint publik di backend masih **stub** (`verified: false`, `processed: false`) — menunggu modul `approvals`/`letters`/`bookings`.
  - ⚠️ Legenda kode warna per Program Studi pada kalender publik belum dirender (data masih dump JSON mentah).
- [x] `features/dashboard/` (`DashboardPage.tsx`) — Ringkasan metrik operasional & tenant sudah berfungsi (workspace, system health, platform/tenant overview).
  - ⚠️ Jadwal ruang hari ini & pintasan persetujuan belum ada (menunggu modul `rooms`/`approvals`).
- [ ] `features/org-units/` & `features/iam/` —
  - [x] `features/admin/pages/OrgUnitsPage.tsx` — CRUD unit organisasi + pemilih `color_hex` + impor CSV.
  - [x] `features/admin/pages/RolesPermissionsPage.tsx` — matriks role × permission, buat role, dan user override.
  - [x] `features/admin/pages/UsersAccountsPage.tsx` — keanggotaan (tier platform/tenant, member internal/eksternal,Assignment peran).
  - [ ] `RoleRequestsPage.tsx` — pengajuan peran mandiri belum ada (butuh tabel `role_requests`).
- [ ] `features/approvals/` (`ApprovalInboxPage.tsx`, `ApprovalFlowsPage.tsx`) — **masih stub** ("Belum ada tugas persetujuan tertunda" / "Siap dihubungkan dengan endpoint `/api/v1/approval-flows`"). Butuh modul `approvals` di backend.
- [ ] `features/practicums/` — `PracticumCatalogPage.tsx` sudah ada di `features/operations/pages/OperationPages.tsx` tetapi **masih stub**. `ModuleFormModal.tsx` belum ada.
- [ ] `features/letters/` — `LettersListPage.tsx`, `LetterCreatePage.tsx`, `LetterAdminConfigPage.tsx` sudah ada di `features/letters/pages/LetterPages.tsx` tetapi **masih stub**. `LetterDetailPage.tsx`, `ResearchOutputModal.tsx`, `SampleReceiptForm.tsx` belum ada. Butuh modul `letters` di backend.
- [ ] `features/rooms/` & `features/inventory/` — `RoomsCatalogPage.tsx` dan `InventoryCatalogPage.tsx` sudah ada di `features/operations/pages/OperationPages.tsx` tetapi **masih stub**. `RoomDetailSchedulePage.tsx` & `InventoryUnitsStockPage.tsx` belum ada.
- [ ] `features/bookings/` — `BookingsListPage.tsx` sudah ada di `features/operations/pages/OperationPages.tsx` tetapi **masih stub**. `BookingCreatePage.tsx`, `BookingDetailPage.tsx`, `BookingWizardForm.tsx`, `HandoverReturnModal.tsx`, `ResourceRevisionModal.tsx` belum ada.
- [x] `features/storage/` — Object Storage (menu **"Penyimpanan & Aset"**):
  - [x] `api/useStorage.ts` — hook TanStack Query: folder, objek, aset web, share target, share, usage.
  - [x] `pages/StorageBrowserPage.tsx` (`/storage`) — pohon folder + tabel objek + pencarian/filter visibilitas + meter kuota; aksi baris: unduh, salin link publik, bagikan, publish/unpublish, ubah nama, hapus.
  - [x] `pages/StorageAssetsPage.tsx` (`/storage/assets`) — pustaka aset web (grid, filter kategori, publish per aset, salin link publik).
  - [x] `components/StorageFolderTree.tsx`, `StorageUploadDialog.tsx`, `StorageShareDialog.tsx`, `StorageAssetPicker.tsx`.
  - [x] `pages/StorageShareLinkPage.tsx` (`/s/:token`) — meneruskan tautan berbagi backend ke endpoint publik.
  - [x] Integrasi: `navigation.ts` (grup sidebar + ⌘K), `router.tsx`, `UploadProvider` (drag-drop global → `POST /storage/objects`), `TenantProfilePage` (pilih logo dari Aset Web), `Sidebar` (render logo tenant).
  - ⚠️ Verifikasi UI belum dilakukan manual di browser (lingkungan ini tidak punya browser headless) — alur API sudah diverifikasi via `curl`.
- [ ] `features/portal/` & `features/settings/` —
  - [x] `TenantSsoConfigPage.tsx` (load/save OIDC per tenant) sudah berfungsi.
  - [ ] `PortalLauncherPage.tsx` (masih stub di `features/admin/pages/AdminPages.tsx`), `AuditLogsPage.tsx` (masih stub), `TenantGeneralSettingsPage.tsx` (duplikat stub; router memakai `pages/GeneralSettingsPage.tsx` yang berisi pengaturan *tampilan*, bukan pengaturan tenant), `SubscriptionUsagePage.tsx` — belum tersedia.

---

## Tahap 6: Pengujian & Deployment (`tests/` & Production)

- [x] **Unit Test Fondasi (`backend/tests/unit/`)**: `test_common.py`, `test_core.py`, `test_api.py`, `test_auth.py` (**22 passed** — `pytest -q` di `backend/`).
- [ ] **Integration Test Isolasi Multi-Tenant & Concurrency (`backend/tests/integration/`)**:
  - Uji bahwa token dari *Tenant A* tidak bisa membaca/mengubah data milik *Tenant B* (verifikasi `RLS` PostgreSQL).
  - Uji *concurrency* peminjaman ruang pada jam yang sama oleh 2 pengguna bersamaan untuk memastikan *Exclusion Constraint* mengembalikan `409 Conflict` tanpa data ganda.
  - Uji *concurrency* penerbitan nomor surat bersamaan untuk memastikan `document_sequences` menghasilkan nomor urut berurutan tanpa duplikat.
  - Uji *idempotency* endpoint `/public/approvals/one-click` agar klik kedua pada tautan email yang sama tidak memicu notifikasi ganda.
  - Uji validasi prasyarat **Surat Bebas Lab** (ditolak jika masih ada `liability_status = 'pending'` atau luaran penelitian belum diverifikasi).
- [ ] **Build & Deployment**:
  - [ ] Jalankan `npm run typecheck && npm run build` di `frontend/`.
    - ⚠️ Script `typecheck` **belum ada** di `package.json` (hanya `dev`, `build`, `lint`, `preview`). Type-check saat ini berjalan sebagai bagian `build` (`tsc -b && vite build`) — sudah lulus.
    - [x] `npm run build` sudah dijalankan dan bundle `frontend/dist` diperbarui.
  - Konfigurasikan *reverse proxy* (Nginx / Caddy / Cloudflare Tunnel) untuk mengarahkan `sinflab.my.id` (dan wildcard `*.sinflab.my.id`) ke container Frontend (`3008`) serta `api.sinflab.my.id` ke container Backend (`8001`).

---

## Catatan Audit Implementasi (2026-12-05)

Hasil pemeriksaan checklist terhadap kode & database yang sedang berjalan. Semua butir di bawah ini **belum** diperbaiki — sengaja dibiarkan sebagai daftar tindakan lanjutan.

### 1. 🔴 RLS tidak membatasi apa pun saat runtime (Paling Mendesak)

Aplikasi terhubung ke PostgreSQL memakai user **`admin`** yang ber-`rolsuper = true` **dan** `rolbypassrls = true`:

```
ROLE [{'rolname': 'admin', 'rolsuper': True, 'rolbypassrls': True}]
```

Akibatnya PostgreSQL **melewati seluruh policy `tenant_isolation`**, berapa pun nilai `app.tenant_id` yang di-*inject* per transaksi (`core/database.py:30-35` → `api/deps.py:66`). Isolasi antar-tenant saat ini hanya bergantung pada filter `WHERE tenant_id = ...` di level query, bukan pada RLS.

Tahap 0 mensyaratkan role khusus aplikasi yang **bukan** `SUPERUSER` dan **tidak** punya `BYPASSRLS`. Perbaikan:

```sql
CREATE ROLE pintas_app LOGIN PASSWORD '...' NOSUPERUSER NOBYPASSRLS NOINHERIT;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO pintas_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pintas_app;
-- lalu ubah DATABASE_URL di backend/.env
```

Sembari menunggu role baru, filter `tenant_id` pada query harus selalu dipasang secara eksplisit.

### 2. 🔴 Port tidak sinkron antara frontend & backend

| Komponen | Nilai | Sumber |
|---|---|---|
| Backend | `PORT=8002` | `backend/.env` |
| Proxy dev Vite | `http://localhost:8003` | `frontend/vite.config.ts` |
| Komentar di `vite.config.ts` | `7000` | `vite.config.ts` (komentar usang) |
| Checklist | `3008` | dokumen ini |

Akibatnya request `/api/*` dari dev server tidak akan sampai ke backend. Benahi salah satu: samakan `VITE_API_TARGET`/`proxy.target` dengan `8002`, atau set `PORT=8003` di `backend/.env`.

### 3. 🟡 `allowedHosts` Vite tidak memuat domain utama

`vite.config.ts` hanya mengizinkan `pintas.sinflab.my.id` & `www.pintas.sinflab.my.id`. Domain `sinflab.my.id` dan wildcard tenant (`uinsa.sinflab.my.id`, `labsifst.sinflab.my.id`, …) akan ditolak oleh dev server. Tambahkan:

```ts
allowedHosts: ['sinflab.my.id', '.sinflab.my.id', 'localhost', '127.0.0.1'],
```

### 4. 🟡 Script `typecheck` belum ada

`frontend/package.json` hanya punya `dev`, `build`, `lint`, `preview`. Tahap 6 menyebut `npm run typecheck && npm run build`. Tambahkan:

```json
"typecheck": "tsc -b --noEmit"
```

### 5. 🟡 Menu sidebar belum berbasis daftar *permissions*

Checklist Tahap 4.2 meminta menu sidebar "otomatis menyesuaikan daftar *permissions* pengguna". Implementasi sekarang memakai `role_codes`/`member_type` untuk menentukan visibilitas menu; `permissions` hanya dipakai sebagai gerbang menu admin (`components/navigation/Sidebar.tsx:177,214`).

### 6. 🟡 `ModeToggle` & `LanguageToggle` tidak terjangkau

Keduanya masih dikomentari di `components/navigation/Sidebar.tsx` (baris 39-40, 479-480, 493-494).

### 7. 🟡 Duplikat halaman stub

`features/admin/pages/AdminPages.tsx` masih menyimpan `OrgStructurePage` & `RolesPermissionsPage` versi lama — keduanya kini digantikan oleh `features/admin/pages/OrgUnitsPage.tsx` & `RolesPermissionsPage.tsx`. Selain membingungkan, `AdminPages.tsx` juga menyimpan `PortalLauncherPage`, `AuditLogsPage`, dan `TenantGeneralSettingsPage` yang masih stub, serta `TenantGeneralSettingsPage` yang tidak dirutekan (router memakai `pages/GeneralSettingsPage.tsx` = pengaturan *tampilan*, bukan pengaturan tenant).

### 8. 🟡 Data abonnement tidak lengkap

Tabel `tenant_subscriptions` terisi hanya 2 dari 4 tenant (`sinflab`, `labsifst`). Tenant `uinsa` & `fst-uinsa` belum punya baris langganan sehingga pemeriksaan kuota tidak berjalan untuk keduanya.

### 9. 🟢 Lint

| Area | Status |
|---|---|
| `backend` — `ruff check app` | 13 error tersisa, seluruhnya `E501` (line > 100) — kondisi yang **sudah ada di `HEAD` sebelum perubahan**, tidak ada CI yang menegakkan ruff |
| `frontend` — `eslint .` | 134 masalah (84 error, 50 warning); sebagian besar berasal dari `frontend/ref/` (arsip lama) dan `frontend/src/pages/` (halaman legacy) |

### 10. 🟢 Object Storage (MinIO) — sudah disiapkan

Dua bucket dengan dua mode akses berbeda sudah dibuat dan diverifikasi. Rincian lengkap di [storage-layout.md](storage-layout.md).

Modul `storage` (`/api/v1/storage`) kini sudah mengimplementasikan sisi basis data & API-nya: `storage_folders`, `storage_objects`, `storage_shares`, `storage_tenant_usage`, visibilitas `private`/`restricted`/`public`, publish = copy ke bucket publik, serta share per objek (user/role/link bertoken). Menu **"Penyimpanan & Aset"** (`/storage` dan `/storage/assets`) sudah ada di frontend.

Sisa yang belum dikerjakan: modul-modul lain yang mestinya menunjuk berkas (surat, lampiran, modul praktikum, logbook, foto inventaris) masih memakai kolom `*_media_id` yang belum di-*wire* ke `storage_objects`; kuota paket sudah diperiksa saat unggah (`max_storage_bytes` di `PLAN_DEFAULTS`); dan rekonsiliasi objek yatim di MinIO belum ada skripnya.
