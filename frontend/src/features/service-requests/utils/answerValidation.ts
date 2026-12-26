import type { FieldMeta } from "@/features/service-requests/data/formFields"
import { stripHtml } from "@/features/service-requests/utils/richText"

/** Berkas yang sudah diunggah dan dirujuk lewat id objek penyimpanan. */
export interface UploadedFileAnswer {
  object_id: string
  filename: string
  content_type: string
  size_bytes: number
}

/** Nilai jawaban untuk satu pertanyaan tambahan. */
export type CustomAnswer = string | string[] | UploadedFileAnswer[]

function isEmpty(value: CustomAnswer | undefined): boolean {
  if (value === undefined || value === null) return true
  if (typeof value === "string") return value.trim() === ""
  return value.length === 0
}

/**
 * Periksa satu jawaban terhadap aturan yang ditetapkan admin.
 *
 * Mengembalikan pesan galat, atau `null` bila jawabannya diterima.
 */
export function validateAnswer(
  question: FieldMeta,
  value: CustomAnswer | undefined,
): string | null {
  const rules = question.validation ?? {}
  const label = stripHtml(question.label) || "Jawaban ini"

  if (isEmpty(value)) {
    return question.required ? `${label} wajib diisi.` : null
  }

  if (question.type === "text" || question.type === "longtext") {
    const text = String(value).trim()
    if (rules.min_length !== undefined && text.length < rules.min_length) {
      return `${label} minimal ${rules.min_length} karakter.`
    }
    if (rules.max_length !== undefined && text.length > rules.max_length) {
      return `${label} maksimal ${rules.max_length} karakter.`
    }
    if (rules.pattern) {
      try {
        if (!new RegExp(rules.pattern).test(text)) {
          return `${label} tidak sesuai pola yang diminta.`
        }
      } catch {
        // Pola tidak valid — dilewati di sisi pemohon.
      }
    }
  }

  if (question.type === "number") {
    const number = Number(value)
    if (!Number.isFinite(number)) return `${label} harus berupa angka.`
    if (rules.min !== undefined && number < rules.min) {
      return `${label} minimal bernilai ${rules.min}.`
    }
    if (rules.max !== undefined && number > rules.max) {
      return `${label} maksimal bernilai ${rules.max}.`
    }
  }

  if (question.type === "choice") {
    const options = question.options ?? []
    if (options.length && !options.includes(String(value))) {
      return `${label} harus salah satu dari: ${options.join(", ")}.`
    }
  }

  if (question.type === "multi") {
    const list = Array.isArray(value) ? (value as string[]) : []
    const options = question.options ?? []
    const invalid = list.filter((item) => options.length && !options.includes(item))
    if (invalid.length) {
      return `${label} memuat pilihan yang tidak tersedia: ${invalid.join(", ")}.`
    }
    if (rules.max_choices !== undefined && list.length > rules.max_choices) {
      return `${label} maksimal ${rules.max_choices} pilihan.`
    }
  }

  if (question.type === "file") {
    const list = (Array.isArray(value) ? value : []) as UploadedFileAnswer[]
    const maxFiles = rules.max_files ?? 1
    if (list.length > maxFiles) return `${label} maksimal ${maxFiles} berkas.`
    const allowed = rules.allowed_mime ?? []
    if (allowed.length) {
      const invalid = list.find((file) => {
        const extension = file.filename.split(".").pop()?.toLowerCase() ?? ""
        return !allowed.includes(extension)
      })
      if (invalid) {
        return `${label} hanya menerima format: ${allowed.map((e) => `.${e}`).join(", ")}.`
      }
    }
  }

  return null
}

/** Pesan galat untuk seluruh pertanyaan tambahan sebuah layanan. */
export function validateAnswers(
  questions: FieldMeta[],
  answers: Record<string, CustomAnswer>,
): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const question of questions) {
    const message = validateAnswer(question, answers[question.key])
    if (message) errors[question.key] = message
  }
  return errors
}
