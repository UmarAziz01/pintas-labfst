/**
 * usePeriodStore
 * --------------
 * Backward-compatible facade di atas API hooks.
 * Pages pakai hook ini seperti biasa — semua state + CRUD
 * sekarang lewat backend Go Fiber, bukan localStorage.
 *
 * Bentuk AcademicPeriodItem di sini = 1:1 dengan backend AcademicPeriodResponse
 * (lihat backend period/entity.go) supaya tidak perlu adapter translation.
 *
 * Server-side pagination: hook menerima `params` (page, page_size).
 */

import { useMemo } from "react"
import type { AcademicPeriod, PageQuery } from "@/api/endpoints/api.service"
import {
  useActivatePeriod,
  useCreatePeriod,
  useDeletePeriod,
  usePeriods,
  useUpdatePeriod,
} from "@/api/hooks"

export type AcademicPeriodItem = AcademicPeriod

export function usePeriodStore(params?: PageQuery) {
  const q = usePeriods(params)
  const createM = useCreatePeriod()
  const updateM = useUpdatePeriod()
  const deleteM = useDeletePeriod()
  const activateM = useActivatePeriod()

  return useMemo(
    () => ({
      periods: q.data?.data ?? [],
      total: q.data?.total ?? 0,
      totalPage: q.data?.totalPage ?? 1,
      isLoading: q.isLoading,
      isError: q.isError,
      refetch: () => q.refetch(),
      addPeriod: (data: Omit<AcademicPeriodItem, "id">) =>
        createM.mutateAsync(data),
      updatePeriod: (id: string, data: Partial<AcademicPeriodItem>) =>
        updateM.mutateAsync({ id, data }),
      deletePeriod: (id: string) => deleteM.mutateAsync(id),
      activatePeriod: (id: string) => activateM.mutateAsync(id),
    }),
    [
      q.data,
      q.isLoading,
      q.isError,
      q.refetch,
      createM,
      updateM,
      deleteM,
      activateM,
    ],
  )
}
