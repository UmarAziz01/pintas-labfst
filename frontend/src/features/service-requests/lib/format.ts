/**
 * @features/service-requests/lib/format
 *
 * Pemformatan tanggal/wama untuk halaman tracing pengajuan layanan.
 */

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
]

/** Format tanggal ISO (`2026-12-08`) menjadi `08 Des 2026`. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "-"
  const date = value.length > 10 ? new Date(value) : new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return `${String(date.getDate()).padStart(2, "0")} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

/** Format timestamp ISO menjadi `08 Des 2026, 14:30`. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "-"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
  return `${formatDate(value)}, ${time}`
}

/** Gabung jam mulai & selesai menjadi `08:00 - 10:00`. */
export function formatTimeRange(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  if (!start && !end) return "-"
  if (start && end) return `${start} - ${end}`
  return (start ?? end) as string
}
