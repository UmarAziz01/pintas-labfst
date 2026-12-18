"""Unit test modul pembaca & penyunting template DOCX.

Cakupan:

* ``validate_docx`` menolak berkas yang bukan DOCX,
* ``scan_placeholders`` menemukan placeholder di dokumen, header, dan footer,
  termasuk placeholder yang terpotong antar-run,
* ``apply_values`` mengisi placeholder tanpa mengubah bagian lain berkas
  (style, gambar latar, header, footer tetap utuh byte-nya),
* ``insert_image_at_placeholder`` menyisipkan gambar dan relasinya,
* ``docx_mapping`` menurunkan skema formulir dari placeholder,
* ``docx_templates`` memuat enam template bawaan dan placeholder-nya cocok
  dengan pemetaan otomatis.

Test tidak butuh LibreOffice maupun database.
"""

from __future__ import annotations

import io
import zipfile

import pytest
from app.modules.letters.docx_mapping import (
    auto_detect_mappings,
    build_form_schema,
    classify_placeholder,
    slugify_key,
    values_for_placeholders,
)
from app.modules.letters.docx_templates import (
    DOCX_LETTER_TYPE_SPECS,
    read_template,
    spec_for_code,
)
from app.modules.letters.docx_tools import (
    DocxError,
    apply_values,
    harden_pagination,
    insert_image_at_placeholder,
    scan_placeholders,
    strip_watermark_outlines,
    validate_docx,
)

# ------------------------------------------------------------- fixture DOCX

_CONTENT_TYPES = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n'
    '  <Default Extension="xml" ContentType="application/xml"/>\n'
    '  <Default Extension="png" ContentType="image/png"/>\n'
    '  <Override PartName="/word/document.xml" ContentType="application/vnd.'
    'openxmlformats-officedocument.wordprocessingml.document.main+xml"/>\n'
    '  <Override PartName="/word/header1.xml" ContentType="application/vnd.'
    'openxmlformats-officedocument.wordprocessingml.header+xml"/>\n'
    '  <Override PartName="/word/footer1.xml" ContentType="application/vnd.'
    'openxmlformats-officedocument.wordprocessingml.footer+xml"/>\n'
    "</Types>"
)

_ROOT_RELS = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/'
    'relationships">\n'
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/'
    'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>\n'
    "</Relationships>"
)

_DOC_RELS = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/'
    'relationships">\n'
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/'
    'officeDocument/2006/relationships/styles" Target="styles.xml"/>\n'
    "</Relationships>"
)

_STYLES = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
</w:styles>"""

#: Dua placeholder dalam satu run — dipakai untuk menguji penggantian ganda.
_RUN_NOMOR = (
    '<w:r><w:t xml:space="preserve">Nomor: &lt;&lt;Nomor Surat&gt;&gt; / '
    "&lt;&lt;Nomor Surat&gt;&gt;</w:t></w:r>"
)

#: Prefix namespace Word yang realistis (w14 + mc:Ignorable).
_DOCUMENT = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
 xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"
 xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"
 mc:Ignorable="w14">
  <w:body>
    <w:p w14:paraId="11111111" w14:textId="11111111">
      <w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Surat Izin Penelitian</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t xml:space="preserve">Nama: </w:t></w:r>
      <w:r><w:t xml:space="preserve">&lt;&lt;</w:t></w:r>
      <w:r><w:rPr><w:i/></w:rPr><w:t>Nama Lengkap</w:t></w:r>
      <w:r><w:t xml:space="preserve">&gt;&gt;</w:t></w:r>
    </w:p>
    <w:p>
      {_RUN_NOMOR}
    </w:p>
    <w:p>
      <w:r><w:t xml:space="preserve">QR: &lt;&lt;QR Verifikasi&gt;&gt;</w:t></w:r>
    </w:p>
  </w:body>
</w:document>"""

_HEADER = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:t>Laboratorium &lt;&lt;Laboratorium&gt;&gt;</w:t></w:r></w:p>
</w:hdr>"""

_FOOTER = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:t>Halaman &lt;&lt;Nomor Surat&gt;&gt;</w:t></w:r></w:p>
</w:ftr>"""

#: PNG 1×1 transparan — cukup untuk menguji penyisipan gambar.
_TINY_PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d494844520000000100000001080600000"
    "01f15c4890000000a49444154789c6360000002000100ffff0300000600"
    "0557bfabd40000000049454e44ae426082"
)


def build_docx(
    *,
    document: str = _DOCUMENT,
    header: str = _HEADER,
    footer: str = _FOOTER,
    extra: dict[str, bytes] | None = None,
) -> bytes:
    """Rakit DOCX minimal yang valid."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", _CONTENT_TYPES)
        archive.writestr("_rels/.rels", _ROOT_RELS)
        archive.writestr("word/document.xml", document)
        archive.writestr("word/_rels/document.xml.rels", _DOC_RELS)
        archive.writestr("word/styles.xml", _STYLES)
        archive.writestr("word/header1.xml", header)
        archive.writestr("word/footer1.xml", footer)
        for name, payload in (extra or {}).items():
            archive.writestr(name, payload)
    return buffer.getvalue()


def read_part(docx_bytes: bytes, name: str) -> bytes:
    """Baca satu bagian dari arsip DOCX."""
    with zipfile.ZipFile(io.BytesIO(docx_bytes)) as archive:
        return archive.read(name)


def part_names(docx_bytes: bytes) -> set[str]:
    """Daftar nama berkas di dalam arsip DOCX."""
    with zipfile.ZipFile(io.BytesIO(docx_bytes)) as archive:
        return set(archive.namelist())


# --------------------------------------------------------------- validasi


def test_validate_docx_menolak_berkas_bukan_zip():
    with pytest.raises(DocxError):
        validate_docx(b"ini bukan zip")


def test_validate_docx_menolak_zip_tanpa_document_xml():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("[Content_Types].xml", _CONTENT_TYPES)
    with pytest.raises(DocxError):
        validate_docx(buffer.getvalue())


def test_validate_docx_menolak_ekstensi_bukan_docx():
    with pytest.raises(DocxError):
        validate_docx(build_docx(), filename="surat.pdf")


def test_validate_docx_menerima_dokumen_valid():
    validate_docx(build_docx(), filename="surat.docx")


# ------------------------------------------------------------ pemindaian


def test_scan_placeholders_menemukan_di_semua_bagian():
    result = scan_placeholders(build_docx())
    assert "Nama Lengkap" in result.names
    assert "Nomor Surat" in result.names
    assert "QR Verifikasi" in result.names
    assert "Laboratorium" in result.names
    # «Nomor Surat» muncul di document.xml dan footer1.xml.
    assert result.names["Nomor Surat"] == 3


def test_scan_placeholders_mengenali_placeholder_terpotong_antar_run():
    result = scan_placeholders(build_docx())
    assert "Nama Lengkap" in result.names
    occurrence = next(
        item for item in result.occurrences if item.name == "Nama Lengkap"
    )
    assert occurrence.part == "word/document.xml"
    assert "<<Nama Lengkap>>" in occurrence.raw


def test_scan_placeholders_menolak_berkas_rusak():
    with pytest.raises(DocxError):
        scan_placeholders(b"bukan zip")


# ------------------------------------------------------------ penggantian


def test_apply_values_mengisi_placeholder_dan_membuang_tanda():
    filled, counts = apply_values(build_docx(), {"Nama Lengkap": "Budi Santoso"})

    document = read_part(filled, "word/document.xml").decode("utf-8")
    assert "Budi Santoso" in document
    assert "&lt;&lt;Nama Lengkap&gt;&gt;" not in document
    assert counts == {"Nama Lengkap": 1}


def test_apply_values_mengisi_semua_kemunculan_placeholder():
    filled, counts = apply_values(build_docx(), {"Nomor Surat": "001/ABC/2026"})

    assert counts == {"Nomor Surat": 3}
    document = read_part(filled, "word/document.xml").decode("utf-8")
    footer = read_part(filled, "word/footer1.xml").decode("utf-8")
    assert document.count("001/ABC/2026") == 2
    assert "001/ABC/2026" in footer


def test_apply_values_tidak_mengubah_bagian_lain_berkas():
    original = build_docx()
    filled, _ = apply_values(original, {"Nama Lengkap": "Budi Santoso"})

    # Style, header, dan footer tidak boleh tersentuh.
    assert read_part(filled, "word/styles.xml") == read_part(original, "word/styles.xml")
    assert read_part(filled, "word/header1.xml") == read_part(original, "word/header1.xml")
    # Atribut w14:paraId harus utuh (tidak di-serialize ulang).
    document = read_part(filled, "word/document.xml").decode("utf-8")
    assert 'w14:paraId="11111111"' in document
    assert 'mc:Ignorable="w14"' in document


def test_apply_values_membiarkan_placeholder_tak_berubah():
    filled, counts = apply_values(build_docx(), {"Nama Lengkap": "Budi"})
    assert counts == {"Nama Lengkap": 1}
    document = read_part(filled, "word/document.xml").decode("utf-8")
    # Placeholder lain tidak boleh ikut terisi.
    assert "&lt;&lt;QR Verifikasi&gt;&gt;" in document


def test_apply_values_placeholder_tidak_ada_tidak_mengubah_berkas():
    original = build_docx()
    filled, counts = apply_values(original, {"Tidak Ada": "x"})
    assert counts == {}
    assert read_part(filled, "word/document.xml") == read_part(original, "word/document.xml")


# ------------------------------------------------------- sisipkan gambar


def test_insert_image_at_placeholder_mengganti_tanda_dengan_gambar():
    filled = insert_image_at_placeholder(
        build_docx(), "QR Verifikasi", _TINY_PNG, width_px=100, height_px=100
    )

    document = read_part(filled, "word/document.xml").decode("utf-8")
    assert "&lt;&lt;QR Verifikasi&gt;&gt;" not in document
    assert "<w:drawing>" in document

    rels = read_part(filled, "word/_rels/document.xml.rels").decode("utf-8")
    assert "relationships/image" in rels
    assert any(name.startswith("word/media/") for name in part_names(filled))


def test_insert_image_tidak_mengubah_berkas_bila_placeholder_tidak_ada():
    original = build_docx()
    filled = insert_image_at_placeholder(original, "Tidak Ada", _TINY_PNG)
    assert read_part(filled, "word/document.xml") == read_part(original, "word/document.xml")


# --------------------------------------------------------- pemetaan field
#: DOCX dengan baris tabel yang boleh terpotong antarhalaman.
_SPLITTABLE_ROWS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:tbl>
      <w:tblPr/>
      <w:tr>
        <w:trPr><w:cantSplit w:val="0"/></w:trPr>
        <w:tc><w:p><w:r><w:t>Kop surat</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:trPr><w:cantSplit w:val="0"/></w:trPr>
        <w:tc><w:p><w:r><w:t>Isi</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:p><w:pPr><w:keepNext w:val="0"/></w:pPr><w:r><w:t>Paragraf</w:t></w:r></w:p>
  </w:body>
</w:document>"""


def test_harden_pagination_menaktifkan_pemotongan_baris():
    """Baris tabel tidak boleh terpotong antarhalaman."""
    patched = harden_pagination(build_docx(document=_SPLITTABLE_ROWS))
    document = read_part(patched, "word/document.xml").decode("utf-8")
    assert '<w:cantSplit w:val="0"/>' not in document
    assert document.count('<w:cantSplit w:val="1"/>') == 2
    assert '<w:keepNext w:val="0"/>' not in document
    assert '<w:keepNext w:val="1"/>' in document


def test_harden_pagination_tidak_mengubah_berkas_yang_sudah_aman():
    """Dokumen tanpa atribut pemotongan baris tidak ikut berubah."""
    original = build_docx()
    assert harden_pagination(original) == original


def test_harden_pagination_mempertahankan_bagian_lain():
    original = build_docx(document=_SPLITTABLE_ROWS)
    patched = harden_pagination(original)
    assert read_part(patched, "word/styles.xml") == read_part(original, "word/styles.xml")
    assert read_part(patched, "word/header1.xml") == read_part(original, "word/header1.xml")


# ------------------------------------------------------------- watermark

_WATERMARK_HEADER = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
       xmlns:v="urn:schemas-microsoft-com:vml"
       xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:p><w:r><w:pict>
    <v:shape id="WordPictureWatermark1" style="position:absolute;width:451pt;height:524pt"
             type="#_x0000_t75">
      <v:imagedata r:id="rId1" o:title="watermark.png"/>
    </v:shape>
  </w:pict></w:r></w:p>
</w:hdr>"""


def test_strip_watermark_outlines_mematikan_garis_tep_watermark():
    """Bentuk VML watermark gambar tidak boleh digambar bergaris oleh LibreOffice."""
    original = build_docx(header=_WATERMARK_HEADER)
    patched = strip_watermark_outlines(original)
    header = read_part(patched, "word/header1.xml").decode("utf-8")
    assert 'stroked="f"' in header
    assert "<v:imagedata" in header


def test_strip_watermark_outlines_tidak_mengubah_buku_tanpa_watermark():
    original = build_docx()
    assert strip_watermark_outlines(original) == original


def test_strip_watermark_outlines_mempertahankan_bagian_lain():
    original = build_docx(header=_WATERMARK_HEADER)
    patched = strip_watermark_outlines(original)
    assert read_part(patched, "word/styles.xml") == read_part(original, "word/styles.xml")
    assert read_part(patched, "word/document.xml") == read_part(original, "word/document.xml")


# --------------------------------------------------------- pemetaan field

def test_slugify_key():
    assert slugify_key("Nama Lengkap & NIM") == "nama_lengkap_nim"
    assert slugify_key("  Judul  Penelitian  ") == "judul_penelitian"
    assert slugify_key("!!!") == "field"


def test_classify_placeholder():
    assert classify_placeholder("Nomor Surat") == "system"
    assert classify_placeholder("TTD Dosen") == "signature"
    assert classify_placeholder("Nama Pemohon") == "input"


def test_auto_detect_mappings_memisahkan_field_dan_sistem():
    mappings = auto_detect_mappings(
        ["Nama Lengkap", "Nomor Surat", "TTD Dosen", "Judul Penelitian"]
    )
    keys = [item["key"] for item in mappings["fields"]]
    assert keys == ["nama_lengkap", "judul_penelitian"]
    assert mappings["system"] == {"Nomor Surat": "letter_no"}
    assert mappings["signatures"] == {"TTD Dosen": "dosen"}


def test_build_form_schema_menandai_field_wajib():
    mappings = auto_detect_mappings(["Nama Lengkap", "Keterangan"])
    mappings["fields"][1]["required"] = False
    schema = build_form_schema(mappings)

    assert schema["required"] == ["nama_lengkap"]
    assert schema["properties"]["nama_lengkap"]["title"] == "Nama Lengkap"


def test_values_for_placeholders_menggabungkan_isi_dan_nilai_sistem():
    mappings = auto_detect_mappings(["Nama Lengkap", "Nomor Surat"])
    values = values_for_placeholders(
        mappings,
        body_data={"nama_lengkap": "Budi"},
        system_values={"letter_no": "001/ABC/2026"},
    )
    assert values == {
        "Nama Lengkap": "Budi",
        "Nomor Surat": "001/ABC/2026",
    }


# ------------------------------------------------- template bawaan sistem


def test_enam_template_bawaan_tersedia_dan_valid():
    assert len(DOCX_LETTER_TYPE_SPECS) == 6
    for spec in DOCX_LETTER_TYPE_SPECS:
        data = read_template(spec.filename)
        validate_docx(data, filename=spec.filename)


def test_spec_for_code():
    assert spec_for_code("surat_izin_praktikum").filename == "Izin Praktikum.docx"
    assert spec_for_code("TIDAK ADA") is None


def test_template_bawaan_punya_placeholder_yang_cocok():
    for spec in DOCX_LETTER_TYPE_SPECS:
        placeholders = scan_placeholders(read_template(spec.filename))
        mappings = auto_detect_mappings(list(placeholders.names.keys()))
        # Setiap placeholder harus dikenal: field, sistem, atau tanda tangan.
        accounted = len(mappings["fields"]) + len(mappings["system"]) + len(
            mappings["signatures"]
        )
        assert accounted == len(placeholders.names), spec.code
