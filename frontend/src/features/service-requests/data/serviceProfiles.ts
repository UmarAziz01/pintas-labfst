/**
 * @features/service-requests/data/serviceProfiles
 *
 * Profil jenis layanan — cermin dari
 * `backend/app/modules/service_requests/service_profiles.py`.
 *
 * Kelompok kerja dan sifat yang melekat pada kode layanan (kegiatan lapangan)
 * dikirim server lewat `group` dan `allows_field_location` pada tiap jenis
 * layanan. Tabel statis di bawah adalah cadangan untuk kode yang belum
 * membawa kelompoknya — mis. saat katalog diambil dari daftar statis.
 *
 * Nilai yang boleh diubah admin per tenant (batas hari pengajuan, alokasi
 * stok, urutan blok isian) tetap dibaca dari baris jenis layanannya, bukan
 * dari tabel ini.
 */

import type { ServiceType } from "@/features/service-requests/api/useServiceRequests"

/** Kelompok kerja layanan. */
export const SERVICE_GROUPS = {
  PRACTICUM: "praktikum",
  RESEARCH: "penelitian",
  LOAN: "peminjaman",
  OVERTIME: "lembur",
  CLEARANCE: "clearance",
} as const

export type ServiceGroup = (typeof SERVICE_GROUPS)[keyof typeof SERVICE_GROUPS]

/** Sifat melekat pada kode layanan. */
export interface ServiceProfile {
  /** Kelompok kerja layanan. */
  group: ServiceGroup
  /** Ruangan boleh diisi "Lapangan / Outdoor" — untuk kegiatan di luar lab. */
  allowsFieldLocation: boolean
}

/** Kode layanan → sifat melekatnya. */
const SERVICE_PROFILES: Record<string, ServiceProfile> = {
  P: { group: SERVICE_GROUPS.PRACTICUM, allowsFieldLocation: false },
  PM: { group: SERVICE_GROUPS.RESEARCH, allowsFieldLocation: false },
  PMK: { group: SERVICE_GROUPS.RESEARCH, allowsFieldLocation: false },
  PD: { group: SERVICE_GROUPS.RESEARCH, allowsFieldLocation: false },
  K: { group: SERVICE_GROUPS.LOAN, allowsFieldLocation: false },
  PAL: { group: SERVICE_GROUPS.LOAN, allowsFieldLocation: true },
  L: { group: SERVICE_GROUPS.OVERTIME, allowsFieldLocation: false },
  LK: { group: SERVICE_GROUPS.OVERTIME, allowsFieldLocation: false },
  BL: { group: SERVICE_GROUPS.CLEARANCE, allowsFieldLocation: false },
  "Z-P-EKS": { group: SERVICE_GROUPS.PRACTICUM, allowsFieldLocation: false },
  "Z-L-EKS": { group: SERVICE_GROUPS.RESEARCH, allowsFieldLocation: false },
  "Z-UJI": { group: SERVICE_GROUPS.RESEARCH, allowsFieldLocation: false },
  "Z-PAL-EKS": { group: SERVICE_GROUPS.LOAN, allowsFieldLocation: true },
}

/** Profil statis untuk sebuah kode layanan (null bila kodenya tak dikenal). */
export function profileForCode(code: string | null | undefined): ServiceProfile | null {
  if (!code) return null
  return SERVICE_PROFILES[code.trim().toUpperCase()] ?? null
}

/** Apakah kode layanan ini termasuk kelompok praktikum. */
export function isPracticumCode(code: string | null | undefined): boolean {
  return profileForCode(code)?.group === SERVICE_GROUPS.PRACTICUM
}

/** Apakah kode layanan ini termasuk kelompok surat bebas tanggungan. */
export function isClearanceCode(code: string | null | undefined): boolean {
  return profileForCode(code)?.group === SERVICE_GROUPS.CLEARANCE
}

/** Profil efektif sebuah jenis layanan. */
export interface ResolvedServiceProfile {
  /** Kelompok kerja layanan (null bila kodenya tak dikenal). */
  group: ServiceGroup | null
  /** Layanan termasuk kelompok praktikum. */
  isPracticum: boolean
  /** Layanan termasuk kelompok surat bebas tanggungan. */
  isClearance: boolean
  /** Kegiatan boleh berlangsung di luar laboratorium. */
  isFieldActivity: boolean
}

/**
 * Profil efektif dari baris jenis layanan — kelompok diambil dari server,
 * lalu jatuh ke tabel statis bila server belum mengirimnya.
 */
export function resolveServiceProfile(
  type: ServiceType | null | undefined,
): ResolvedServiceProfile {
  const fallback = profileForCode(type?.code)
  const group = (type?.group as ServiceGroup | null | undefined) ?? fallback?.group ?? null
  const allowsFieldLocation =
    type?.allows_field_location ?? fallback?.allowsFieldLocation ?? false
  return {
    group,
    isPracticum: group === SERVICE_GROUPS.PRACTICUM,
    isClearance: group === SERVICE_GROUPS.CLEARANCE,
    isFieldActivity: allowsFieldLocation,
  }
}
