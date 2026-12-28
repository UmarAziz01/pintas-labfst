from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded and validated from environment variables / .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    # ---- Environment ----
    APP_ENV: Literal["development", "staging", "production", "test"] = "development"
    APP_NAME: str = "One-Auth by sinflab"
    APP_VERSION: str = "0.1.0"
    DEBUG: bool = True

    # ---- Logging ----
    LOG_LEVEL: str = "DEBUG"
    LOG_FORMAT: Literal["plain", "json"] = "plain"

    # ---- Server & Routing ----
    HOST: str = "0.0.0.0"
    PORT: int = 8001
    API_V1_PREFIX: str = "/api/v1"
    ROOT_DOMAIN: str = "sinflab.my.id"
    # Tenant milik portal publik. Dipakai sebagai fallback untuk pengunjung
    # anonim yang membuka landing page tanpa header tenant.
    PUBLIC_PORTAL_TENANT_SLUG: str = ""
    FRONTEND_BASE_URL: str = "https://sinflab.my.id"
    CORS_ORIGINS: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3008",
            "https://sinflab.my.id",
            "https://*.sinflab.my.id",
        ]
    )

    # ---- Database PostgreSQL & Redis ----
    DATABASE_URL: str = (
        "postgresql+asyncpg://onegate_user:change_me_db_password@localhost:5432/onegate_db"
    )
    DATABASE_SYNC_URL: str = (
        "postgresql://onegate_user:change_me_db_password@localhost:5432/onegate_db"
    )
    REDIS_URL: str = "redis://:change_me_redis_password@localhost:6379/0"
    DB_POOL_SIZE: int = 20
    DB_MAX_OVERFLOW: int = 10
    DB_ECHO: bool = False

    # ---- Security, JWT & Encryption ----
    JWT_SECRET_KEY: str = "change_me_super_secret_jwt_key_min_32_chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    ENCRYPTION_FERNET_KEY: str = "change_me_32_byte_url_safe_base64_fernet_key="

    # ---- Auth Cookies (HttpOnly, issued by backend) ----
    # Access/refresh token disimpan sebagai HttpOnly cookie sehingga tidak
    # bisa dibaca JavaScript (mitigasi XSS) dan tidak pernah masuk localStorage.
    AUTH_COOKIE_NAME_ACCESS: str = "pintas_at"
    AUTH_COOKIE_NAME_REFRESH: str = "pintas_rt"
    AUTH_COOKIE_PATH: str = "/"
    AUTH_COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"
    AUTH_COOKIE_SECURE: bool = False
    AUTH_COOKIE_DOMAIN: str = ""
    AUTH_COOKIE_REFRESH_MAX_AGE: int = 7 * 24 * 60 * 60

    # ---- Default Platform OIDC / SSO ----
    OIDC_PROVIDER_NAME: str = "keycloak"
    OIDC_ISSUER_URL: str = "https://sso.sinflab.my.id/realms/SINF-UINSA"
    OIDC_CLIENT_ID: str = "sinf-web-client"
    OIDC_CLIENT_SECRET: str = ""
    OIDC_SCOPES: str = "openid profile email"
    SSO_REDIRECT_URI: str = "https://api.sinflab.my.id/api/v1/auth/sso/callback"

    # ---- Admin Service Account IdP (Optional) ----
    KEYCLOAK_URL: str = "https://sso.sinflab.my.id"
    KEYCLOAK_REALM: str = "SINF-UINSA"
    KEYCLOAK_ADMIN_CLIENT_ID: str = "sinf-web-admin"
    KEYCLOAK_ADMIN_CLIENT_SECRET: str = ""

    # ---- Object Storage (MinIO / S3) ----
    S3_ENDPOINT_URL: str = "http://localhost:9000"
    S3_PUBLIC_ENDPOINT_URL: str = "http://localhost:9000"
    S3_ACCESS_KEY: str = "onegate_minio_admin"
    S3_SECRET_KEY: str = "change_me_minio_secret_key"
    S3_BUCKET_NAME: str = "pintas-storage-labfst"
    S3_PUBLIC_BUCKET_NAME: str = "pintas-media-public"
    S3_REGION: str = "us-east-1"
    S3_USE_SSL: bool = False
    PRESIGNED_URL_EXPIRE_SECONDS: int = 3600
    PUBLIC_ASSET_BASE_URL: str = ""
    """Base URL for permanent (non-expiring) public links. Empty = derived from
    S3_PUBLIC_ENDPOINT_URL + S3_PUBLIC_BUCKET_NAME."""

    # ---- Google Drive (sinkronisasi folder storage ke Drive) ----
    GOOGLE_DRIVE_ENABLED: bool = True
    """Master switch integrasi Google Drive. Saat False, endpoint drive 503."""
    GOOGLE_DRIVE_TOKEN: str = ""
    """Access token OAuth2 Google Drive. Dipakai sebagai token global bila tenant
    belum menyimpan token sendiri (mis. service account yang di-delegasi)."""
    GOOGLE_DRIVE_REFRESH_TOKEN: str = ""
    """Refresh token OAuth2. Bila diisi, access token diperbarui otomatis lewat
    endpoint token Google memakai CLIENT_ID/CLIENT_SECRET di bawah."""
    GOOGLE_DRIVE_CLIENT_ID: str = ""
    GOOGLE_DRIVE_CLIENT_SECRET: str = ""
    GOOGLE_DRIVE_ROOT_FOLDER_ID: str = ""
    """ID folder Drive yang menjadi akar sinkronisasi tenant."""
    GOOGLE_DRIVE_TIMEOUT_SECONDS: int = 30

    # ---- Storage Policy ----
    STORAGE_PUBLIC_BUCKET_ENABLED: bool = True
    """When False the public bucket is created without a public-read policy,
    so every public asset also requires a presigned URL."""
    STORAGE_CREATE_FOLDER_MARKERS: bool = True
    """Create zero-byte .keep objects so folders are visible in the MinIO console."""
    STORAGE_MAX_FILE_BYTES: int = 52_428_800
    """Maximum size of a single uploaded file (50 MB). Enforced server-side."""
    STORAGE_ALLOWED_MIME_TYPES: list[str] = [
        "image/png",
        "image/jpeg",
        "image/webp",
        "image/gif",
        "image/avif",
        "image/x-icon",
        "application/pdf",
        "text/plain",
        "text/csv",
        "application/zip",
        "application/msword",
        "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "video/mp4",
        "video/webm",
        "video/ogg",
        "video/quicktime",
        "video/x-matroska",
        "audio/mpeg",
        "audio/mp4",
        "audio/ogg",
        "audio/wav",
        "audio/x-wav",
        "audio/webm",
        "audio/aac",
    ]
    """Mime types accepted for upload. `image/svg+xml` is intentionally excluded
    because SVG can carry script and objects may end up in the public bucket."""
    STORAGE_PUBLISHABLE_MIME_TYPES: list[str] = [
        "image/png",
        "image/jpeg",
        "image/webp",
        "image/gif",
        "image/avif",
        "image/x-icon",
        "application/pdf",
    ]
    """Mime types allowed to be copied into the anonymously readable public bucket."""
    STORAGE_SHARE_LINK_EXPIRE_SECONDS: int = 300
    """Lifetime of the presigned URL minted for a public share-link download."""
    STORAGE_AUTO_PROVISION_BUCKETS: bool = True
    """Ensure both buckets exist when the application starts."""

    # ---- Transactional Outbox Notification Providers ----
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = "noreply@onegate.id"
    SMTP_PASSWORD: str = ""
    SMTP_FROM_NAME: str = "One Gate SIM Lab"
    SMTP_FROM_EMAIL: str = "noreply@onegate.id"
    SMTP_TLS: bool = True

    TELEGRAM_BOT_TOKEN: str = ""
    WHATSAPP_API_URL: str = ""
    WHATSAPP_API_TOKEN: str = ""

    # ---- Web Push (notifikasi native browser) ----
    VAPID_PUBLIC_KEY: str = ""
    """Kunci publik VAPID base64url. Dikosongkan = Web Push nonaktif."""
    VAPID_PRIVATE_KEY: str = ""
    """Kunci privat VAPID base64url. Buat dengan `python scripts/generate_vapid_keys.py`."""
    VAPID_SUBJECT: str = "mailto:notifications@sinflab.my.id"

    # ---- Logo pada header email ----
    # URL logo kiri dan kanan yang tampil di pita header setiap email.
    # Kosongkan bila logo tidak ingin ditampilkan.
    EMAIL_HEADER_LOGO_LEFT_URL: str = ""
    EMAIL_HEADER_LOGO_RIGHT_URL: str = ""
    EMAIL_HEADER_LOGO_HEIGHT: int = 32

    # ---- Render Surat (HTML → PDF) ----
    LETTER_FONT_FAMILY: str = "Times New Roman"
    """Family font isi surat. Font_metric-compatible-nya dipakai sebagai
    cadangan bila font asli tidak terpasang pada server."""
    LETTER_FONT_SIZE: str = "11pt"
    LETTER_LINE_HEIGHT: str = "1.15"
    """Baris surat dibuat rapat supaya isi tidak melompati halaman."""
    LETTER_PAGE_MARGIN: str = "2cm"
    LETTER_WATERMARK_OPACITY: float = 0.06
    """Ketebalan watermark logo latar halaman (0 = tidak tampil)."""
    LETTER_WATERMARK_SCALE: float = 0.45
    """Lebar watermark sebagai bagian dari lebar halaman."""
    LETTER_LOGO_WIDTH_PX: int = 80
    LETTER_LOGO_HEIGHT_PX: int = 80
    LETTER_IMAGE_TIMEOUT_SECONDS: float = 20.0
    """Batas waktu mengambil gambar logo/watermark dari object storage."""
    LETTER_IMAGE_MAX_BYTES: int = 8_388_608
    """Batas ukuran berkas gambar yang boleh diunduh saat render surat."""

    # ---- [FASE 2] AI Guard Agent (External LLM API) ----
    AI_GUARD_ENABLED: bool = False
    LLM_API_BASE_URL: str = "https://api.openai.com/v1"
    LLM_API_KEY: str = ""
    LLM_MODEL_NAME: str = "gpt-4o-mini"
    AI_RISK_THRESHOLD_WARN: int = 60
    AI_RISK_THRESHOLD_LOCK: int = 85

    # ---- Initial Platform Admin Seed ----
    PLATFORM_ADMIN_EMAIL: str = "superadmin@onegate.id"
    PLATFORM_ADMIN_PASSWORD: str = "ChangeMe123!"
    PLATFORM_ADMIN_NAME: str = "Platform Super Admin"


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()


settings = get_settings()
