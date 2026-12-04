/**
 * useInstitutionStore
 * -------------------
 * Backward-compatible facade di atas API hooks.
 * Pages pakai hook ini seperti biasa — semua state + CRUD
 * sekarang lewat backend Go Fiber, bukan localStorage.
 *
 * Tipe field `type` disesuaikan dengan domain backend:
 *   University | Company | School | Government
 * (lihat backend validateInstitution).
 *
 * Server-side pagination: hook menerima `params` (page, page_size).
 */

import { useMemo } from "react"
import type {
  Institution,
  InstitutionType,
  PageQuery,
} from "@/api/endpoints/api.service"
import {
  useCreateInstitution,
  useDeleteInstitution,
  useInstitutions,
  useUpdateInstitution,
} from "@/api/hooks"

export type { InstitutionType }
export type InstitutionItem = Institution

export function useInstitutionStore(params?: PageQuery) {
  const q = useInstitutions(params)
  const createM = useCreateInstitution()
  const updateM = useUpdateInstitution()
  const deleteM = useDeleteInstitution()

  return useMemo(
    () => ({
      items: q.data?.data ?? [],
      total: q.data?.total ?? 0,
      totalPage: q.data?.totalPage ?? 1,
      isLoading: q.isLoading,
      isError: q.isError,
      refetch: () => q.refetch(),
      addInstitution: (data: Omit<InstitutionItem, "id">) =>
        createM.mutateAsync(data),
      updateInstitution: (id: string, data: Partial<InstitutionItem>) =>
        updateM.mutateAsync({ id, data }),
      deleteInstitution: (id: string) => deleteM.mutateAsync(id),
    }),
    [q.data, q.isLoading, q.isError, q.refetch, createM, updateM, deleteM],
  )
}
