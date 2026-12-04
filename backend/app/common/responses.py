from typing import Any

from pydantic import BaseModel


class APIResponse[T](BaseModel):
    """Standardized JSON response envelope."""

    success: bool = True
    message: str = "OK"
    data: T | None = None
    meta: dict[str, Any] | None = None
    error_code: str | None = None


def success_response(
    data: Any = None,
    message: str = "OK",
    meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Build a standardized success response dictionary."""
    payload: dict[str, Any] = {
        "success": True,
        "message": message,
        "data": data,
    }
    if meta is not None:
        payload["meta"] = meta
    return payload


def error_response(
    message: str,
    error_code: str = "ERROR",
    details: Any = None,
) -> dict[str, Any]:
    """Build a standardized error response dictionary."""
    payload: dict[str, Any] = {
        "success": False,
        "message": message,
        "error_code": error_code,
        "data": None,
    }
    if details is not None:
        payload["details"] = details
    return payload
