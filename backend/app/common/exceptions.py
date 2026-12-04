from typing import Any


class AppException(Exception):
    """Base application exception with standardized HTTP status and error code."""

    status_code: int = 500
    error_code: str = "INTERNAL_ERROR"
    message: str = "An unexpected error occurred."

    def __init__(
        self,
        message: str | None = None,
        *,
        error_code: str | None = None,
        status_code: int | None = None,
        details: Any = None,
    ) -> None:
        self.message = message or self.message
        if error_code is not None:
            self.error_code = error_code
        if status_code is not None:
            self.status_code = status_code
        self.details = details
        super().__init__(self.message)


class BadRequestError(AppException):
    status_code = 400
    error_code = "BAD_REQUEST"
    message = "Invalid request."


class UnauthorizedError(AppException):
    status_code = 401
    error_code = "UNAUTHORIZED"
    message = "Authentication required."


class PermissionDenied(AppException):
    status_code = 403
    error_code = "PERMISSION_DENIED"
    message = "You do not have permission to perform this action."


class NotFoundError(AppException):
    status_code = 404
    error_code = "NOT_FOUND"
    message = "Resource not found."


class TenantNotFound(AppException):
    status_code = 404
    error_code = "TENANT_NOT_FOUND"
    message = "Tenant could not be resolved or does not exist."


class ConflictError(AppException):
    status_code = 409
    error_code = "CONFLICT"
    message = "Resource conflict."


class ScheduleConflict(ConflictError):
    error_code = "SCHEDULE_CONFLICT"
    message = "Requested schedule conflicts with an existing booking or room block."


class RateLimitExceeded(AppException):
    status_code = 429
    error_code = "RATE_LIMIT_EXCEEDED"
    message = "Too many requests. Please try again later."
