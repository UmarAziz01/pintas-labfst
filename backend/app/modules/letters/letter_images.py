"""Pengambilan dan peny preparation gambar kop surat.

Logo dan watermark disimpan di object storage sebagai berkas vektor (SVG) atau
bitmap. Konverter HTML ke PDF (LibreOffice) tidak selalu menggambar SVG
dengan benar — pola (``<pattern>``) dan mask membuat sebagian logo berubah
menjadi blok hitam, dan gambar remote yang diambil LibreOffice sendiri bisa
gagal saat server tidak punya akses ke bucket.

Modul ini karena itu menyiapkan gambar lebih dulu:

1. berkas diambil dari object storage,
2. SVG dirender menjadi PNG memakai ``resvg`` (pustaka ``resvg-py``),
3. PNG diratakan ke atas kanvas putih supaya area transparan tidak berubah
   menjadi hitam,
4. hasilnya disisipkan ke HTML sebagai data URI ``base64``.

Watermark halaman dibuat sebagai PNG sepanjang satu halaman A4 dengan logo
laboratorium di tengah, lalu dipadatkan dengan warna putih supaya tetap
terbaca tanpa menutupi teks.
"""

from __future__ import annotations

import base64
import io
import logging
from dataclasses import dataclass

import httpx
from PIL import Image

from app.core.config import settings

logger = logging.getLogger(__name__)

#: Dimensi kanvas watermark dalam piksel (A4 pada 192 dpi).
#:
#: Konverter HTML ke PDF menaruh gambar latar pada ukuran fisikal yang
#: terbaca dari metadata DPI berkas PNG, bukan dari jumlah pikselnya.
#: Karena itu kanvas dibuat pada 192 dpi — satu halaman A4 penuh, dan logo
#: tetap tajam dibanding gambar beresolusi 96 dpi.
WATERMARK_WIDTH = 1588
WATERMARK_HEIGHT = 2246
WATERMARK_DPI = 192

#: MIME yang boleh diproses sebagai gambar.
_IMAGE_MIMES = {
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
    "image/gif",
    "image/svg+xml",
}


@dataclass(frozen=True, slots=True)
class PreparedImage:
    """Gambar yang sudah siap disisipkan ke HTML surat."""

    data_uri: str
    width: int
    height: int


def _flatten_on_white(image: Image.Image) -> Image.Image:
    """Tempelkan gambar berlatar transparan ke kanvas putih.

    Tanpa langkah ini, PNG transparan yang dikomposisikan tanpa latar akan
    menjadi hitam — perilaku yang membuat logo tampak seperti bayangan.
    """
    if image.mode in ("RGBA", "LA") or (
        image.mode == "P" and "transparency" in image.info
    ):
        rgba = image.convert("RGBA")
        canvas = Image.new("RGB", rgba.size, (255, 255, 255))
        canvas.paste(rgba, mask=rgba.split()[3])
        return canvas
    return image.convert("RGB")


def _rasterize_svg(data: bytes, target_height: int | None) -> bytes | None:
    """Render SVG menjadi PNG memakai resvg.

    ``resvg-py`` dipakai karena SVG resmi laboratorium memakai ``<pattern>``
    yang merujuk gambar tertanam; pustaka lain merender bagian itu sebagai
    blok besar berwarna hitam.
    """
    try:
        from resvg_py import svg_to_bytes
    except ImportError:  # pragma: no cover - dependensi opsional
        logger.warning("resvg-py belum terpasang; SVG tidak dapat dirender.")
        return None

    kwargs: dict[str, object] = {"svg_string": data.decode("utf-8", "replace")}
    if target_height:
        kwargs["height"] = target_height
    try:
        return svg_to_bytes(**kwargs)
    except Exception as exc:  # noqa: BLE001 - SVG rusak tidak boleh menggagalkan surat
        logger.warning("Gagal merender SVG ke PNG: %s", exc)
        return None


def _encode_png(image: Image.Image, *, dpi: int | None = None) -> bytes:
    buffer = io.BytesIO()
    if dpi:
        image.save(buffer, format="PNG", dpi=(dpi, dpi))
    else:
        image.save(buffer, format="PNG")
    return buffer.getvalue()


def _data_uri(png_bytes: bytes) -> str:
    encoded = base64.b64encode(png_bytes).decode("ascii")
    return f"data:image/png;base64,{encoded}"


async def _download(url: str) -> bytes | None:
    """Ambil berkas gambar dari object storage."""
    timeout = httpx.Timeout(settings.LETTER_IMAGE_TIMEOUT_SECONDS)
    try:
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
            response = await client.get(url)
            response.raise_for_status()
            content = response.content
    except Exception as exc:  # noqa: BLE001 - logo hilang tidak boleh menggagalkan surat
        logger.warning("Gagal mengambil gambar %s: %s", url, exc)
        return None
    if len(content) > settings.LETTER_IMAGE_MAX_BYTES:
        logger.warning("Gambar %s melebihi batas ukuran; dilewati.", url)
        return None
    return content


def _looks_like_svg(data: bytes) -> bool:
    head = data[:512].lstrip().lower()
    return head.startswith(b"<svg") or b"<svg" in head


async def _load_flat_image(url: str, *, height: int | None = None) -> Image.Image | None:
    """Unduh gambar lalu ratakan ke atas kanvas putih.

    SVG dirender lebih dulu menjadi PNG karena konverter HTML ke PDF
    menggambar SVG dengan benar hanya sebagian saja.
    """
    data = await _download(url)
    if not data:
        return None

    if _looks_like_svg(data):
        rendered = _rasterize_svg(data, height)
        if rendered is None:
            return None
        data = rendered

    try:
        with Image.open(io.BytesIO(data)) as image:
            return _flatten_on_white(image)
    except Exception as exc:  # noqa: BLE001 - berkas rusak diabaikan
        logger.warning("Gagal membaca gambar %s: %s", url, exc)
        return None


async def prepare_logo(url: str | None, *, height: int | None = None) -> PreparedImage | None:
    """Siapkan logo kop menjadi PNG berlatar putih siap sisipkan.

    Gambar yang sudah PNG/JPEG dipakai langsung, SVG dirender lebih dulu.
    """
    if not url:
        return None
    image = await _load_flat_image(url, height=height)
    if image is None:
        return None
    width, img_height = image.size
    return PreparedImage(
        data_uri=_data_uri(_encode_png(image)), width=width, height=img_height
    )


async def prepare_watermark(url: str | None) -> PreparedImage | None:
    """Buat PNG watermark sepanjang satu halaman berisi logo di tengah.

    Logo diletakkan di tengah kanvas putih dengan ukuran mengikuti
    ``LETTER_WATERMARK_SCALE``, lalu dipadatkan dengan putih supaya teks
    surat tetap terbaca di atasnya.
    """
    if not url:
        return None

    logo_rgb = await _load_flat_image(url, height=WATERMARK_HEIGHT // 2)
    if logo_rgb is None:
        return None

    target_width = max(1, int(WATERMARK_WIDTH * settings.LETTER_WATERMARK_SCALE))
    ratio = target_width / logo_rgb.width
    target_height = max(1, int(logo_rgb.height * ratio))
    logo_rgb = logo_rgb.resize((target_width, target_height), Image.LANCZOS)

    canvas = Image.new("RGB", (WATERMARK_WIDTH, WATERMARK_HEIGHT), (255, 255, 255))
    canvas.paste(
        logo_rgb,
        (
            (WATERMARK_WIDTH - target_width) // 2,
            (WATERMARK_HEIGHT - target_height) // 2,
        ),
    )

    opacity = max(0.0, min(1.0, settings.LETTER_WATERMARK_OPACITY))
    faded = Image.blend(canvas, Image.new("RGB", canvas.size, (255, 255, 255)), 1 - opacity)
    png_bytes = _encode_png(faded, dpi=WATERMARK_DPI)
    return PreparedImage(
        data_uri=_data_uri(png_bytes), width=WATERMARK_WIDTH, height=WATERMARK_HEIGHT
    )


__all__ = [
    "PreparedImage",
    "WATERMARK_HEIGHT",
    "WATERMARK_WIDTH",
    "prepare_logo",
    "prepare_watermark",
]
