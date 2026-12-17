/**
 * @features/service-requests/lib/format
 *
 * Format tanggal dan waktu untuk portal Pintas Lab FST.
 * - Tanggal saja : "Kamis, 17-12-2026"
 * - Dengan jam   : "Kamis, 17-12-2026 14:30 WIB"
 */

export type ZonaWaktu = "WIB" | "WITA" | "WIT"

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"]

const ZONA_IANA: Record<ZonaWaktu, string> = {
  WIB: "Asia/Jakarta",
  WITA: "Asia/Makassar",
  WIT: "Asia/Jayapura",
}

const pad = (n: number) => String(n).padStart(2, "0")

/** Tanggal saja dari `YYYY-MM-DD`, tanpa konversi zona waktu. */
function formatTanggalSaja(y: number, m: number, d: number): string {
  const hari = HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${hari}, ${pad(d)}-${pad(m)}-${y}`
}

/**
 * Format tanggal. Input `YYYY-MM-DD` ditampilkan apa adanya.
 * Input ISO datetime dikonversi ke zona waktu yang dipilih.
 */
export function formatDate(value: string | null | undefined, zona: ZonaWaktu = "WIB"): string {
  if (!value) return "-"

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (dateOnly) {
    return formatTanggalSaja(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]))
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_IANA[zona],
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)

  return formatTanggalSaja(get("year"), get("month"), get("day"))
}

/** Format timestamp menjadi `Kamis, 17-12-2026 14:30 WIB`. */
export function formatDateTime(value: string | null | undefined, zona: ZonaWaktu = "WIB"): string {
  if (!value) return "-"

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_IANA[zona],
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00"

  const tanggal = formatTanggalSaja(Number(get("year")), Number(get("month")), Number(get("day")))
  return `${tanggal} ${get("hour")}:${get("minute")} ${zona}`
}

/** Jam saja dari timestamp ISO, misalnya `14:30`. */
export function formatTime(value: string | null | undefined, zona: ZonaWaktu = "WIB"): string {
  if (!value) return "-"

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: ZONA_IANA[zona],
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date)
}

/** Rentang jam, misalnya `08:00 - 10:00 WIB`. */
export function formatTimeRange(
  start: string | null | undefined,
  end: string | null | undefined,
  zona: ZonaWaktu = "WIB",
): string {
  if (!start && !end) return "-"
  if (start && end) return `${formatTime(start, zona)} - ${formatTime(end, zona)} ${zona}`
  return `${formatTime(start ?? end, zona)} ${zona}`
}