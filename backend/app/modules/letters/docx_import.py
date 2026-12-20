"""Konversi template DOCX menjadi layout desainer.

DOCX tidak menyimpan posisi absolut elemen — tata letaknya lahir dari alur
teks, tabel, header, dan footer. Supaya admin bisa menyunting template yang
sudah ada lewat desainer drag-and-drop, isi DOCX dirender menjadi PDF lalu
*dipetakan balik* menjadi elemen layout:

* ``pdftohtml -xml`` memberi blok teks (posisi, ukuran, tebal/miring, warna)
  dan gambar dalam satuan **titik**;
* ``pdftocairo -svg`` memberi garis tabel dan garis dekoratif sebagai path
  ber-``stroke`` yang dapat dipilah dari outline glif (glif tidak punya
  atribut ``stroke``).

Hasil konversi bersifat *awal*: admin masih boleh menggeser, mengubah, atau
menghapus elemen seperti biasa. Elemen yang tidak bisa dipetakan — mis. teks
di dalam sel tabel — tetap terbaca sebagai teks biasa.
"""

from __future__ import annotations

import asyncio
import io
import re
import shutil
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any

from app.modules.letters.docx_tools import (
    DocxError,
    convert_to_pdf,
    strip_watermark_outlines,
)
from app.modules.letters.layout import MAX_ELEMENTS, default_layout

#: Font PDF yang dipetakan ke nama font yang dikenali Word.
_FONT_ALIASES = {
    "times": "Times New Roman",
    "timesroman": "Times New Roman",
    "timesnewroman": "Times New Roman",
    "timesnewromanpsmt": "Times New Roman",
    "liberationserif": "Times New Roman",
    "dejavuserif": "Times New Roman",
    "nimbusroman": "Times New Roman",
    "georgia": "Georgia",
    "helvetica": "Arial",
    "arial": "Arial",
    "arialmt": "Arial",
    "liberationsans": "Arial",
    "dejavusans": "Arial",
    "nimbussans": "Arial",
    "verdana": "Verdana",
    "calibri": "Calibri",
    "courier": "Courier New",
    "couriernew": "Courier New",
    "liberationmono": "Courier New",
    "symbol": "Symbol",
    "zapfdingbats": "Wingdings",
}

#: Teks placeholder utuh, mis. ``<<Nama Mahasiswa>>``.
_PLACEHOLDER_RE = re.compile(r"^<<\s*([^<>]{1,120}?)\s*>>$")

#: Path SVG: tag ``<path>``, ``<g>``, dan penutupnya.
_SVG_TAG_RE = re.compile(r"<g\b[^>]*>|</g\s*>|<path\b[^>]*>", re.S)

#: Atribut XML/SVG pada satu tag.
_ATTR_RE = re.compile(r'([A-Za-z_:][\w:.-]*)="([^"]*)"')

#: Angka pada path SVG.
_NUMBER_RE = re.compile(r"[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?")

#: Token path SVG: huruf perintah atau angka.
_PATH_TOKEN_RE = re.compile(r"[A-Za-z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?")

#: Panjang garis minimal (titik) yang masih digambar.
_MIN_LINE_LENGTH = 3.0

#: Selisih titik yang dianggap satu garis sama.
_LINE_SNAP = 1.5


#: Berkas gambar di dalam DOCX.
_MEDIA_PART_RE = re.compile(r"^word/media/[^/]+$")

#: Batas selisih rasio sisi saat mencocokkan gambar PDF dengan media DOCX.
_RATIO_TOLERANCE = 0.06

#: Namespace utama WordprocessingML.
_WML_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

#: Nomor daftar yang ditulis Word di depan paragraf, mis. ``1. Pemegang``.
_LIST_PREFIX_RE = re.compile(r"^\s*(?:\d+[.)]|[•·*])\s+")

#: Selisih tepi kiri yang masih dianggap satu kolom teks.
_COLUMN_TOLERANCE = 12.0

#: Toleransi baris "penuh" terhadap margin kanan kolom teks.
_FULL_LINE_TOLERANCE = 10.0

#: Tanda baca penutup kalimat; baris yang berakhir demikian bukan kelanjutan
#: paragraf.
_SENTENCE_ENDINGS = (".", "!", "?", ":", ";", "…")


def _image_pixel_size(data: bytes) -> tuple[int, int] | None:
    """Baca ukuran piksel gambar dari header berkas (PNG, JPEG, atau GIF)."""
    if data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) >= 24:
        return (
            int.from_bytes(data[16:20], "big"),
            int.from_bytes(data[20:24], "big"),
        )
    if data[:2] == b"\xff\xd8":
        index = 2
        while index + 9 < len(data):
            if data[index] != 0xFF:
                index += 1
                continue
            marker = data[index + 1]
            if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
                index += 2
                continue
            length = int.from_bytes(data[index + 2 : index + 4], "big")
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB):
                return (
                    int.from_bytes(data[index + 7 : index + 9], "big"),
                    int.from_bytes(data[index + 5 : index + 7], "big"),
                )
            index += 2 + length
        return None
    if data[:6] in (b"GIF87a", b"GIF89a") and len(data) >= 10:
        return (
            int.from_bytes(data[6:8], "little"),
            int.from_bytes(data[8:10], "little"),
        )
    return None


def _docx_media(docx_bytes: bytes) -> list[tuple[str, bytes]]:
    """Ambil seluruh berkas gambar di dalam DOCX beserta ukuran pikselnya."""
    try:
        archive = zipfile.ZipFile(io.BytesIO(docx_bytes))
    except zipfile.BadZipError:
        return []
    media: list[tuple[str, bytes]] = []
    try:
        for name in archive.namelist():
            if not _MEDIA_PART_RE.match(name):
                continue
            data = archive.read(name)
            size = _image_pixel_size(data)
            if size is None or size[0] <= 0 or size[1] <= 0:
                continue
            media.append((name, data))
    finally:
        archive.close()
    return media


def _normalize_text(value: str) -> str:
    """Rapatkan spasi berulang dan buang spasi di tepi teks."""
    return re.sub(r"\s+", " ", value).strip()


def _paragraph_align(node: ET.Element) -> str:
    """Perataan paragraf dari ``w:jc`` bila paragraf menyatakannya."""
    props = node.find(f"{_WML_NS}pPr")
    if props is None:
        return ""
    justify = props.find(f"{_WML_NS}jc")
    if justify is None:
        return ""
    value = (justify.get(f"{_WML_NS}val") or "").strip().lower()
    if value in ("center", "right"):
        return value
    if value in ("left", "both", "start", "justify"):
        return "left"
    return ""


def _docx_paragraphs(docx_bytes: bytes) -> list[tuple[str, str]]:
    """Kumpulkan teks dan perataan paragraf pada badan dokumen DOCX.

    Paragraf DOCX menjadi acuan pemenggalan baris. Satu paragraf panjang bisa
    terbungkus menjadi beberapa baris di PDF, dan batas paragraf itu tidak
    bisa ditebak dari posisi teks saja.
    """
    try:
        archive = zipfile.ZipFile(io.BytesIO(docx_bytes))
    except zipfile.BadZipError:
        return []
    try:
        raw = archive.read("word/document.xml")
    except (KeyError, OSError):
        return []
    finally:
        archive.close()

    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return []

    # Paragraf di dalam kotak teks berdiri sendiri, tidak menyusun alur
    # paragraf badan dokumen.
    boxed = set()
    for box in root.iter(f"{_WML_NS}txbxContent"):
        for node in box.iter(f"{_WML_NS}p"):
            boxed.add(id(node))

    paragraphs: list[tuple[str, str]] = []
    for node in root.iter(f"{_WML_NS}p"):
        if id(node) in boxed:
            continue
        parts: list[str] = []
        for child in node.iter():
            if child.tag == f"{_WML_NS}t":
                parts.append(child.text or "")
            elif child.tag in (f"{_WML_NS}tab", f"{_WML_NS}br"):
                parts.append(" ")
        text = _normalize_text("".join(parts))
        if text:
            paragraphs.append((text, _paragraph_align(node)))
    return paragraphs


def _assign_paragraphs(
    blocks: list[dict[str, Any]], paragraphs: list[tuple[str, str]]
) -> None:
    """Petakan tiap blok teks ke indeks paragraf DOCX asalnya.

    Pencocokan berjalan berurutan mengikuti urutan baca dokumen, sehingga teks
    yang tidak dikenal — mis. isi header atau footer — tidak menggeser
    pemetaan paragraf.
    """
    if not paragraphs:
        return

    cursor = 0
    offset = 0
    for block in blocks:
        text = _LIST_PREFIX_RE.sub("", _normalize_text(block["text"]))
        if not text:
            block["paragraph"] = -1
            continue

        found = -1
        position = -1
        current = paragraphs[cursor][0]
        position = current.find(text, offset)
        if position < 0:
            position = current.find(text)
        if position >= 0:
            found = cursor
        else:
            for index in range(cursor + 1, len(paragraphs)):
                position = paragraphs[index][0].find(text)
                if position >= 0:
                    found = index
                    break

        if found >= 0:
            cursor = found
            offset = position + len(text)
            block["paragraph"] = found
            block["paragraphAlign"] = paragraphs[found][1]
        else:
            block["paragraph"] = -1


def _match_media(
    placements: list[dict[str, Any]],
    media: list[tuple[str, bytes]],
) -> dict[int, bytes]:
    """Pasangkan penempatan gambar di PDF dengan berkas media asal DOCX.

    Gambar diekstraksi dari PDF sebagai JPEG — latarnya jadi hitam dan
    transparansi hilang. Karena itu berkas gambarnya diambil dari DOCX, lalu
    dicocokkan dengan penempatannya lewat rasio sisi yang sama.
    """
    ratios: list[float] = []
    for _name, data in media:
        size = _image_pixel_size(data)
        ratios.append(0.0 if not size else size[0] / max(size[1], 1))
    matched: dict[int, bytes] = {}
    used: set[int] = set()

    for allow_reuse in (False, True):
        for index, placement in enumerate(placements):
            if index in matched:
                continue
            ratio = placement["width"] / max(placement["height"], 1)
            best_index = None
            best_diff = None
            for media_index, media_ratio in enumerate(ratios):
                if media_index in used and not allow_reuse:
                    continue
                diff = abs(media_ratio - ratio)
                if best_diff is None or diff < best_diff:
                    best_diff = diff
                    best_index = media_index
            if (
                best_index is not None
                and best_diff is not None
                and best_diff <= _RATIO_TOLERANCE
            ):
                matched[index] = media[best_index][1]
                used.add(best_index)
    return matched


def _attrs(tag: str) -> dict[str, str]:
    """Kumpulkan atribut sebuah tag."""
    return {key: value for key, value in _ATTR_RE.findall(tag)}


def _identity_matrix() -> tuple[float, float, float, float, float, float]:
    """Matriks transformasi identitas."""
    return (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)


def _parse_matrix(value: str | None) -> tuple[float, float, float, float, float, float]:
    """Ubah atribut ``transform="matrix(...)"`` menjadi enam angka."""
    if not value:
        return _identity_matrix()
    match = re.search(r"matrix\(([^)]*)\)", value)
    if not match:
        return _identity_matrix()
    numbers = [float(item) for item in _NUMBER_RE.findall(match.group(1))]
    if len(numbers) != 6:
        return _identity_matrix()
    return (numbers[0], numbers[1], numbers[2], numbers[3], numbers[4], numbers[5])


def _compose(
    outer: tuple[float, float, float, float, float, float],
    inner: tuple[float, float, float, float, float, float],
) -> tuple[float, float, float, float, float, float]:
    """Gabungkan dua transformasi: ``outer`` berlaku di luar ``inner``."""
    a1, b1, c1, d1, e1, f1 = outer
    a2, b2, c2, d2, e2, f2 = inner
    return (
        a1 * a2 + c1 * b2,
        b1 * a2 + d1 * b2,
        a1 * c2 + c1 * d2,
        b1 * c2 + d1 * d2,
        a1 * e2 + c1 * f2 + e1,
        b1 * e2 + d1 * f2 + f1,
    )


def _apply_matrix(
    matrix: tuple[float, float, float, float, float, float],
    x: float,
    y: float,
) -> tuple[float, float]:
    """Terapkan transformasi pada satu titik."""
    a, b, c, d, e, f = matrix
    return (a * x + c * y + e, b * x + d * y + f)


def _path_segments(data: str) -> list[tuple[float, float, float, float]]:
    """Ubah ``d`` path SVG menjadi daftar garis (x1, y1, x2, y2).

    Kurva (C/S/Q/T/A) diabaikan — path yang dipakai LibreOffice untuk garis
    tabel hanya memakai ``M`` dan ``L``.
    """
    segments: list[tuple[float, float, float, float]] = []
    tokens = _PATH_TOKEN_RE.findall(data)
    index = 0
    command = ""
    current = (0.0, 0.0)
    subpath_start = (0.0, 0.0)

    while index < len(tokens):
        token = tokens[index]
        if token.isalpha():
            command = token
            index += 1
            continue

        numbers: list[float] = []
        while index < len(tokens) and not tokens[index].isalpha():
            numbers.append(float(tokens[index]))
            index += 1

        if command in ("M", "m"):
            for pair in range(0, len(numbers) - 1, 2):
                x, y = numbers[pair], numbers[pair + 1]
                if command == "m":
                    x += current[0]
                    y += current[1]
                if pair == 0:
                    subpath_start = (x, y)
                else:
                    segments.append((current[0], current[1], x, y))
                current = (x, y)
            command = "L" if command == "M" else "l"
        elif command in ("L", "l"):
            for pair in range(0, len(numbers) - 1, 2):
                x, y = numbers[pair], numbers[pair + 1]
                if command == "l":
                    x += current[0]
                    y += current[1]
                segments.append((current[0], current[1], x, y))
                current = (x, y)
        elif command in ("H", "h"):
            for value in numbers:
                x = value if command == "H" else current[0] + value
                segments.append((current[0], current[1], x, current[1]))
                current = (x, current[1])
        elif command in ("V", "v"):
            for value in numbers:
                y = value if command == "V" else current[1] + value
                segments.append((current[0], current[1], current[0], y))
                current = (current[0], y)
        elif command in ("Z", "z"):
            if current != subpath_start:
                segments.append((current[0], current[1], subpath_start[0], subpath_start[1]))
            current = subpath_start
        else:
            # Kurva: dilewati karena garis tabel tidak memakainya.
            continue

    return segments


async def _run(command: list[str], *, timeout: float = 120.0) -> None:
    """Jalankan perintah eksternal, lalu angkat error bila gagal."""
    try:
        process = await asyncio.create_subprocess_exec(
            *command,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.PIPE,
        )
    except OSError as exc:
        raise DocxError(f"Gagal menjalankan {command[0]}: {exc}") from exc

    try:
        _, stderr = await asyncio.wait_for(process.communicate(), timeout=timeout)
    except TimeoutError as exc:
        process.kill()
        await process.wait()
        raise DocxError(f"{command[0]} melewati batas waktu {timeout:.0f} detik.") from exc

    if process.returncode != 0:
        detail = (stderr or b"").decode("utf-8", "replace").strip()[:200]
        raise DocxError(f"{command[0]} gagal dengan kode {process.returncode}. {detail}")


def _font_name(raw: str) -> str:
    """Bersihkan nama font dari PDF dan petakan ke nama font Word."""
    name = (raw or "").split("+")[-1].strip()
    if not name:
        return "Times New Roman"
    return _FONT_ALIASES.get(name.lower().replace(" ", ""), name)


def _color(raw: str | None) -> str:
    """Ubah warna PDF menjadi hex tanpa ``#``."""
    value = (raw or "").strip()
    if value.startswith("#") and len(value) == 7:
        return value[1:].upper()
    return "000000"


def _extract_text_blocks(
    page: ET.Element, fonts: dict[str, dict[str, Any]]
) -> list[dict[str, Any]]:
    """Kumpulkan blok teks beserta gaya fontnya."""
    blocks: list[dict[str, Any]] = []
    for node in page.findall("text"):
        content = _normalize_text("".join(node.itertext()))
        if not content:
            continue
        font = fonts.get(node.get("font") or "", {})
        tags = {child.tag for child in node.iter() if child is not node}
        try:
            top = float(node.get("top") or 0)
            left = float(node.get("left") or 0)
            width = float(node.get("width") or 0)
            height = float(node.get("height") or 0)
        except ValueError:
            continue
        blocks.append(
            {
                "text": content,
                "x": left,
                "y": top,
                "width": max(width, 1.0),
                "height": max(height, 1.0),
                "fontSize": float(font.get("size") or 11.0),
                "fontFamily": _font_name(str(font.get("family") or "")),
                "color": _color(font.get("color")),
                "bold": "b" in tags,
                "italic": "i" in tags,
                "underline": "u" in tags,
            }
        )
    return blocks


def _alignment(blocks: list[dict[str, Any]]) -> None:
    """Tandai perataan tiap blok teks berdasarkan posisinya.

    Area isi disimpulkan dari seluruh blok: teks yang duduk di tengah area
    dianggap rata tengah, teks yang menempel di sisi kanan area dianggap rata
    kanan. Blok yang tersusun dari beberapa baris memakai baris terakhirnya
    sebagai penentu, sebab baris penutuplah yang memperlihatkan perataan
    sebenarnya saat paragraf membungkus.
    """
    if not blocks:
        return
    left_edge = min(block["x"] for block in blocks)
    right_edge = max(block["x"] + block["width"] for block in blocks)
    center = (left_edge + right_edge) / 2
    tolerance = max(4.0, (right_edge - left_edge) * 0.04)

    for block in blocks:
        declared = block.get("paragraphAlign")
        if declared:
            block["align"] = declared
            continue
        left = block.get("tailX", block["x"])
        right = left + block.get("tailWidth", block["width"])
        middle = (left + right) / 2
        if abs(middle - center) <= tolerance:
            block["align"] = "center"
        elif right >= right_edge - tolerance:
            block["align"] = "right"
        else:
            block["align"] = "left"


def _column_right(blocks: list[dict[str, Any]], block: dict[str, Any]) -> float:
    """Margin kanan kolom teks tempat blok berada."""
    right = block["x"] + block["width"]
    for other in blocks:
        if abs(other["x"] - block["x"]) <= _COLUMN_TOLERANCE:
            right = max(right, other["x"] + other["width"])
    return right


def _adjacent(current: dict[str, Any], block: dict[str, Any]) -> bool:
    """Apakah baris ``block`` melanjutkan baris ``current`` secara vertikal."""
    same_style = (
        current["fontSize"] == block["fontSize"]
        and current["fontFamily"] == block["fontFamily"]
        and current["bold"] == block["bold"]
        and current["italic"] == block["italic"]
        and current["underline"] == block["underline"]
        and current["color"] == block["color"]
    )
    if not same_style:
        return False
    if block["y"] < current["y"] + current["height"] - 1.5:
        return False
    if block["y"] - (current["y"] + current["height"]) > block["fontSize"] * 0.9:
        return False
    tolerance = max(6.0, current["fontSize"] * 0.6)
    # Baris lanjutan tidak pernah bergeser ke kiri dari tepi paragraf.
    return block["x"] >= current["x"] - tolerance


def _continues(
    current: dict[str, Any], block: dict[str, Any], blocks: list[dict[str, Any]]
) -> bool:
    """Duga kelanjutan baris saat pemetaan paragraf DOCX tidak tersedia.

    Kalimat yang panjang membungkus ke baris berikutnya: baris yang memuat
    awal kalimat biasanya penuh sampai margin kanan kolom dan tidak diakhiri
    tanda baca penutup kalimat.
    """
    if not _adjacent(current, block):
        return False
    if current["text"].rstrip().endswith(_SENTENCE_ENDINGS):
        return False
    tolerance = max(6.0, current["fontSize"] * 0.6)
    if abs(block["x"] - current["x"]) > tolerance:
        return False
    return (
        current["x"] + current["width"]
        >= _column_right(blocks, current) - _FULL_LINE_TOLERANCE
    )


def _merge_lines(blocks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Gabungkan baris berurutan satu paragraf menjadi satu elemen.

    Baris digabung bila berasal dari paragraf DOCX yang sama dan berurutan
    secara vertikal, sehingga kalimat panjang yang membungkus ke beberapa baris
    tetap menjadi satu elemen. Dua blok yang berdampingan horizontal (label dan
    nilai pada satu baris) tidak digabung.
    """
    if not blocks:
        return []

    ordered = sorted(blocks, key=lambda block: (round(block["y"], 1), block["x"]))
    merged: list[dict[str, Any]] = [dict(ordered[0])]
    for block in ordered[1:]:
        current = merged[-1]
        paragraph = current.get("paragraph", -1)
        same_paragraph = paragraph >= 0 and paragraph == block.get("paragraph", -1)
        if same_paragraph:
            join = _adjacent(current, block)
        else:
            join = paragraph < 0 and _continues(current, block, blocks)
        if not join:
            merged.append(dict(block))
            continue
        current["text"] = f"{current['text']}\n{block['text']}"
        bottom = max(current["y"] + current["height"], block["y"] + block["height"])
        current["height"] = bottom - current["y"]
        current["x"] = min(current["x"], block["x"])
        current["width"] = max(current["width"], block["x"] + block["width"] - current["x"])
        current["tailX"] = block["x"]
        current["tailWidth"] = block["width"]
    return merged


def _build_text_elements(blocks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Ubah blok teks menjadi elemen layout."""
    elements: list[dict[str, Any]] = []
    for index, block in enumerate(blocks):
        text = block["text"]
        placeholder_match = _PLACEHOLDER_RE.match(text)
        width = block["width"]
        x = block["x"]
        # Frame diberi kelonggaran sedikit supaya teks tidak terpotong akibat
        # perbedaan substitusi font ketika DOCX dibangun ulang.
        padding = min(max(width * 0.12, 8.0), 40.0)
        if block.get("align") == "center":
            x -= padding / 2
        width += padding
        element: dict[str, Any] = {
            "id": f"txt_{index + 1}",
            "type": "text",
            "x": round(x, 2),
            "y": round(block["y"], 2),
            "width": round(width, 2),
            "height": round(block["height"], 2),
            "text": text,
            "placeholder": "",
            "slot": "",
            "objectId": "",
            "fontSize": round(block["fontSize"], 2),
            "bold": block["bold"],
            "italic": block["italic"],
            "underline": block["underline"],
            "align": block.get("align", "left"),
            "fontFamily": block["fontFamily"],
            "color": block["color"],
        }
        if placeholder_match:
            element["type"] = "placeholder"
            element["placeholder"] = placeholder_match.group(1).strip()
            element["text"] = ""
        elements.append(element)
    return elements


def _stroke_color(value: str | None) -> str:
    """Ubah warna ``stroke`` SVG menjadi hex tanpa ``#``."""
    raw = (value or "").strip().lower()
    if raw in ("none", ""):
        return "000000"
    match = re.fullmatch(r"rgb\(([^)]*)\)", raw)
    if match:
        parts = [item.strip() for item in match.group(1).split(",")[:3]]
        try:
            values = [float(part.rstrip("%")) for part in parts]
        except ValueError:
            return "000000"
        if len(values) != 3:
            return "000000"
        return "".join(f"{round(value * 2.55):02X}" for value in values)
    if raw.startswith("#") and len(raw) == 7:
        return raw[1:].upper()
    return "000000"


def _extract_lines(svg_text: str) -> list[tuple[float, float, float, float, str]]:
    """Kumpulkan garis dari path SVG ber-``stroke``.

    Path tanpa ``stroke`` adalah outline glif (huruf) sehingga diabaikan;
    hanya garis tabel dan garis dekoratif yang diambil. Garis putih diabaikan
    — di kertas putih garis itu tidak terlihat.
    """
    segments: list[tuple[float, float, float, float, str]] = []
    stack: list[tuple[float, float, float, float, float, float]] = [_identity_matrix()]

    for match in _SVG_TAG_RE.finditer(svg_text):
        tag = match.group(0)
        if tag.startswith("<g"):
            stack.append(_compose(stack[-1], _parse_matrix(_attrs(tag).get("transform"))))
            continue
        if tag.startswith("</g"):
            if len(stack) > 1:
                stack.pop()
            continue

        attrs = _attrs(tag)
        if "stroke" not in attrs or "d" not in attrs:
            continue
        color = _stroke_color(attrs.get("stroke"))
        if color == "FFFFFF":
            continue
        matrix = _compose(stack[-1], _parse_matrix(attrs.get("transform")))
        for x1, y1, x2, y2 in _path_segments(attrs["d"]):
            start = _apply_matrix(matrix, x1, y1)
            end = _apply_matrix(matrix, x2, y2)
            segments.append((start[0], start[1], end[0], end[1], color))
    return segments


def _build_line_elements(
    segments: list[tuple[float, float, float, float, str]],
) -> list[dict[str, Any]]:
    """Ubah garis PDF menjadi elemen garis horizontal atau vertikal."""
    horizontal: list[dict[str, Any]] = []
    vertical: list[dict[str, Any]] = []
    seen: set[tuple[float, float, float, float]] = set()

    for x1, y1, x2, y2, color in segments:
        length_x = abs(x2 - x1)
        length_y = abs(y2 - y1)
        if length_x >= length_y:
            if length_x < _MIN_LINE_LENGTH:
                continue
            y = (y1 + y2) / 2
            x = min(x1, x2)
            key = (round(x, 1), round(y, 1), round(length_x, 1), 0.0)
            if key in seen:
                continue
            seen.add(key)
            horizontal.append(
                {
                    "id": "",
                    "type": "line",
                    "x": round(x, 2),
                    "y": round(y - 2, 2),
                    "width": round(length_x, 2),
                    "height": 2.0,
                    "text": "",
                    "placeholder": "",
                    "slot": "",
                    "objectId": "",
                    "fontSize": 11.0,
                    "bold": False,
                    "italic": False,
                    "underline": False,
                    "align": "left",
                    "fontFamily": "Times New Roman",
                    "color": color,
                }
            )
        else:
            if length_y < _MIN_LINE_LENGTH:
                continue
            x = (x1 + x2) / 2
            y = min(y1, y2)
            key = (round(x, 1), round(y, 1), 0.0, round(length_y, 1))
            if key in seen:
                continue
            seen.add(key)
            vertical.append(
                {
                    "id": "",
                    "type": "vline",
                    "x": round(x, 2),
                    "y": round(y, 2),
                    "width": 2.0,
                    "height": round(length_y, 2),
                    "text": "",
                    "placeholder": "",
                    "slot": "",
                    "objectId": "",
                    "fontSize": 11.0,
                    "bold": False,
                    "italic": False,
                    "underline": False,
                    "align": "left",
                    "fontFamily": "Times New Roman",
                    "color": color,
                }
            )
    return horizontal + vertical


async def _extract_objects(
    pdf_path: Path, workdir: Path
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], float, float]:
    """Baca blok teks, gambar, dan ukuran halaman dari PDF.

    Returns:
        Tuple (blok teks, gambar, lebar halaman, tinggi halaman) dengan
        gambar berupa dict berisi ``bytes`` dan ``name``.
    """
    if shutil.which("pdftohtml") is None:
        raise DocxError(
            "Utilitas pdftohtml tidak tersedia di server sehingga template "
            "DOCX tidak bisa dikonversi ke desainer."
        )

    base = workdir / "page.xml"
    await _run(
        [
            "pdftohtml",
            "-xml",
            "-hidden",
            "-q",
            "-zoom",
            "1",
            str(pdf_path),
            str(base),
        ]
    )
    if not base.exists():
        raise DocxError("Ekstraksi isi PDF tidak menghasilkan berkas.")

    root = ET.parse(base).getroot()
    page = root.find("page")
    if page is None:
        raise DocxError("PDF hasil konversi tidak memiliki halaman.")

    page_width = float(page.get("width") or 595.28)
    page_height = float(page.get("height") or 841.89)

    fonts: dict[str, dict[str, Any]] = {}
    for node in page.findall("fontspec"):
        fonts[node.get("id") or ""] = {
            "size": node.get("size") or "11",
            "family": node.get("family") or "",
            "color": node.get("color") or "#000000",
        }

    blocks = _extract_text_blocks(page, fonts)

    images: list[dict[str, Any]] = []
    for node in page.findall("image"):
        source = node.get("src") or ""
        if not source:
            continue
        try:
            width = float(node.get("width") or 0)
            height = float(node.get("height") or 0)
            top = float(node.get("top") or 0)
            left = float(node.get("left") or 0)
        except ValueError:
            continue
        if width < 5 or height < 5:
            continue
        images.append(
            {
                "name": source,
                "x": left,
                "y": top,
                "width": width,
                "height": height,
            }
        )

    return blocks, images, page_width, page_height


async def _extract_segments(
    pdf_path: Path, workdir: Path
) -> list[tuple[float, float, float, float, str]]:
    """Baca garis tabel/hiasan dari SVG hasil konversi PDF."""
    if shutil.which("pdftocairo") is None:
        return []
    target = workdir / "page.svg"
    await _run(
        ["pdftocairo", "-svg", "-f", "1", "-l", "1", str(pdf_path), str(target)]
    )
    if not target.exists():
        return []
    return _extract_lines(target.read_text(encoding="utf-8", errors="ignore"))


def _page_size(width: float, height: float) -> tuple[str, str]:
    """Tentukan nama ukuran halaman dari dimensinya (dalam titik)."""
    presets = {
        "A4": (595.28, 841.89),
        "LETTER": (612.0, 792.0),
        "LEGAL": (612.0, 1008.0),
        "F4": (595.28, 935.43),
    }
    for name, (preset_width, preset_height) in presets.items():
        if abs(width - preset_width) < 6 and abs(height - preset_height) < 6:
            return name, "portrait"
        if abs(width - preset_height) < 6 and abs(height - preset_width) < 6:
            return name, "landscape"
    return "A4", "portrait"


async def docx_to_layout(docx_bytes: bytes) -> tuple[dict[str, Any], dict[str, bytes]]:
    """Konversi template DOCX menjadi layout desainer.

    Args:
        docx_bytes: isi berkas template DOCX.

    Returns:
        Tuple (layout, gambar) — layout siap disimpan ke ``docx_mappings`` dan
        gambar berupa dict ``nama → byte`` untuk elemen bertipe gambar.
    """
    if not docx_bytes:
        raise DocxError("Berkas DOCX kosong.")

    pdf_bytes = await convert_to_pdf(strip_watermark_outlines(docx_bytes))

    workdir = Path(tempfile.mkdtemp(prefix="docx2layout-"))
    try:
        pdf_path = workdir / "page.pdf"
        pdf_path.write_bytes(pdf_bytes)

        blocks, images, page_width, page_height = await _extract_objects(pdf_path, workdir)
        segments = await _extract_segments(pdf_path, workdir)

        # Paragraf DOCX menjadi acuan pemenggalan baris: kalimat panjang yang
        # membungkus ke beberapa baris tetap menjadi satu elemen.
        _assign_paragraphs(blocks, _docx_paragraphs(docx_bytes))
        text_blocks = _merge_lines(blocks)
        _alignment(text_blocks)
        text_elements = _build_text_elements(text_blocks)
        line_elements = _build_line_elements(segments)

        # Gambar diambil dari media DOCX supaya transparansi tetap utuh;
        # gambar yang diekstraksi dari PDF kehilangan alpha dan latarnya
        # menjadi hitam.
        matched = _match_media(images, _docx_media(docx_bytes))
        image_elements: list[dict[str, Any]] = []
        image_bytes: dict[str, bytes] = {}
        ordered_images = sorted(
            range(len(images)),
            key=lambda index: -(images[index]["width"] * images[index]["height"]),
        )
        for index in ordered_images:
            data = matched.get(index)
            if not data:
                continue
            image = images[index]
            key = f"img_{len(image_bytes) + 1}"
            image_bytes[key] = data
            image_elements.append(
                {
                    "id": key,
                    "type": "image",
                    "x": round(image["x"], 2),
                    "y": round(image["y"], 2),
                    "width": round(image["width"], 2),
                    "height": round(image["height"], 2),
                    "text": "",
                    "placeholder": "",
                    "slot": "",
                    "objectId": key,
                    "fontSize": 11.0,
                    "bold": False,
                    "italic": False,
                    "underline": False,
                    "align": "center",
                    "fontFamily": "Times New Roman",
                    "color": "000000",
                }
            )

        # Gambar diletakkan paling awal supaya watermark berada di belakang
        # teks, seperti pada template aslinya.
        elements = image_elements + text_elements + line_elements
        for index, element in enumerate(elements):
            if not element["id"]:
                element["id"] = f"ln_{index + 1}"

        size, orientation = _page_size(page_width, page_height)
        layout = default_layout()
        layout["page"] = {
            **layout["page"],
            "size": size,
            "orientation": orientation,
        }
        layout["pageWidth"] = round(page_width, 2)
        layout["pageHeight"] = round(page_height, 2)
        layout["elements"] = elements[:MAX_ELEMENTS]
        return layout, image_bytes
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


__all__ = ["docx_to_layout"]
