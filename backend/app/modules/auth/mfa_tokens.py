"""Token tantangan MFA (JWT bertanda tangan).

Login dua faktor punya dua tahap: tahap pertama (``POST /auth/login``)
memverifikasi password dan mengembalikan *challenge token* — bukan token akses.
Tantangan ini disimpan sebagai JWT berumur pendek (default 5 menit) yang ditandatangani
dengan ``JWT_SECRET_KEY``, sehingga tidak butuh storage tambahan (Redis/database)
dan bisa stateless.

Berlbeda dengan access/refresh token, tantangan ini TIDAK memberi akses apa pun:
hanya bisa ditukar menjadi sesi lewat ``POST /auth/mfa/verify-login`` setelah
kode MFA yang benar diberikan.
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt

from app.common.exceptions import UnauthorizedError
from app.core.config import settings

#: Umur tantangan MFA (detik / menit).
MFA_CHALLENGE_TTL_MINUTES = 5
MFA_CHALLENGE_TTL_SECONDS = MFA_CHALLENGE_TTL_MINUTES * 60

#: Tipe claim JWT khusus tantangan MFA.
MFA_CHALLENGE_TOKEN_TYPE = "mfa_challenge"


def create_mfa_challenge_token(
    user_id: uuid.UUID,
    *,
    tenant_id: uuid.UUID | None = None,
    is_platform_admin: bool = False,
    email: str | None = None,
    expires_minutes: int = MFA_CHALLENGE_TTL_MINUTES,
) -> str:
    """Buat token tantangan MFA untuk user tertentu."""
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "type": MFA_CHALLENGE_TOKEN_TYPE,
        "jti": str(uuid.uuid4()),
        "iat": now,
        "exp": now + timedelta(minutes=expires_minutes),
        "tenant_id": str(tenant_id) if tenant_id else None,
        "is_platform_admin": is_platform_admin,
        "email": email,
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_mfa_challenge_token(token: str) -> dict[str, Any]:
    """Validasi token tantangan MFA; lempar UnauthorizedError bila tidak valid."""
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedError("MFA challenge has expired. Please sign in again.") from exc
    except jwt.InvalidTokenError as exc:
        raise UnauthorizedError("Invalid MFA challenge token.") from exc

    if payload.get("type") != MFA_CHALLENGE_TOKEN_TYPE:
        raise UnauthorizedError("Invalid MFA challenge token.")
    return payload
