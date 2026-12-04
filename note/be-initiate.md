# Dokumentasi Inisiasi Backend — One Gate SIM Lab (PINTAS Lab FST)

Dokumen ini mencatat langkah-langkah dan arsitektur inisiasi fondasi project backend pada direktori `backend/` berdasarkan acuan [be-structure-v1.txt](file:///data/project/pintas-labfst/note/be-structure-v1.txt), variabel environment pada [.env.example](file:///data/project/pintas-labfst/backend/.env.example), serta konvensi skema database pada [db-schema-v1.dbml](file:///data/project/pintas-labfst/note/db-schema-v1.dbml).

---

## 1. Acuan & Konvensi Desain

Sebelum menulis kode, dilakukan pemeriksaan terhadap:
- **Struktur folder**: Mengikuti `be-structure-v1.txt` dengan fokus tahap awal pada `alembic/`, `app/common/`, `app/core/`, `app/api/`, `app/main.py`, serta `tests/`.
- **Environment variables**: Menyelaraskan seluruh field konfigurasi dengan `backend/.env.example` (database PostgreSQL async/sync, Redis, JWT, Fernet, OIDC/Keycloak, MinIO/S3, SMTP/Telegram/WhatsApp outbox, AI Guard Fase 2, dan seed admin platform).
- **Konvensi skema DB (`db-schema-v1.dbml`)**:
  - Primary key bertipe `uuid` (`gen_random_uuid()`).
  - Kolom audit waktu: `created_at` dan `updated_at` (`timestamptz`, `NOT NULL`, `default now()`).
  - Soft delete menggunakan `deleted_at` (`timestamptz`, nullable).
  - Isolasi multi-tenant menggunakan `tenant_id` (`uuid`, `NOT NULL`) dan PostgreSQL Row-Level Security (`app.tenant_id`).

---

## 2. Tahap 1 — Konfigurasi Root & Container

File-file fondasi pada root `backend/`:
- [requirements.txt](file:///data/project/pintas-labfst/backend/requirements.txt): Dependensi utama meliputi `fastapi`, `uvicorn[standard]`, `pydantic`, `pydantic-settings`, `sqlalchemy[asyncio]`, `asyncpg`, `psycopg2-binary`, `alembic`, `redis`, `pyjwt[crypto]`, `argon2-cffi`, `cryptography`, `pyotp`, `httpx`, `boto3`, `qrcode[pil]`, `jinja2`, serta tooling `pytest`, `pytest-asyncio`, `ruff`, `mypy`.
- [pyproject.toml](file:///data/project/pintas-labfst/backend/pyproject.toml): Konfigurasi terpusat untuk `pytest` (`asyncio_mode = "auto"`, `testpaths = ["tests"]`), `ruff` (`target-version = "py312"`, `line-length = 100`), dan `mypy`.
- [alembic.ini](file:///data/project/pintas-labfst/backend/alembic.ini): Konfigurasi CLI Alembic dengan `script_location = alembic`.
- [Dockerfile](file:///data/project/pintas-labfst/backend/Dockerfile), [.dockerignore](file:///data/project/pintas-labfst/backend/.dockerignore), dan [docker-entrypoint.sh](file:///data/project/pintas-labfst/backend/docker-entrypoint.sh): Multi-stage Docker build (`python:3.12-slim`) dan skrip startup yang menjalankan `alembic upgrade head` (jika `RUN_MIGRATIONS=true`) sebelum menjalankan `uvicorn app.main:app`.

---

## 3. Tahap 2 — Setup Alembic (Async SQLAlchemy)

Pada direktori `backend/alembic/`:
- [env.py](file:///data/project/pintas-labfst/backend/alembic/env.py):
  - Mengambil URL database async dari `settings.DATABASE_URL`.
  - Menggunakan `Base.metadata` dari `app.common.base_model` sebagai `target_metadata`.
  - Mendukung mode `offline` maupun `online` via `async_engine_from_config` dan `connection.run_sync(do_run_migrations)`.
- [script.py.mako](file:///data/project/pintas-labfst/backend/alembic/script.py.mako): Template generator file migrasi dengan type hint Python 3.12 (`str | Sequence[str] | None`).
- `alembic/versions/.gitkeep`: Penanda direktori versi migrasi.

---

## 4. Tahap 3 — Layer `app/common/`

Komponen reusable untuk seluruh modul domain:
- [base_model.py](file:///data/project/pintas-labfst/backend/app/common/base_model.py):
  - `Base` (`DeclarativeBase`) dengan `POSTGRES_NAMING_CONVENTION` agar nama index, unique, check, foreign key, dan primary key konsisten saat autogenerate Alembic.
  - `UUIDMixin` (`id` UUIDv4 dengan `server_default=text("gen_random_uuid()")`).
  - `TimestampMixin` (`created_at`, `updated_at` timezone-aware).
  - `SoftDeleteMixin` (`deleted_at` + properti `is_deleted`).
  - `TenantMixin` (`tenant_id` UUID terindeks).
- [exceptions.py](file:///data/project/pintas-labfst/backend/app/common/exceptions.py):
  - Hirarki `AppException` beserta turunannya: `BadRequestError` (400), `UnauthorizedError` (401), `PermissionDenied` (403), `NotFoundError` (404), `TenantNotFound` (404), `ConflictError` (409), `ScheduleConflict` (409), dan `RateLimitExceeded` (429).
- [pagination.py](file:///data/project/pintas-labfst/backend/app/common/pagination.py):
  - `PaginationParams` (`page`, `per_page`, properti `offset` & `limit`), `PaginationMeta.from_total()`, dan `PaginatedResponse[T]`.
- [responses.py](file:///data/project/pintas-labfst/backend/app/common/responses.py):
  - `APIResponse[T]` serta helper `success_response()` dan `error_response()` untuk format JSON response yang seragam.
- [utils.py](file:///data/project/pintas-labfst/backend/app/common/utils.py):
  - `to_roman_month()` (konversi bulan 1–12 ke angka Romawi), `render_template_vars()` (parser placeholder `{{VAR}}`), dan `generate_qr_token()`.

---

## 5. Tahap 4 — Layer `app/core/`

Infrastruktur inti aplikasi:
- [config.py](file:///data/project/pintas-labfst/backend/app/core/config.py):
  - `Settings` berbasis `pydantic-settings` (`BaseSettings`) dengan `@lru_cache` (`get_settings()`), mencakup seluruh variabel dari `.env.example`.
- [database.py](file:///data/project/pintas-labfst/backend/app/core/database.py):
  - `create_async_engine`, `async_session_maker`, `set_tenant_rls()` (`SELECT set_config('app.tenant_id', :tenant_id, true)`), `get_db_session()`, dan `dispose_engine()`.
- [middleware.py](file:///data/project/pintas-labfst/backend/app/core/middleware.py):
  - `RequestContextMiddleware` untuk menyematkan `X-Request-ID`, mengekstrak hint tenant dari header (`X-Tenant-ID`, `X-Tenant-Slug`) atau subdomain `ROOT_DOMAIN` melalui `extract_tenant_slug_from_host()`, serta menyimpan konteks audit di `ContextVar`.
- [security.py](file:///data/project/pintas-labfst/backend/app/core/security.py):
  - Hashing password Argon2id (`hash_password`, `verify_password`).
  - JWT access & refresh token (`create_access_token`, `create_refresh_token`, `decode_token`).
  - Enkripsi simetris Fernet (`encrypt_secret`, `decrypt_secret`) untuk secret IdP & MFA.
  - TOTP MFA (`generate_totp_secret`, `get_totp_uri`, `verify_totp_code`).
- [redis.py](file:///data/project/pintas-labfst/backend/app/core/redis.py):
  - Koneksi async Redis (`init_redis`, `close_redis`, `get_redis`), `check_rate_limit()`, cache izin (`get_cached_permissions`, `set_cached_permissions`, `invalidate_cached_permissions`), serta state PC workstation (`set_pc_state`, `get_pc_state`).
- [storage.py](file:///data/project/pintas-labfst/backend/app/core/storage.py):
  - `StorageClient` berbasis `boto3` untuk MinIO/S3: `ensure_bucket_exists()`, `upload_bytes()` (disertai checksum SHA-256), `generate_presigned_download_url()`, `generate_presigned_upload_url()`, dan `delete_object()`.
- [oidc.py](file:///data/project/pintas-labfst/backend/app/core/oidc.py):
  - `generate_pkce_pair()` (S256) dan `OIDCClient` untuk discovery `.well-known/openid-configuration`, pembuatan URL otorisasi, pertukaran authorization code, pengambilan userinfo, dan back-channel logout.
- [policy_engine.py](file:///data/project/pintas-labfst/backend/app/core/policy_engine.py):
  - `PolicyEngine.evaluate()` mendukung wildcard permission (`*`, `module:*`), cakupan hierarki materialized path (`scope_path`), masa berlaku (`expires_at`), kondisi ABAC sederhana, serta prioritas `override deny > override allow > role deny > role allow` (dan bypass untuk `is_platform_admin`).

---

## 6. Tahap 5 — Layer `app/api/` & Entrypoint `app/main.py`

- [deps.py](file:///data/project/pintas-labfst/backend/app/api/deps.py):
  - Dependency `resolve_optional_tenant`, `resolve_tenant`, `get_db`, `get_current_user` (Bearer JWT), `require_permission` (terhubung ke `PolicyEngine`), dan `get_pagination`.
- [router.py](file:///data/project/pintas-labfst/backend/app/api/v1/router.py):
  - Aggregator router terautentikasi `/api/v1` (saat ini berisi `/auth/session-info` dan placeholder mounting untuk seluruh modul domain).
- [public_router.py](file:///data/project/pintas-labfst/backend/app/api/v1/public_router.py):
  - Endpoint publik: `GET /health`, `GET /public/calendar`, `POST /public/approvals/one-click`, `GET /public/letters/verify/{qr_token}`, dan `POST /public/bookings/checkin/{qr_token}`.
- [main.py](file:///data/project/pintas-labfst/backend/app/main.py):
  - Factory `create_app()` dengan `lifespan` (init/close Redis & dispose DB engine), `CORSMiddleware`, `RequestContextMiddleware`, global handler `AppException`, serta mounting `public_router` dan `api_v1_router` pada `settings.API_V1_PREFIX`.

---

## 7. Tahap 6 — Pengujian & Verifikasi

1. **Setup Virtual Environment**:
   ```bash
   cd backend
   uv venv .venv
   uv pip install --python .venv/bin/python -r requirements.txt
   ```
2. **Unit Test yang Ditambahkan**:
   - [conftest.py](file:///data/project/pintas-labfst/backend/tests/conftest.py): Fixture `TestClient` dan override `ENCRYPTION_FERNET_KEY`.
   - [test_common.py](file:///data/project/pintas-labfst/backend/tests/unit/test_common.py): Pengujian konversi bulan Romawi, parser template, QR token, paginasi, dan envelope response.
   - [test_core.py](file:///data/project/pintas-labfst/backend/tests/unit/test_core.py): Pengujian Argon2, JWT, Fernet, TOTP, ekstraksi subdomain tenant, dan `PolicyEngine`.
   - [test_api.py](file:///data/project/pintas-labfst/backend/tests/unit/test_api.py): Pengujian `/api/v1/health`, `/api/v1/public/calendar`, serta autentikasi `/api/v1/auth/session-info`.
3. **Hasil Verifikasi**:
   - `.venv/bin/ruff check app tests alembic`: **All checks passed!**
   - `.venv/bin/pytest -v`: **16 passed**.

---

## 8. Menjalankan Server Lokal

```bash
cd backend
cp .env.example .env
# Sesuaikan DATABASE_URL, REDIS_URL, JWT_SECRET_KEY, ENCRYPTION_FERNET_KEY, dll.
.venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8003
```
