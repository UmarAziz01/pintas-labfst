import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, EmailStr, Field, model_validator

#: Kebijakan password yang berlaku di seluruh modul auth.
#: Panjang minimum yang sama dipakai pada register, ganti password, dan
#: pemulihan password — supaya tidak ada jalur yang lebih longgar.
PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128


class RegisterRequest(BaseModel):
    """Payload for registering a new global user (and optional tenant membership)."""

    email: EmailStr
    username: str | None = Field(
        default=None,
        min_length=3,
        max_length=100,
        pattern=r"^[a-zA-Z0-9._-]+$",
    )
    password: str = Field(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)
    full_name: str = Field(min_length=2, max_length=150)
    phone: str | None = Field(default=None, max_length=30)
    tenant_slug: str | None = Field(default=None, max_length=100)
    member_type: Literal["internal", "external"] = "external"


class LoginRequest(BaseModel):
    """Payload for local authentication using email or username + password."""

    identifier: str = Field(
        min_length=1,
        max_length=150,
        description="Email address or username",
    )
    password: str = Field(min_length=1, max_length=128)
    tenant_slug: str | None = Field(default=None, max_length=100)

    @model_validator(mode="before")
    @classmethod
    def _coerce_identifier(cls, data: Any) -> Any:
        if isinstance(data, dict) and not data.get("identifier"):
            fallback = data.get("email") or data.get("username")
            if fallback:
                return {**data, "identifier": fallback}
        return data


class RefreshRequest(BaseModel):
    """Payload for rotating a refresh token.

    The token may be omitted when the client relies on the HttpOnly refresh
    cookie issued by the backend at login.
    """

    refresh_token: str | None = Field(default=None, min_length=10)


class LogoutRequest(BaseModel):
    """Payload for revoking the current session or all user sessions."""

    refresh_token: str | None = None
    all_sessions: bool = False


class AuthTenantInfo(BaseModel):
    """Resolved tenant summary returned in auth responses."""

    id: uuid.UUID
    code: str
    slug: str
    name: str
    logo_url: str | None = None


class UserPreferences(BaseModel):
    """Per-user UI & localization preferences persisted across sessions."""

    language: Literal["id", "en"] = "id"
    theme: Literal["system", "light", "dark"] = "light"
    theme_preset: str = Field(default="blue", max_length=50)
    theme_color: str = Field(default="#2563eb", pattern=r"^#[0-9a-fA-F]{6}$")
    sidebar_collapsed: bool = False
    notification_sound: bool = True


class UserPreferencesUpdate(BaseModel):
    """Partial update payload for user preferences."""

    language: Literal["id", "en"] | None = None
    theme: Literal["system", "light", "dark"] | None = None
    theme_preset: str | None = Field(default=None, max_length=50)
    theme_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    sidebar_collapsed: bool | None = None
    notification_sound: bool | None = None


class AuthUserInfo(BaseModel):
    """Authenticated user profile summary."""

    id: uuid.UUID
    email: str
    username: str | None = None
    full_name: str
    #: Nomor telepon utama anggota (diambil dari member_phones).
    phone: str | None = None
    avatar_url: str | None = None
    status: str
    is_platform_admin: bool = False
    tenant_id: uuid.UUID | None = None
    member_type: str | None = None
    preferences: UserPreferences = Field(default_factory=UserPreferences)


class ProfileUpdateRequest(BaseModel):
    """Payload untuk memperbarui data akun milik pengguna sendiri."""

    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    #: Email akun — sekaligus alamat tujuan notifikasi. Kosongkan bila tidak diubah.
    email: EmailStr | None = None


class ChangePasswordRequest(BaseModel):
    """Payload untuk mengganti password akun sendiri."""

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(
        min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH
    )


# ------------------------------------------------------------ password reset


class ForgotPasswordRequest(BaseModel):
    """Payload permintaan tautan pemulihan password."""

    email: EmailStr


class ForgotPasswordResponse(BaseModel):
    """Respons generik permintaan pemulihan password.

    Identik untuk email terdaftar maupun tidak — supaya tidak bisa dipakai
    untuk menebak-nebak email yang terdaftar.
    """

    sent: bool = True
    message: str = (
        "Jika email tersebut terdaftar, tautan pemulihan password sudah dikirim."
    )


class ResetPasswordRequest(BaseModel):
    """Payload untuk menukar token pemulihan menjadi password baru."""

    token: str = Field(min_length=10, max_length=200)
    new_password: str = Field(
        min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH
    )
    #: Opsional — hanya dipakai sebagai petunjuk/context, tidak memengaruhi validasi.
    email: EmailStr | None = None


# --------------------------------------------------------------------- MFA


class MfaEnrollResponse(BaseModel):
    """Hasil pendaftaran MFA (secret + URI + kode cadangan sekali tampil)."""

    secret: str
    otpauth_uri: str
    backup_codes: list[str]
    is_enabled: bool = True


class MfaCodeRequest(BaseModel):
    """Kode TOTP (6 digit) atau kode cadangan."""

    code: str = Field(min_length=6, max_length=32)


class MfaVerifyResponse(BaseModel):
    """Hasil verifikasi kode MFA."""

    verified: bool = True
    used_backup_code: bool = False
    remaining_backup_codes: int = 0


class MfaChallengeResponse(BaseModel):
    """Respons login tahap pertama bila user memakai MFA.

    Login tidak lagi mengembalikan token akses; client harus menukar
    ``challenge_token`` + kode MFA lewat ``POST /auth/mfa/verify-login``.
    """

    mfa_required: bool = True
    challenge_token: str
    expires_in: int
    user: AuthUserInfo | None = None


class MfaVerifyLoginRequest(BaseModel):
    """Payload tahap kedua login MFA."""

    challenge_token: str = Field(min_length=10, max_length=500)
    code: str = Field(min_length=6, max_length=32)


class BackupCodesResponse(BaseModel):
    """Kode cadangan baru (hanya ditampilkan sekali)."""

    backup_codes: list[str]


# ---------------------------------------------------------------- sessions


class SessionInfo(BaseModel):
    """Ringkasan satu sesi aktif milik user."""

    id: uuid.UUID
    ip_address: str | None = None
    user_agent: str | None = None
    auth_provider: str = "local"
    created_at: datetime | None = None
    last_used_at: datetime | None = None
    expires_at: datetime | None = None
    is_current: bool = False


class LoginHistoryEntry(BaseModel):
    """Ringkasan satu percobaan login milik user."""

    id: uuid.UUID
    status: str
    failure_reason: str | None = None
    auth_provider: str = "local"
    ip_address: str | None = None
    user_agent: str | None = None
    login_at: datetime | None = None
    logout_at: datetime | None = None


class TokenResponse(BaseModel):
    """Standard JWT token pair + authenticated user & tenant context."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: AuthUserInfo
    tenant: AuthTenantInfo | None = None


class SSOAuthorizeResponse(BaseModel):
    """OIDC authorization redirect URL and state."""

    authorization_url: str
    state: str
    provider: str


class JoinTenantRequest(BaseModel):
    """Payload to join an existing tenant using its slug or code."""

    tenant_code_or_slug: str = Field(min_length=1, max_length=100)


class WorkspaceDepartmentInfo(BaseModel):
    """Department / OrgUnit summary inside a workspace."""

    id: uuid.UUID
    tenant_id: uuid.UUID
    parent_id: uuid.UUID | None = None
    type: str
    code: str
    name: str
    color_hex: str | None = None
    path: str


class WorkspaceTenantInfo(BaseModel):
    """Tenant summary with membership type, roles, permissions, and departments."""

    id: uuid.UUID
    code: str
    slug: str
    name: str
    logo_url: str | None = None
    member_type: str = "member"
    role_codes: list[str] = Field(default_factory=list)
    permissions: list[str] = Field(default_factory=list)
    departments: list[WorkspaceDepartmentInfo] = Field(default_factory=list)
    #: True bila user punya role tanpa batas unit (org_unit_id NULL) — artinya
    #: ia boleh melihat seluruh departemen tenant, bukan hanya satu unit.
    has_tenant_scope: bool = False


class WorkspacesResponse(BaseModel):
    """Accessible workspaces for the authenticated user."""

    is_platform_admin: bool = False
    tenants: list[WorkspaceTenantInfo] = Field(default_factory=list)
