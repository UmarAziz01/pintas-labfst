/**
 * useLabStaffStore
 * ----------------
 * Facade di atas API hooks untuk LabStaffProfile (aslab/staff laboratorium).
 * Data lewat backend Go Fiber; tidak ada local state.
 *
 * Server-side pagination: hook menerima `params` (page, page_size).
 */

import { useMemo } from "react"
import type {
  LabStaffProfile,
  PageQuery,
} from "@/api/endpoints/api.service"
import {
  useCreateLabStaff,
  useDeleteLabStaff,
  useLabStaff,
  useUpdateLabStaff,
} from "@/api/hooks"

export type LabStaffProfileItem = LabStaffProfile

export function useLabStaffStore(params?: PageQuery) {
  const q = useLabStaff(params)
  const createM = useCreateLabStaff()
  const updateM = useUpdateLabStaff()
  const deleteM = useDeleteLabStaff()

  return useMemo(
    () => ({
      items: q.data?.data ?? [],
      total: q.data?.total ?? 0,
      totalPage: q.data?.totalPage ?? 1,
      isLoading: q.isLoading,
      isError: q.isError,
      refetch: () => q.refetch(),
      addLabStaff: (data: LabStaffProfileCreateInput) => createM.mutateAsync(data),
      updateLabStaff: (id: string, data: Partial<LabStaffProfileCreateInput>) =>
        updateM.mutateAsync({ id, data }),
      deleteLabStaff: (id: string) => deleteM.mutateAsync(id),
    }),
    [q.data, q.isLoading, q.isError, q.refetch, createM, updateM, deleteM],
  )
}

export type LabStaffProfileCreateInput = Omit<
  LabStaffProfile,
  "id" | "created_at" | "user_full_name" | "user_email"
>
