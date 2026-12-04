import { useMutation, useQuery } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"

export interface HealthServiceEntry {
  status: string
  latency_ms?: number
  error?: string
  [key: string]: unknown
}

export interface HealthResult {
  status: string
  services: Record<string, HealthServiceEntry>
}

export function useSystemHealth() {
  return useQuery({
    queryKey: queryKeys.health(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: HealthResult }>("/health")
      return resp.data.data
    },
    refetchInterval: 60_000,
  })
}

export function usePublicCalendar(filters?: { room_id?: string; prodi_id?: string }) {
  return useQuery({
    queryKey: queryKeys.public.calendar(undefined, filters),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: { events: unknown[]; filters: Record<string, unknown> } }>(
        "/public/calendar",
        { params: filters },
      )
      return resp.data.data
    },
  })
}

export function useVerifyLetterQr(qrToken: string) {
  return useQuery({
    queryKey: queryKeys.public.verifyLetter(qrToken),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: Record<string, unknown> }>(
        `/public/letters/verify/${encodeURIComponent(qrToken)}`,
      )
      return resp.data.data
    },
    enabled: Boolean(qrToken),
  })
}

export function useOneClickApproval() {
  return useMutation({
    mutationFn: async (payload: { token: string; action: "approve" | "reject"; note?: string }) => {
      const resp = await apiClient.post<{ data: Record<string, unknown> }>(
        "/public/approvals/one-click",
        payload,
      )
      return resp.data.data
    },
  })
}
