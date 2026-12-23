/**
 * @features/letters/lib/letterTemplateRegions
 *
 * Bagian-bagian template surat dan pengaturannya.
 *
 * Template surat terdiri dari lima bagian. Dua di antaranya terkunci: kop
 * surat dan blok kendali dokumen diisi dari pengaturannya masing-masing
 * sehingga tidak bisa diubah dari editor template. Tiga bagian lain — isi
 * surat, blok tanda tangan elektronik (TTE), dan footer — bebas disunting
 * per template.
 *
 * Pemisahan memakai penanda HTML yang sama dengan sisi server
 * (`app/modules/letters/template_parts.py`) supaya template yang disimpan
 * di backend dan yang disunting di editor tidak berbeda bentuk.
 */

/** Penanda kop surat (terkunci). */
export const LETTERHEAD_ANCHOR = "<!--letterhead-->"
/** Penanda blok kendali dokumen (terkunci). */
export const DOC_CONTROL_ANCHOR = "<!--doc-control-->"
/** Penanda blok tanda tangan elektronik. */
export const TTE_ANCHOR = "<!--tte-->"
/** Penanda footer surat. */
export const FOOTER_ANCHOR = "<!--footer-->"

/** Bagian-bagian template yang disunting admin. */
export interface LetterTemplateParts {
  body: string
  tte: string
  footer: string
}

/** Tabel blok kendali dokumen pada template lama. */
const BOX_TABLE_RE =
  /<table[^>]*class=["'][^"']*\bbox\b[^"']*["'][^>]*>[\s\S]*?<\/table>/i
/** Tabel blok tanda tangan pada template lama. */
const SIG_TABLE_RE =
  /<table[^>]*class=["'][^"']*\bsig\b[^"']*["'][^>]*>[\s\S]*?<\/table>/i
/** Token slot tanda tangan, mis. `{{tte_pembimbing}}` atau `{{ttd_pembimbing}}`. */
const TTE_TOKEN_RE = /\{\{\s*(?:tte|ttd)_([a-z0-9_]+)\s*\}\}/gi

function splitOnce(html: string, marker: string): [string, string] {
  const index = html.indexOf(marker)
  if (index < 0) return [html, ""]
  return [html.slice(0, index), html.slice(index + marker.length)]
}

/** Slot tanda tangan yang dipakai sebuah HTML, berurutan. */
export function parseTteSlots(html: string | null): string[] {
  const slots: string[] = []
  for (const match of (html ?? "").matchAll(TTE_TOKEN_RE)) {
    const slot = match[1].toLowerCase()
    if (slot && !slots.includes(slot)) slots.push(slot)
  }
  return slots
}

/** Token slot tanda tangan, mis. `{{tte_pembimbing}}`. */
export function tteToken(slot: string): string {
  return `{{tte_${slot.trim().toLowerCase()}}}`
}

/**
 * Pecah template menjadi bagian-bagiannya.
 *
 * Template lama (tanpa penanda) tetap bisa dibuka: tabel kendali dokumen
 * dan tabel tanda tangan lamanya dipindahkan ke bagiannya masing-masing.
 */
export function splitLetterTemplate(htmlTemplate: string | null): LetterTemplateParts {
  const html = htmlTemplate ?? ""
  if (!html.includes(TTE_ANCHOR) && !html.includes(FOOTER_ANCHOR)) {
    return splitLegacyTemplate(html)
  }

  let body = ""
  let tte = ""
  let footer = ""
  if (html.includes(TTE_ANCHOR)) {
    const [head, tail] = splitOnce(html, TTE_ANCHOR)
    body = head
    if (tail.includes(FOOTER_ANCHOR)) {
      const [ttePart, footerPart] = splitOnce(tail, FOOTER_ANCHOR)
      tte = ttePart
      footer = footerPart
    } else {
      tte = tail
    }
  } else {
    const [head, footerPart] = splitOnce(html, FOOTER_ANCHOR)
    body = head
    footer = footerPart
  }

  body = body.split(LETTERHEAD_ANCHOR).join("").split(DOC_CONTROL_ANCHOR).join("")
  return { body, tte, footer }
}

function splitLegacyTemplate(html: string): LetterTemplateParts {
  let body = html
  let tte = ""

  body = body.replace(BOX_TABLE_RE, "")
  const sigMatch = body.match(SIG_TABLE_RE)
  if (sigMatch) {
    body = body.replace(SIG_TABLE_RE, "")
    const slots = parseTteSlots(sigMatch[0])
    if (slots.length) tte = defaultTteRegion(slots)
  }

  return { body, tte, footer: "" }
}

/** Susun kembali template utuh dari bagian-bagiannya. */
export function assembleLetterTemplate(parts: LetterTemplateParts): string {
  const chunks = [LETTERHEAD_ANCHOR, DOC_CONTROL_ANCHOR]
  if (parts.body.trim()) chunks.push(parts.body.trim())
  chunks.push(TTE_ANCHOR)
  if (parts.tte.trim()) chunks.push(parts.tte.trim())
  chunks.push(FOOTER_ANCHOR)
  if (parts.footer.trim()) chunks.push(parts.footer.trim())
  return chunks.join("\n")
}

/** Region tanda tangan otomatis: server yang menyusun bloknya. */
export function defaultTteRegion(slots: string[]): string {
  return `<div class="tte-region" data-layout="auto">${slots.map(tteToken).join("")}</div>`
}

// ------------------------------------------------------------------ isian

/** Variabel isian surat yang bisa dipakai pada template. */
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

// ------------------------------------------------------------------ TTE

/** Slot approver yang bisa dipakai pada blok tanda tangan. */
export const TTE_SLOT_CATALOG: {
  slot: string
  role: string
  label: string
}[] = [
  { slot: "pembimbing", role: "Dosen Pembimbing", label: "Diajukan" },
  { slot: "kalab", role: "Kepala Laboratorium", label: "Disetujui" },
  { slot: "dekan", role: "Dekan / Kaprodi", label: "Disetujui" },
  { slot: "laboran", role: "PLP / Laboran", label: "Disetujui" },
  { slot: "aslab", role: "Asisten Laboratorium", label: "Disetujui" },
]

/** Tata letak blok tanda tangan sebuah template. */
export interface TteSettings {
  /** `grid` (CSS grid) atau `flex` (CSS flexbox). */
  display: "grid" | "flex"
  /** Jumlah kolom per baris untuk `grid`. */
  columns: number
  /** Jumlah penandatangan per baris untuk `flex`. */
  per_row: number
  /** Slot approver yang dipakai, berurutan. */
  slots: string[]
  /** Label pembuka per slot, mis. `{ pembimbing: "Diajukan" }`. */
  labels: Record<string, string>
  /** Tempat penandatanganan. */
  place: string
  /** Tanggal penandatanganan. */
  date: string
}

export const DEFAULT_TTE_SETTINGS: TteSettings = {
  display: "grid",
  columns: 2,
  per_row: 2,
  slots: ["pembimbing", "kalab"],
  labels: {},
  place: "Surabaya",
  date: "",
}

/** Baca tata letak TTE dari `template_mappings`. */
export function readTteSettings(
  mappings: Record<string, unknown> | null | undefined,
): TteSettings {
  const raw = (mappings?.tte ?? {}) as Record<string, unknown>
  const count = (value: unknown, fallback: number): number => {
    const parsed = Number(value)
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
  }
  const slots = Array.isArray(raw.slots)
    ? raw.slots.map((slot) => String(slot))
    : []
  const labels =
    raw.labels && typeof raw.labels === "object"
      ? (raw.labels as Record<string, string>)
      : {}
  return {
    display: raw.display === "flex" ? "flex" : "grid",
    columns: count(raw.columns, DEFAULT_TTE_SETTINGS.columns),
    per_row: count(raw.per_row, DEFAULT_TTE_SETTINGS.per_row),
    slots: slots.length ? slots : [...DEFAULT_TTE_SETTINGS.slots],
    labels: { ...labels },
    place: String(raw.place ?? DEFAULT_TTE_SETTINGS.place),
    date: String(raw.date ?? DEFAULT_TTE_SETTINGS.date),
  }
}

/** Simpan tata letak TTE ke dalam `template_mappings`. */
export function writeTteSettings(
  mappings: Record<string, unknown>,
  settings: TteSettings,
): Record<string, unknown> {
  return { ...mappings, tte: { ...settings } }
}

// ------------------------------------------------- kendali dokumen

/** Pengaturan blok kendali dokumen (terkunci di dalam template). */
export interface DocControlSettings {
  title: string
  doc_code: string
  effective_date: string
  revision: string
  pages: string
}

export const DEFAULT_DOC_CONTROL_SETTINGS: DocControlSettings = {
  title: "FORMULIR",
  doc_code: "",
  effective_date: "",
  revision: "1",
  pages: "1 dari 1",
}

/** Baca pengaturan kendali dokumen dari `template_mappings`. */
export function readDocControlSettings(
  mappings: Record<string, unknown> | null | undefined,
): DocControlSettings {
  const raw = (mappings?.doc_control ?? {}) as Record<string, unknown>
  const text = (value: unknown, fallback: string): string => {
    const parsed = String(value ?? "").trim()
    return parsed || fallback
  }
  return {
    title: text(raw.title, DEFAULT_DOC_CONTROL_SETTINGS.title),
    doc_code: text(raw.doc_code, DEFAULT_DOC_CONTROL_SETTINGS.doc_code),
    effective_date: text(
      raw.effective_date,
      DEFAULT_DOC_CONTROL_SETTINGS.effective_date,
    ),
    revision: text(raw.revision, DEFAULT_DOC_CONTROL_SETTINGS.revision),
    pages: text(raw.pages, DEFAULT_DOC_CONTROL_SETTINGS.pages),
  }
}

/** Simpan pengaturan kendali dokumen ke dalam `template_mappings`. */
export function writeDocControlSettings(
  mappings: Record<string, unknown>,
  settings: DocControlSettings,
): Record<string, unknown> {
  return { ...mappings, doc_control: { ...settings } }
}

/** Pratinjau blok kendali dokumen (bagian terkunci di editor). */
export function docControlPreviewHtml(settings: DocControlSettings): string {
  const escape = (value: string): string =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
  return (
    '<table class="box doc-control" border="1" cellspacing="0" cellpadding="4" width="100%">' +
    "<tr>" +
    '<td class="box-title" width="38%" align="center"><strong>FORMULIR</strong></td>' +
    '<td class="box-meta" width="34%" rowspan="2">' +
    `No. Dok. : ${escape(settings.doc_code || "-")}<br />` +
    `Berlaku sejak : ${escape(settings.effective_date || "-")}<br />` +
    `Revisi : ${escape(settings.revision || "1")}<br />` +
    `Halaman : ${escape(settings.pages || "1 dari 1")}` +
    "</td>" +
    '<td class="box-empty" width="28%" rowspan="2"></td>' +
    "</tr>" +
    "<tr>" +
    `<td class="box-title" align="center"><strong>${escape(settings.title)}</strong></td>` +
    "</tr>" +
    "</table>"
  )
}
