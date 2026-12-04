/**
 * useOrganizationStore
 * --------------------
 * Backward-compatible facade di atas API hooks.
 * Pages pakai hook ini seperti biasa — semua state + CRUD
 * sekarang lewat backend Go Fiber, bukan localStorage.
 *
 * Note: backend tidak membatasi nilai `type` (lihat entity.go: `type *string`),
 * jadi di FE tipe dibiarkan string bebas — form/UI yang membatasi nilainya.
 *
 * Server-side pagination: hook menerima `params` (page, page_size) yang
 * diteruskan ke useOrganizations.
 */

import { useMemo } from "react"
import type { Organization, PageQuery } from "@/api/endpoints/api.service"
import {
  useCreateOrganization,
  useDeleteOrganization,
  useOrganizations,
  useUpdateOrganization,
} from "@/api/hooks"

type CoerceNullable<T> = {
  [K in keyof T]: null extends T[K] ? Exclude<T[K], null> | undefined : T[K]
}

export type OrganizationItem = CoerceNullable<Organization> & {
  type?: "UKM" | "Himpunan" | "Komunitas" | string
}

function toFE(o: Organization): OrganizationItem {
  const { type, description, ...rest } = o
  return {
    ...rest,
    type: type ?? undefined,
    description: description ?? undefined,
  }
}

export function useOrganizationStore(params?: PageQuery) {
  const q = useOrganizations(params)
  const createM = useCreateOrganization()
  const updateM = useUpdateOrganization()
  const deleteM = useDeleteOrganization()

  return useMemo(
    () => ({
      items: (q.data?.data ?? []).map(toFE),
      total: q.data?.total ?? 0,
      totalPage: q.data?.totalPage ?? 1,
      isLoading: q.isLoading,
      isError: q.isError,
      refetch: () => q.refetch(),
      addOrganization: (data: Omit<OrganizationItem, "id">) =>
        createM.mutateAsync(data),
      updateOrganization: (id: string, data: Partial<OrganizationItem>) =>
        updateM.mutateAsync({ id, data }),
      deleteOrganization: (id: string) => deleteM.mutateAsync(id),
    }),
    [q.data, q.isLoading, q.isError, q.refetch, createM, updateM, deleteM],
  )
}
