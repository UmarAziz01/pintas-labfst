"""Request & response DTOs for the lettering module."""

from pydantic import BaseModel, Field


class SequenceUpsertRequest(BaseModel):
    """Set or adjust a letter sequence.

    ``start_number`` menentukan nomor berikutnya yang akan terbit (mis. 81
    bila penomoran sudah berjalan sampai 80). ``reset_to_one`` mengembalikan
    penomoran ke 1.
    """

    start_number: int | None = Field(default=None, ge=0)
    prefix: str | None = Field(default=None, min_length=1, max_length=40)
    format: str | None = Field(default=None, min_length=1, max_length=120)
