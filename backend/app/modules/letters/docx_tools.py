"""Pembacaan & penyuntingan template surat DOCX.

Template surat internal dibuat di Word: kop, isi, footer, dan background sudah
teratur. Berkas DOCX itu dipakai utuh sebagai *master visual* — tidak
dikonversi jadi HTML karena proses itu memusnahkan header/footer, gambar
latar, dan tata letak tabel.

Yang dilakukan modul ini jauh lebih kecil: **mengganti teks placeholder**
``<<Nama Lengkap>>`` dengan nilai sebenarnya, lalu menyisipkan gambar (QR
verifikasi, tanda tangan) di posisi yang ditandai.

Tiga hal menentukan bentuk kerja modul ini:

1. Word sering memecah satu placeholder menjadi beberapa *run* — misalnya
   ``<<Mulai`` pada satu run dan ``>>`` pada run berikutnya. Karena itu
   penggantian dilakukan per paragraf: seluruh run digabung jadi satu teks,
   placeholder dicari di teks gabungan, lalu hasilnya ditulis kembali ke run
   yang memuat karakter tersebut. Run yang tidak terkait placeholder tidak
   pernah disentuh, sehingga format (bold, italic, ukuran) tetap terjaga.

2. **Berkas DOCX disunting di level byte, bukan lewat serializer XML.**
   ``ElementTree`` menulis ulang seluruh dokumen: prefix namespace berubah
   (``w14:paraId`` menjadi ``ns1:paraId``), deklarasi namespace yang tak
   terpakai hilang, dan atribut ``mc:Ignorable`` bisa membuat Word menolak
   berkas. Modul ini karena itu memetakan byte setiap node ``w:t`` lalu
   menulis teks baru tepat di posisi itu — seluruh byte lain, termasuk
   header, footer, style, gambar latar, dan font, tetap utuh.

3. Berkas DOCX adalah ZIP berisi XML. Modul ini hanya menulis ulang
   ``word/document.xml``, ``word/header*.xml``, ``word/footer*.xml``, dan
   berkas relasi gambar. Bagian lain disalin apa adanya.

Konversi DOCX → PDF dikerjakan oleh LibreOffice headless (lihat
:func:`convert_to_pdf`).
"""

from __future__ import annotations

import asyncio
import re
import shutil
import tempfile
import uuid
import xml.parsers.expat
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

#: Pola placeholder: ``<<Nama Field>>``.
PLACEHOLDER_RE = re.compile(r"<<\s*([^<>]{1,120}?)\s*>>")

#: Bagian XML yang boleh diubah: isi dokumen, header, dan footer.
_CONTENT_PARTS_RE = re.compile(r"^word/(document|header\d*|footer\d*)\.xml$")

#: Nama relasi untuk gambar di ``word/_rels/document.xml.rels``.
_IMAGE_REL_TYPE = (
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"
)

#: Batas ukuran DOCX yang diterima (10 MB) — template surat tidak perlu lebih.
MAX_DOCX_BYTES = 10 * 1024 * 1024

#: Namespace WordprocessingML.
W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


class DocxError(RuntimeError):
    """DOCX tidak valid, rusak, atau tidak bisa diproses."""


# ------------------------------------------------------------------- entitas


_ENTITY_RE = re.compile(r"&(#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z]+);")

_ENTITY_MAP = {
    "amp": "&",
    "lt": "<",
    "gt": ">",
    "quot": '"',
    "apos": "'",
}


def _unescape(text: str) -> str:
    """Ubah entitas XML menjadi teks biasa."""
    def repl(match: re.Match[str]) -> str:
        body = match.group(1)
        if body.startswith("#"):
            try:
                code = (
                    int(body[2:], 16)
                    if body[1] in "xX"
                    else int(body[1:], 10)
                )
                return chr(code)
            except ValueError:
                return match.group(0)
        return _ENTITY_MAP.get(body, match.group(0))

    return _ENTITY_RE.sub(repl, text)


def _escape(text: str) -> str:
    """Ubah teks biasa menjadi XML yang aman ditulis ke dalam dokumen."""
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


# ------------------------------------------------------------------ pemetaan


@dataclass(slots=True)
class _TextNode:
    """Satu node ``w:t`` beserta posisi byte isinya di dalam XML asli."""

    #: Byte offset awal isi teks (setelah tag pembuka ``<w:t>``).
    content_start: int
    #: Byte offset akhir isi teks (sebelum ``</w:t>``).
    content_end: int
    #: Isi teks setelah entitas XML diterjemahkan.
    text: str
    #: Tag pembuka lengkap, mis. ``<w:t xml:space="preserve">``.
    open_tag: str


@dataclass(slots=True)
class _Paragraph:
    """Satu paragraf beserta node teks di dalamnya."""

    nodes: list[_TextNode] = field(default_factory=list)

    @property
    def text(self) -> str:
        """Teks paragraf gabungan."""
        return "".join(node.text for node in self.nodes)


def _parse_paragraphs(raw: bytes) -> list[_Paragraph]:
    """Petakan seluruh paragraf dan node teks ``w:t`` beserta posisinya.

    Pemetaan dilakukan dengan parser expat karena ia mengetahui posisi byte
    tiap peristiwa — informasi yang dibutuhkan untuk menyunting XML tanpa
    menyerialisasi ulang.
    """
    paragraphs: list[_Paragraph] = []
    stack: list[str] = []
    current = _Paragraph()
    depth = 0

    parser = xml.parsers.expat.ParserCreate()

    def start_element(name: str, attrs: dict[str, str]) -> None:
        nonlocal current, depth
        if name == "w:p":
            depth += 1
            if depth == 1:
                current = _Paragraph()
            return
        if name == "w:t" and depth >= 1:
            tag_start = parser.CurrentByteIndex
            tag_end = raw.find(b">", tag_start)
            if tag_end == -1:
                return
            content_start = tag_end + 1
            content_end = raw.find(b"</w:t>", content_start)
            if content_end == -1:
                return
            current.nodes.append(
                _TextNode(
                    content_start=content_start,
                    content_end=content_end,
                    text=_unescape(raw[content_start:content_end].decode("utf-8", "replace")),
                    open_tag=raw[tag_start : tag_end + 1].decode("utf-8", "replace"),
                )
            )

    def end_element(name: str) -> None:
        nonlocal current, depth
        if name == "w:p":
            depth -= 1
            if depth == 0:
                paragraphs.append(current)
                current = _Paragraph()
        if stack:
            stack.pop()

    parser.StartElementHandler = start_element
    parser.EndElementHandler = end_element
    try:
        parser.Parse(raw, True)
    except xml.parsers.expat.ExpatError as exc:
        raise DocxError(f"XML pada DOCX tidak bisa dibaca: {exc}") from exc
    return paragraphs


@dataclass(slots=True)
class _Edit:
    """Perubahan teks pada satu rentang byte."""

    start: int
    end: int
    text: str


def _apply_edits(raw: bytes, edits: list[_Edit]) -> bytes:
    """Terapkan sekumpulan perubahan teks pada byte XML.

    Perubahan diterapkan dari posisi paling akhir agar offset edit sebelumnya
    tidak bergeser.
    """
    if not edits:
        return raw
    out = bytearray(raw)
    for edit in sorted(edits, key=lambda e: e.start, reverse=True):
        out[edit.start : edit.end] = _escape(edit.text).encode("utf-8")
    return bytes(out)


def _needs_preserve(text: str) -> bool:
    """Apakah teks butuh atribut ``xml:space="preserve"``."""
    return text != text.strip()


# ------------------------------------------------------------- pemindaian


@dataclass(slots=True)
class PlaceholderOccurrence:
    """Satu kemunculan placeholder di dalam dokumen."""

    #: Nama placeholder tanpa tanda ``<< >>``.
    name: str
    #: Bagian XML tempat placeholder berada (``document``/``header1``/...).
    part: str
    #: Teks placeholder yang apa adanya.
    raw: str
    #: Teks paragraf tempat placeholder itu berada.
    paragraph_text: str


@dataclass(slots=True)
class DocxPlaceholders:
    """Hasil pemindaian placeholder pada sebuah DOCX."""

    #: Placeholder unik beserta jumlah kemunculannya.
    names: dict[str, int] = field(default_factory=dict)
    #: Seluruh kemunculan (berguna untuk pratinjau).
    occurrences: list[PlaceholderOccurrence] = field(default_factory=list)

    def as_list(self) -> list[dict[str, Any]]:
        """Daftar placeholder unik untuk dikirim ke frontend."""
        return [
            {"name": name, "count": count} for name, count in sorted(self.names.items())
        ]


def _content_parts(archive: zipfile.ZipFile) -> list[str]:
    """Daftar bagian XML yang boleh dibaca dan diubah."""
    return sorted(name for name in archive.namelist() if _CONTENT_PARTS_RE.match(name))


def scan_placeholders(docx_bytes: bytes) -> DocxPlaceholders:
    """Temukan seluruh placeholder ``<<...>>`` di dalam sebuah DOCX.

    Placeholder dihitung pada teks paragraf gabungan — bukan per node — supaya
    placeholder yang terpotong antar-run tetap dikenali sebagai satu
    placeholder utuh.
    """
    with _open_archive(docx_bytes) as archive:
        result = DocxPlaceholders()
        for part in _content_parts(archive):
            raw = archive.read(part)
            for paragraph in _parse_paragraphs(raw):
                text = paragraph.text
                if "<<" not in text:
                    continue
                for match in PLACEHOLDER_RE.finditer(text):
                    name = match.group(1).strip()
                    if not name:
                        continue
                    result.names[name] = result.names.get(name, 0) + 1
                    result.occurrences.append(
                        PlaceholderOccurrence(
                            name=name,
                            part=part,
                            raw=match.group(0),
                            paragraph_text=text.strip(),
                        )
                    )
        return result


def _open_archive(docx_bytes: bytes) -> zipfile.ZipFile:
    """Buka DOCX sebagai arsip ZIP."""
    import io

    try:
        return zipfile.ZipFile(io.BytesIO(docx_bytes))
    except zipfile.BadZipFile as exc:
        raise DocxError("Berkas DOCX rusak atau bukan arsip ZIP.") from exc


def validate_docx(data: bytes, *, filename: str | None = None) -> None:
    """Pastikan berkas adalah DOCX yang bisa diproses.

    Raises:
        DocxError: bila berkas bukan ZIP, bukan DOCX, atau rusak.
    """
    if not data:
        raise DocxError("Berkas DOCX kosong.")
    if len(data) > MAX_DOCX_BYTES:
        raise DocxError(
            f"Ukuran DOCX melebihi batas {MAX_DOCX_BYTES // (1024 * 1024)} MB."
        )
    if filename and not filename.lower().endswith(".docx"):
        raise DocxError("Hanya berkas .docx yang diterima.")
    with _open_archive(data) as archive:
        names = set(archive.namelist())
        if "word/document.xml" not in names:
            raise DocxError("Berkas DOCX tidak memiliki word/document.xml.")
        if "[Content_Types].xml" not in names:
            raise DocxError("Berkas DOCX tidak memiliki [Content_Types].xml.")
        try:
            archive.read("word/document.xml")
        except zipfile.BadZipFile as exc:  # pragma: no cover - arsip korup
            raise DocxError("Arsip DOCX korup.") from exc


# ------------------------------------------------------------- penggantian


def _plan_paragraph_replacements(
    paragraph: _Paragraph, values: dict[str, str]
) -> tuple[list[_Edit], list[str]]:
    """Susun daftar perubahan teks untuk satu paragraf.

    Placeholder yang melintasi beberapa node: teks pengganti ditaruh pada node
    pertama yang terlibat, dan sisa karakter pada node berikutnya dihapus.
    Node yang tidak tersentuh placeholder tetap persis seperti semula.

    Returns:
        Tuple (daftar perubahan, daftar nama placeholder yang terisi).
    """
    text = paragraph.text
    if "<<" not in text:
        return [], []

    targets = [
        (m.start(), m.end(), values[m.group(1).strip()], m.group(1).strip())
        for m in PLACEHOLDER_RE.finditer(text)
        if m.group(1).strip() in values
    ]
    if not targets:
        return [], []

    # Peta offset teks paragraf → node.
    bounds: list[tuple[int, int, _TextNode]] = []
    cursor = 0
    for node in paragraph.nodes:
        bounds.append((cursor, cursor + len(node.text), node))
        cursor += len(node.text)

    # Satu node bisa memuat beberapa placeholder, jadi teks akhirnya dihitung
    # sekali per node — bukan sekali per placeholder. Kalau tidak, dua edit
    # akan saling tumpang tindih pada rentang byte yang sama.
    final_text: dict[int, str] = {}
    for node_start, node_end, node in bounds:
        pieces: list[str] = []
        position = node_start
        for start, end, replacement, _name in targets:
            if end <= position or start >= node_end:
                continue
            # Teks sebelum placeholder ikut disalin.
            if start > position:
                pieces.append(node.text[position - node_start : start - node_start])
            # Nilai pengganti hanya ditulis pada node tempat placeholder
            # dimulai; node berikutnya cukup melompati karakternya.
            if start >= node_start and start >= position:
                pieces.append(replacement)
            position = max(position, min(end, node_end))
        pieces.append(node.text[position - node_start :])
        final_text[id(node)] = "".join(pieces)

    edits: list[_Edit] = []
    for _node_start, _node_end, node in bounds:
        new_text = final_text[id(node)]
        if new_text != node.text:
            edits.append(
                _Edit(start=node.content_start, end=node.content_end, text=new_text)
            )

    return edits, [name for _, _, _, name in targets]


def apply_values(docx_bytes: bytes, values: dict[str, str]) -> tuple[bytes, dict[str, int]]:
    """Ganti seluruh placeholder pada DOCX dengan nilai yang diberikan.

    Args:
        docx_bytes: isi berkas DOCX.
        values: peta nama placeholder → nilai. Placeholder yang tidak ada di
            peta ini dibiarkan apa adanya agar mudah dideteksi saat pratinjau.

    Returns:
        Tuple (bytes DOCX baru, peta nama placeholder → jumlah penggantian).
    """
    if not values:
        return docx_bytes, {}

    counts: dict[str, int] = {}
    replacements: dict[str, bytes] = {}

    with _open_archive(docx_bytes) as archive:
        for part in _content_parts(archive):
            raw = archive.read(part)
            paragraphs = _parse_paragraphs(raw)
            edits: list[_Edit] = []
            for paragraph in paragraphs:
                paragraph_edits, filled = _plan_paragraph_replacements(paragraph, values)
                edits.extend(paragraph_edits)
                for name in filled:
                    counts[name] = counts.get(name, 0) + 1
            if edits:
                replacements[part] = _apply_edits(raw, edits)

        if not replacements:
            return docx_bytes, {}

        return _rewrite_archive(archive, replacements, extra=None), counts


_VML_SHAPE_RE = re.compile(
    r"<v:shape\b(?P<attrs>[^>]*)>(?P<body>(?:(?!</v:shape>).)*)</v:shape>", re.S
)


def strip_watermark_outlines(docx_bytes: bytes) -> bytes:
    """Hapus garis tepi kotak pada watermark gambar yang tertanam di header/footer.

    Template surat internal menaruh watermark sebagai bentuk VML
    (``<v:shape type="#_x0000_t75">`` berisi ``<v:imagedata>``) di dalam
    header. Word tidak menggambar garis tepi untuk bentuk tersebut, tetapi
    LibreOffice-addon mengubahnya menjadi ``v:shape`` dengan outline hitam,
    sehingga PDF menampilkan garis kotak hitam sebesar area teks di tengah
    halaman.

    Fungsi ini menambahkan ``stroked="f"`` pada bentuk gambar watermark
    sehingga LibreOffice tidak lagi menggambar garis tepinya. Watermark-nya
    sendiri tetap tampil.
    """
    with _open_archive(docx_bytes) as archive:
        replacements: dict[str, bytes] = {}
        for part in _content_parts(archive):
            raw = archive.read(part)
            text = raw.decode("utf-8", "ignore")

            def _patch(match: re.Match[str]) -> str:
                attrs = match.group("attrs")
                body = match.group("body")
                if "v:imagedata" not in body:
                    return match.group(0)
                if "stroked=" in attrs:
                    return match.group(0)
                return f'<v:shape{attrs} stroked="f">{body}</v:shape>'

            patched_text = _VML_SHAPE_RE.sub(_patch, text)
            if patched_text == text:
                continue
            replacements[part] = patched_text.encode("utf-8")
        if not replacements:
            return docx_bytes
        return _rewrite_archive(archive, replacements, extra=None)


def harden_pagination(docx_bytes: bytes) -> bytes:
    """Cegah baris tabel terpotong antarhalaman saat konversi ke PDF.

    Template surat internal memakai tabel untuk kop dan footer. Word menuliskan
    ``<w:cantSplit w:val="0"/>`` pada baris tabel — artinya baris boleh
    terbelah antarhalaman. LibreOffice mengikuti aturan itu, sehingga kop
    halaman berikutnya bisa terpotong: sebagian tetap di halaman sebelumnya.

    Fungsi ini mengubah ``cantSplit`` menjadi ``1`` (baris utuh) dan
    ``keepNext`` menjadi ``1`` (baris berikutnya ikut pindah ke halaman yang
    sama), sehingga blok kop selalu tampil utuh di satu halaman.
    """
    with _open_archive(docx_bytes) as archive:
        replacements: dict[str, bytes] = {}
        for part in _content_parts(archive):
            raw = archive.read(part)
            patched = raw.replace(b'<w:cantSplit w:val="0"/>', b'<w:cantSplit w:val="1"/>')
            patched = patched.replace(b'<w:keepNext w:val="0"/>', b'<w:keepNext w:val="1"/>')
            if patched != raw:
                replacements[part] = patched
        if not replacements:
            return docx_bytes
        return _rewrite_archive(archive, replacements, extra=None)


def _rewrite_archive(
    archive: zipfile.ZipFile,
    replacements: dict[str, bytes],
    *,
    extra: dict[str, bytes] | None = None,
) -> bytes:
    """Tulis ulang arsip DOCX dengan sebagian bagian yang diganti."""
    with tempfile.SpooledTemporaryFile(max_size=64 * 1024 * 1024) as out:
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as target:
            for item in archive.infolist():
                if extra and item.filename in extra:
                    # Ditulis ulang nanti sebagai berkas tambahan.
                    continue
                payload = replacements.get(item.filename)
                if payload is None:
                    payload = archive.read(item.filename)
                info = zipfile.ZipInfo(item.filename, date_time=item.date_time)
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = item.external_attr
                target.writestr(info, payload)
            for name, payload in (extra or {}).items():
                info = zipfile.ZipInfo(name, date_time=archive.infolist()[0].date_time)
                info.compress_type = zipfile.ZIP_DEFLATED
                target.writestr(info, payload)
        out.seek(0)
        return out.read()


# ------------------------------------------------------------- penyisipan gambar


def _emu_from_px(width_px: int, height_px: int, dpi: int = 96) -> tuple[int, int]:
    """Konversi piksel ke EMU (1 inci = 914400 EMU)."""
    return round(width_px * 914400 / dpi), round(height_px * 914400 / dpi)


def _drawing_xml(rel_id: str, cx: int, cy: int, doc_pr_id: int) -> str:
    """Bangun elemen ``w:drawing`` berisi satu gambar inline.

    Disusun sebagai teks XML outright supaya prefix namespace persis seperti
    yang dipakai dokumen Word dan tidak perlu dideklarasikan ulang.
    """
    return (
        "<w:drawing>"
        "<wp:inline distT=\"0\" distB=\"0\" distL=\"0\" distR=\"0\">"
        f"<wp:extent cx=\"{cx}\" cy=\"{cy}\"/>"
        "<wp:effectExtent l=\"0\" t=\"0\" r=\"0\" b=\"0\"/>"
        f"<wp:docPr id=\"{doc_pr_id}\" name=\"Gambar {doc_pr_id}\"/>"
        "<wp:cNvGraphicFramePr>"
        "<a:graphicFrameLocks noChangeAspect=\"1\"/>"
        "</wp:cNvGraphicFramePr>"
        "<a:graphic>"
        "<a:graphicData uri=\"http://schemas.openxmlformats.org/drawingml/2006/picture\">"
        "<pic:pic>"
        "<pic:nvPicPr>"
        f"<pic:cNvPr id=\"{doc_pr_id}\" name=\"Gambar {doc_pr_id}.png\"/>"
        "<pic:cNvPicPr/>"
        "</pic:nvPicPr>"
        "<pic:blipFill>"
        f"<a:blip r:embed=\"{rel_id}\"/>"
        "<a:stretch><a:fillRect/></a:stretch>"
        "</pic:blipFill>"
        "<pic:spPr>"
        "<a:xfrm>"
        "<a:off x=\"0\" y=\"0\"/>"
        f"<a:ext cx=\"{cx}\" cy=\"{cy}\"/>"
        "</a:xfrm>"
        "<a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom>"
        "</pic:spPr>"
        "</pic:pic>"
        "</a:graphicData>"
        "</a:graphic>"
        "</wp:inline>"
        "</w:drawing>"
    )


def _rels_path(part: str) -> str:
    """Path berkas relasi untuk sebuah part."""
    directory, _, name = part.rpartition("/")
    return f"{directory}/_rels/{name}.rels"


def _next_rel_id(rels_xml: str) -> str:
    """Buat id relasi baru yang belum terpakai."""
    used = {int(m) for m in re.findall(r'Id="rId(\d+)"', rels_xml)}
    candidate = 1
    while candidate in used:
        candidate += 1
    return f"rId{candidate}"


def _next_media_index(archive: zipfile.ZipFile) -> int:
    """Angka indeks berikutnya untuk nama ``word/media/imageN.png``."""
    highest = 0
    for name in archive.namelist():
        if not name.startswith("word/media/"):
            continue
        digits = "".join(ch for ch in name.rsplit("/", 1)[-1] if ch.isdigit())
        if digits:
            highest = max(highest, int(digits))
    return highest + 1


def insert_image_at_placeholder(
    docx_bytes: bytes,
    placeholder: str,
    image_bytes: bytes,
    *,
    width_px: int = 120,
    height_px: int = 120,
) -> bytes:
    """Sisipkan gambar menggantikan sebuah placeholder.

    Placeholder dihapus dari teks, lalu run-nya diberi gambar inline. Jika
    placeholder tidak ditemukan, berkas dikembalikan apa adanya.

    Args:
        docx_bytes: isi berkas DOCX.
        placeholder: nama placeholder, mis. ``QR Verifikasi``.
        image_bytes: isi gambar (PNG).
        width_px: lebar gambar dalam piksel.
        height_px: tinggi gambar dalam piksel.

    Returns:
        Bytes DOCX yang sudah berisi gambar.
    """
    if not image_bytes:
        return docx_bytes

    with _open_archive(docx_bytes) as archive:
        raw = archive.read("word/document.xml")
        paragraphs = _parse_paragraphs(raw)

        target: _Paragraph | None = None
        match_start = 0
        for paragraph in paragraphs:
            text = paragraph.text
            for match in PLACEHOLDER_RE.finditer(text):
                if match.group(1).strip() == placeholder:
                    target = paragraph
                    match_start = match.start()
                    break
            if target is not None:
                break
        if target is None:
            return docx_bytes

        # 1. Hapus placeholder dari teks.
        edits, _ = _plan_paragraph_replacements(target, {placeholder: ""})

        # 2. Tentukan node ``w:t`` tempat gambar disisipkan: node pemilik
        #    karakter awal placeholder.
        bounds: list[tuple[int, int, _TextNode]] = []
        cursor = 0
        for node in target.nodes:
            bounds.append((cursor, cursor + len(node.text), node))
            cursor += len(node.text)
        anchor = next(
            (node for node_start, node_end, node in bounds if node_start <= match_start < node_end),
            None,
        )
        if anchor is None:
            return docx_bytes

        # 3. Siapkan relasi gambar.
        rels_name = _rels_path("word/document.xml")
        try:
            rels_xml = archive.read(rels_name).decode("utf-8")
        except KeyError:
            rels_xml = (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                "</Relationships>"
            )
        rel_id = _next_rel_id(rels_xml)
        media_index = _next_media_index(archive)
        media_name = f"image{media_index}.png"
        new_rel = (
            f'<Relationship Id="{rel_id}" Type="{_IMAGE_REL_TYPE}" Target="media/{media_name}"/>'
        )
        if "</Relationships>" in rels_xml:
            new_rels_xml = rels_xml.replace(
                "</Relationships>", f"{new_rel}</Relationships>", 1
            )
        else:  # pragma: no cover - rels selalu berakhiran </Relationships>
            new_rels_xml = rels_xml

        # 4. Sisipkan XML gambar tepat setelah ``</w:t>`` node jangkar.
        cx, cy = _emu_from_px(width_px, height_px)
        drawing = _drawing_xml(rel_id, cx, cy, 9001 + media_index)
        insert_at = anchor.content_end + len("</w:t>")

        out = bytearray(_apply_edits(raw, edits))
        # Offset bergeser bila ada edit sebelum posisi sisippan.
        shift = sum(
            len(_escape(edit.text).encode("utf-8")) - (edit.end - edit.start)
            for edit in edits
            if edit.end <= insert_at
        )
        insert_at += shift
        out[insert_at:insert_at] = drawing.encode("utf-8")

        replacements = {"word/document.xml": bytes(out)}
        extra = {
            rels_name: new_rels_xml.encode("utf-8"),
            f"word/media/{media_name}": image_bytes,
        }
        return _rewrite_archive(archive, replacements, extra=extra)


def append_image(
    docx_bytes: bytes,
    image_bytes: bytes,
    *,
    width_px: int = 120,
    height_px: int = 120,
) -> bytes:
    """Tambahkan gambar sebagai paragraf baru di akhir isi dokumen.

    Dipakai untuk menyisipkan QR verifikasi pada template yang tidak punya
    placeholder khusus QR. Gambar ditambahkan sebelum ``</w:body>`` sehingga
    seluruh paragraf sebelumnya utuh.
    """
    if not image_bytes:
        return docx_bytes

    with _open_archive(docx_bytes) as archive:
        raw = archive.read("word/document.xml")

        rels_name = _rels_path("word/document.xml")
        try:
            rels_xml = archive.read(rels_name).decode("utf-8")
        except KeyError:
            rels_xml = (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                "</Relationships>"
            )
        rel_id = _next_rel_id(rels_xml)
        media_index = _next_media_index(archive)
        media_name = f"image{media_index}.png"
        new_rel = (
            f'<Relationship Id="{rel_id}" Type="{_IMAGE_REL_TYPE}" Target="media/{media_name}"/>'
        )
        new_rels_xml = rels_xml.replace(
            "</Relationships>", f"{new_rel}</Relationships>", 1
        )

        cx, cy = _emu_from_px(width_px, height_px)
        drawing = _drawing_xml(rel_id, cx, cy, 9001 + media_index)
        paragraph = (
            "<w:p><w:pPr><w:jc w:val=\"right\"/></w:pPr>"
            f"<w:r>{drawing}</w:r></w:p>"
        )

        anchor = raw.rfind(b"</w:body>")
        if anchor == -1:
            return docx_bytes

        out = bytearray(raw)
        out[anchor:anchor] = paragraph.encode("utf-8")

        replacements = {"word/document.xml": bytes(out)}
        extra = {
            rels_name: new_rels_xml.encode("utf-8"),
            f"word/media/{media_name}": image_bytes,
        }
        return _rewrite_archive(archive, replacements, extra=extra)


# ------------------------------------------------------------ QR di footer

#: Bagian footer pada arsip DOCX.
_FOOTER_PART_RE = re.compile(r"^word/footer\d*\.xml$")

#: Tag relasi pada berkas ``.rels``.
_REL_TAG_RE = re.compile(r"<Relationship\b[^>]*/>")

#: Tag pembuka run ``<w:r>`` (bukan ``<w:rPr>``/``<w:rFonts>``).
_RUN_OPEN_RE = re.compile(rb"<w:r(?=[ >])")

#: Tag pembuka paragraf ``<w:p>`` (bukan ``<w:pPr>``/``<w:pStyle>``).
_PARA_OPEN_RE = re.compile(rb"<w:p(?=[ >])")

#: Tipe relasi untuk bagian footer.
_FOOTER_REL_TYPE = (
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer"
)

#: Content type untuk bagian footer.
_FOOTER_CONTENT_TYPE = (
    "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"
)

#: Kerangka XML footer tanpa relasi gambar.
_FOOTER_XML_TEMPLATE = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n'
    '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"'
    ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
    ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    '<w:p><w:pPr>'
    '<w:tabs><w:tab w:val="right" w:pos="{tab_pos}"/></w:tabs>'
    '<w:jc w:val="left"/></w:pPr>'
    "<w:r><w:t xml:space=\"preserve\">{timestamp} </w:t></w:r>"
    "<w:r><w:tab/></w:r>"
    "<w:r>{drawing}</w:r>"
    "</w:p></w:ftr>"
)


def _read_rels(archive: zipfile.ZipFile, part_name: str) -> str:
    """Baca berkas relasi sebuah part, atau kerangka kosong bila belum ada."""
    rels_name = _rels_path(part_name)
    try:
        return archive.read(rels_name).decode("utf-8")
    except KeyError:
        return (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            "</Relationships>"
        )


def _add_relationship(rels_xml: str, rel_type: str, target: str) -> tuple[str, str]:
    """Tambahkan satu relasi ke XML relasi dan kembalikan (xml, id)."""
    rel_id = _next_rel_id(rels_xml)
    new_rel = f'<Relationship Id="{rel_id}" Type="{rel_type}" Target="{target}"/>'
    if "</Relationships>" in rels_xml:
        rels_xml = rels_xml.replace("</Relationships>", f"{new_rel}</Relationships>", 1)
    return rels_xml, rel_id


def _resolve_footer_part(archive: zipfile.ZipFile) -> str | None:
    """Temukan part footer default yang dipakai dokumen, bila ada."""
    names = set(archive.namelist())
    rels_xml = _read_rels(archive, "word/document.xml")
    rel_map: dict[str, str] = {}
    for match in _REL_TAG_RE.finditer(rels_xml):
        tag = match.group(0)
        rel_id_match = re.search(r'Id="([^"]+)"', tag)
        target_match = re.search(r'Target="([^"]+)"', tag)
        if rel_id_match and target_match:
            rel_map[rel_id_match.group(1)] = target_match.group(1)

    if "word/document.xml" in names:
        doc_raw = archive.read("word/document.xml").decode("utf-8", "ignore")
        for match in re.finditer(r"<w:footerReference\b[^>]*/>", doc_raw):
            tag = match.group(0)
            if 'w:type="default"' not in tag:
                continue
            rel_id_match = re.search(r'r:id="([^"]+)"', tag)
            if not rel_id_match:
                continue
            target = rel_map.get(rel_id_match.group(1))
            if not target:
                continue
            part = target.lstrip("/")
            if not part.startswith("word/"):
                part = f"word/{part}"
            if part in names:
                return part

    candidates = sorted(name for name in names if _FOOTER_PART_RE.match(name))
    return candidates[0] if candidates else None



def _find_text_run(raw: bytes, text: str) -> tuple[int, int, int] | None:
    """Cari run yang memuat ``text`` serta batas paragraf induknya.

    Mengembalikan ``(run_start, para_start, para_end)`` sebagai offset byte.
    """
    needle = _escape(text).encode("utf-8")
    index = raw.find(needle)
    if index == -1:
        return None
    runs = list(_RUN_OPEN_RE.finditer(raw, 0, index))
    if not runs:
        return None
    run_start = runs[-1].start()
    paras = list(_PARA_OPEN_RE.finditer(raw, 0, run_start))
    if not paras:
        return None
    para_start = paras[-1].start()
    para_end = raw.find(b"</w:p>", run_start)
    if para_end == -1:
        para_end = len(raw)
    return run_start, para_start, para_end


def _first_paragraph_body_start(raw: bytes) -> tuple[int, int, int] | None:
    """Batas awal isi run pada paragraf pertama sebuah part XML."""
    paras = list(_PARA_OPEN_RE.finditer(raw))
    if not paras:
        return None
    para_start = paras[0].start()
    para_end = raw.find(b"</w:p>", para_start)
    if para_end == -1:
        para_end = len(raw)
    body_start = raw.find(b"</w:pPr>", para_start, para_end)
    if body_start == -1:
        tag_end = raw.find(b">", para_start, para_end)
        if tag_end == -1:
            return None
        body_start = tag_end
    else:
        body_start += len(b"</w:pPr>")
    return body_start, para_start, para_end


def _build_ppr_props(*, jc: str, tab_pos: int | None) -> bytes:
    """Bentuk properti paragraf yang disisipkan ke dalam ``w:pPr``."""
    parts: list[bytes] = []
    if tab_pos is not None:
        parts.append(
            f'<w:tabs><w:tab w:val="right" w:pos="{tab_pos}"/></w:tabs>'.encode()
        )
    parts.append(f'<w:jc w:val="{jc}"/>'.encode())
    return b"".join(parts)


def _merge_ppr_props(inner: bytes, *, jc: str, tab_pos: int | None) -> bytes:
    """Ganti ``w:tabs``/``w:jc`` lama dengan yang baru, menjaga urutannya.

    Urutan CT_PPr pada OOXML menuntut ``w:tabs`` sebelum ``w:spacing``/
    ``w:ind`` dan ``w:jc`` sebelum ``w:rPr``.
    """
    inner = re.sub(rb"<w:tabs\b[^>]*>.*?</w:tabs>", b"", inner, flags=re.S)
    inner = re.sub(rb"<w:tabs\b[^>]*/>", b"", inner)
    inner = re.sub(rb"<w:jc\b[^>]*/>", b"", inner)

    if tab_pos is not None:
        tabs = f'<w:tabs><w:tab w:val="right" w:pos="{tab_pos}"/></w:tabs>'.encode()
        position = len(inner)
        for tag in (b"<w:spacing", b"<w:ind", b"<w:rPr", b"<w:sectPr"):
            index = inner.find(tag)
            if index != -1:
                position = min(position, index)
        inner = inner[:position] + tabs + inner[position:]

    jc_tag = f'<w:jc w:val="{jc}"/>'.encode()
    position = len(inner)
    for tag in (b"<w:rPr", b"<w:sectPr"):
        index = inner.find(tag)
        if index != -1:
            position = min(position, index)
    return inner[:position] + jc_tag + inner[position:]


def _set_paragraph_props(
    raw: bytes,
    para_start: int,
    para_end: int,
    *,
    jc: str,
    tab_pos: int | None = None,
) -> tuple[bytes, int]:
    """Set perataan dan tab stop sebuah paragraf.

    Mengembalikan (xml baru, jumlah byte yang berubah).
    """
    open_match = re.search(rb"<w:pPr(?=[ >/])", raw[para_start:para_end])
    if open_match is None:
        tag_end = raw.find(b">", para_start, para_end)
        if tag_end == -1:
            return raw, 0
        insert_at = tag_end + 1
        block = (
            b"<w:pPr>"
            + _build_ppr_props(jc=jc, tab_pos=tab_pos)
            + b"</w:pPr>"
        )
        return raw[:insert_at] + block + raw[insert_at:], len(block)

    ppr_start = para_start + open_match.start()
    tag_end = raw.find(b">", ppr_start, para_end)
    if tag_end == -1:
        return raw, 0
    if raw[tag_end - 1 : tag_end] == b"/":
        block = (
            b"<w:pPr>"
            + _build_ppr_props(jc=jc, tab_pos=tab_pos)
            + b"</w:pPr>"
        )
        tail_start = ppr_start + len(b"<w:pPr/>")
        return raw[:ppr_start] + block + raw[tail_start:], len(block) - len(
            b"<w:pPr/>"
        )

    ppr_close = raw.find(b"</w:pPr>", ppr_start, para_end)
    if ppr_close == -1:
        return raw, 0
    inner = raw[tag_end + 1 : ppr_close]
    new_inner = _merge_ppr_props(inner, jc=jc, tab_pos=tab_pos)
    new_raw = raw[: tag_end + 1] + new_inner + raw[ppr_close:]
    return new_raw, len(new_raw) - len(raw)


def _right_tab_position(doc_raw: bytes) -> int:
    """Posisi tab kanan (twips) dari lebar halaman dikurangi margin kiri/kanan."""
    page_width = None
    for match in re.finditer(rb"<w:pgSz\b([^>]*)>", doc_raw):
        width = re.search(rb'w:w="(\d+)"', match.group(1))
        if width:
            page_width = int(width.group(1))
    left = right = 1134
    for match in re.finditer(rb"<w:pgMar\b([^>]*)>", doc_raw):
        found_left = re.search(rb'w:left="(\d+)"', match.group(1))
        found_right = re.search(rb'w:right="(\d+)"', match.group(1))
        if found_left:
            left = int(found_left.group(1))
        if found_right:
            right = int(found_right.group(1))
    if not page_width:
        page_width = 11906
    return max(1000, page_width - left - right)



def _next_footer_part_name(archive: zipfile.ZipFile) -> str:
    """Nama part footer yang belum terpakai."""
    names = set(archive.namelist())
    index = 1
    while f"word/footer{index}.xml" in names:
        index += 1
    return f"word/footer{index}.xml"


def _register_footer_content_type(archive: zipfile.ZipFile, part_name: str) -> bytes:
    """Daftarkan bagian footer di ``[Content_Types].xml``."""
    raw = archive.read("[Content_Types].xml").decode("utf-8")
    if f'PartName="/{part_name}"' in raw:
        return raw.encode("utf-8")
    override = f'<Override PartName="/{part_name}" ContentType="{_FOOTER_CONTENT_TYPE}"/>'
    if "</Types>" in raw:
        raw = raw.replace("</Types>", f"{override}</Types>", 1)
    return raw.encode("utf-8")


def _attach_footer_reference(doc_raw: bytes, rel_id: str) -> bytes:
    """Sisipkan ``w:footerReference`` ke setiap ``w:sectPr`` pada dokumen."""
    reference = f'<w:footerReference r:id="{rel_id}" w:type="default"/>'
    out = bytearray(doc_raw)
    inserts: list[int] = []
    for match in re.finditer(rb"<w:sectPr(?=[ >])", doc_raw):
        tag_end = doc_raw.find(b">", match.start())
        if tag_end == -1:
            continue
        inserts.append(tag_end + 1)
    for position in reversed(inserts):
        out[position:position] = reference.encode("utf-8")
    return bytes(out)


def insert_qr_in_footer(
    docx_bytes: bytes,
    image_bytes: bytes,
    *,
    width_px: int = 72,
    height_px: int = 72,
    timestamp_text: str = "",
) -> bytes:
    """Sisipkan gambar QR ke footer dokumen, di kanan bawah halaman.

    QR verifikasi dicetak di footer **setiap** halaman: timestamp cetak
    berada di margin kiri dan QR di margin kanan. Template yang footer-nya
    sudah ada dipakai apa adanya; template tanpa footer (mis. logbook)
    mendapat bagian footer baru berisi teks timestamp dan QR.

    Args:
        docx_bytes: isi berkas DOCX.
        image_bytes: isi gambar QR (PNG).
        width_px: lebar gambar dalam piksel.
        height_px: tinggi gambar dalam piksel.
        timestamp_text: teks timestamp yang dipakai bila footer harus dibuat
            baru. Bila footer sudah ada, teks di dalam footer dibiarkan
            apa adanya (diisi lewat placeholder ``<<Timestamp>>``).

    Returns:
        Bytes DOCX yang sudah berisi QR di footer.
    """
    if not image_bytes:
        return docx_bytes

    with _open_archive(docx_bytes) as archive:
        footer_part = _resolve_footer_part(archive)
        media_index = _next_media_index(archive)
        media_name = f"image{media_index}.png"
        cx, cy = _emu_from_px(width_px, height_px)
        doc_pr_id = 9001 + media_index
        doc_raw = archive.read("word/document.xml")
        tab_pos = _right_tab_position(doc_raw)

        replacements: dict[str, bytes] = {}
        extra: dict[str, bytes] = {}

        if footer_part is None:
            footer_part = _next_footer_part_name(archive)
            rels_xml = _read_rels(archive, footer_part)
            rels_xml, rel_id = _add_relationship(
                rels_xml, _IMAGE_REL_TYPE, f"media/{media_name}"
            )
            drawing = _drawing_xml(rel_id, cx, cy, doc_pr_id)
            extra[footer_part] = _FOOTER_XML_TEMPLATE.format(
                drawing=drawing, timestamp=_escape(timestamp_text), tab_pos=tab_pos
            ).encode("utf-8")
            extra[_rels_path(footer_part)] = rels_xml.encode("utf-8")

            doc_rels_xml = _read_rels(archive, "word/document.xml")
            doc_rels_xml, footer_rel_id = _add_relationship(
                doc_rels_xml, _FOOTER_REL_TYPE, footer_part.rsplit("/", 1)[-1]
            )
            extra["word/_rels/document.xml.rels"] = doc_rels_xml.encode("utf-8")
            replacements["word/document.xml"] = _attach_footer_reference(
                doc_raw, footer_rel_id
            )
            extra["[Content_Types].xml"] = _register_footer_content_type(
                archive, footer_part
            )
        else:
            rels_xml = _read_rels(archive, footer_part)
            rels_xml, rel_id = _add_relationship(
                rels_xml, _IMAGE_REL_TYPE, f"media/{media_name}"
            )
            drawing = _drawing_xml(rel_id, cx, cy, doc_pr_id)
            raw = archive.read(footer_part)

            anchor = _find_text_run(raw, "<<Timestamp>>")
            if anchor is not None:
                _run_start, para_start, para_end = anchor
            else:
                start = _first_paragraph_body_start(raw)
                if start is None:
                    return docx_bytes
                _run_start, para_start, para_end = start

            # Tab memindahkan QR ke margin kanan; timestamp tetap di kiri.
            run = f"<w:r><w:tab/></w:r><w:r>{drawing}</w:r>".encode()
            aligned, delta = _set_paragraph_props(
                raw, para_start, para_end, jc="left", tab_pos=tab_pos
            )
            insert_at = para_end + delta
            replacements[footer_part] = (
                aligned[:insert_at] + run + aligned[insert_at:]
            )
            extra[_rels_path(footer_part)] = rels_xml.encode("utf-8")

        extra[f"word/media/{media_name}"] = image_bytes
        return _rewrite_archive(archive, replacements, extra=extra)


# ------------------------------------------------------------ konversi PDF


def soffice_binary() -> str | None:
    """Path binary LibreOffice, atau ``None`` bila tidak terpasang."""
    return shutil.which("soffice") or shutil.which("libreoffice")


def is_converter_available() -> bool:
    """Apakah konversi DOCX → PDF tersedia di lingkungan ini."""
    return soffice_binary() is not None


async def convert_to_pdf(docx_bytes: bytes, *, timeout: float = 90.0) -> bytes:
    """Konversi DOCX menjadi PDF memakai LibreOffice headless.

    Raises:
        DocxError: bila LibreOffice tidak tersedia atau konversi gagal.
    """
    binary = soffice_binary()
    if binary is None:
        raise DocxError(
            "LibreOffice tidak tersedia di server sehingga DOCX tidak bisa "
            "dikonversi menjadi PDF."
        )

    workdir = Path(tempfile.mkdtemp(prefix="docx2pdf-"))
    try:
        source = workdir / "template.docx"
        source.write_bytes(docx_bytes)
        # Profil sementara sendiri supaya tidak bentrok dengan konversi lain
        # yang sedang berjalan di container yang sama.
        profile = workdir / "profile"
        cmd = [
            binary,
            "--headless",
            "--norestore",
            "--invisible",
            f"-env:UserInstallation=file://{profile}",
            "--convert-to",
            "pdf",
            "--outdir",
            str(workdir),
            str(source),
        ]
        try:
            process = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
        except OSError as exc:
            raise DocxError(f"Gagal menjalankan LibreOffice: {exc}") from exc

        try:
            _, stderr = await asyncio.wait_for(process.communicate(), timeout=timeout)
        except TimeoutError as exc:
            process.kill()
            await process.wait()
            raise DocxError(
                f"Konversi DOCX ke PDF melewati batas {timeout:.0f} detik."
            ) from exc

        if process.returncode != 0:
            detail = (stderr or b"").decode("utf-8", "replace").strip()
            raise DocxError(
                f"LibreOffice gagal mengonversi DOCX ke PDF ({process.returncode}). {detail}"
            )

        produced = workdir / "template.pdf"
        if not produced.exists():
            raise DocxError("LibreOffice tidak menghasilkan berkas PDF.")
        return produced.read_bytes()
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


def unique_filename(base: str, extension: str = "docx") -> str:
    """Nama berkas unik untuk template yang diunggah."""
    stem = Path(base).stem or "template"
    safe = re.sub(r"[^A-Za-z0-9_-]+", "-", stem).strip("-") or "template"
    return f"{safe}-{uuid.uuid4().hex[:8]}.{extension}"


__all__ = [
    "DocxError",
    "DocxPlaceholders",
    "MAX_DOCX_BYTES",
    "PLACEHOLDER_RE",
    "append_image",
    "apply_values",
    "convert_to_pdf",
    "harden_pagination",
    "insert_image_at_placeholder",
    "insert_qr_in_footer",
    "is_converter_available",
    "scan_placeholders",
    "soffice_binary",
    "strip_watermark_outlines",
    "unique_filename",
    "validate_docx",
]
