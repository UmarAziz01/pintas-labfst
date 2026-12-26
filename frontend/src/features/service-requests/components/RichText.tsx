import { sanitizeRichText } from "@/features/service-requests/utils/richText"

/**
 * Teks berformat dari konfigurasi admin.
 *
 * Isinya sudah dibersihkan backend (hanya tag tebal, miring, garis bawah,
 * dan daftar yang diizinkan), dan dibersihkan lagi di sisi pemohon.
 */
export function RichText({ html, className }: { html: string; className?: string }) {
  if (!html) return null
  return (
    <span
      className={className}
      dangerouslySetInnerHTML={{ __html: sanitizeRichText(html) }}
    />
  )
}
