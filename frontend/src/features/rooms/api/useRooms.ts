/**
 * @features/rooms/api/useRooms
 *
 * Hook React Query untuk katalog ruang laboratorium dan jadwal blokirnya.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"

export type RoomType = "laboratory" | "classroom" | "meeting" | "other"

export const ROOM_TYPE_LABEL: Record<RoomType, string> = {
  laboratory: "Laboratorium",
  classroom: "Ruang Kelas",
  meeting: "Ruang Rapat",
  other: "Lainnya",
}

export interface Room {
  id: string
  tenant_id: string
  org_unit_id: string
  org_unit_name: string | null
  code: string
  name: string
  room_type: RoomType
  location: string | null
  capacity: number | null
  facilities: Record<string, unknown>
  is_bookable: boolean
  approval_flow_id: string | null
  required_letter_type_id: string | null
  booking_rules: Record<string, unknown>
  is_active: boolean
  created_at: string | null
  updated_at: string | null
}

export interface RoomBlock {
  id: string
  room_id: string
  starts_at: string
  ends_at: string
  reason: string | null
  notes: string | null
  created_at: string | null
}

export interface RoomFilters {
  orgUnitId?: string | null
  roomType?: RoomType | null
  isBookable?: boolean | null
  isActive?: boolean | null
  search?: string
  page?: number
  perPage?: number
  /** Nonaktif untuk melewati pemanggilan API bila halaman tak butuh daftar ruang. */
  enabled?: boolean
}

export interface RoomListMeta {
  page: number
  per_page: number
  total: number
  total_pages: number
}

export interface RoomCreateInput {
  org_unit_id: string
  code: string
  name: string
  room_type: RoomType
  location?: string | null
  capacity?: number | null
  facilities?: Record<string, unknown>
  is_bookable?: boolean
  is_active?: boolean
}

export type RoomUpdateInput = Partial<RoomCreateInput>

export interface RoomBlockInput {
  starts_at: string
  ends_at: string
  reason?: string | null
  notes?: string | null
}

function unwrap<T>(response: { data: { data: T } }): T {
  return response.data.data
}

// ------------------------------------------------------------------ queries

export function useRooms(filters: RoomFilters = {}) {
  const params: Record<string, string | number | boolean> = {}
  if (filters.orgUnitId) params.org_unit_id = filters.orgUnitId
  if (filters.roomType) params.room_type = filters.roomType
  if (filters.isBookable !== undefined && filters.isBookable !== null) {
    params.is_bookable = filters.isBookable
  }
  if (filters.isActive !== undefined && filters.isActive !== null) {
    params.is_active = filters.isActive
  }
  if (filters.search) params.search = filters.search
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 50

  return useQuery({
    queryKey: queryKeys.rooms.list(filters),
    queryFn: async () => {
      const resp = await apiClient.get("/rooms", { params })
      return {
        items: unwrap<Room[]>(resp),
        meta: (resp.data.meta ?? null) as RoomListMeta | null,
      }
    },
    enabled: filters.enabled ?? true,
  })
}

export function useRoomBlocks(roomId: string | null) {
  return useQuery({
    queryKey: queryKeys.rooms.blocks(roomId),
    queryFn: async () => unwrap<RoomBlock[]>(await apiClient.get(`/rooms/${roomId}/blocks`)),
    enabled: Boolean(roomId),
  })
}

// ---------------------------------------------------------------- mutations

export function useCreateRoom() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: RoomCreateInput) =>
      unwrap<Room>(await apiClient.post("/rooms", input)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.rooms.all() })
    },
  })
}

export function useUpdateRoom() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: RoomUpdateInput }) =>
      unwrap<Room>(await apiClient.patch(`/rooms/${id}`, payload)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.rooms.all() })
    },
  })
}

export function useDeleteRoom() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => unwrap<{ id: string; deleted: boolean }>(
      await apiClient.delete(`/rooms/${id}`),
    ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.rooms.all() })
    },
  })
}

export function useCreateRoomBlock(roomId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: RoomBlockInput) =>
      unwrap<RoomBlock>(await apiClient.post(`/rooms/${roomId}/blocks`, input)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.rooms.blocks(roomId) })
    },
  })
}

export function useDeleteRoomBlock(roomId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (blockId: string) =>
      unwrap<{ id: string; deleted: boolean }>(await apiClient.delete(`/room-blocks/${blockId}`)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.rooms.blocks(roomId) })
    },
  })
}
