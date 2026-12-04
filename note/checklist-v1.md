# Checklist Implementasi & Urutan Pembuatan File — Pintas (SIM Lab SaaS)

Dokumen ini merupakan panduan langkah demi langkah (*step-by-step*) untuk membangun aplikasi **Pintas** (`sinflab.my.id`) dari persiapan infrastruktur hingga integrasi Backend (FastAPI) dan Frontend (React + TypeScript + Vite + TanStack Query).

---

## Tahap 0: Persiapan Infrastruktur, Database & IdP (Wajib Pertama)

Sebelum menulis kode aplikasi, pastikan layanan pendukung berjalan dan terkonfigurasi dengan benar:

- [ ] **Setup PostgreSQL 16+**:
  - Buat database utama (misal: `pintaslabfstv1_db`).
  - **Penting untuk RLS**: Buat *role/user* khusus aplikasi (`pintaslabfstv1_app_user`) yang **bukan `SUPERUSER`** dan tidak memiliki atribut `BYPASSRLS`, agar kebijakan *Row-Level Security* (`RLS`) aktif mengisolasi data antar-tenant.
  - Aktifkan ekstensi wajib melalui SQL superuser:
    ```sql
    CREATE EXTENSION IF NOT EXISTS "pgcrypto";
    CREATE EXTENSION IF NOT EXISTS "btree_gist";
    CREATE EXTENSION IF NOT EXISTS "citext";
    ```
- [ ] **Setup Redis 7+**:
  - Aktifkan autentikasi password (`requirepass`) untuk penyimpanan *rate-limit*, *cache* sesi, dan status *real-time* PC (Fase 2).
- [ ] **Setup MinIO / S3 Object Storage**:
  - Buat bucket default (misal: `pintaslabfstv1-storage`) dengan kebijakan *Private* (akses file dilakukan melalui *Presigned URL* dari backend).
- [ ] **Setup Keycloak / Generic OIDC Provider (`sso.sinflab.my.id`)**:
  - Buat Realm (misal: `SINF-UINSA`) dan Client OIDC (`sinf-web-client`) dengan *Standard Flow (Authorization Code + PKCE)*.
  - Daftarkan *Valid Redirect URIs*: `https://api.sinflab.my.id/api/v1/auth/sso/callback` dan `http://localhost:3008/auth/oidc/callback`.
  - Pastikan klaim `email`, `email_verified`, `preferred_username`, dan `groups` / `realm_access.roles` dikirimkan dalam *ID Token / UserInfo*.
- [ ] **Setup DNS Lokal / Reverse Proxy**:
  - Tambahkan entri `127.0.0.1 sinflab.my.id api.sinflab.my.id uinsa.sinflab.my.id` di file `hosts` untuk pengujian *subdomain multi-tenant*.

---

## Tahap 1: Fondasi Backend (`backend/`)

Bangun kerangka inti FastAPI dan koneksi database terlebih dahulu sebelum membuat modul fitur.

### 1.1 Konfigurasi Root & Environment
- [ ] `backend/requirements.txt` — Daftar pustaka utama (`fastapi`, `uvicorn[standard]`, `sqlalchemy[asyncio]`, `asyncpg`, `alembic`, `pydantic-settings`, `pydantic[email]`, `python-jose[cryptography]`, `passlib[argon2]`, `pyotp`, `httpx`, `boto3`, `redis`, `weasyprint` / `jinja2`, `pytest`, `pytest-asyncio`).
- [ ] `backend/.env.example` & `backend/.env` — Konfigurasi port `8001`, kredensial DB, Redis, MinIO, kunci enkripsi `ENCRYPTION_FERNET_KEY`, dan konfigurasi OIDC.
- [ ] `backend/pyproject.toml` — Konfigurasi standar `pytest`, `ruff` (linter/formatter), dan `mypy`.
- [ ] `backend/Dockerfile` & `backend/docker-entrypoint.sh` — Skrip containerisasi untuk menjalankan `alembic upgrade head` otomatis sebelum `uvicorn` menyala.

### 1.2 Core & Common Layer
- [ ] `backend/app/core/config.py` — Class `Settings(BaseSettings)` untuk memvalidasi seluruh variabel `.env`.
- [ ] `backend/app/core/database.py` — Konfigurasi `create_async_engine`, `async_sessionmaker`, serta fungsi injeksi `SET LOCAL app.tenant_id = :tid` di setiap transaksi database.
- [ ] `backend/app/common/base_model.py` — `DeclarativeBase` beserta *Mixin* standar (`UUIDPrimaryKeyMixin`, `TimestampMixin`, `SoftDeleteMixin`, `TenantScopedMixin`).
- [ ] `backend/app/common/exceptions.py` — Definisi *custom exception* (`AppException`, `TenantNotFoundError`, `ScheduleConflictError`, `PermissionDeniedError`).
- [ ] `backend/app/common/responses.py` & `backend/app/common/pagination.py` — Format pembungkus JSON API (`{ success, message, data, meta }`) dan helper paginasi.
- [ ] `backend/app/common/utils.py` — Helper konversi angka ke bulan Romawi, generator token QR acak kriptografis, dan *slugifier*.
- [ ] `backend/app/core/security.py` — Hashing password Argon2, generator/verifier JWT internal, dan utilitas TOTP MFA + Fernet encryption.
- [ ] `backend/app/core/redis.py` & `backend/app/core/storage.py` — Koneksi *async* Redis dan *wrapper* MinIO/S3 (upload + *presigned URL*).
- [ ] `backend/app/core/oidc.py` — Client generik OIDC Discovery (`/.well-known/openid-configuration`) yang mendukung Keycloak, Authentik, Cloudflare Access, maupun Google Workspace.
- [ ] `backend/app/core/middleware.py` — `TenantResolverMiddleware` (membaca subdomain atau header `X-Tenant-Slug`) dan injeksi `X-Request-ID`.

---

## Tahap 2: Model Database & Migrasi Alembic (`backend/alembic/`)

Buat seluruh model SQLAlchemy terlebih dahulu agar *autogenerate* Alembic dapat mendeteksi skema tabel dengan akurat:

- [ ] `backend/app/modules/tenants/models.py` — Tabel `tenants`, `tenant_subscriptions`, `tenant_identity_providers`.
- [ ] `backend/app/modules/users/models.py` — Tabel `users`, `platform_admins`, `tenant_members`, `user_identities`, `preferences`, serta 5 tabel profil (`student_profiles`, `lecturer_profiles`, `staff_profiles`, `alumni_profiles`, `external_participant_profiles`).
- [ ] `backend/app/modules/auth/models.py` — Tabel `sessions`, `login_history`, `password_reset_tokens`, `mfa`, `api_keys`.
- [ ] `backend/app/modules/org_units/models.py` — Tabel `org_units` (*materialized path*), `academic_periods`, `organizations`, `user_organizations`, `lab_assignments`.
- [ ] `backend/app/modules/iam/models.py` — Tabel `permissions`, `roles`, `role_permissions`, `user_roles`, `user_permission_overrides`, `role_assignment_rules`, `role_requests`.
- [ ] `backend/app/modules/approvals/models.py` — Tabel `approval_flows`, `approval_flow_steps`, `approval_requests`, `approval_tasks`.
- [ ] `backend/app/modules/media/models.py` — Tabel `media`.
- [ ] `backend/app/modules/letters/models.py` — Tabel `tenant_letterheads`, `document_number_formats`, `document_sequences`, `letter_types`, `letter_type_versions`, `letters`, `letter_attachments`.
- [ ] `backend/app/modules/rooms/models.py` — Tabel `rooms`, `room_blocks`.
- [ ] `backend/app/modules/inventory/models.py` — Tabel `asset_categories`, `storage_locations`, `asset_items`, `asset_units`, `asset_stocks`, `asset_stock_logs`, serta tabel Fase 2 (`asset_transfers`, `stock_opnames`, `stock_opname_lines`, `asset_damage_reports`, `asset_maintenance_logs`).
- [ ] `backend/app/modules/bookings/models.py` — Tabel `bookings`, `booking_resources`.
- [ ] `backend/app/modules/notifications/models.py` & `backend/app/modules/audit/models.py` — Tabel `notifications`, `notification_outbox`, `audit_logs`.
- [ ] `backend/app/modules/portal/models.py` & `backend/app/modules/pc_control/models.py` — Tabel `external_applications`, `application_roles`, serta tabel Fase 2 (`pc_assets`, `pc_sessions`, `pc_connection_logs`, `security_alerts`, `ai_telemetry_logs`).
- [ ] **Konfigurasi Alembic**:
  - [ ] `backend/alembic/env.py` — Import seluruh `models.py` di atas ke `target_metadata`.
  - [ ] Jalankan `alembic revision --autogenerate -m "init_schema_v1"`.
  - [ ] **Edit manual file migrasi hasil generate** untuk menambahkan:
    1. *Exclusion constraint* `EXCLUDE USING gist` pada `booking_resources` (`room_id` dan `unit_id`).
    2. *Partial unique index* (`WHERE deleted_at IS NULL` dan `NULLS NOT DISTINCT`).
    3. Kebijakan `ENABLE ROW LEVEL SECURITY` dan `CREATE POLICY tenant_isolation` pada seluruh tabel bertenant.
    4. Trigger PostgreSQL `set_updated_at()` dan pencabutan hak `UPDATE, DELETE` pada `audit_logs`.
  - [ ] Jalankan `alembic upgrade head` dan verifikasi struktur tabel di PostgreSQL.

---

## Tahap 3: Modul Bisnis & API Backend (`backend/app/modules/`)

Kerjakan modul secara berurutan mengikuti rantai ketergantungan (*dependency chain*):

### 3.1 Seeder, Tenant, Auth & IAM (Fondasi Akses)
- [ ] `backend/app/seeds/permissions_seed.py` & `tenant_defaults_seed.py` — Skrip pengisian katalog *global permissions* dan template role default (`TENANT_ADMIN`, `KALAB`, `ASLAB`, `DOSEN`, `MAHASISWA`).
- [ ] `backend/app/core/policy_engine.py` — Mesin evaluasi izin (*Scoped RBAC* + *Materialized Path* + *User Override* + *ABAC JSON conditions*).
- [ ] `backend/app/api/deps.py` — Dependency `get_db`, `get_current_user`, `get_active_tenant`, dan `require_permission("...")`.
- [ ] `backend/app/modules/tenants/` (`schemas.py`, `repository.py`, `service.py`, `router.py`) — CRUD tenant, konfigurasi IdP SSO per tenant, dan validasi kuota paket langganan.
- [ ] `backend/app/modules/users/` (`schemas.py`, `repository.py`, `service.py`, `router.py`) — Manajemen keanggotaan tenant dan profil akademik.
- [ ] `backend/app/modules/auth/` (`schemas.py`, `repository.py`, `service.py`, `router.py`) — Endpoint login lokal, callback OIDC PKCE, *account linking*, MFA, refresh token, dan *Back-Channel Logout*.
- [ ] `backend/app/modules/org_units/` & `backend/app/modules/iam/` — CRUD pohon unit organisasi, periode akademik, matriks *role-permission*, penugasan `user_roles`, dan persetujuan `role_requests`.
- [ ] `backend/app/modules/audit/` — Helper pencatatan `audit_logs` setiap kali terjadi perubahan peran, izin, atau persetujuan.

### 3.2 Mesin Persetujuan, Persuratan & Peminjaman (Core Fase 1)
- [ ] `backend/app/modules/approvals/` — Mesin workflow generik (`approval_flows` $\rightarrow$ `approval_requests` $\rightarrow$ `approval_tasks`) yang dipakai bersama oleh surat dan peminjaman.
- [ ] `backend/app/modules/media/` & `backend/app/modules/notifications/` — Upload berkas ke MinIO dan helper *enqueue* notifikasi ke `notification_outbox`.
- [ ] `backend/app/modules/letters/` (`number_generator.py`, `pdf_renderer.py`, `schemas.py`, `repository.py`, `service.py`, `router.py`) — Parser nomor surat atomik (`SELECT ... FOR UPDATE`), versioning template, pengajuan surat dinamis, render PDF + QR, dan pencabutan surat.
- [ ] `backend/app/modules/rooms/` & `backend/app/modules/inventory/` — CRUD ruang lab, jadwal blokir (`room_blocks`), katalog aset, unit ber-QR, dan kartu stok.
- [ ] `backend/app/modules/bookings/` — Pengajuan peminjaman multi-sumber daya, penanganan error `IntegrityError` (bentrok jadwal `409 Conflict`), *check-in* QR, dan pengembalian alat.
- [ ] `backend/app/modules/portal/` — Endpoint launcher aplikasi eksternal terfilter per role.
- [ ] `backend/app/api/v1/router.py`, `public_router.py`, & `backend/app/main.py` — Penggabungan seluruh router, konfigurasi CORS `sinflab.my.id`, dan *exception handler* global.
- [ ] `backend/app/workers/` (`outbox_worker.py`, `booking_scheduler.py`, `cleanup_worker.py`) — Worker latar belakang pengirim Email/WA/Telegram dan pembersih sesi.

---

## Tahap 4: Fondasi Frontend (`frontend/`)

Setelah endpoint autentikasi dan tenant di backend siap diuji (`http://localhost:8001/docs`), mulai bangun frontend React + TypeScript + Vite:

### 4.1 Setup Proyek & Infrastruktur Inti
- [ ] `frontend/package.json`, `tsconfig.json`, `vite.config.ts` — Konfigurasi port `3008`, `allowedHosts: ['sinflab.my.id']`, path alias `@/*`, serta instalasi `@tanstack/react-query`, `react-router-dom`, `zustand`, `react-hook-form`, `zod`, `lucide-react`, `tailwindcss`.
- [ ] `frontend/.env.example` & `frontend/.env` — Set `VITE_API_BASE_URL`, `VITE_ROOT_DOMAIN=sinflab.my.id`, dan `VITE_DEFAULT_TENANT_SLUG`.
- [ ] `frontend/src/styles/globals.css` & `themes.css` — Konfigurasi Tailwind CSS dan variabel tema (*light/dark mode* + preset warna).
- [ ] `frontend/src/core/tenant/tenantResolver.ts` & `useTenantContext.ts` — Deteksi otomatis *slug* tenant dari subdomain URL (`uinsa.sinflab.my.id`).
- [ ] `frontend/src/core/auth/authStore.ts`, `pkce.ts`, & `RouteGuards.tsx` — Penyimpanan token, generator PKCE OIDC, dan komponen `<ProtectedRoute />` serta `<PermissionGuard />`.
- [ ] `frontend/src/core/api/client.ts`, `queryKeys.ts`, & `errorHandler.ts` — HTTP client dengan injeksi header `Authorization` & `X-Tenant-Slug`, auto-refresh token `401`, dan factory *Query Keys* terisolasi per tenant.
- [ ] Jalankan `npx openapi-typescript http://localhost:8001/openapi.json -o src/core/api/generated.d.ts` untuk menghasilkan tipe TypeScript otomatis dari backend.
- [ ] `frontend/src/app/providers.tsx`, `router.tsx`, & `App.tsx` — Setup `QueryClientProvider` dan struktur rute aplikasi.

### 4.2 Komponen Layout & Mesin Dinamis Bersama
- [ ] `frontend/src/components/ui/` — Instal komponen dasar `shadcn/ui` (`button`, `input`, `select`, `dialog`, `sheet`, `table`, `badge`, `tabs`, `calendar`, `dropdown-menu`, `toast`).
- [ ] `frontend/src/components/layout/` (`AppShell.tsx`, `SidebarNav.tsx`, `Topbar.tsx`, `ThemeSelector.tsx`, `ModeSelector.tsx`, `LanguageSelector.tsx`) — Kerangka dashboard dengan menu sidebar yang otomatis menyesuaikan daftar *permissions* pengguna.
- [ ] `frontend/src/components/shared/` (`DataTable.tsx`, `OrgUnitTreeSelect.tsx`, `FileUploader.tsx`, `QrCodeViewer.tsx`, `QrScannerModal.tsx`, `StatusBadge.tsx`).
- [ ] `frontend/src/components/dynamic-form/` (`schemaToZod.ts`, `fieldRegistry.tsx`, `DynamicFormRenderer.tsx`) — Mesin perender form pengajuan surat otomatis dari `form_schema` JSON.
- [ ] `frontend/src/components/workflow-builder/` (`ApprovalFlowEditor.tsx`, `ApprovalTimeline.tsx`) — Komponen penyusun dan penampil progres persetujuan berjenjang.

---

## Tahap 5: Halaman Fitur Frontend (`frontend/src/features/`)

Bangun halaman fitur mengikuti urutan alur pengguna dari login hingga transaksi harian:

- [ ] `features/auth/` (`LoginPage.tsx`, `OidcCallbackPage.tsx`, `ResetPasswordPage.tsx`, `LoginForm.tsx`, `MfaChallengeForm.tsx`) — Halaman masuk lokal + tombol SSO dinamis per tenant.
- [ ] `features/public-verify/` (`VerifyDocumentPage.tsx`) — Halaman verifikasi publik keaslian surat dan tiket peminjaman via QR Code tanpa login.
- [ ] `features/dashboard/` (`DashboardPage.tsx`) — Ringkasan metrik operasional, jadwal ruang hari ini, dan pintasan persetujuan.
- [ ] `features/org-units/` & `features/iam/` (`OrgStructurePage.tsx`, `RolesPermissionsPage.tsx`, `MembersAccessPage.tsx`, `RoleRequestsPage.tsx`) — Pengelolaan struktur fakultas/prodi/lab, matriks hak akses, dan keanggotaan.
- [ ] `features/approvals/` (`ApprovalInboxPage.tsx`, `ApprovalFlowsPage.tsx`) — Kotak masuk persetujuan terpadu untuk Aslab/Kalab dan konfigurasi alur oleh Admin.
- [ ] `features/letters/` (`LettersListPage.tsx`, `LetterCreatePage.tsx`, `LetterDetailPage.tsx`, `LetterAdminConfigPage.tsx`) — Pengajuan surat dinamis, editor template HTML, pengaturan kop surat, dan editor pola nomor surat institusi.
- [ ] `features/rooms/` & `features/inventory/` (`RoomsCatalogPage.tsx`, `RoomDetailSchedulePage.tsx`, `InventoryCatalogPage.tsx`, `InventoryUnitsStockPage.tsx`) — Manajemen ruang lab, kalender jadwal blokir, katalog aset, dan stok.
- [ ] `features/bookings/` (`BookingsListPage.tsx`, `BookingCreatePage.tsx`, `BookingDetailPage.tsx`) — Wizard peminjaman ruang & alat multi-item, penanganan pesan bentrok jadwal, serta *check-in/out* QR.
- [ ] `features/portal/` & `features/settings/` (`PortalLauncherPage.tsx`, `TenantGeneralSettingsPage.tsx`, `TenantSsoConfigPage.tsx`, `SubscriptionUsagePage.tsx`, `AuditLogsPage.tsx`).

---

## Tahap 6: Pengujian & Deployment (`tests/` & Production)

- [ ] **Integration Test Isolasi Multi-Tenant (`backend/tests/integration/`)**:
  - Uji bahwa token dari *Tenant A* tidak bisa membaca/mengubah data milik *Tenant B* (verifikasi `RLS` PostgreSQL).
  - Uji *concurrency* peminjaman ruang pada jam yang sama oleh 2 pengguna bersamaan untuk memastikan *Exclusion Constraint* mengembalikan `409 Conflict` tanpa data ganda.
  - Uji *concurrency* penerbitan nomor surat bersamaan untuk memastikan `document_sequences` menghasilkan nomor urut berurutan tanpa duplikat.
- [ ] **Build & Deployment**:
  - Jalankan `npm run typecheck && npm run build` di `frontend/`.
  - Konfigurasikan *reverse proxy* (Nginx / Caddy / Cloudflare Tunnel) untuk mengarahkan `sinflab.my.id` (dan wildcard `*.sinflab.my.id`) ke container Frontend (`3008`) serta `api.sinflab.my.id` ke container Backend (`8001`).