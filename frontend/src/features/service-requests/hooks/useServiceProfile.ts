/**
 * @features/service-requests/hooks/useServiceProfile
 *
 * Profil efektif jenis layanan terpilih — sumber kebenaran untuk logika
 * bisnis yang berbeda per kelompok layanan (praktikum, penelitian,
 * peminjaman, lembur, bebas tanggungan).
 *
 * Nilai yang boleh diubah admin per tenant dibaca dari baris jenis layanan;
 * kelompok kerjanya disalakan dari server, lalu jatuh ke tabel statis bila
 * server belum mengirimnya.
 */

import { useMemo } from "react"
import type { ServiceType } from "@/features/service-requests/api/useServiceRequests"
import {
  resolveServiceProfile,
  type ResolvedServiceProfile,
} from "@/features/service-requests/data/serviceProfiles"

/**
 * Profil efektif jenis layanan terpilih.
 *
 * Tanpa jenis layanan terpilih hasilnya kosong: bukan praktikum, bukan bebas
 * tanggungan, dan kegiatan lapangan tidak diizinkan.
 */
export function useServiceProfile(
  type: ServiceType | null | undefined,
): ResolvedServiceProfile {
  return useMemo(() => resolveServiceProfile(type), [type])
}
