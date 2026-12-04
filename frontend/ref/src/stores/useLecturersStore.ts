/**
 * useLecturersStore
 * -----------------
 * Facade di atas API hooks untuk LecturerProfile (dosen).
 * Data lewat backend Go Fiber; tidak ada local state.
 *
 * Server-side pagination: hook menerima `params` (page, page_size).
 */

import { useMemo } from "react"
import type {
  LecturerProfile,
  PageQuery,
} from "@/api/endpoints/api.service"
import {
  useCreateLecturer,
  useDeleteLecturer,
  useLecturers,
  useUpdateLecturer,
} from "@/api/hooks"

export type LecturerProfileItem = LecturerProfile

export function useLecturersStore(params?: PageQuery) {
  const q = useLecturers(params)
  const createM = useCreateLecturer()
  const updateM = useUpdateLecturer()
  const deleteM = useDeleteLecturer()

  return useMemo(
    () => ({
      items: q.data?.data ?? [],
      total: q.data?.total ?? 0,
      totalPage: q.data?.totalPage ?? 1,
      isLoading: q.isLoading,
      isError: q.isError,
      refetch: () => q.refetch(),
      addLecturer: (data: LecturerProfileCreateInput) => createM.mutateAsync(data),
      updateLecturer: (id: string, data: Partial<LecturerProfileCreateInput>) =>
        updateM.mutateAsync({ id, data }),
      deleteLecturer: (id: string) => deleteM.mutateAsync(id),
    }),
    [q.data, q.isLoading, q.isError, q.refetch, createM, updateM, deleteM],
  )
}

export type LecturerProfileCreateInput = Omit<
  LecturerProfile,
  "id" | "created_at" | "user_full_name" | "user_email"
>
