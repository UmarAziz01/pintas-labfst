// Minimal RFC-4180-ish CSV utilities (no external deps)
// Handles quoted fields, embedded commas, escaped quotes, CRLF/LF line endings.

export type CsvCell = string | number | boolean | null | undefined

export function toCSV(
  rows: Array<Record<string, unknown>>,
  columns: Array<{ key: string; label: string }>
): string {
  if (rows.length === 0 && columns.length === 0) return ""
  const header = columns.map((c) => csvEscape(String(c.label))).join(",")
  const lines = rows.map((row) =>
    columns
      .map((c) => {
        const v = row[c.key]
        return csvEscape(v == null ? "" : String(v))
      })
      .join(",")
  )
  return [header, ...lines].join("\n")
}

export function templateCSV(
  columns: Array<{ key: string; label: string }>
): string {
  if (columns.length === 0) return ""
  const header = columns.map((c) => csvEscape(String(c.label))).join(",")
  return `${header}\n`
}

export function parseCSV<T extends Record<string, string>>(
  text: string
): T[] {
  const normalized = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n")
  const rows: string[][] = []
  let cur: string[] = []
  let field = ""
  let inQuotes = false

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]
    const next = normalized[i + 1]

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else {
      if (ch === '"') {
        inQuotes = true
      } else if (ch === ",") {
        cur.push(field)
        field = ""
      } else if (ch === "\n") {
        cur.push(field)
        rows.push(cur)
        cur = []
        field = ""
      } else {
        field += ch
      }
    }
  }
  if (field.length > 0 || cur.length > 0) {
    cur.push(field)
    rows.push(cur)
  }

  if (rows.length === 0) return []

  const header = rows[0].map((h) => h.trim())
  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {}
    header.forEach((h, idx) => {
      obj[h] = (cols[idx] ?? "").trim()
    })
    return obj as T
  })
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

export function downloadCSV(filename: string, content: string) {
  const blob = new Blob(["﻿" + content], {
    type: "text/csv;charset=utf-8;",
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function pickFile(accept = ".csv,text/csv"): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = accept
    input.onchange = () => {
      resolve(input.files?.[0] ?? null)
    }
    input.click()
  })
}
