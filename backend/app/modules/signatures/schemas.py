"""Skema request/response untuk modul tanda tangan digital."""

from __future__ import annotations

from pydantic import BaseModel, Field


class SignatureProfileCreate(BaseModel):
    """Permintaan membuat profil tanda tangan."""

    label: str = Field(default="Tanda Tangan", min_length=1, max_length=120)
    source: str = Field(default="upload", max_length=20)
    signer_name: str | None = Field(default=None, max_length=150)
    signer_identifier: str | None = Field(default=None, max_length=50)


class SignatureProfileUpdate(BaseModel):
    """Permintaan mengubah profil tanda tangan."""

    label: str | None = Field(default=None, min_length=1, max_length=120)
    signer_name: str | None = Field(default=None, max_length=150)
    signer_identifier: str | None = Field(default=None, max_length=50)
    status: str | None = Field(default=None, max_length=20)
    is_default: bool | None = None


class SignatureRecordUse(BaseModel):
    """Permintaan mencatat pemakaian tanda tangan."""

    profile_id: str
    target_type: str = Field(default="letter", max_length=30)
    target_id: str
    context_label: str | None = Field(default=None, max_length=255)


__all__ = [
    "SignatureProfileCreate",
    "SignatureProfileUpdate",
    "SignatureRecordUse",
]
