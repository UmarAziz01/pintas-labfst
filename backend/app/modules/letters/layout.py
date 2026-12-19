"""Generator template DOCX dari layout drag-and-drop.

Layout disimpan sebagai JSON di dalam ``LetterTypeVersion.docx_mappings``
dengan kunci ``layout`` sehingga tidak perlu migrasi database. Semua
koordinat memakai satuan **titik (point)**, dengan titik asal di pojok kiri
atas halaman.

Modul ini mengubah layout menjadi berkas DOCX memakai *floating frame*
(``w:framePr``) supaya posisi tiap elemen sama persis dengan yang digambar
di kanvas desainer, lalu dirender LibreOffice seperti template DOCX lain.

Dua hal penting dari percobaan rendering:

1. Body dokumen **wajib** diakhiri satu paragraf kosong (bukan frame).
   Tanpa paragraf itu LibreOffice sempat memindahkan frame yang berada di
   tengah halaman ke atas halaman, tepat saat footer ditambahkan.
2. ``w:framePr`` harus memakai ``w:hRule="atLeast"`` supaya teks panjang
   tidak terpotong, dan ``w:wrap="around"`` supaya teks membungkus di dalam
   lebar frame.
"""

from __future__ import annotations

import io
import re
import zipfile
from collections.abc import Mapping
from typing import Any

TWIPS_PER_POINT = 20
EMU_PER_POINT = 12700

#: Ukuran halaman yang bisa dipilih, dalam titik.
PAGE_PRESETS: dict[str, tuple[float, float]] = {
    "A4": (595.28, 841.89),
    "LETTER": (612.0, 792.0),
    "LEGAL": (612.0, 1008.0),
    "F4": (595.28, 935.43),
}

#: Jenis elemen yang bisa dipakai di kanvas desainer.
LAYOUT_ELEMENT_TYPES = ("text", "placeholder", "image", "signature", "line", "vline")

#: Slot tanda tangan yang dikenali modul surat.
SIGNATURE_SLOT_LABELS = {
    "dosen": "TTD Dosen",
    "kalab": "TTD Kalab",
}

MAX_ELEMENTS = 400
MAX_TEXT_LENGTH = 4000

_ALIGN_VALUES = {
    "left": "left",
    "center": "center",
    "right": "right",
    "justify": "both",
}

_PLACEHOLDER_RE = re.compile(r"<<\s*([^<>]{1,120}?)\s*>>")
_HEX_COLOR_RE = re.compile(r"^#?([0-9a-fA-F]{6})$")


def default_layout() -> dict[str, Any]:
    """Layout kosong A4 dengan margin standar 2 cm."""
    width, height = PAGE_PRESETS["A4"]
    margin = 56.7
    return {
        "page": {
            "size": "A4",
            "orientation": "portrait",
            "marginTop": margin,
            "marginRight": margin,
            "marginBottom": margin,
            "marginLeft": margin,
        },
        "elements": [],
        "pageWidth": width,
        "pageHeight": height,
    }


def _as_float(value: Any, fallback: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return fallback
    if number != number or number in (float("inf"), float("-inf")):  # NaN/inf
        return fallback
    return number


def _as_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "on"}
    return bool(value)


def _as_text(value: Any, limit: int = MAX_TEXT_LENGTH) -> str:
    if value is None:
        return ""
    return str(value)[:limit]


def _hex_color(value: Any, fallback: str = "000000") -> str:
    match = _HEX_COLOR_RE.match(str(value or ""))
    return match.group(1).upper() if match else fallback


def page_dimensions(layout: Mapping[str, Any]) -> tuple[float, float]:
    """Lebar × tinggi halaman dalam titik, mengikuti orientasi."""
    page = layout.get("page") or {}
    size = str(page.get("size") or "A4").upper()
    width, height = PAGE_PRESETS.get(size, PAGE_PRESETS["A4"])
    if str(page.get("orientation") or "portrait").lower() == "landscape":
        width, height = height, width
    return width, height


def normalize_layout(raw: Mapping[str, Any] | None) -> dict[str, Any]:
    """Bersihkan dan batasi layout yang dikirim klien.

    Nilai di luar batas di-*clamp* ke area halaman supaya generator tidak
    menghasilkan frame yang terpotong atau memakai koordinat negatif.
    """
    source = raw if isinstance(raw, Mapping) else {}
    page = source.get("page") if isinstance(source.get("page"), Mapping) else {}

    size = str(page.get("size") or "A4").upper()
    if size not in PAGE_PRESETS:
        size = "A4"
    orientation = (
        "landscape"
        if str(page.get("orientation") or "portrait").lower() == "landscape"
        else "portrait"
    )
    width, height = PAGE_PRESETS[size]
    if orientation == "landscape":
        width, height = height, width

    margin_top = min(max(_as_float(page.get("marginTop"), 56.7), 0.0), 200.0)
    margin_right = min(max(_as_float(page.get("marginRight"), 56.7), 0.0), 200.0)
    margin_bottom = min(max(_as_float(page.get("marginBottom"), 56.7), 0.0), 200.0)
    margin_left = min(max(_as_float(page.get("marginLeft"), 56.7), 0.0), 200.0)

    elements: list[dict[str, Any]] = []
    raw_elements = source.get("elements")
    if isinstance(raw_elements, list):
        for index, item in enumerate(raw_elements[:MAX_ELEMENTS]):
            if not isinstance(item, Mapping):
                continue
            element_type = str(item.get("type") or "text").lower()
            if element_type not in LAYOUT_ELEMENT_TYPES:
                continue
            x = min(max(_as_float(item.get("x"), margin_left), 0.0), width)
            y = min(max(_as_float(item.get("y"), margin_top), 0.0), height)
            # Garis boleh setipis 1 pt supaya posisinya tetap presisi.
            min_width = 1.0 if element_type in ("line", "vline") else 8.0
            min_height = 1.0 if element_type in ("line", "vline") else 6.0
            element_width = min(
                max(_as_float(item.get("width"), 120.0), min_width),
                max(width - x, min_width),
            )
            element_height = min(
                max(_as_float(item.get("height"), 18.0), min_height),
                max(height - y, min_height),
            )
            elements.append(
                {
                    "id": _as_text(item.get("id"), 64) or f"el_{index + 1}",
                    "type": element_type,
                    "x": round(x, 2),
                    "y": round(y, 2),
                    "width": round(element_width, 2),
                    "height": round(element_height, 2),
                    "text": _as_text(item.get("text")),
                    "placeholder": _as_text(item.get("placeholder"), 120),
                    "slot": _as_text(item.get("slot"), 40).lower(),
                    "objectId": _as_text(item.get("objectId"), 64),
                    "fontSize": min(max(_as_float(item.get("fontSize"), 11.0), 4.0), 96.0),
                    "bold": _as_bool(item.get("bold")),
                    "italic": _as_bool(item.get("italic")),
                    "underline": _as_bool(item.get("underline")),
                    "align": (
                        str(item.get("align")).lower()
                        if str(item.get("align")).lower() in _ALIGN_VALUES
                        else "left"
                    ),
                    "fontFamily": _as_text(item.get("fontFamily"), 80) or "Times New Roman",
                    "color": _hex_color(item.get("color")),
                }
            )

    return {
        "page": {
            "size": size,
            "orientation": orientation,
            "marginTop": round(margin_top, 2),
            "marginRight": round(margin_right, 2),
            "marginBottom": round(margin_bottom, 2),
            "marginLeft": round(margin_left, 2),
        },
        "elements": elements,
        "pageWidth": round(width, 2),
        "pageHeight": round(height, 2),
    }


# --------------------------------------------------------------- XML helper


def _escape(text: str) -> str:
    """Loloskan karakter XML."""
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def _twips(value: float) -> int:
    return max(1, round(value * TWIPS_PER_POINT))


def _half_points(value: float) -> int:
    """Ukuran font dalam ``w:sz`` memakai satuan half-point."""
    return max(2, round(value * 2))


def _font_name(value: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9 \-]", "", value or "").strip()
    return cleaned or "Times New Roman"


def _run_properties(element: Mapping[str, Any], *, size_pt: float | None = None) -> str:
    parts = [
        '<w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:cs="{font}"/>'.format(
            font=_escape(_font_name(str(element.get("fontFamily") or "")))
        )
    ]
    if element.get("bold"):
        parts.append("<w:b/>")
    if element.get("italic"):
        parts.append("<w:i/>")
    if element.get("underline"):
        parts.append('<w:u w:val="single"/>')
    size = _half_points(element.get("fontSize") if size_pt is None else size_pt)
    parts.append(f'<w:sz w:val="{size}"/>')
    parts.append(f'<w:szCs w:val="{size}"/>')
    color = _hex_color(element.get("color"))
    parts.append(f'<w:color w:val="{color}"/>')
    return "<w:rPr>" + "".join(parts) + "</w:rPr>"


def _frame_properties(
    element: Mapping[str, Any], *, wrap: str, h_rule: str = "atLeast"
) -> str:
    return (
        '<w:framePr w:w="{w}" w:h="{h}" w:hRule="{rule}" '
        'w:hAnchor="page" w:vAnchor="page" w:x="{x}" w:y="{y}" w:wrap="{wrap}"/>'
    ).format(
        w=_twips(element.get("width") or 120),
        h=_twips(element.get("height") or 18),
        rule=h_rule,
        x=_twips(element.get("x") or 0),
        y=_twips(element.get("y") or 0),
        wrap=wrap,
    )


def _text_runs(text: str, run_props: str) -> str:
    """Bangun run berisi teks; baris baru menjadi ``w:br``."""
    lines = text.split("\n")
    chunks: list[str] = []
    for index, line in enumerate(lines):
        if index:
            chunks.append("<w:br/>")
        if line:
            chunks.append(f'<w:t xml:space="preserve">{_escape(line)}</w:t>')
    if not chunks:
        return ""
    return f"<w:r>{run_props}{''.join(chunks)}</w:r>"


def _image_drawing(rel_id: str, width_pt: float, height_pt: float, doc_pr_id: int) -> str:
    cx = max(1, round(width_pt * EMU_PER_POINT))
    cy = max(1, round(height_pt * EMU_PER_POINT))
    return (
        "<w:drawing>"
        '<wp:inline distT="0" distB="0" distL="0" distR="0">'
        f'<wp:extent cx="{cx}" cy="{cy}"/>'
        '<wp:effectExtent l="0" t="0" r="0" b="0"/>'
        f'<wp:docPr id="{doc_pr_id}" name="Gambar {doc_pr_id}"/>'
        "<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect=\"1\"/></wp:cNvGraphicFramePr>"
        "<a:graphic>"
        '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        "<pic:pic>"
        f'<pic:nvPicPr><pic:cNvPr id="{doc_pr_id}" name="Gambar {doc_pr_id}.png"/>'
        "<pic:cNvPicPr/></pic:nvPicPr>"
        f'<pic:blipFill><a:blip r:embed="{rel_id}"/>'
        "<a:stretch><a:fillRect/></a:stretch></pic:blipFill>"
        f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>'
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'
        "</pic:pic>"
        "</a:graphicData></a:graphic>"
        "</wp:inline>"
        "</w:drawing>"
    )


def _element_text(element: Mapping[str, Any]) -> str:
    """Teks yang dicetak sebuah elemen."""
    element_type = str(element.get("type") or "text")
    if element_type == "placeholder":
        name = str(element.get("placeholder") or "").strip()
        return f"<<{name}>>" if name else ""
    if element_type == "signature":
        slot = str(element.get("slot") or "").lower()
        label = SIGNATURE_SLOT_LABELS.get(slot, str(element.get("placeholder") or "").strip())
        return f"<<{label}>>" if label else ""
    return str(element.get("text") or "")


# --------------------------------------------------------------- generator


def build_docx_from_layout(
    layout: Mapping[str, Any],
    *,
    images: Mapping[str, bytes] | None = None,
) -> bytes:
    """Ubah layout menjadi berkas DOCX.

    Args:
        layout: layout mentah; akan dinormalisasi lebih dulu.
        images: peta ``object_id`` → byte gambar untuk elemen bertipe gambar.

    Returns:
        Isi berkas DOCX (zip OOXML).
    """
    normalized = normalize_layout(layout)
    page = normalized["page"]
    images = images or {}

    media: dict[str, bytes] = {}
    document_rels: list[tuple[str, str]] = []  # (rel_id, target)
    body_parts: list[str] = []
    doc_pr_id = 1001

    for element in normalized["elements"]:
        element_type = str(element.get("type") or "text")
        run_props = _run_properties(element)

        if element_type == "image":
            object_id = str(element.get("objectId") or "")
            data = images.get(object_id)
            if not data:
                continue
            media_name = f"image{len(media) + 1}.png"
            media[media_name] = data
            rel_id = f"rId{len(document_rels) + 2}"
            document_rels.append((rel_id, f"media/{media_name}"))
            drawing = _image_drawing(
                rel_id,
                float(element.get("width") or 60),
                float(element.get("height") or 30),
                doc_pr_id,
            )
            doc_pr_id += 1
            body_parts.append(
                "<w:p><w:pPr>{frame}<w:spacing w:after=\"0\" w:line=\"240\" w:lineRule=\"auto\"/>"
                '<w:jc w:val="center"/></w:pPr>'
                "<w:r>{drawing}</w:r></w:p>".format(
                    frame=_frame_properties(element, wrap="none"), drawing=drawing
                )
            )
            continue

        if element_type == "line":
            # Garis horizontal digambar sebagai border bawah paragraf kosong
            # setinggi 1 pt supaya garis tepat menempel di ``y + height``.
            body_parts.append(
                "<w:p><w:pPr>{frame}"
                '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="0" w:color="{color}"/></w:pBdr>'
                '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>'
                '<w:jc w:val="left"/>{run_props}</w:pPr></w:p>'.format(
                    frame=_frame_properties(element, wrap="none"),
                    color=_hex_color(element.get("color")),
                    run_props=_run_properties(element, size_pt=1.0),
                )
            )
            continue

        if element_type == "vline":
            # Garis vertikal digambar sebagai border kiri paragraf kosong.
            # Tinggi frame dikunci (``exact``) supaya panjang garis sesuai.
            body_parts.append(
                "<w:p><w:pPr>{frame}"
                '<w:pBdr><w:left w:val="single" w:sz="6" w:space="0" w:color="{color}"/></w:pBdr>'
                '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>'
                '<w:jc w:val="left"/>{run_props}</w:pPr></w:p>'.format(
                    frame=_frame_properties(element, wrap="none", h_rule="exact"),
                    color=_hex_color(element.get("color")),
                    run_props=_run_properties(element, size_pt=1.0),
                )
            )
            continue

        text = _element_text(element)
        if not text.strip():
            continue
        body_parts.append(
            "<w:p><w:pPr>{frame}"
            '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>'
            '<w:jc w:val="{align}"/>{run_props}</w:pPr>{runs}</w:p>'.format(
                frame=_frame_properties(element, wrap="around"),
                align=_ALIGN_VALUES.get(str(element.get("align")), "left"),
                run_props=run_props,
                runs=_text_runs(text, run_props),
            )
        )

    # Paragraf kosong penutup: tanpa ini LibreOffice sempat menggeser frame
    # ke atas halaman ketika footer ditambahkan.
    body_parts.append("<w:p/>")

    sect_pr = (
        '<w:sectPr><w:pgSz w:w="{w}" w:h="{h}"{orient}/>'
        '<w:pgMar w:top="{mt}" w:right="{mr}" w:bottom="{mb}" w:left="{ml}" '
        'w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>'
    ).format(
        w=_twips(normalized["pageWidth"]),
        h=_twips(normalized["pageHeight"]),
        orient=' w:orient="landscape"' if page["orientation"] == "landscape" else "",
        mt=_twips(page["marginTop"]),
        mr=_twips(page["marginRight"]),
        mb=_twips(page["marginBottom"]),
        ml=_twips(page["marginLeft"]),
    )

    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
        'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        "<w:body>" + "".join(body_parts) + sect_pr + "</w:body></w:document>"
    )

    content_types = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" '
        'ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
    ]
    if media:
        content_types.append(
            '<Default Extension="png" ContentType="image/png"/>'
        )
    content_types.append(
        '<Override PartName="/word/document.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '<Override PartName="/word/styles.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
        "</Types>"
    )

    package_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
        'Target="word/document.xml"/></Relationships>'
    )

    document_rels_xml = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
        '<Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" '
        'Target="styles.xml"/>',
    ]
    for rel_id, target in document_rels:
        document_rels_xml.append(
            f'<Relationship Id="{rel_id}" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" '
            f'Target="{target}"/>'
        )
    document_rels_xml.append("</Relationships>")

    styles_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:docDefaults><w:rPrDefault><w:rPr>"
        '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>'
        '<w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>'
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal">'
        '<w:name w:val="Normal"/></w:style></w:styles>'
    )

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", "".join(content_types))
        archive.writestr("_rels/.rels", package_rels)
        archive.writestr("word/_rels/document.xml.rels", "".join(document_rels_xml))
        archive.writestr("word/document.xml", document_xml)
        archive.writestr("word/styles.xml", styles_xml)
        for name, data in media.items():
            archive.writestr(f"word/media/{name}", data)
    return buffer.getvalue()


def layout_placeholder_names(layout: Mapping[str, Any] | None) -> list[str]:
    """Nama placeholder yang muncul di dalam layout, urut kemunculan."""
    normalized = normalize_layout(layout)
    names: list[str] = []
    for element in normalized["elements"]:
        text = _element_text(element)
        for match in _PLACEHOLDER_RE.finditer(text):
            name = match.group(1).strip()
            if name and name not in names:
                names.append(name)
    return names
