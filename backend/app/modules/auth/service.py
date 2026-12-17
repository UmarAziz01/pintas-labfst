import hashlib
import json
import logging
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import quote

import jwt
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.exceptions import (
    BadRequestError,
    ConflictError,
    NotFoundError,
    PermissionDenied,
    RateLimitExceeded,
    TenantNotFound,
    UnauthorizedError,
)
from app.core.config import settings
from app.core.oidc import OIDCClient, generate_pkce_pair
from app.core.policy_engine import scope_matches
from app.core.redis import check_rate_limit, get_redis
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    decrypt_secret,
    encrypt_secret,
    generate_totp_secret,
    get_totp_uri,
    hash_password,
    verify_password,
    verify_totp_code,
)
from app.modules.auth.email_templates import password_reset_email
from app.modules.auth.mfa_tokens import (
    MFA_CHALLENGE_TTL_SECONDS,
    create_mfa_challenge_token,
    decode_mfa_challenge_token,
)
from app.modules.auth.repository import AuthRepository
from app.modules.auth.schemas import (
    AuthTenantInfo,
    AuthUserInfo,
    BackupCodesResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    JoinTenantRequest,
    LoginHistoryEntry,
    LoginRequest,
    LogoutRequest,
    MfaChallengeResponse,
    MfaEnrollResponse,
    MfaVerifyResponse,
    ProfileUpdateRequest,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
    SessionInfo,
    SSOAuthorizeResponse,
    TokenResponse,
    UserPreferences,
    UserPreferencesUpdate,
    WorkspaceDepartmentInfo,
    WorkspacesResponse,
    WorkspaceTenantInfo,
)
from app.modules.iam.models import UserRole
from app.modules.org_units.models import OrgUnit
from app.modules.tenants.models import Tenant
from app.modules.users.models import TenantMember, User
from app.modules.users.service import MemberService

logger = logging.getLogger(__name__)

#: Masa berlaku token pemulihan password (menit).
PASSWORD_RESET_TTL_MINUTES = 60
#: Batas percobaan memakai satu token pemulihan sebelum token dibuang.
MAX_PASSWORD_RESET_ATTEMPTS = 5
#: Jumlah kode cadangan yang dibuat saat MFA didaftarkan.
MFA_BACKUP_CODE_COUNT = 10
#: Batas permintaan pemulihan password per email (per jendela waktu).
FORGOT_PASSWORD_EMAIL_LIMIT = 5
#: Batas permintaan pemulihan password per alamat IP (per jendela waktu).
FORGOT_PASSWORD_IP_LIMIT = 20
#: Jendela waktu rate limit (detik) = 15 menit.
RATE_LIMIT_WINDOW_SECONDS = 900


def _hash_refresh_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _hash_secret_token(token: str) -> str:
    """Hash SHA-256 hex untuk token/kode yang disimpan di database."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _generate_backup_codes(count: int = MFA_BACKUP_CODE_COUNT) -> list[str]:
    """Buat kode cadangan acak (sekali tampil, disimpan hanya hash-nya)."""
    return [secrets.token_urlsafe(8)[:11] for _ in range(count)]


def validate_password_policy(password: str) -> None:
    """Periksa kebijakan password yang berlaku di modul auth.

    Sama dengan skema Pydantic (panjang minimum/ maksimum), tetapi tetap
    diperiksa di level service supaya aturan ini tidak bisa dilewati oleh
    pemanggil lain.
    """
    from app.modules.auth.schemas import PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH

    if not password or not password.strip():
        raise BadRequestError("Password tidak boleh kosong.")
    if len(password) < PASSWORD_MIN_LENGTH:
        raise BadRequestError(
            f"Password minimal {PASSWORD_MIN_LENGTH} karakter."
        )
    if len(password) > PASSWORD_MAX_LENGTH:
        raise BadRequestError(
            f"Password maksimal {PASSWORD_MAX_LENGTH} karakter."
        )


async def enforce_rate_limit(
    key: str,
    *,
    limit: int,
    window_seconds: int = RATE_LIMIT_WINDOW_SECONDS,
) -> None:
    """Batasi frekuensi request lewat Redis; lewati bila Redis tak tersedia."""
    try:
        allowed, _ = await check_rate_limit(
            key, limit=limit, window_seconds=window_seconds
        )
    except Exception as exc:  # noqa: BLE001 - Redis mati tidak boleh memblokir alur
        logger.warning("Rate limit dilewati karena Redis tak tersedia: %s", exc)
        return
    if not allowed:
        raise RateLimitExceeded(
            "Terlalu banyak permintaan. Silakan coba lagi beberapa menit lagi."
        )


class AuthService:
    """Business logic for hybrid authentication (Local + Multi-Tenant OIDC/SSO)."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = AuthRepository(db)

    async def _resolve_tenant(
        self,
        *,
        tenant_id: uuid.UUID | None = None,
        tenant_slug: str | None = None,
    ) -> Tenant | None:
        if tenant_id is not None:
            tenant = await self.repo.get_tenant_by_id(tenant_id)
            if tenant is None:
                raise TenantNotFound("Tenant not found or inactive.")
            return tenant
        if tenant_slug:
            tenant = await self.repo.get_tenant_by_slug(tenant_slug)
            if tenant is None:
                raise TenantNotFound(f"Tenant '{tenant_slug}' not found or inactive.")
            return tenant
        return None

    async def _sole_tenant_membership(
        self, user_id: uuid.UUID
    ) -> tuple[Tenant | None, TenantMember | None]:
        """Keanggotaan tenant tunggal seorang anggota.

        Dipakai saat login tanpa tenant yang dipilih: anggota yang hanya punya
        satu tenant langsung masuk ke tenant itu, bukan dianggap tamu.
        """
        tenants = await self.repo.list_user_tenants(user_id)
        if len(tenants) != 1:
            return None, None
        tenant = tenants[0][0]
        member = await self.repo.get_tenant_member(tenant.id, user_id)
        if member is None or member.status != "active":
            return None, None
        return tenant, member

    async def _issue_session_tokens(
        self,
        *,
        user: User,
        tenant: Tenant | None,
        member: TenantMember | None,
        is_admin: bool,
        auth_provider: str,
        ip_address: str | None,
        user_agent: str | None,
        idp_session_id: str | None = None,
        idp_refresh_token: str | None = None,
    ) -> TokenResponse:
        extra_claims: dict[str, object] = {
            "email": user.email,
            "is_platform_admin": is_admin,
        }
        if tenant is not None:
            extra_claims["tenant_id"] = str(tenant.id)

        access_token = create_access_token(str(user.id), extra_claims=extra_claims)
        refresh_token = create_refresh_token(str(user.id), extra_claims=extra_claims)
        expires_at = datetime.now(UTC) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)

        idp_refresh_enc = encrypt_secret(idp_refresh_token) if idp_refresh_token else None
        await self.repo.create_session(
            user_id=user.id,
            tenant_id=tenant.id if tenant else None,
            auth_provider=auth_provider,
            refresh_token_hash=_hash_refresh_token(refresh_token),
            expires_at=expires_at,
            ip_address=ip_address,
            user_agent=user_agent,
            idp_session_id=idp_session_id,
            idp_refresh_token_enc=idp_refresh_enc,
        )

        user.last_login_at = datetime.now(UTC)
        await self.db.commit()

        return TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
            user=await self._to_auth_user_info(
                user,
                is_admin=is_admin,
                tenant_id=tenant.id if tenant else None,
                member_type=member.member_type if member else None,
            ),
            tenant=(
                AuthTenantInfo(
                    id=tenant.id,
                    code=tenant.code,
                    slug=tenant.slug,
                    name=tenant.name,
                    logo_url=tenant.logo_url,
                )
                if tenant
                else None
            ),
        )

    async def register(
        self,
        payload: RegisterRequest,
        *,
        header_tenant_id: uuid.UUID | None = None,
        header_tenant_slug: str | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> TokenResponse:
        existing = await self.repo.get_user_by_email(payload.email)
        if existing is not None:
            raise ConflictError("Email is already registered.")

        if payload.username:
            existing_username = await self.repo.get_user_by_username(payload.username)
            if existing_username is not None:
                raise ConflictError("Username is already taken.")

        tenant = await self._resolve_tenant(
            tenant_id=header_tenant_id,
            tenant_slug=payload.tenant_slug or header_tenant_slug,
        )

        user = await self.repo.create_user(
            email=payload.email,
            username=payload.username,
            full_name=payload.full_name,
            password_hash=hash_password(payload.password),
        )

        member: TenantMember | None = None
        if tenant is not None:
            member = await self.repo.create_tenant_member(
                tenant_id=tenant.id,
                user_id=user.id,
                member_type=payload.member_type,
                status="active",
            )
            # Nomor telepon disimpan pada data anggota (member_phones) —
            # satu-satunya tempat nomor telepon, sama seperti email di akun.
            if payload.phone:
                await MemberService(self.db).set_primary_phone(
                    tenant.id, user.id, payload.phone
                )

        await self.repo.record_login_history(
            tenant_id=tenant.id if tenant else None,
            user_id=user.id,
            identifier=user.email,
            auth_provider="local",
            status="success",
            ip_address=ip_address,
            user_agent=user_agent,
        )

        return await self._issue_session_tokens(
            user=user,
            tenant=tenant,
            member=member,
            is_admin=False,
            auth_provider="local",
            ip_address=ip_address,
            user_agent=user_agent,
        )

    async def login(
        self,
        payload: LoginRequest,
        *,
        header_tenant_id: uuid.UUID | None = None,
        header_tenant_slug: str | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> TokenResponse | MfaChallengeResponse:
        tenant = await self._resolve_tenant(
            tenant_id=header_tenant_id,
            tenant_slug=payload.tenant_slug or header_tenant_slug,
        )
        tenant_id = tenant.id if tenant else None

        user = await self.repo.get_user_by_identifier(payload.identifier)
        if user is None or not user.password_hash or not verify_password(
            payload.password, user.password_hash
        ):
            await self.repo.record_login_history(
                tenant_id=tenant_id,
                user_id=user.id if user else None,
                identifier=payload.identifier.strip().lower(),
                auth_provider="local",
                status="failed",
                failure_reason="invalid_credentials",
                ip_address=ip_address,
                user_agent=user_agent,
            )
            raise UnauthorizedError("Invalid email/username or password.")

        if user.status != "active":
            await self.repo.record_login_history(
                tenant_id=tenant_id,
                user_id=user.id,
                identifier=user.email,
                auth_provider="local",
                status="blocked",
                failure_reason=f"user_status_{user.status}",
                ip_address=ip_address,
                user_agent=user_agent,
            )
            raise PermissionDenied(f"Account is not active (status: {user.status}).")

        is_admin = await self.repo.is_platform_admin(user.id)
        member: TenantMember | None = None
        if tenant is not None:
            member = await self.repo.get_tenant_member(tenant.id, user.id)
            if not is_admin and (member is None or member.status != "active"):
                await self.repo.record_login_history(
                    tenant_id=tenant.id,
                    user_id=user.id,
                    identifier=user.email,
                    auth_provider="local",
                    status="blocked",
                    failure_reason="not_active_tenant_member",
                    ip_address=ip_address,
                    user_agent=user_agent,
                )
                raise PermissionDenied("User is not an active member of this tenant.")
        elif not is_admin:
            # Tanpa tenant yang dipilih, anggota yang hanya punya satu tenant
            # akan tampak seperti tamu. Tenant tunggal itu langsung dipakai.
            tenant, member = await self._sole_tenant_membership(user.id)
            tenant_id = tenant.id if tenant else None

        # Dua faktor: password benar, tapi sesi belum terbit. Login dilanjutkan
        # lewat POST /auth/mfa/verify-login dengan kode TOTP/kode cadangan.
        mfa = await self.repo.get_mfa(user.id)
        if mfa is not None and mfa.is_enabled:
            await self.repo.record_login_history(
                tenant_id=tenant_id,
                user_id=user.id,
                identifier=user.email,
                auth_provider="local",
                status="mfa_pending",
                ip_address=ip_address,
                user_agent=user_agent,
            )
            challenge_token = create_mfa_challenge_token(
                user.id,
                tenant_id=tenant_id,
                is_platform_admin=is_admin,
                email=user.email,
            )
            return MfaChallengeResponse(
                mfa_required=True,
                challenge_token=challenge_token,
                expires_in=MFA_CHALLENGE_TTL_SECONDS,
                user=await self._to_auth_user_info(
                    user,
                    is_admin=is_admin,
                    tenant_id=tenant_id,
                    member_type=member.member_type if member else None,
                ),
            )

        await self.repo.record_login_history(
            tenant_id=tenant_id,
            user_id=user.id,
            identifier=user.email,
            auth_provider="local",
            status="success",
            ip_address=ip_address,
            user_agent=user_agent,
        )

        return await self._issue_session_tokens(
            user=user,
            tenant=tenant,
            member=member,
            is_admin=is_admin,
            auth_provider="local",
            ip_address=ip_address,
            user_agent=user_agent,
        )

    async def refresh(
        self,
        payload: RefreshRequest,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> TokenResponse:
        decoded = decode_token(payload.refresh_token, expected_type="refresh")
        token_hash = _hash_refresh_token(payload.refresh_token)
        session = await self.repo.get_active_session_by_hash(token_hash)
        if session is None:
            raise UnauthorizedError("Refresh session is invalid, expired, or revoked.")

        user = await self.repo.get_user_by_id(uuid.UUID(str(decoded["sub"])))
        if user is None or user.status != "active":
            raise UnauthorizedError("User account is inactive or missing.")

        await self.repo.revoke_session(session.id)
        await self.repo.touch_session(session.id)

        tenant = await self.repo.get_tenant_by_id(session.tenant_id) if session.tenant_id else None
        is_admin = await self.repo.is_platform_admin(user.id)
        member = (
            await self.repo.get_tenant_member(tenant.id, user.id) if tenant is not None else None
        )
        if tenant is None and not is_admin:
            # Sesi lama bisa dibuat tanpa tenant; anggota tenant tunggal tetap
            # perlu tenant-nya aktif agar tidak diperlakukan sebagai tamu.
            tenant, member = await self._sole_tenant_membership(user.id)

        return await self._issue_session_tokens(
            user=user,
            tenant=tenant,
            member=member,
            is_admin=is_admin,
            auth_provider=session.auth_provider,
            ip_address=ip_address,
            user_agent=user_agent,
            idp_session_id=session.idp_session_id,
        )

    async def logout(self, user_id: uuid.UUID, payload: LogoutRequest) -> None:
        if payload.all_sessions:
            await self.repo.revoke_all_user_sessions(user_id)
            await self.db.commit()
            return
        if payload.refresh_token:
            session = await self.repo.get_active_session_by_hash(
                _hash_refresh_token(payload.refresh_token)
            )
            if session is not None and session.user_id == user_id:
                await self.repo.revoke_session(session.id)
                await self.db.commit()

    async def _build_oidc_client(self, tenant: Tenant | None) -> tuple[OIDCClient, str, bool]:
        if tenant is not None:
            idp = await self.repo.get_tenant_idp(tenant.id)
            if idp is not None:
                secret = decrypt_secret(idp.client_secret_enc) if idp.client_secret_enc else None
                return (
                    OIDCClient(
                        issuer_url=idp.issuer_url,
                        client_id=idp.client_id,
                        client_secret=secret,
                        scopes=idp.scopes,
                    ),
                    idp.provider,
                    idp.auto_provision_user,
                )
        return OIDCClient(), settings.OIDC_PROVIDER_NAME, True

    async def get_sso_authorize_url(
        self,
        *,
        tenant_id: uuid.UUID | None = None,
        tenant_slug: str | None = None,
    ) -> SSOAuthorizeResponse:
        tenant = await self._resolve_tenant(tenant_id=tenant_id, tenant_slug=tenant_slug)
        oidc_client, provider_name, _ = await self._build_oidc_client(tenant)
        verifier, challenge = generate_pkce_pair()
        state = secrets.token_urlsafe(24)
        nonce = secrets.token_urlsafe(16)

        redis = get_redis()
        await redis.set(
            f"oidc_state:{state}",
            json.dumps(
                {
                    "code_verifier": verifier,
                    "nonce": nonce,
                    "tenant_id": str(tenant.id) if tenant else None,
                }
            ),
            ex=300,
        )

        auth_url = await oidc_client.build_authorization_url(
            state=state,
            nonce=nonce,
            code_challenge=challenge,
        )
        return SSOAuthorizeResponse(
            authorization_url=auth_url,
            state=state,
            provider=provider_name,
        )

    async def sso_callback(
        self,
        *,
        code: str,
        state: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> TokenResponse:
        redis = get_redis()
        raw_state = await redis.get(f"oidc_state:{state}")
        if raw_state is None:
            raise BadRequestError("Invalid or expired OIDC state.")
        await redis.delete(f"oidc_state:{state}")

        state_data = json.loads(raw_state)
        tenant_id = uuid.UUID(state_data["tenant_id"]) if state_data.get("tenant_id") else None
        tenant = await self.repo.get_tenant_by_id(tenant_id) if tenant_id else None

        oidc_client, provider_name, auto_provision = await self._build_oidc_client(tenant)
        tokens = await oidc_client.exchange_code(
            code=code,
            code_verifier=state_data.get("code_verifier"),
        )
        userinfo = await oidc_client.fetch_userinfo(tokens["access_token"])

        sub = userinfo.get("sub")
        email = userinfo.get("email")
        if not sub or not email:
            raise UnauthorizedError("OIDC provider did not return required sub/email claims.")

        full_name = userinfo.get("name") or userinfo.get("preferred_username") or email
        id_token = tokens.get("id_token")
        idp_session_id: str | None = None
        if id_token:
            unverified = jwt.decode(id_token, options={"verify_signature": False})
            idp_session_id = unverified.get("sid")

        identity = await self.repo.get_user_identity(oidc_client.issuer_url, sub)
        if identity is not None:
            user = await self.repo.get_user_by_id(identity.user_id)
            if user is None:
                raise UnauthorizedError("Linked user account not found.")
            identity.last_login_at = datetime.now(UTC)
        else:
            user = await self.repo.get_user_by_email(email)
            if user is None:
                if not auto_provision:
                    raise PermissionDenied("Auto-provisioning is disabled for this tenant.")
                user = await self.repo.create_user(
                    email=email,
                    full_name=full_name,
                    password_hash=None,
                    email_verified_at=datetime.now(UTC),
                )
            await self.repo.create_user_identity(
                user_id=user.id,
                tenant_id=tenant.id if tenant else None,
                provider=provider_name,
                issuer_url=oidc_client.issuer_url,
                provider_sub=sub,
                preferred_username=userinfo.get("preferred_username"),
                email_at_link_time=email,
            )

        is_admin = await self.repo.is_platform_admin(user.id)
        member: TenantMember | None = None
        if tenant is not None:
            member = await self.repo.get_tenant_member(tenant.id, user.id)
            if member is None:
                if not auto_provision and not is_admin:
                    raise PermissionDenied("User is not registered in this tenant.")
                member = await self.repo.create_tenant_member(
                    tenant_id=tenant.id,
                    user_id=user.id,
                    member_type="internal",
                    status="active",
                )

        await self.repo.record_login_history(
            tenant_id=tenant.id if tenant else None,
            user_id=user.id,
            identifier=user.email,
            auth_provider=provider_name,
            status="success",
            ip_address=ip_address,
            user_agent=user_agent,
        )

        return await self._issue_session_tokens(
            user=user,
            tenant=tenant,
            member=member,
            is_admin=is_admin,
            auth_provider=provider_name,
            ip_address=ip_address,
            user_agent=user_agent,
            idp_session_id=idp_session_id,
            idp_refresh_token=tokens.get("refresh_token"),
        )

    @staticmethod
    def _parse_preferences(raw: dict | None) -> UserPreferences:
        data = raw if isinstance(raw, dict) else {}
        try:
            return UserPreferences(**data)
        except Exception:
            return UserPreferences()

    async def _to_auth_user_info(
        self,
        user: User,
        *,
        is_admin: bool,
        tenant_id: uuid.UUID | None,
        member_type: str | None,
    ) -> AuthUserInfo:
        return AuthUserInfo(
            id=user.id,
            email=user.email,
            username=getattr(user, "username", None),
            full_name=user.full_name,
            phone=await MemberService(self.db).primary_phone(user.id, tenant_id),
            avatar_url=user.avatar_url,
            status=user.status,
            is_platform_admin=is_admin,
            tenant_id=tenant_id,
            member_type=member_type,
            preferences=self._parse_preferences(getattr(user, "preferences", None)),
        )

    async def get_me(
        self,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID | None = None,
    ) -> AuthUserInfo:
        user = await self.repo.get_user_by_id(user_id)
        if user is None:
            raise UnauthorizedError("User not found.")
        is_admin = await self.repo.is_platform_admin(user.id)
        member = (
            await self.repo.get_tenant_member(tenant_id, user.id) if tenant_id else None
        )
        return await self._to_auth_user_info(
            user,
            is_admin=is_admin,
            tenant_id=tenant_id,
            member_type=member.member_type if member else None,
        )

    async def update_profile(
        self,
        user_id: uuid.UUID,
        payload: ProfileUpdateRequest,
        *,
        tenant_id: uuid.UUID | None = None,
    ) -> AuthUserInfo:
        """Perbarui data akun milik pengguna sendiri.

        Email yang diubah kembali menjadi belum terverifikasi — akun tidak
        bisa logout dari email lama sebelum verifikasi ulang.
        """
        user = await self.repo.get_user_by_id(user_id)
        if user is None:
            raise UnauthorizedError("User not found.")

        if payload.full_name is not None:
            user.full_name = payload.full_name.strip()

        if payload.email is not None:
            new_email = payload.email.strip().lower()
            if new_email != user.email:
                existing = await self.repo.get_user_by_email(new_email)
                if existing is not None and existing.id != user.id:
                    raise ConflictError("Email is already registered.")
                user.email = new_email
                user.email_verified_at = None

        await self.db.commit()
        await self.db.refresh(user)
        return await self.get_me(user.id, tenant_id)

    async def change_password(
        self,
        user_id: uuid.UUID,
        payload: ChangePasswordRequest,
        *,
        current_refresh_token: str | None = None,
    ) -> None:
        """Ganti password akun sendiri memakai password saat ini.

        Sesi lain milik user yang sama ikut dicabut (best practice: ganti
        password berarti sesi lama tidak boleh tetap hidup). Sesi yang sedang
        dipakai — yang menyertakan refresh token — tetap dipertahankan.
        """
        user = await self.repo.get_user_by_id(user_id)
        if user is None:
            raise UnauthorizedError("User not found.")
        if not user.password_hash or not verify_password(
            payload.current_password, user.password_hash
        ):
            raise UnauthorizedError("Password saat ini salah.")
        if payload.current_password == payload.new_password:
            raise BadRequestError("Password baru harus berbeda dari password lama.")
        validate_password_policy(payload.new_password)

        keep_session_id: uuid.UUID | None = None
        if current_refresh_token:
            current_session = await self.repo.get_active_session_by_hash(
                _hash_refresh_token(current_refresh_token)
            )
            if current_session is not None and current_session.user_id == user_id:
                keep_session_id = current_session.id

        user.password_hash = hash_password(payload.new_password)
        user.password_updated_at = datetime.now(UTC)
        user.must_change_password = False

        sessions = await self.repo.list_active_sessions(user_id)
        for session in sessions:
            if session.id == keep_session_id:
                continue
            await self.repo.revoke_session(session.id)
        await self.db.commit()

    async def update_preferences(
        self,
        user_id: uuid.UUID,
        payload: UserPreferencesUpdate,
    ) -> UserPreferences:
        user = await self.repo.get_user_by_id(user_id)
        if user is None:
            raise UnauthorizedError("User not found.")
        current = self._parse_preferences(getattr(user, "preferences", None)).model_dump()
        updates = payload.model_dump(exclude_none=True)
        merged = UserPreferences(**{**current, **updates})
        user.preferences = merged.model_dump()
        await self.db.commit()
        await self.db.refresh(user)
        return self._parse_preferences(user.preferences)

    async def _user_role_scopes(
        self, user_id: uuid.UUID, tenant_ids: list[uuid.UUID]
    ) -> dict[uuid.UUID, tuple[bool, list[str]]]:
        """Scope unit organisasi milik user per tenant.

        Mengembalikan ``(tenant_wide, scope_paths)`` untuk tiap tenant:
        ``tenant_wide`` True bila user punya role tanpa batas unit
        (``org_unit_id`` NULL) sehingga boleh melihat seluruh departemen.
        Selain itu ``scope_paths`` berisi materialized path unit yang boleh
        diakses (beserta turunannya).
        """
        if not tenant_ids:
            return {}

        now = datetime.now(UTC)
        rows = (
            await self.db.execute(
                select(
                    UserRole.tenant_id,
                    UserRole.org_unit_id,
                    OrgUnit.path,
                )
                .outerjoin(OrgUnit, OrgUnit.id == UserRole.org_unit_id)
                .where(
                    UserRole.user_id == user_id,
                    UserRole.tenant_id.in_(tenant_ids),
                    UserRole.revoked_at.is_(None),
                    UserRole.valid_from <= now,
                    or_(
                        UserRole.valid_until.is_(None),
                        UserRole.valid_until > now,
                    ),
                )
            )
        ).all()

        scopes: dict[uuid.UUID, tuple[bool, list[str]]] = {}
        for tenant_id, org_unit_id, org_path in rows:
            tenant_wide, paths = scopes.get(tenant_id, (False, []))
            if org_unit_id is None or org_path is None:
                tenant_wide = True
            elif org_path not in paths:
                paths.append(org_path)
            scopes[tenant_id] = (tenant_wide, paths)
        return scopes

    async def get_workspaces(self, user_id: uuid.UUID) -> WorkspacesResponse:
        is_admin = await self.repo.is_platform_admin(user_id)
        if is_admin:
            all_tenants = await self.repo.list_all_active_tenants()
            tenant_pairs = [(t, "platform_admin") for t in all_tenants]
        else:
            tenant_pairs = await self.repo.list_user_tenants(user_id)

        tenant_ids = [t.id for t, _ in tenant_pairs]
        org_units = await self.repo.list_org_units_by_tenant_ids(tenant_ids)
        role_scopes = (
            {} if is_admin else await self._user_role_scopes(user_id, tenant_ids)
        )

        dept_by_tenant: dict[uuid.UUID, list[WorkspaceDepartmentInfo]] = {}
        for ou in org_units:
            tenant_wide, scope_paths = role_scopes.get(ou.tenant_id, (False, []))
            if (
                not is_admin
                and not tenant_wide
                and not any(
                    scope_matches(scope_path, ou.path) for scope_path in scope_paths
                )
            ):
                # Hanya unit di bawah scope role user yang boleh ditampilkan —
                # user tidak boleh memilih departemen di luar aksesnya.
                continue
            dept_by_tenant.setdefault(ou.tenant_id, []).append(
                WorkspaceDepartmentInfo(
                    id=ou.id,
                    tenant_id=ou.tenant_id,
                    parent_id=ou.parent_id,
                    type=ou.type,
                    code=ou.code,
                    name=ou.name,
                    color_hex=ou.color_hex,
                    path=ou.path,
                )
            )

        from app.modules.iam.service import load_user_grants_and_roles

        tenant_workspaces: list[WorkspaceTenantInfo] = []
        for t, mtype in tenant_pairs:
            if is_admin:
                role_codes = ["PLATFORM_ADMIN"]
                perms = ["*"]
            else:
                role_codes, _, perms = await load_user_grants_and_roles(self.db, user_id, t.id)
            tenant_wide = is_admin or role_scopes.get(t.id, (False, []))[0]
            tenant_workspaces.append(
                WorkspaceTenantInfo(
                    id=t.id,
                    code=t.code,
                    slug=t.slug,
                    name=t.name,
                    logo_url=t.logo_url,
                    member_type=mtype,
                    role_codes=role_codes,
                    permissions=perms,
                    departments=dept_by_tenant.get(t.id, []),
                    has_tenant_scope=tenant_wide,
                )
            )

        return WorkspacesResponse(
            is_platform_admin=is_admin,
            tenants=tenant_workspaces,
        )

    async def join_tenant(
        self,
        user_id: uuid.UUID,
        payload: JoinTenantRequest,
    ) -> WorkspacesResponse:
        tenant = await self.repo.get_tenant_by_code_or_slug(payload.tenant_code_or_slug)
        if tenant is None:
            raise TenantNotFound(
                f"Tenant '{payload.tenant_code_or_slug}' tidak ditemukan atau nonaktif."
            )

        existing = await self.repo.get_tenant_member(tenant.id, user_id)
        if existing is None:
            await self.repo.create_tenant_member(
                tenant_id=tenant.id,
                user_id=user_id,
                member_type="external",
                status="active",
            )
            await self.db.commit()

        return await self.get_workspaces(user_id)

    # ---------------------------------------------------------- password reset

    async def request_password_reset(
        self,
        payload: ForgotPasswordRequest,
        *,
        ip_address: str | None = None,
    ) -> ForgotPasswordResponse:
        """Buat tautan pemulihan password dan kirim lewat email.

        Respons selalu sama (generik) — apakah email terdaftar atau tidak —
        supaya endpoint ini tidak bisa dipakai untuk menebak email yang ada.
        """
        email = payload.email.strip().lower()
        client_ip = ip_address or "unknown"

        await enforce_rate_limit(
            f"forgot-password:ip:{client_ip}",
            limit=FORGOT_PASSWORD_IP_LIMIT,
        )
        await enforce_rate_limit(
            f"forgot-password:email:{email}",
            limit=FORGOT_PASSWORD_EMAIL_LIMIT,
        )

        # Akun bisa saja staff tenant: email staff tetap berada di tabel
        # `users` global (keanggotaan tenant disimpan di `tenant_members`),
        # jadi pencarian email ini cukup untuk kedua jenis akun.
        user = await self.repo.get_user_by_email(email)
        if user is None or user.status != "active":
            return ForgotPasswordResponse()

        raw_token = secrets.token_urlsafe(32)
        token_hash = _hash_secret_token(raw_token)
        expires_at = datetime.now(UTC) + timedelta(minutes=PASSWORD_RESET_TTL_MINUTES)

        await self.repo.invalidate_user_reset_tokens(user.id)
        await self.repo.create_password_reset_token(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=expires_at,
            requested_ip=ip_address,
        )
        await self.db.commit()

        await self._send_password_reset_email(user=user, raw_token=raw_token)
        return ForgotPasswordResponse()

    async def _send_password_reset_email(self, *, user: User, raw_token: str) -> None:
        """Kirim email tautan pemulihan password (kegagalan tidak fatal)."""
        from app.modules.notifications.mailer import (
            load_smtp_config,
            public_base_url,
            send_email,
        )

        tenant: Tenant | None = None
        memberships = await self.repo.list_user_tenants(user.id)
        if memberships:
            tenant = memberships[0][0]

        tenant_id = tenant.id if tenant else None
        base_url = await public_base_url(tenant_id)
        reset_url = (
            f"{base_url.rstrip('/')}/reset-password"
            f"?token={quote(raw_token)}&email={quote(user.email)}"
        )
        subject, html, text = password_reset_email(
            {"full_name": user.full_name, "email": user.email},
            reset_url=reset_url,
            expires_minutes=PASSWORD_RESET_TTL_MINUTES,
        )

        config = await load_smtp_config(tenant_id)
        if not config.is_configured:
            logger.warning(
                "SMTP belum dikonfigurasi; email pemulihan password dilewati: %s",
                user.email,
            )
            await self._log_password_reset_email(
                tenant_id=tenant_id,
                recipient=user.email,
                subject=subject,
                status="skipped",
                error="SMTP belum dikonfigurasi.",
            )
            return

        try:
            await send_email(
                config,
                to_email=user.email,
                subject=subject,
                html_body=html,
                text_body=text,
            )
        except Exception as exc:  # noqa: BLE001 - email gagal tidak boleh fatal
            logger.warning(
                "Gagal mengirim email pemulihan password ke %s: %s", user.email, exc
            )
            await self._log_password_reset_email(
                tenant_id=tenant_id,
                recipient=user.email,
                subject=subject,
                status="failed",
                error=str(exc),
            )
            return

        await self._log_password_reset_email(
            tenant_id=tenant_id,
            recipient=user.email,
            subject=subject,
            status="sent",
            error=None,
        )

    async def _log_password_reset_email(
        self,
        *,
        tenant_id: uuid.UUID | None,
        recipient: str,
        subject: str,
        status: str,
        error: str | None,
    ) -> None:
        """Catat jejak email pemulihan password (bila user punya tenant)."""
        if tenant_id is None:
            return
        try:
            from app.modules.notifications.models import EmailLog

            self.db.add(
                EmailLog(
                    tenant_id=tenant_id,
                    recipient=recipient,
                    subject=subject,
                    template="password_reset",
                    status=status,
                    error=error,
                    payload={},
                )
            )
            await self.db.commit()
        except Exception as exc:  # noqa: BLE001 - jejak email tidak boleh fatal
            logger.warning("Gagal mencatat jejak email pemulihan password: %s", exc)

    async def reset_password(
        self,
        payload: ResetPasswordRequest,
        *,
        ip_address: str | None = None,
    ) -> None:
        """Tukar token pemulihan menjadi password baru.

        Setelah berhasil: semua sesi user dicabut (rotasi sesi) dan token
        ditandai dipakai sehingga tidak bisa dipakai lagi.
        """
        token_hash = _hash_secret_token(payload.token.strip())
        token_row = await self.repo.get_password_reset_token_by_hash(token_hash)
        invalid_message = "Token pemulihan password tidak valid atau sudah kadaluarsa."

        if token_row is None:
            raise BadRequestError(invalid_message)

        now = datetime.now(UTC)
        if token_row.used_at is not None or token_row.expires_at <= now:
            raise BadRequestError(invalid_message)

        token_row.attempts = (token_row.attempts or 0) + 1
        if token_row.attempts > MAX_PASSWORD_RESET_ATTEMPTS:
            token_row.used_at = now
            await self.db.commit()
            raise BadRequestError(invalid_message)
        # Percobaan disimpan terpisah supaya tetap tercatat walau validasi
        # password berikutnya gagal.
        await self.db.commit()

        user = await self.repo.get_user_by_id(token_row.user_id)
        if user is None or user.status != "active":
            raise BadRequestError(invalid_message)

        validate_password_policy(payload.new_password)

        user.password_hash = hash_password(payload.new_password)
        user.password_updated_at = now
        user.must_change_password = False
        token_row.used_at = now

        # Ganti password tanpa sengaja → seluruh sesi lama harus mati.
        await self.repo.revoke_all_user_sessions(user.id)
        await self.db.commit()

    # ----------------------------------------------------------------- MFA

    async def mfa_enroll(self, user_id: uuid.UUID) -> MfaEnrollResponse:
        """Daftarkan (atau daftarkan ulang) MFA untuk user.

        Secret TOTP disimpan terenkripsi (Fernet) dan kode cadangan hanya disimpan
        dalam bentuk hash. Kode cadangan ditampilkan lengkap hanya sekali di
        respons ini.
        """
        user = await self.repo.get_user_by_id(user_id)
        if user is None:
            raise UnauthorizedError("User not found.")

        secret = generate_totp_secret()
        backup_codes = _generate_backup_codes()
        now = datetime.now(UTC)

        await self.repo.upsert_mfa(
            user_id=user.id,
            totp_secret=encrypt_secret(secret),
            is_enabled=True,
            backup_codes=[_hash_secret_token(code) for code in backup_codes],
            enabled_at=now,
        )
        await self.db.commit()

        return MfaEnrollResponse(
            secret=secret,
            otpauth_uri=get_totp_uri(secret, user.email),
            backup_codes=backup_codes,
            is_enabled=True,
        )

    def _verify_mfa_code(self, mfa, code: str) -> tuple[bool, bool]:
        """Verifikasi kode TOTP atau kode cadangan.

        Mengembalikan ``(berhasil, memakai_kode_cadangan)``. Kode cadangan yang
        berhasil dipakai langsung dihapus dari daftar (sekali pakai).
        """
        normalized = (code or "").strip()
        if not normalized:
            return False, False

        if normalized.isdigit() and len(normalized) == 6 and mfa.totp_secret:
            try:
                secret = decrypt_secret(mfa.totp_secret)
            except Exception:  # noqa: BLE001 - secret rusak dianggap tidak valid
                secret = ""
            if secret and verify_totp_code(secret, normalized):
                return True, False

        code_hash = _hash_secret_token(normalized)
        stored = list(mfa.backup_codes or [])
        if code_hash in stored:
            stored.remove(code_hash)
            mfa.backup_codes = stored
            return True, True
        return False, False

    async def mfa_challenge(self, user_id: uuid.UUID, code: str) -> MfaVerifyResponse:
        """Verifikasi kode MFA milik user yang sedang login."""
        mfa = await self.repo.get_mfa(user_id)
        if mfa is None or not mfa.is_enabled or not mfa.totp_secret:
            raise BadRequestError("MFA is not enabled for this account.")

        ok, used_backup = self._verify_mfa_code(mfa, code)
        if not ok:
            raise UnauthorizedError("Invalid MFA code.")

        mfa.last_verified_at = datetime.now(UTC)
        await self.db.commit()
        return MfaVerifyResponse(
            verified=True,
            used_backup_code=used_backup,
            remaining_backup_codes=len(mfa.backup_codes or []),
        )

    async def mfa_verify_login(
        self,
        payload: MfaVerifyLoginRequest,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> TokenResponse:
        """Tahap kedua login: tukar tantangan MFA dengan token sesi."""
        claims = decode_mfa_challenge_token(payload.challenge_token)
        try:
            user_id = uuid.UUID(str(claims["sub"]))
        except (KeyError, ValueError) as exc:
            raise UnauthorizedError("Invalid MFA challenge token.") from exc

        user = await self.repo.get_user_by_id(user_id)
        if user is None or user.status != "active":
            raise UnauthorizedError("User account is inactive or missing.")

        mfa = await self.repo.get_mfa(user.id)
        if mfa is None or not mfa.is_enabled:
            raise UnauthorizedError("MFA is not enabled for this account.")

        ok, _used_backup = self._verify_mfa_code(mfa, payload.code)
        if not ok:
            await self.repo.record_login_history(
                tenant_id=None,
                user_id=user.id,
                identifier=user.email,
                auth_provider="local",
                status="failed",
                failure_reason="invalid_mfa_code",
                ip_address=ip_address,
                user_agent=user_agent,
            )
            await self.db.commit()
            raise UnauthorizedError("Invalid MFA code.")

        mfa.last_verified_at = datetime.now(UTC)
        await self.db.commit()

        tenant_id: uuid.UUID | None = None
        if claims.get("tenant_id"):
            try:
                tenant_id = uuid.UUID(str(claims["tenant_id"]))
            except ValueError:
                tenant_id = None
        tenant = await self.repo.get_tenant_by_id(tenant_id) if tenant_id else None
        is_admin = await self.repo.is_platform_admin(user.id)
        member = (
            await self.repo.get_tenant_member(tenant.id, user.id) if tenant is not None else None
        )
        if tenant is None and not is_admin:
            tenant, member = await self._sole_tenant_membership(user.id)

        await self.repo.record_login_history(
            tenant_id=tenant.id if tenant else None,
            user_id=user.id,
            identifier=user.email,
            auth_provider="local",
            status="success",
            ip_address=ip_address,
            user_agent=user_agent,
        )

        return await self._issue_session_tokens(
            user=user,
            tenant=tenant,
            member=member,
            is_admin=is_admin,
            auth_provider="local",
            ip_address=ip_address,
            user_agent=user_agent,
        )

    async def mfa_disable(self, user_id: uuid.UUID, code: str) -> None:
        """Matikan MFA — hanya boleh dengan kode TOTP/kode cadangan yang valid."""
        mfa = await self.repo.get_mfa(user_id)
        if mfa is None or not mfa.is_enabled:
            raise BadRequestError("MFA is not enabled for this account.")

        ok, _used_backup = self._verify_mfa_code(mfa, code)
        if not ok:
            raise UnauthorizedError("Invalid MFA code.")

        mfa.totp_secret = None
        mfa.is_enabled = False
        mfa.backup_codes = []
        mfa.enabled_at = None
        await self.db.commit()

    async def mfa_regenerate_backup_codes(self, user_id: uuid.UUID) -> BackupCodesResponse:
        """Buat ulang kode cadangan MFA (mengganti seluruh kode lama)."""
        mfa = await self.repo.get_mfa(user_id)
        if mfa is None or not mfa.is_enabled:
            raise BadRequestError("MFA is not enabled for this account.")

        backup_codes = _generate_backup_codes()
        mfa.backup_codes = [_hash_secret_token(code) for code in backup_codes]
        await self.db.commit()
        return BackupCodesResponse(backup_codes=backup_codes)

    # --------------------------------------------------- sessions & history

    async def list_sessions(
        self,
        user_id: uuid.UUID,
        *,
        current_refresh_token: str | None = None,
    ) -> list[SessionInfo]:
        """Daftar sesi aktif milik user yang sedang login."""
        current_session_id: uuid.UUID | None = None
        if current_refresh_token:
            current_session = await self.repo.get_active_session_by_hash(
                _hash_refresh_token(current_refresh_token)
            )
            if current_session is not None and current_session.user_id == user_id:
                current_session_id = current_session.id

        sessions = await self.repo.list_active_sessions(user_id)
        return [
            SessionInfo(
                id=session.id,
                ip_address=session.ip_address,
                user_agent=session.user_agent,
                auth_provider=session.auth_provider,
                created_at=session.created_at,
                last_used_at=session.last_used_at,
                expires_at=session.expires_at,
                is_current=session.id == current_session_id,
            )
            for session in sessions
        ]

    async def revoke_session(self, user_id: uuid.UUID, session_id: uuid.UUID) -> None:
        """Cabut satu sesi milik user yang sedang login."""
        session = await self.repo.get_session_by_id(session_id)
        if session is None or session.user_id != user_id:
            raise NotFoundError("Session not found.")
        await self.repo.revoke_session(session.id)
        await self.db.commit()

    async def list_login_history(
        self, user_id: uuid.UUID, *, limit: int = 20
    ) -> list[LoginHistoryEntry]:
        """Riwayat percobaan login milik user yang sedang login."""
        rows = await self.repo.list_login_history(user_id, limit=limit)
        return [
            LoginHistoryEntry(
                id=row.id,
                status=row.status,
                failure_reason=row.failure_reason,
                auth_provider=row.auth_provider,
                ip_address=row.ip_address,
                user_agent=row.user_agent,
                login_at=row.login_at,
                logout_at=row.logout_at,
            )
            for row in rows
        ]
