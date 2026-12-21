/**
 * @features/letters/lib/letterBlocks
 *
 * Model blok untuk template surat.
 *
 * Desainer drag-and-drop menyusun surat sebagai daftar blok, lalu blok
 * diserialisasi menjadi HTML. HTML hasil serialisasi memakai tabel (bukan
 * posisi absolut) karena konverter HTML ke PDF mengabaikan posisi absolut —
 * hanya aliran isi yang bisa dipertahankan.
 *
 * Serialisasi dan parsing saling menggantikan: template bawaan sistem
 * maupun template yang disunting admin bisa dibuka di desainer, dan
 * hasilnya disimpan kembali sebagai HTML.
 */

/** Variabel yang bisa dipakai pada baris isian. */
export const LETTER_VARIABLES: { name: string; label: string }[] = [
  { name: "letter_no", label: "Nomor surat" },
  { name: "issued_date", label: "Tanggal surat" },
  { name: "title", label: "Judul kegiatan" },
  { name: "course", label: "Mata kuliah" },
  { name: "class_name", label: "Kelas" },
  { name: "applicant_name", label: "Nama pemohon" },
  { name: "applicant_id", label: "NIM / NID pemohon" },
  { name: "applicant_org", label: "Program studi / unit" },
  { name: "applicant_email", label: "Email pemohon" },
  { name: "applicant_phone", label: "No. HP pemohon" },
  { name: "verifier_name", label: "Dosen pembimbing / verifikator" },
  { name: "room_name", label: "Ruang laboratorium" },
  { name: "scheduled_date", label: "Tanggal kegiatan" },
  { name: "scheduled_time", label: "Jam kegiatan" },
  { name: "items_summary", label: "Ringkasan alat / bahan" },
  { name: "return_date", label: "Tanggal pengembalian" },
  { name: "members", label: "Anggota tim" },
  { name: "statement", label: "Pernyataan" },
  { name: "ticket_code", label: "Nomor tiket pengajuan" },
]

/** Slot tanda tangan digital sesuai tahap alur persetujuan. */
export const LETTER_SIGNATURE_SLOTS: { name: string; label: string }[] = [
  { name: "pembimbing", label: "Dosen Pembimbing" },
  { name: "kalab", label: "Kepala Laboratorium" },
  { name: "dekan", label: "Dekan / Kaprodi" },
]

/** Satu entri di dalam daftar isian: judul kelompok atau baris isian. */
export type FieldEntry =
  | { kind: "section"; text: string }
  | { kind: "field"; label: string; expr: string }

export type LetterBlock =
  | { id: string; type: "formBox"; title: string }
  | { id: string; type: "heading"; text: string }
  | { id: string; type: "letterNo" }
  | { id: string; type: "fields"; entries: FieldEntry[] }
  | { id: string; type: "paragraph"; html: string }
  | { id: string; type: "signatures"; slots: string[] }
  | { id: string; type: "raw"; html: string }

/** Nama tampilan tiap jenis blok di palet. */
export const BLOCK_LABELS: Record<LetterBlock["type"], string> = {
  formBox: "Kotak Formulir",
  heading: "Judul Surat",
  letterNo: "Nomor Surat",
  fields: "Daftar Isian",
  paragraph: "Paragraf",
  signatures: "Blok Tanda Tangan",
  raw: "Kode HTML",
}

let counter = 0

function nextId(): string {
  counter += 1
  return `blk-${Date.now().toString(36)}-${counter}`
}

/** Blok baru dengan isi bawaan yang masuk akal. */
export function createBlock(type: LetterBlock["type"]): LetterBlock {
  switch (type) {
    case "formBox":
      return { id: nextId(), type, title: "NAMA FORMULIR" }
    case "heading":
      return { id: nextId(), type, text: "JUDUL SURAT" }
    case "letterNo":
      return { id: nextId(), type }
    case "fields":
      return {
        id: nextId(),
        type,
        entries: [{ kind: "field", label: "Nama", expr: "applicant_name or '-'" }],
      }
    case "paragraph":
      return { id: nextId(), type, html: "<p>Isi surat di sini.</p>" }
    case "signatures":
      return { id: nextId(), type, slots: ["pembimbing", "kalab"] }
    default:
      return { id: nextId(), type: "raw", html: "" }
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

/** Tabel kotak formulir: nama form di kiri, data kendali dokumen di kanan. */
function formBoxHtml(title: string): string {
  return (
    '<table class="box" border="1" cellspacing="0" cellpadding="4" width="100%">' +
    "<tr>" +
    '<td class="box-title" align="center"><strong>FORMULIR</strong></td>' +
    '<td class="box-meta" rowspan="2">' +
    'No. Dok. : {{ doc_code or "-" }}<br />' +
    'Berlaku sejak : {{ issued_date or "-" }}<br />' +
    'Revisi : {{ revision or "1" }}<br />' +
    'Halaman : {{ page_label or "1 dari 1" }}' +
    "</td>" +
    "</tr>" +
    "<tr>" +
    `<td class="box-title" align="center"><strong>${escapeHtml(title)}</strong></td>` +
    "</tr>" +
    "</table>"
  )
}

/** Tanda tangan: jabatan, gambar tanda tangan, nama, dan identitas. */
function signatureHtml(slots: string[]): string {
  const cells = slots
    .map((slot) => {
      const label =
        LETTER_SIGNATURE_SLOTS.find((item) => item.name === slot)?.label ?? slot
      return (
        '<td align="center" width="50%">' +
        `<strong>${escapeHtml(label)}</strong>` +
        `<br />{{ttd_${slot}}}` +
        `<br /><strong>{{${slot}_name}}</strong>` +
        `<br />{{${slot}_identifier}}` +
        "<br /></td>"
      )
    })
    .join("")
  return `<table class="sig" width="100%" cellspacing="0" cellpadding="0"><tr>${cells}</tr></table>`
}

/** Tabel daftar isian: judul kelompok dan baris label/nilai. */
function fieldsHtml(entries: FieldEntry[]): string {
  const rows = entries
    .map((entry) => {
      if (entry.kind === "section") {
        return (
          '<tr><td colspan="2">' +
          `<p style="margin:8pt 0 2pt 0"><strong><em>${escapeHtml(entry.text)}</em></strong></p>` +
          "</td></tr>"
        )
      }
      return (
        "<tr>" +
        `<td width="32%"><p style="margin:0">${escapeHtml(entry.label)}</p></td>` +
        `<td><p style="margin:0">: {{ ${entry.expr} }}</p></td>` +
        "</tr>"
      )
    })
    .join("")
  return `<table class="field" width="100%" cellspacing="0" cellpadding="0">${rows}</table>`
}

/** Susun HTML dari daftar blok. */
export function blocksToHtml(blocks: LetterBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case "formBox":
          return formBoxHtml(block.title)
        case "heading":
          return `<h2 style="text-align:center">${escapeHtml(block.text)}</h2>`
        case "letterNo":
          return '<p class="letter-no">No. {{ letter_no or "-" }}</p>'
        case "fields":
          return fieldsHtml(block.entries)
        case "paragraph":
          return block.html
        case "signatures":
          return signatureHtml(block.slots)
        default:
          return block.html
      }
    })
    .join("\n")
}

function textOf(element: Element | null | undefined): string {
  return (element?.textContent ?? "").replace(/\s+/g, " ").trim()
}

/** Ambil ekspresi Jinja dari teks sel, mis. `{{ nama or '-' }}` → `nama or '-'`. */
function parseExpr(value: string): string {
  const match = value.match(/\{\{([\s\S]*?)\}\}/)
  return (match ? match[1] : value).trim() || "applicant_name or '-'"
}

function parseFieldEntries(table: Element): FieldEntry[] {
  const entries: FieldEntry[] = []
  for (const row of Array.from(table.querySelectorAll("tr"))) {
    const cells = Array.from(row.querySelectorAll("td"))
    if (cells.length === 1) {
      const text = textOf(cells[0])
      if (text) entries.push({ kind: "section", text })
      continue
    }
    if (cells.length < 2) continue
    const label = textOf(cells[0])
    const value = textOf(cells[1]).replace(/^:\s*/, "")
    if (!label && !value) continue
    entries.push({ kind: "field", label, expr: parseExpr(value) })
  }
  return entries
}

function parseSignatureSlots(table: Element): string[] {
  const slots: string[] = []
  for (const cell of Array.from(table.querySelectorAll("td"))) {
    const match = cell.innerHTML.match(/\{\{\s*ttd_([A-Za-z0-9_]+)\s*\}\}/)
    if (match) slots.push(match[1])
  }
  return slots
}

/** Ubah HTML menjadi daftar blok untuk disunting di desainer. */
export function htmlToBlocks(html: string): LetterBlock[] {
  const blocks: LetterBlock[] = []
  if (!html.trim()) return blocks

  const doc = new DOMParser().parseFromString(html, "text/html")
  for (const node of Array.from(doc.body.childNodes)) {
    if (node.nodeType !== 1) continue
    const element = node as HTMLElement
    const tag = element.tagName.toLowerCase()

    if (tag === "table" && element.classList.contains("box")) {
      const titles = Array.from(element.querySelectorAll(".box-title"))
        .map((cell) => textOf(cell))
        .filter((value) => value && value.toUpperCase() !== "FORMULIR")
      blocks.push({
        id: nextId(),
        type: "formBox",
        title: titles[0] ?? "NAMA FORMULIR",
      })
      continue
    }
    if (tag === "h2") {
      blocks.push({ id: nextId(), type: "heading", text: textOf(element) })
      continue
    }
    if (tag === "p" && element.classList.contains("letter-no")) {
      blocks.push({ id: nextId(), type: "letterNo" })
      continue
    }
    if (tag === "table" && element.classList.contains("field")) {
      blocks.push({
        id: nextId(),
        type: "fields",
        entries: parseFieldEntries(element),
      })
      continue
    }
    if (tag === "table" && element.classList.contains("sig")) {
      blocks.push({
        id: nextId(),
        type: "signatures",
        slots: parseSignatureSlots(element),
      })
      continue
    }
    if (tag === "p" || tag === "div") {
      blocks.push({ id: nextId(), type: "paragraph", html: element.outerHTML })
      continue
    }
    blocks.push({ id: nextId(), type: "raw", html: element.outerHTML })
  }
  return blocks
}
