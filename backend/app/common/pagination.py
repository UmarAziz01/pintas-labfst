import math

from pydantic import BaseModel, Field


class PaginationParams(BaseModel):
    """Query parameters for limit/offset pagination."""

    page: int = Field(default=1, ge=1, description="Page number (1-indexed)")
    per_page: int = Field(default=20, ge=1, le=100, description="Items per page")

    @property
    def offset(self) -> int:
        """Return SQL OFFSET value."""
        return (self.page - 1) * self.per_page

    @property
    def limit(self) -> int:
        """Return SQL LIMIT value."""
        return self.per_page


class PaginationMeta(BaseModel):
    """Pagination metadata returned in list responses."""

    page: int
    per_page: int
    total: int
    total_pages: int

    @classmethod
    def from_total(cls, *, page: int, per_page: int, total: int) -> "PaginationMeta":
        """Build pagination metadata from total item count."""
        total_pages = math.ceil(total / per_page) if per_page > 0 and total > 0 else 0
        return cls(
            page=page,
            per_page=per_page,
            total=total,
            total_pages=total_pages,
        )


class PaginatedResponse[T](BaseModel):
    """Generic paginated payload."""

    items: list[T]
    meta: PaginationMeta
