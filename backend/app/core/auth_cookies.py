"""HttpOnly auth cookies issued by the backend.

Access and refresh tokens are delivered as ``HttpOnly`` cookies so browser
JavaScript can never read them. A token stolen from ``localStorage`` through
an XSS payload is therefore not possible, and the frontend never has to
persist credentials itself.

The refresh token lives in a separate cookie from the access token because
the two have different lifetimes: the access token is short-lived (matching
the JWT expiry) while the refresh token stays valid for the whole session.
"""

from starlette.requests import Request
from starlette.responses import Response

from app.core.config import settings


def _cookie_kwargs(max_age: int) -> dict[str, object]:
    """Build the shared attributes for every auth cookie."""
    kwargs: dict[str, object] = {
        "path": settings.AUTH_COOKIE_PATH,
        "httponly": True,
        "samesite": settings.AUTH_COOKIE_SAMESITE,
        "secure": settings.AUTH_COOKIE_SECURE,
        "max_age": max_age,
    }
    if settings.AUTH_COOKIE_DOMAIN:
        kwargs["domain"] = settings.AUTH_COOKIE_DOMAIN
    return kwargs


def set_auth_cookies(
    response: Response,
    access_token: str,
    refresh_token: str,
    expires_in: int,
) -> None:
    """Attach the access and refresh token as HttpOnly cookies."""
    response.set_cookie(
        settings.AUTH_COOKIE_NAME_ACCESS,
        access_token,
        **_cookie_kwargs(expires_in),
    )
    response.set_cookie(
        settings.AUTH_COOKIE_NAME_REFRESH,
        refresh_token,
        **_cookie_kwargs(settings.AUTH_COOKIE_REFRESH_MAX_AGE),
    )


def clear_auth_cookies(response: Response) -> None:
    """Expire both auth cookies."""
    for name in (settings.AUTH_COOKIE_NAME_ACCESS, settings.AUTH_COOKIE_NAME_REFRESH):
        response.delete_cookie(
            name,
            path=settings.AUTH_COOKIE_PATH,
            domain=settings.AUTH_COOKIE_DOMAIN or None,
            httponly=True,
            samesite=settings.AUTH_COOKIE_SAMESITE,
            secure=settings.AUTH_COOKIE_SECURE,
        )


def read_auth_cookie(request: Request, name: str) -> str | None:
    """Read an auth cookie from the incoming request."""
    value = request.cookies.get(name)
    return value or None
