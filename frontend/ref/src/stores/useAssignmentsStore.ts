/**
 * useAssignmentsStore
 * --------------------
 * Backward-compatible facade di atas hooks `useAssignments`/`useCreateAssignment`/dll.
 * Mengikuti pola useInstitutionStore.ts.
 */

import { useMemo } from "react"
import type {
  LabStaffAssignment,
  LabStaffAssignmentCreate,
  PageQuery,
} from "@/api/endpoints/api.service"
import {
  useAssignments,
  useCreateAssignment,
  useDeleteAssignment,
  useUpdateAssignment,
} from "@/api/hooks"

export type AssignmentItem = LabStaffAssignment
export type AssignmentCreateInput = LabStaffAssignmentCreate

export function useAssignmentsStore(params?: PageQuery) {
  const q = useAssignments(params)
  const createM = useCreateAssignment()
  const updateM = useUpdateAssignment()
  const deleteM = useDeleteAssignment()

  return useMemo(
    () => ({
      items: q.data?.data ?? [],
      total: q.data?.total ?? 0,
      totalPage: q.data?.totalPage ?? 1,
      isLoading: q.isLoading,
      isError: q.isError,
      refetch: () => q.refetch(),
      addAssignment: (data: AssignmentCreateInput) => createM.mutateAsync(data),
      updateAssignment: (id: string, data: AssignmentCreateInput) =>
        updateM.mutateAsync({ id, data }),
      deleteAssignment: (id: string) => deleteM.mutateAsync(id),
    }),
    [q.data, q.isLoading, q.isError, q.refetch, createM, updateM, deleteM],
  )
}
