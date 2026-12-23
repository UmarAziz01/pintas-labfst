"""Layanan tanda tangan digital.

Tanda tangan digital pada sistem ini punya tiga bentuk:

* **Gambar** — pengguna mengunggah berkas PNG/JPG tanda tangannya, atau
  menggambar langsung di layar. Gambar disimpan di object storage.
* **QR tanda tangan** — QR yang saat dipindai membuka halaman publik berisi
  gambar tanda tangan beserta watermark: nama, NIP/NIM, id gambar, dan URL
  copyright. Dipakai untuk dokumen fisik yang ditandatangani.
* **Penggunaan** — setiap kali sebuah profil dipakai pada surat atau
  pengajuan layanan, pemakaiannya dicatat untuk audit.

Modul ini juga menyediakan ``build_signature_qr_png`` dan
``build_watermarked_signature`` yang dipakai saat dokumen disusun: gambar
tanda tangan (atau QR-nya) disisipkan ke dalam surat.
"""

from __future__ import annotations

import io
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import qrcode
from PIL import Image, ImageDraw, ImageFont

from app.common.exceptions import BadRequestError, ConflictError, NotFoundError
from app.common.utils import generate_qr_token
from app.core.config import settings
from app.modules.signatures.models import (
    SIGNATURE_INVITATION_ACCEPTED,
    SIGNATURE_INVITATION_EXPIRED,
    SIGNATURE_INVITATION_PENDING,
    SIGNATURE_SOURCE_DRAWN,
    SIGNATURE_SOURCE_UPLOAD,
    SIGNATURE_STATUS_ACTIVE,
    SIGNATURE_STATUS_INACTIVE,
    SIGNATURE_TARGET_LETTER,
    SIGNATURE_TARGET_SERVICE_REQUEST,
    SignatureInvitation,
    SignatureProfile,
    SignatureToken,
    SignatureUse,
    serialize_signature_invitation,
    serialize_signature_profile,
    serialize_signature_use,
)
from app.modules.signatures.repository import SignaturesRepository

#: Batas jumlah profil tanda tangan per pengguna.
MAX_PROFILES_PER_USER = 5

#: Masa berlaku undangan tanda tangan (jam).
INVITATION_TTL_HOURS = 72

#: MIME yang boleh untuk gambar tanda tangan.
ALLOWED_SIGNATURE_MIME = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
}

#: Ukuran QR tanda tangan dalam piksel.
SIGNATURE_QR_SIZE = 240


class SignaturesService:
    """Operasional profil tanda tangan digital."""

    def __init__(self, db: Any) -> None:
        self.db = db
        self.repo = SignaturesRepository(db)

    # ------------------------------------------------------------- profil

    async def list_profiles(
        self, tenant_id: uuid.UUID, owner_user_id: uuid.UUID | None = None
    ) -> list[dict[str, Any]]:
        """Daftar profil tanda tangan beserta token publiknya."""
        rows = await self.repo.list_profiles(tenant_id, owner_user_id)
        result: list[dict[str, Any]] = []
        for row in rows:
            token = await self.repo.get_active_token_for_profile(tenant_id, row.id)
            result.append(
                serialize_signature_profile(
                    row,
                    token=token.token if token else None,
                    watermark_token=token.watermark_token if token else None,
                )
            )
        return result

    async def get_profile(
        self, tenant_id: uuid.UUID, profile_id: uuid.UUID
    ) -> dict[str, Any]:
        """Detail satu profil tanda tangan."""
        row = await self.repo.get_profile(tenant_id, profile_id)
        if row is None:
            raise NotFoundError("Profil tanda tangan tidak ditemukan.")
        token = await self.repo.get_active_token_for_profile(tenant_id, row.id)
        return serialize_signature_profile(
            row,
            token=token.token if token else None,
            watermark_token=token.watermark_token if token else None,
        )

    async def create_profile(
        self,
        tenant_id: uuid.UUID,
        owner_user_id: uuid.UUID,
        payload: dict[str, Any],
        *,
        current_user: Any,
        tenant_slug: str | None = None,
    ) -> dict[str, Any]:
        """Buat profil tanda tangan baru dari gambar yang diunggah.

        Args:
            payload: berisi ``label``, ``source``, ``image_data`` (bytes),
                ``content_type``, ``signer_name``, ``signer_identifier``.
        """
        existing = await self.repo.count_profiles(tenant_id, owner_user_id)
        if existing >= MAX_PROFILES_PER_USER:
            raise BadRequestError(
                f"Jumlah profil tanda tangan maksimal {MAX_PROFILES_PER_USER}. "
                "Hapus profil lama sebelum menambah yang baru."
            )

        data = payload.get("image_data")
        if not data:
            raise BadRequestError("Gambar tanda tangan wajib diunggah.")
        content_type = (payload.get("content_type") or "image/png").lower()
        if content_type not in ALLOWED_SIGNATURE_MIME:
            raise BadRequestError(
                "Gambar tanda tangan harus berupa berkas PNG atau JPEG."
            )

        source = payload.get("source") or SIGNATURE_SOURCE_UPLOAD
        if source not in (SIGNATURE_SOURCE_UPLOAD, SIGNATURE_SOURCE_DRAWN):
            source = SIGNATURE_SOURCE_UPLOAD

        object_id = await self._store_image(
            tenant_id=tenant_id,
            tenant_slug=tenant_slug,
            current_user=current_user,
            data=data,
            content_type=content_type,
            extension=ALLOWED_SIGNATURE_MIME[content_type],
            label=payload.get("label") or "tanda-tangan",
        )

        is_first = existing == 0
        profile = SignatureProfile(
            tenant_id=tenant_id,
            owner_user_id=owner_user_id,
            label=(payload.get("label") or "Tanda Tangan").strip()[:120],
            source=source,
            image_object_id=object_id,
            signer_name=(payload.get("signer_name") or None),
            signer_identifier=(payload.get("signer_identifier") or None),
            status=SIGNATURE_STATUS_ACTIVE,
            is_default=is_first,
        )
        await self.repo.add_profile(profile)
        await self._ensure_token(tenant_id, profile.id)

        # Hanya satu profil default per pengguna.
        if is_first:
            for other in await self.repo.list_profiles(tenant_id, owner_user_id):
                if other.id != profile.id and other.is_default:
                    other.is_default = False
            profile.is_default = True

        return await self.get_profile(tenant_id, profile.id)

    async def update_profile(
        self,
        tenant_id: uuid.UUID,
        profile_id: uuid.UUID,
        payload: dict[str, Any],
        *,
        current_user: Any,
        tenant_slug: str | None = None,
    ) -> dict[str, Any]:
        """Ubah label, identitas penanda tangan, gambar, atau status profil."""
        row = await self.repo.get_profile(tenant_id, profile_id)
        if row is None:
            raise NotFoundError("Profil tanda tangan tidak ditemukan.")

        if payload.get("label") is not None:
            row.label = payload["label"].strip()[:120]
        if payload.get("signer_name") is not None:
            row.signer_name = payload["signer_name"].strip()[:150] or None
        if payload.get("signer_identifier") is not None:
            row.signer_identifier = payload["signer_identifier"].strip()[:50] or None
        if payload.get("status") is not None:
            if payload["status"] not in (SIGNATURE_STATUS_ACTIVE, SIGNATURE_STATUS_INACTIVE):
                raise BadRequestError("Status tanda tangan tidak dikenal.")
            row.status = payload["status"]
        if payload.get("is_default") is not None:
            if payload["is_default"]:
                for other in await self.repo.list_profiles(tenant_id, row.owner_user_id):
                    other.is_default = other.id == row.id
            else:
                row.is_default = False

        data = payload.get("image_data")
        if data:
            content_type = (payload.get("content_type") or "image/png").lower()
            if content_type not in ALLOWED_SIGNATURE_MIME:
                raise BadRequestError(
                    "Gambar tanda tangan harus berupa berkas PNG atau JPEG."
                )
            object_id = await self._store_image(
                tenant_id=tenant_id,
                tenant_slug=tenant_slug,
                current_user=current_user,
                data=data,
                content_type=content_type,
                extension=ALLOWED_SIGNATURE_MIME[content_type],
                label=row.label,
            )
            row.image_object_id = object_id

        await self.db.flush()
        return await self.get_profile(tenant_id, row.id)

    async def delete_profile(self, tenant_id: uuid.UUID, profile_id: uuid.UUID) -> dict[str, Any]:
        """Arsipkan profil tanda tangan."""
        row = await self.repo.get_profile(tenant_id, profile_id)
        if row is None:
            raise NotFoundError("Profil tanda tangan tidak ditemukan.")
        row.status = SIGNATURE_STATUS_INACTIVE
        row.deleted_at = datetime.now(UTC)
        token = await self.repo.get_active_token_for_profile(tenant_id, row.id)
        if token is not None:
            token.is_active = False
        await self.db.flush()
        return {"id": str(row.id), "deleted": True}

    async def ensure_default_profile(
        self, tenant_id: uuid.UUID, owner_user_id: uuid.UUID
    ) -> SignatureProfile | None:
        """Ambil profil tanda tangan default milik pengguna."""
        return await self.repo.get_default_profile(tenant_id, owner_user_id)

    async def has_active_signature(
        self, tenant_id: uuid.UUID, owner_user_id: uuid.UUID
    ) -> bool:
        """Apakah pengguna sudah punya tanda tangan digital yang aktif.

        Dipakai sebagai gerbang persetujuan: approver yang belum punya
        tanda tangan harus mengisinya lebih dulu.
        """
        return await self.repo.get_default_profile(tenant_id, owner_user_id) is not None

    # ---------------------------------------------------------- undangan

    async def create_invitation(
        self,
        tenant_id: uuid.UUID,
        owner_user_id: uuid.UUID,
        *,
        label: str = "Tanda Tangan",
        signer_name: str | None = None,
        signer_identifier: str | None = None,
        context: dict[str, Any] | None = None,
        ttl_hours: int = INVITATION_TTL_HOURS,
    ) -> SignatureInvitation:
        """Buat undangan tanda tangan sekali-pakai untuk seorang pengguna.

        Undangan yang masih berlaku pada konteks yang sama dipakai ulang —
        jadi email berikutnya tidak membuat tautan baru.
        """
        context = dict(context or {})
        now = datetime.now(UTC)
        for existing in await self.repo.list_invitations_for_owner(
            tenant_id, owner_user_id
        ):
            if (existing.context or {}) != context:
                continue
            if existing.expires_at is None or existing.expires_at > now:
                return existing

        for _ in range(10):
            token = generate_qr_token(20)
            if not await self.repo.invitation_exists(token):
                break
        else:
            raise ConflictError("Gagal membuat token undangan tanda tangan unik.")

        row = SignatureInvitation(
            tenant_id=tenant_id,
            owner_user_id=owner_user_id,
            token=token,
            label=label.strip()[:120] or "Tanda Tangan",
            signer_name=signer_name,
            signer_identifier=signer_identifier,
            status=SIGNATURE_INVITATION_PENDING,
            context=context,
            expires_at=now + timedelta(hours=ttl_hours),
        )
        await self.repo.add_invitation(row)
        return row

    async def get_invitation(self, tenant_id: uuid.UUID, token: str) -> SignatureInvitation:
        """Ambil undangan beserta statusnya; tandai kedaluwarsa bila perlu."""
        row = await self.repo.get_invitation(tenant_id, token)
        if row is None:
            raise NotFoundError("Tautan pengisian tanda tangan tidak ditemukan.")
        return self._expire_if_needed(row)

    async def get_invitation_by_token(self, token: str) -> SignatureInvitation:
        """Ambil undangan tanpa konteks tenant — tokennya sendiri yang rahasia.

        Tautan undangan dikirim lewat email dan bisa dibuka tanpa konteks
        tenant (mis. domain root), jadi tenant diturunkan dari barisnya.
        """
        row = await self.repo.get_invitation_any_tenant(token)
        if row is None:
            raise NotFoundError("Tautan pengisian tanda tangan tidak ditemukan.")
        return self._expire_if_needed(row)

    def _expire_if_needed(self, row: SignatureInvitation) -> SignatureInvitation:
        """Tandai undangan kedaluwarsa bila masa berlakunya sudah habis."""
        if (
            row.status == SIGNATURE_INVITATION_PENDING
            and row.expires_at is not None
            and row.expires_at <= datetime.now(UTC)
        ):
            row.status = SIGNATURE_INVITATION_EXPIRED
        return row

    async def accept_invitation(
        self,
        token: str,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        """Terima undangan: simpan tanda tangan lalu tutup undangan.

        Dipanggil dari halaman publik — approver tidak perlu login. Profil
        yang dibuat menjadi milik approver tersebut.
        """
        row = await self.get_invitation_by_token(token)
        if row.status == SIGNATURE_INVITATION_ACCEPTED:
            raise BadRequestError("Tautan ini sudah pernah dipakai.")
        if row.status == SIGNATURE_INVITATION_EXPIRED:
            raise BadRequestError("Tautan ini sudah kedaluwarsa.")
        tenant_id = row.tenant_id

        from app.api.deps import CurrentUser

        actor = CurrentUser(
            user_id=str(row.owner_user_id),
            tenant_id=str(tenant_id),
        )
        profile = await self.create_profile(
            tenant_id,
            row.owner_user_id,
            {
                "label": row.label,
                "source": payload.get("source") or SIGNATURE_SOURCE_DRAWN,
                "image_data": payload.get("image_data"),
                "content_type": payload.get("content_type"),
                "signer_name": payload.get("signer_name") or row.signer_name,
                "signer_identifier": (
                    payload.get("signer_identifier") or row.signer_identifier
                ),
            },
            current_user=actor,
            tenant_slug=await self._tenant_slug(tenant_id),
        )
        row.status = SIGNATURE_INVITATION_ACCEPTED
        row.used_at = datetime.now(UTC)
        await self.db.flush()
        await self._send_followup_approval_email(row)
        return {
            "profile": profile,
            "invitation": serialize_signature_invitation(row),
        }

    async def _send_followup_approval_email(self, row: SignatureInvitation) -> None:
        """Kirim email persetujuan setelah tanda tangan tersimpan.

        Email inilah "email berikutnya" yang diminta approver: tautan setuju
        dan tolak hanya dikirim setelah tanda tangan digitalnya ada.
        """
        context = row.context or {}
        approval_request_id = context.get("approval_request_id")
        if not approval_request_id:
            return
        from app.modules.approvals.service import ApprovalService

        task_id = context.get("task_id")
        await ApprovalService(self.db).send_approver_emails(
            row.tenant_id,
            uuid.UUID(str(approval_request_id)),
            task_id=uuid.UUID(str(task_id)) if task_id else None,
        )

    # -------------------------------------------------------------- token

    async def _ensure_token(
        self, tenant_id: uuid.UUID, profile_id: uuid.UUID
    ) -> SignatureToken:
        """Pastikan profil punya token publik yang aktif."""
        existing = await self.repo.get_active_token_for_profile(tenant_id, profile_id)
        if existing is not None:
            return existing
        token = await self._unique_token()
        row = SignatureToken(
            tenant_id=tenant_id,
            profile_id=profile_id,
            token=token,
            watermark_token=await self._unique_token(),
            is_active=True,
        )
        await self.repo.add_token(row)
        return row

    async def _unique_token(self) -> str:
        """Token acak yang belum dipakai."""
        for _ in range(10):
            token = generate_qr_token(18)
            if not await self.repo.token_exists(token):
                return token
        raise ConflictError("Gagal membuat token tanda tangan unik.")

    async def verify_by_token(self, token: str) -> dict[str, Any]:
        """Cek keaslian tanda tangan lewat token publik.

        Token bersifat lintas-tenant: halaman verifikasi harus tetap bekerja
        meski QR dipindai tanpa konteks tenant (mis. domain root).
        """
        row = await self.repo.get_token_by_value(token)
        if row is None or not row.is_active:
            return {
                "found": False,
                "valid": False,
                "message": "Tanda tangan tidak ditemukan atau sudah tidak berlaku.",
            }
        profile = await self.repo.get_profile(row.tenant_id, row.profile_id)
        if profile is None:
            return {
                "found": False,
                "valid": False,
                "message": "Tanda tangan tidak ditemukan atau sudah tidak berlaku.",
            }
        return {
            "found": True,
            "valid": profile.status == SIGNATURE_STATUS_ACTIVE,
            "label": profile.label,
            "signer_name": profile.signer_name,
            "signer_identifier": profile.signer_identifier,
            "source": profile.source,
            "image_object_id": str(profile.image_object_id) if profile.image_object_id else None,
            "token": row.token,
            "watermark_token": row.watermark_token,
            "profile_id": str(profile.id),
            "tenant_id": str(row.tenant_id),
            "message": (
                "Tanda tangan digital ini sah dan terdaftar di sistem."
                if profile.status == SIGNATURE_STATUS_ACTIVE
                else "Tanda tangan ini sudah dinonaktifkan."
            ),
        }

    # -------------------------------------------------------- pemakaian

    async def record_use(
        self,
        tenant_id: uuid.UUID,
        profile_id: uuid.UUID,
        *,
        target_type: str,
        target_id: uuid.UUID,
        context_label: str | None = None,
    ) -> dict[str, Any]:
        """Catat pemakaian sebuah profil tanda tangan pada satu dokumen."""
        if target_type not in (SIGNATURE_TARGET_LETTER, SIGNATURE_TARGET_SERVICE_REQUEST):
            raise BadRequestError("Jenis dokumen untuk tanda tangan tidak dikenal.")
        profile = await self.repo.get_profile(tenant_id, profile_id)
        if profile is None:
            raise NotFoundError("Profil tanda tangan tidak ditemukan.")
        token = await self._ensure_token(tenant_id, profile_id)
        use = SignatureUse(
            tenant_id=tenant_id,
            profile_id=profile_id,
            token_id=token.id,
            target_type=target_type,
            target_id=target_id,
            context_label=context_label,
        )
        await self.repo.add_use(use)
        return serialize_signature_use(use)

    async def list_uses(
        self, tenant_id: uuid.UUID, target_type: str, target_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        """Daftar tanda tangan yang dipakai pada satu dokumen."""
        rows = await self.repo.list_uses(tenant_id, target_type, target_id)
        return [serialize_signature_use(row) for row in rows]

    # -------------------------------------------------------------- util

    async def _store_image(
        self,
        *,
        tenant_id: uuid.UUID,
        tenant_slug: str | None,
        current_user: Any,
        data: bytes,
        content_type: str,
        extension: str,
        label: str,
    ) -> uuid.UUID | None:
        """Simpan gambar tanda tangan ke object storage."""
        if current_user is None:
            return None
        if not tenant_slug:
            tenant_slug = await self._tenant_slug(tenant_id)
        if not tenant_slug:
            return None
        try:
            from app.modules.storage.service import StorageService

            storage = StorageService(self.db)
            uploaded = await storage.upload(
                tenant_id,
                tenant_slug,
                filename=f"{uuid.uuid4().hex[:8]}-{label}{extension}",
                content_type=content_type,
                data=data,
                folder_id=None,
                visibility=None,
                is_web_asset=False,
                asset_category="signatures",
                current_user=current_user,
            )
            return uuid.UUID(str(uploaded["id"]))
        except Exception:  # noqa: BLE001 - penyimpanan bersifat opsional
            return None

    async def watermarked_image(
        self, tenant_id: uuid.UUID, profile_id: uuid.UUID, watermark_token: str
    ) -> bytes | None:
        """Ambil gambar tanda tangan dari storage lalu beri watermark.

        Dipakai halaman verifikasi publik: gambar yang ditampilkan ke siapa
        pun harus memuat identitas pemilik, bukan file mentah dari storage.
        """
        profile = await self.repo.get_profile(tenant_id, profile_id)
        if profile is None or profile.image_object_id is None:
            return None
        raw = await self._read_image(tenant_id, profile.image_object_id)
        if not raw:
            return None
        return build_watermarked_signature(
            raw,
            signer_name=profile.signer_name,
            signer_identifier=profile.signer_identifier,
            watermark_token=watermark_token,
            copyright_url=copyright_url(),
        )

    async def signature_asset(
        self, tenant_id: uuid.UUID, profile_id: uuid.UUID, *, mode: str
    ) -> bytes | None:
        """Siapkan aset tanda tangan untuk disisipkan ke dokumen.

        Args:
            mode: ``"qr"`` untuk QR yang memuat URL verifikasi, atau
                ``"image"`` untuk gambar tanda tangan ber-watermark.
        """
        profile = await self.repo.get_profile(tenant_id, profile_id)
        if profile is None:
            return None
        token = await self.repo.get_active_token_for_profile(tenant_id, profile_id)
        if token is None:
            return None
        if mode == "qr":
            return build_signature_qr_png(signature_verify_url(token.token))
        return await self.watermarked_image(tenant_id, profile_id, token.watermark_token)

    async def _read_image(self, tenant_id: uuid.UUID, object_id: uuid.UUID) -> bytes | None:
        """Baca isi objek gambar tanda tangan dari object storage."""
        try:
            from app.core.storage import storage_client
            from app.modules.storage.repository import StorageRepository

            obj = await StorageRepository(self.db).get_object(tenant_id, object_id)
            if obj is None:
                return None
            return storage_client.read_bytes(obj.object_key, bucket=obj.bucket)
        except Exception:  # noqa: BLE001 - file hilang tidak boleh menggagalkan verifikasi
            return None

    async def _tenant_slug(self, tenant_id: uuid.UUID) -> str | None:
        """Ambil slug tenant dari basis data."""
        from sqlalchemy import select

        from app.modules.tenants.models import Tenant

        result = await self.db.execute(select(Tenant.slug).where(Tenant.id == tenant_id))
        return result.scalar_one_or_none()


# ------------------------------------------------------------- utilitas gambar


def build_signature_qr_png(payload: str, *, size: int = SIGNATURE_QR_SIZE) -> bytes:
    """Buat QR tanda tangan sebagai PNG.

    QR menunjuk ke halaman verifikasi tanda tangan; ketika dipindai, halaman
    itu menampilkan gambar tanda tangan beserta watermark identitas.
    """
    if not payload:
        raise BadRequestError("Payload QR tanda tangan tidak boleh kosong.")
    code = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=6,
        border=2,
    )
    code.add_data(payload)
    code.make(fit=True)
    image = code.make_image(fill_color="black", back_color="white").convert("RGB")
    image = image.resize((size, size), Image.LANCZOS)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def build_watermarked_signature(
    image_bytes: bytes,
    *,
    signer_name: str | None,
    signer_identifier: str | None,
    watermark_token: str,
    copyright_url: str,
) -> bytes:
    """Tambahkan watermark identitas pada gambar tanda tangan.

    Watermark memuat nama, NIP/NIM, token gambar, dan URL copyright — seperti
    yang diminta: saat QR dipindai, identitas penanda tangan harus terlihat
    tanpa perlu login.
    """
    try:
        base = Image.open(io.BytesIO(image_bytes)).convert("RGBA")
    except Exception as exc:  # noqa: BLE001
        raise BadRequestError("Gambar tanda tangan tidak bisa dibaca.") from exc

    width, height = base.size
    if width < 240 or height < 120:
        # Perbesar gambar kecil supaya blok watermark tetap muat di dalamnya.
        scale = max(240 / width, 120 / height)
        base = base.resize(
            (max(width, int(width * scale)), max(height, int(height * scale))),
            Image.LANCZOS,
        )
        width, height = base.size

    overlay = Image.new("RGBA", base.size, (255, 255, 255, 0))
    draw = ImageDraw.Draw(overlay)

    lines: list[str] = []
    if signer_name:
        lines.append(signer_name)
    if signer_identifier:
        lines.append(f"NIP/NIM: {signer_identifier}")
    lines.append(f"ID: {watermark_token}")
    lines.append(copyright_url)

    font = _load_font(max(11, min(20, width // 40)))
    line_height = font.size + 6
    padding = 12
    block_height = line_height * len(lines) + padding * 2

    y = max(0, height - block_height)
    draw.rectangle(
        [(0, y), (width, height)],
        fill=(255, 255, 255, 205),
    )
    for line in lines:
        draw.text(
            (padding, y + padding),
            line,
            fill=(20, 20, 20, 255),
            font=font,
        )
        y += line_height

    combined = Image.alpha_composite(base, overlay)
    # Coretan di layar menghasilkan PNG transparan. Tanpa flatten ke putih,
    # ``convert("RGB")`` membuang kanal alpha dan menyisakan piksel hitam.
    flattened = Image.new("RGB", combined.size, (255, 255, 255))
    flattened.paste(combined, mask=combined.getchannel("A"))
    buffer = io.BytesIO()
    flattened.save(buffer, format="PNG")
    return buffer.getvalue()


def _load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    """Muat font untuk watermark, dengan fallback ke font bawaan PIL."""
    for candidate in (
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        try:
            return ImageFont.truetype(candidate, size)
        except OSError:
            continue
    return ImageFont.load_default()


def copyright_url() -> str:
    """URL copyright yang dicetak pada watermark gambar tanda tangan."""
    return settings.FRONTEND_BASE_URL.rstrip("/")


def signature_verify_url(token: str) -> str:
    """URL publik untuk memverifikasi tanda tangan."""
    base = settings.FRONTEND_BASE_URL.rstrip("/")
    return f"{base}/verify/signature/{token}"


__all__ = [
    "ALLOWED_SIGNATURE_MIME",
    "INVITATION_TTL_HOURS",
    "MAX_PROFILES_PER_USER",
    "SIGNATURE_QR_SIZE",
    "SignaturesService",
    "build_signature_qr_png",
    "build_watermarked_signature",
    "copyright_url",
    "signature_verify_url",
]
