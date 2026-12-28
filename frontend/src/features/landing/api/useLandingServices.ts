/**
 * @features/landing/api/useLandingServices
 *
 * Katalog layanan di beranda disusun dari database: jenis layanan aktif,
 * label, dan kategorinya diambil dari `/public/service-types`. Keterangan
 * tambahan (deskripsi singkat dan ketentuan/SOP) tetap memakai naskah statis
 * karena belum ada kolomnya di katalog layanan.
 */

import { useMemo } from "react"
import { usePublicServiceTypes } from "@/features/service-requests/api/useServiceRequests"
import {
  SERVICE_CATALOG,
  type ServiceCatalogEntry,
} from "@/features/service-requests/data/serviceCatalog"
import {
  EXTERNAL_SERVICES,
  INTERNAL_SERVICES,
} from "@/features/landing/data/pintasLandingData"

export type LandingServiceCategory = "Internal" | "Eksternal"

export interface LandingService {
  slug: string
  title: string
  desc: string
  sop: string
  category: LandingServiceCategory
}

const STATIC_DETAIL = new Map<string, { desc: string; sop: string }>(
  [...INTERNAL_SERVICES, ...EXTERNAL_SERVICES].map((service) => [
    service.slug,
    { desc: service.desc, sop: service.sop },
  ]),
)

const STATIC_FALLBACK: LandingService[] = [
  ...INTERNAL_SERVICES.map((s) => ({
    slug: s.slug,
    title: s.title,
    desc: s.desc,
    sop: s.sop,
    category: "Internal" as const,
  })),
  ...EXTERNAL_SERVICES.map((s) => ({
    slug: s.slug,
    title: s.title,
    desc: s.desc,
    sop: s.sop,
    category: "Eksternal" as const,
  })),
]

function catalogEntryFor(code: string, subType: string | null) {
  return (
    SERVICE_CATALOG.find(
      (entry) => entry.code === code && (entry.subType ?? null) === (subType ?? null),
    ) ?? null
  )
}

export function useLandingServices() {
  const { data, isLoading } = usePublicServiceTypes()

  const services = useMemo<LandingService[]>(() => {
    const rows = (data ?? []).filter((row) => row.is_active)
    if (!rows.length) return STATIC_FALLBACK

    return rows.map((row) => {
      const entry: ServiceCatalogEntry | null = catalogEntryFor(row.code, row.sub_type)
      const detail = entry ? STATIC_DETAIL.get(entry.slug) : undefined
      return {
        slug: entry?.slug ?? row.code.toLowerCase(),
        title: row.label || entry?.title || row.code,
        desc: detail?.desc ?? entry?.description ?? "",
        sop: detail?.sop ?? "",
        category:
          row.category === "external" ? ("Eksternal" as const) : ("Internal" as const),
      }
    })
  }, [data])

  return { services, isLoading }
}
