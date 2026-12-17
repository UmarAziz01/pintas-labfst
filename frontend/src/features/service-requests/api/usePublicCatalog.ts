/**
 * @features/service-requests/api/usePublicCatalog
 *
 * Hook React Query untuk endpoint publik yang dipakai form pengajuan tanpa
 * login: daftar ruang, daftar alat/bahan, dan daftar verifikator.
 *
 * Endpoint admin (/rooms, /assets/items) tidak bisa dipakai di sini karena
 * mewajibkan login — pemohon anonim harus memakai versi publik.
 */

import { useQuery } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"

export interface PublicRoom {
  id: string
  code: string
  name: string
  room_type: string
  capacity: number | null
  is_bookable: boolean
}

export interface PublicAssetItem {
  id: string
  code: string | null
  name: string
  pool: string
  unit_name: string | null
  available_qty: number
  tracking_mode: string
}

export interface PublicVerifier {
  id: string
  name: string
  email: string
  role_code: string
}

export interface OneClickApprovalInfo {
  action: "approve" | "reject"
  expires_at: string
  ticket_code: string
  letter_no: string
  service_label: string
  applicant_name: string
  title: string
  scheduled_date: string | null
  scheduled_time: string | null
  room_name: string | null
  items_summary: string | null
  approval_status: string
}

export function usePublicRooms() {
  return useQuery({
    queryKey: queryKeys.public.rooms(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicRoom[] }>("/public/rooms")
      return resp.data.data
    },
    staleTime: 5 * 60_000,
  })
}

export function usePublicAssetItems(pool?: string | null) {
  return useQuery({
    queryKey: queryKeys.public.assetItems(pool),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicAssetItem[] }>(
        "/public/assets/items",
        { params: { pool: pool || undefined } },
      )
      return resp.data.data
    },
    staleTime: 60_000,
  })
}

export function usePublicVerifiers() {
  return useQuery({
    queryKey: queryKeys.public.verifiers(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicVerifier[] }>("/public/verifiers")
      return resp.data.data
    },
    staleTime: 10 * 60_000,
  })
}

export function useOneClickApprovalInfo(token: string | null) {
  return useQuery({
    queryKey: queryKeys.public.approvalInfo(token),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: OneClickApprovalInfo }>(
        "/public/approvals/one-click",
        { params: { token } },
      )
      return resp.data.data
    },
    enabled: Boolean(token),
    retry: false,
  })
}
