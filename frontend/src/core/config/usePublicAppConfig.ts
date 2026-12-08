/**
 * @core/config/usePublicAppConfig
 *
 * Branding & konten halaman login yang diambil dari backend
 * (`GET /public/app-config`). Endpoint ini publik — tidak butuh login —
 * sehingga halaman login/register bisa menampilkan nama aplikasi, favicon,
 * galeri, dan logo marquee sesuai konfigurasi terbaru.
 *
 * Nilai dari backend selalu menggantikan default hardcoded di frontend,
 * tetapi frontend tetap punya default sendiri sebagai cadangan bila
 * endpoint tidak bisa dijangkau.
 */

import { useQuery } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"

export interface PublicGallerySlide {
  src: string
  alt?: string
  caption?: string
}

export interface PublicLogoItem {
  src: string
  alt?: string
}

export interface PublicAppConfig {
  scope: "platform" | "tenant"
  app: {
    name: string
    version: string
    description: string
    favicon_url: string
    logo_url: string
    og_image: string
    primary_color: string
    url: string
  }
  auth: {
    gallery_slides: PublicGallerySlide[]
    logo_marquee: PublicLogoItem[]
    logo_marquee_duration: number
  }
}

export function usePublicAppConfig() {
  return useQuery({
    queryKey: ["public", "app-config"],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicAppConfig }>("/public/app-config")
      return resp.data.data
    },
    staleTime: 5 * 60_000,
    retry: 1,
  })
}
