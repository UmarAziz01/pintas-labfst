import base64
import hashlib
import secrets
from typing import Any
from urllib.parse import urlencode

import httpx

from app.core.config import settings


def generate_pkce_pair() -> tuple[str, str]:
    """Generate (code_verifier, code_challenge) pair for OIDC PKCE S256 flow."""
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


class OIDCClient:
    """Generic OIDC / Keycloak client supporting dynamic per-tenant issuers."""

    def __init__(
        self,
        *,
        issuer_url: str | None = None,
        client_id: str | None = None,
        client_secret: str | None = None,
        redirect_uri: str | None = None,
        scopes: str | None = None,
    ) -> None:
        self.issuer_url = (issuer_url or settings.OIDC_ISSUER_URL).rstrip("/")
        self.client_id = client_id or settings.OIDC_CLIENT_ID
        self.client_secret = (
            client_secret if client_secret is not None else settings.OIDC_CLIENT_SECRET
        )
        self.redirect_uri = redirect_uri or settings.SSO_REDIRECT_URI
        self.scopes = scopes or settings.OIDC_SCOPES

    async def discover(self) -> dict[str, Any]:
        """Fetch `.well-known/openid-configuration` from the issuer."""
        url = f"{self.issuer_url}/.well-known/openid-configuration"
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            return resp.json()

    async def build_authorization_url(
        self,
        *,
        state: str,
        nonce: str | None = None,
        code_challenge: str | None = None,
    ) -> str:
        """Build the OIDC authorization redirect URL."""
        metadata = await self.discover()
        auth_endpoint = metadata["authorization_endpoint"]
        params: dict[str, str] = {
            "response_type": "code",
            "client_id": self.client_id,
            "redirect_uri": self.redirect_uri,
            "scope": self.scopes,
            "state": state,
        }
        if nonce:
            params["nonce"] = nonce
        if code_challenge:
            params["code_challenge"] = code_challenge
            params["code_challenge_method"] = "S256"
        return f"{auth_endpoint}?{urlencode(params)}"

    async def exchange_code(
        self,
        *,
        code: str,
        code_verifier: str | None = None,
    ) -> dict[str, Any]:
        """Exchange an authorization code for access, refresh, and ID tokens."""
        metadata = await self.discover()
        token_endpoint = metadata["token_endpoint"]
        data: dict[str, str] = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": self.redirect_uri,
            "client_id": self.client_id,
        }
        if self.client_secret:
            data["client_secret"] = self.client_secret
        if code_verifier:
            data["code_verifier"] = code_verifier

        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(token_endpoint, data=data)
            resp.raise_for_status()
            return resp.json()

    async def fetch_userinfo(self, access_token: str) -> dict[str, Any]:
        """Fetch OIDC userinfo claims using an access token."""
        metadata = await self.discover()
        userinfo_endpoint = metadata["userinfo_endpoint"]
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                userinfo_endpoint,
                headers={"Authorization": f"Bearer {access_token}"},
            )
            resp.raise_for_status()
            return resp.json()

    async def backchannel_logout(self, refresh_token: str) -> None:
        """Notify the OIDC provider to terminate the SSO session."""
        metadata = await self.discover()
        end_session_endpoint = metadata.get("end_session_endpoint")
        if not end_session_endpoint:
            return
        data: dict[str, str] = {
            "client_id": self.client_id,
            "refresh_token": refresh_token,
        }
        if self.client_secret:
            data["client_secret"] = self.client_secret
        async with httpx.AsyncClient(timeout=10.0) as client:
            await client.post(end_session_endpoint, data=data)
