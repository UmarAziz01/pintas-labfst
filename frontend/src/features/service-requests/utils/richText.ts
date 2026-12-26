/**
 * @features/service-requests/utils/richText
 *
 * Utilitas teks berformat untuk editor pertanyaan.
 *
 * Backend menyimpan deskripsi & kalimat pertanyaan sebagai HTML sederhana
 * (tebal, miring, garis bawah, daftar). Sebelum ditampilkan, HTML dibersihkan
 * supaya hanya tag yang diizinkan yang tetap ada — cermin aturan
 * `sanitize_rich_text` di `backend/app/modules/service_requests/form_fields.py`.
 */

const ALLOWED_TAGS = new Set([
  "b",
  "strong",
  "i",
  "em",
  "u",
  "br",
  "ul",
  "ol",
  "li",
  "p",
])

function cleanNode(node: Element): void {
  for (const child of Array.from(node.children)) {
    const tag = child.tagName.toLowerCase()
    if (!ALLOWED_TAGS.has(tag)) {
      const grandChildren = Array.from(child.childNodes)
      child.replaceWith(...grandChildren)
      for (const grandChild of grandChildren) {
        if (grandChild.nodeType === 1) cleanNode(grandChild as Element)
      }
      continue
    }
    for (const attr of Array.from(child.attributes)) child.removeAttribute(attr.name)
    cleanNode(child)
  }
}

/** Buang semua tag di luar daftar yang diizinkan. */
export function sanitizeRichText(value: string): string {
  if (!value) return ""
  if (typeof DOMParser === "undefined") return value
  const parsed = new DOMParser().parseFromString(`<div>${value}</div>`, "text/html")
  const root = parsed.body.firstElementChild
  if (!root) return ""
  cleanNode(root)
  return root.innerHTML.trim()
}

/** Teks polos dari HTML — untuk daftar ringkas dan pesan galat. */
export function stripHtml(value: string): string {
  if (!value) return ""
  if (typeof DOMParser === "undefined") return value.replace(/<[^>]*>/g, "")
  const parsed = new DOMParser().parseFromString(`<div>${value}</div>`, "text/html")
  return (parsed.body.textContent ?? "").replace(/\s+/g, " ").trim()
}
