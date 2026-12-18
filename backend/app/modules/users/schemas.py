"""Schemas for member identity data (NIP/NIM/KTP, phones, emails, address)."""

from pydantic import BaseModel, EmailStr, Field

from app.modules.users.models import (
    EMAIL_LABELS,
    IDENTITY_TYPES,
    MEMBER_GROUPS,
    PHONE_LABELS,
)


class MemberIdentityInput(BaseModel):
    """Satu nomor identitas milik anggota."""

    identity_type: str = Field(default="ktp")
    identity_number: str = Field(min_length=1, max_length=60)
    is_primary: bool = False


class MemberPhoneInput(BaseModel):
    """Satu nomor telepon milik anggota."""

    phone_number: str = Field(min_length=1, max_length=30)
    label: str = Field(default="utama")
    is_primary: bool = False


class MemberEmailInput(BaseModel):
    """Satu alamat email milik anggota."""

    email_address: EmailStr
    label: str = Field(default="utama")
    is_primary: bool = False
    #: Alamat ini dipakai sebagai tujuan notifikasi.
    use_for_notification: bool = False


class MemberProfileUpsertRequest(BaseModel):
    """Simpan data pengenal seorang anggota (buat baru atau perbarui)."""

    member_group: str = Field(default="external")
    external_id: str | None = Field(default=None, max_length=50)
    nip: str | None = Field(default=None, max_length=30)
    nim: str | None = Field(default=None, max_length=30)
    address_line: str | None = None
    village: str | None = Field(default=None, max_length=100)
    district: str | None = Field(default=None, max_length=100)
    city: str | None = Field(default=None, max_length=100)
    province: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=10)
    notes: str | None = None
    identities: list[MemberIdentityInput] = Field(default_factory=list)
    phones: list[MemberPhoneInput] = Field(default_factory=list)
    #: ``None`` berarti daftar email tidak diubah; daftar (boleh kosong)
    #: berarti daftar email diganti dengan isi tersebut.
    emails: list[MemberEmailInput] | None = None
    #: Apakah email akun ikut dipakai sebagai tujuan notifikasi.
    notify_account_email: bool | None = None


class MemberEmailCreateRequest(BaseModel):
    """Tambah satu alamat email milik anggota."""

    email_address: EmailStr
    label: str = Field(default="utama")
    is_primary: bool = False
    use_for_notification: bool = False


class MemberEmailUpdateRequest(BaseModel):
    """Ubah satu alamat email milik anggota."""

    email_address: EmailStr | None = None
    label: str | None = None
    is_primary: bool | None = None
    use_for_notification: bool | None = None


class MemberNotificationRequest(BaseModel):
    """Pilih alamat email yang dipakai sebagai tujuan notifikasi.

    ``email_ids`` berisi daftar alamat email tambahan yang dicentang;
    ``include_account`` menentukan apakah email akun ikut dipakai.
    """

    email_ids: list[str] = Field(default_factory=list)
    include_account: bool = True


class MemberIdentityOut(BaseModel):
    id: str
    identity_type: str
    identity_number: str
    is_primary: bool


class MemberPhoneOut(BaseModel):
    id: str
    phone_number: str
    label: str
    is_primary: bool


class MemberEmailOut(BaseModel):
    id: str
    email_address: str
    label: str
    is_primary: bool
    #: Alamat ini dipakai sebagai tujuan notifikasi.
    use_for_notification: bool


class MemberProfileOut(BaseModel):
    member_id: str
    user_id: str
    tenant_id: str
    full_name: str
    member_type: str
    member_group: str
    external_id: str | None
    nip: str | None
    nim: str | None
    address_line: str | None
    village: str | None
    district: str | None
    city: str | None
    province: str | None
    postal_code: str | None
    #: Email akun anggota — dipakai untuk login, bukan salah satu email tambahan.
    email: str
    notes: str | None
    identities: list[MemberIdentityOut]
    phones: list[MemberPhoneOut]
    emails: list[MemberEmailOut]
    #: Nomor telepon yang ditandai "utama" oleh anggota.
    primary_phone: str | None
    #: Alamat email tambahan yang ditandai "utama" oleh anggota.
    primary_email: str | None
    #: Apakah email akun ikut dipakai sebagai tujuan notifikasi.
    notify_account_email: bool
    #: Semua alamat email yang dipakai sebagai tujuan notifikasi.
    notification_emails: list[str]
    has_profile: bool


#: Label golongan anggota untuk ditampilkan di antarmuka.
MEMBER_GROUP_LABEL: dict[str, str] = {
    "external": "Orang Luar (KTP)",
    "internal_staff": "Dosen / Kalab / Staff Lab (NIP)",
    "internal_student": "Mahasiswa / Asisten Lab / Laboran (NIM)",
}

IDENTITY_TYPE_LABEL: dict[str, str] = {
    "ktp": "KTP",
    "sim": "SIM",
    "npwp": "NPWP",
    "paspor": "Paspor",
    "kia": "KIA",
}

PHONE_LABEL_TEXT: dict[str, str] = {
    "utama": "Utama",
    "hp": "HP",
    "rumah": "Rumah",
    "kantor": "Kantor",
    "whatsapp": "WhatsApp",
}

EMAIL_LABEL_TEXT: dict[str, str] = {
    "utama": "Utama",
    "pribadi": "Pribadi",
    "institusi": "Institusi",
    "lainnya": "Lainnya",
}

__all__ = [
    "EMAIL_LABELS",
    "EMAIL_LABEL_TEXT",
    "IDENTITY_TYPES",
    "IDENTITY_TYPE_LABEL",
    "MEMBER_GROUPS",
    "MEMBER_GROUP_LABEL",
    "PHONE_LABELS",
    "PHONE_LABEL_TEXT",
    "MemberEmailCreateRequest",
    "MemberEmailInput",
    "MemberEmailOut",
    "MemberEmailUpdateRequest",
    "MemberIdentityInput",
    "MemberIdentityOut",
    "MemberNotificationRequest",
    "MemberPhoneInput",
    "MemberPhoneOut",
    "MemberProfileOut",
    "MemberProfileUpsertRequest",
]
