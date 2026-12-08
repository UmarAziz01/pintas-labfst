from typing import Any

from pydantic import BaseModel, Field


class AppConfigUpdateRequest(BaseModel):
    """Payload penyimpanan override setting.

    ``values`` berisi nilai baru per key. ``reset`` berisi key yang override
    nya harus dihapus supaya kembali ke nilai default.
    """

    values: dict[str, Any] = Field(default_factory=dict)
    reset: list[str] = Field(default_factory=list)
