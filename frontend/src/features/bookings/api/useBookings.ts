/**
 * @features/bookings/api/useBookings
 *
 * Hook React Query untuk peminjaman ruang & alat: daftar tiket, ringkasan
 * status, detail, serta aksi serah terima, pengembalian, dan pembatalan.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"

export type BookingStatus = "reserved" | "active" | "completed" | "cancelled"
export type HandoverStatus = "not_required" | "pending" | "taken"
export type ReturnStatus = "not_returned" | "returned_complete" | "returned_incomplete"
export type LiabilityStatus = "none" | "pending" | "complete"
export type ResourceType = "room" | "asset_unit" | "stock"
export type ConditionStatus = "good" | "light_damage" | "heavy_damage" | "lost"

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  reserved: "Dipesan",
  active: "Dipakai",
  completed: "Selesai",
  cancelled: "Dibatalkan",
}

export const HANDOVER_STATUS_LABEL: Record<HandoverStatus, string> = {
  not_required: "Tidak Diperlukan",
  pending: "Belum Diserah-terimakan",
  taken: "Sudah Diserah-terimakan",
}

export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
  not_returned: "Belum Dikembalikan",
  returned_complete: "Lengkap",
  returned_incomplete: "Tidak Lengkap",
}

export const LIABILITY_STATUS_LABEL: Record<LiabilityStatus, string> = {
  none: "Tidak Ada",
  pending: "Belum Selesai",
  complete: "Selesai",
}

export interface Booking {
  id: string
  code: string
  title: string
  purpose: string | null
  status: BookingStatus
  room_id: string | null
  room_name: string | null
  org_unit_id: string | null
  org_unit_name: string | null
  requester_user_id: string | null
  applicant_name: string
  applicant_id: string | null
  applicant_email: string | null
  applicant_phone: string | null
  scheduled_start: string
  scheduled_end: string
  handover_status: HandoverStatus
  handed_over_at: string | null
  handover_note: string | null
  return_status: ReturnStatus
  returned_at: string | null
  return_note: string | null
  liability_status: LiabilityStatus
  liability_note: string | null
  practicum_module_id: string | null
  auto_description: boolean
  notes: string | null
  created_at: string | null
  updated_at: string | null
}

export interface BookingResource {
  id: string
  booking_id: string
  resource_type: ResourceType
  room_id: string | null
  asset_unit_id: string | null
  asset_item_id: string | null
  asset_stock_id: string | null
  item_name: string
  item_code: string | null
  quantity: number | null
  starts_at: string
  ends_at: string
  status: string
  condition_required: ConditionStatus | null
  condition_on_return: ConditionStatus | null
  handover_status: HandoverStatus
  handover_note: string | null
  handed_over_at: string | null
  return_completeness: ReturnStatus
  returned_at: string | null
  returned_qty: number | null
  notes: string | null
}

export interface BookingRevision {
  id: string
  booking_id: string
  resource_id: string | null
  action: string
  item_name: string
  quantity: number | null
  note: string | null
  created_by: string | null
  created_by_name: string | null
  created_at: string | null
}

export interface BookingDetail extends Booking {
  resources: BookingResource[]
  revisions: BookingRevision[]
}

export interface BookingSummary {
  total: number
  by_status: Partial<Record<BookingStatus, number>>
  by_liability: Partial<Record<LiabilityStatus, number>>
}

export interface BookingListMeta {
  page: number
  per_page: number
  total: number
  total_pages: number
}

export interface BookingFilters {
  status?: BookingStatus | null
  handoverStatus?: HandoverStatus | null
  returnStatus?: ReturnStatus | null
  liabilityStatus?: LiabilityStatus | null
  roomId?: string | null
  search?: string
  page?: number
  perPage?: number
  enabled?: boolean
}

export interface BookingResourceInput {
  resource_type: ResourceType
  room_id?: string | null
  asset_unit_id?: string | null
  quantity?: number
  condition_required?: ConditionStatus | null
  notes?: string | null
}

export interface BookingCreateInput {
  title: string
  purpose?: string | null
  room_id?: string | null
  applicant_name: string
  applicant_id?: string | null
  applicant_email?: string | null
  applicant_phone?: string | null
  scheduled_start: string
  scheduled_end: string
  notes?: string | null
  resources?: BookingResourceInput[]
}

export interface BookingHandoverInput {
  note?: string | null
  items?: { resource_id: string; condition?: ConditionStatus | null; note?: string | null }[]
}

export interface BookingReturnInput {
  note?: string | null
  liability_status?: LiabilityStatus | null
  liability_note?: string | null
  items?: {
    resource_id: string
    condition?: ConditionStatus | null
    returned_qty?: number | null
    note?: string | null
  }[]
}

function unwrap<T>(response: { data: { data: T } }): T {
  return response.data.data
}

// ------------------------------------------------------------------ queries

export function useBookings(filters: BookingFilters = {}) {
  const params: Record<string, string | number> = {}
  if (filters.status) params.status = filters.status
  if (filters.handoverStatus) params.handover_status = filters.handoverStatus
  if (filters.returnStatus) params.return_status = filters.returnStatus
  if (filters.liabilityStatus) params.liability_status = filters.liabilityStatus
  if (filters.roomId) params.room_id = filters.roomId
  if (filters.search) params.search = filters.search
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 20

  return useQuery({
    queryKey: queryKeys.bookings.list(filters),
    queryFn: async () => {
      const resp = await apiClient.get("/bookings", { params })
      return {
        items: unwrap<Booking[]>(resp),
        meta: (resp.data.meta ?? null) as BookingListMeta | null,
      }
    },
    enabled: filters.enabled ?? true,
  })
}

export function useBookingSummary(enabled = true) {
  return useQuery({
    queryKey: queryKeys.bookings.summary(),
    queryFn: async () => unwrap<BookingSummary>(await apiClient.get("/bookings/summary")),
    enabled,
  })
}

export function useBookingDetail(id: string | null) {
  return useQuery({
    queryKey: queryKeys.bookings.detail(id),
    queryFn: async () => unwrap<BookingDetail>(await apiClient.get(`/bookings/${id}`)),
    enabled: Boolean(id),
  })
}

// ---------------------------------------------------------------- mutations

export function useCreateBooking() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: BookingCreateInput) =>
      unwrap<BookingDetail>(await apiClient.post("/bookings", input)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.all() })
    },
  })
}

export function useBookingHandover() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: BookingHandoverInput }) =>
      unwrap<BookingDetail>(await apiClient.post(`/bookings/${id}/handover`, payload)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.all() })
    },
  })
}

export function useBookingReturn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: BookingReturnInput }) =>
      unwrap<BookingDetail>(await apiClient.post(`/bookings/${id}/return`, payload)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.all() })
    },
  })
}

export function useBookingCancel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string | null }) =>
      unwrap<BookingDetail>(await apiClient.post(`/bookings/${id}/cancel`, { reason })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.all() })
    },
  })
}
