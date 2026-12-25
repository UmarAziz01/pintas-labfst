/**
 * @features/public-verify/lib/calendar
 *
 * Helper tanggal untuk kalender publik (grid bulanan & mingguan).
 *
 * Semua perhitungan dilakukan dalam UTC agar tidak bergeser saat zona
 * waktu browser berbeda. Tanggal kalender cukup presisi hari, jadi memakai
 * UTC throughout aman dan konsisten dengan `event.date` dari backend
 * yang berupa string `YYYY-MM-DD`.
 */

const DAY_MS = 86_400_000

export const BULAN_PENDEK = [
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

export const HARI_SINGKAT = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"]
export const HARI_PENUH = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
]
export const BULAN = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
]

/** Ubah komponen tanggal lokal menjadi `Date` UTC (hari ke-0 basis). */
export function toDate(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m, d))
}

/** Tanggal hari ini dalam bentuk UTC (menyamakan bagian tanggal lokal). */
export function todayUTC(): Date {
  const now = new Date()
  return toDate(now.getFullYear(), now.getMonth(), now.getDate())
}

/** Format `Date` menjadi `YYYY-MM-DD`. */
export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** Angka hari dalam sepekan dengan Senin sebagai hari pertama (0). */
function mondayIndex(d: Date): number {
  return (d.getUTCDay() + 6) % 7
}

/** Geser `Date` sejumlah hari (bolak-balik bila negatif). */
export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS)
}

/** Tanggal hari Senin pada minggu yang memuat `d`. */
export function startOfWeek(d: Date): Date {
  return addDays(d, -mondayIndex(d))
}

/** Awal bulan dari `d` (hari 1). */
export function startOfMonth(d: Date): Date {
  return toDate(d.getUTCFullYear(), d.getUTCMonth(), 1)
}

/** Akhir bulan dari `d` (hari terakhir). */
export function endOfMonth(d: Date): Date {
  return toDate(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)
}

/** Geser `d` sejumlah bulan, tetap memotong hari ke-31/etc. */
export function addMonths(d: Date, months: number): Date {
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth() + months
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return toDate(y, m, Math.min(d.getUTCDate(), lastDay))
}

export function addWeeks(d: Date, weeks: number): Date {
  return addDays(d, weeks * 7)
}

/** Label bulan + tahun, mis. "Desember 2026". */
export function monthLabel(d: Date): string {
  return `${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

/** Label rentang minggu, mis. "8 – 14 Desember 2026". */
export function weekLabel(anchor: Date): string {
  const start = startOfWeek(anchor)
  const end = addDays(start, 6)
  const samaBulan = start.getUTCMonth() === end.getUTCMonth()
  return samaBulan
    ? `${start.getUTCDate()} – ${end.getUTCDate()} ${BULAN[end.getUTCMonth()]} ${end.getUTCFullYear()}`
    : `${start.getUTCDate()} ${BULAN[start.getUTCMonth()]} – ${end.getUTCDate()} ${BULAN[end.getUTCMonth()]} ${end.getUTCFullYear()}`
}

/** Label hari tunggal, mis. "Rabu, 16-12-2026". */
export function dayLabel(d: Date): string {
  const hari = HARI_PENUH[(d.getUTCDay() + 6) % 7]
  return `${hari}, ${d.getUTCDate()}-${BULAN_PENDEK[d.getUTCMonth()]}-${d.getUTCFullYear()}`
}

/**
 * Grid bulan 6 x 7 hari (Senin–Minggu) dalam bentuk datar. Sel di luar bulan
 * tetap ikut ditampilkan supaya calendar terasa utuh.
 */
export function monthGrid(anchor: Date): Date[] {
  const first = startOfMonth(anchor)
  let cursor = startOfWeek(first)
  const days: Date[] = []
  for (let i = 0; i < 42; i++) {
    days.push(cursor)
    cursor = addDays(cursor, 1)
  }
  return days
}

/** Tujuh hari (Senin–Minggu) pada minggu yang memuat `anchor`. */
export function weekDays(anchor: Date): Date[] {
  const start = startOfWeek(anchor)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

/** Nama hari singkat (Sen–Min) sesuai indeks hari dalam grid. */
export function shortDay(index: number): string {
  return HARI_SINGKAT[index]
}

/**
 * Jam event kalender, mis. "08:00".
 *
 * Backend mengirim dua bentuk: booking memakai ISO tanpa zona
 * (`2026-12-17T08:00:00`, waktu lokal tenant) sedangkan blokir memakai ISO
 * dengan zona. Timestamp tanpa zona tidak boleh dikonversi lewat `Date`
 * karena akan bergeser mengikuti zona browser — jamnya diambil langsung.
 */
export function jamEvent(value: string | null | undefined): string {
  if (!value) return "-"
  const naive = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(value)
  if (naive) return naive[2]
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "-"
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date)
}
