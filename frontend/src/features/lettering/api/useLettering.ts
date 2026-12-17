/**
 * @features/lettering/api/useLettering
 *
 * Hook React Query untuk penomoran surat: daftar sequence per segmen & tahun,
 * pratinjau nomor berikutnya, pengaturan nomor mulai, dan reset ke 1.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"

export interface LetterSequence {
  id: string
  tenant_id: string
  segment: string
  year: number
  last_number: number
  next_number: number
  prefix: string
  format: string
  next_letter_no: string
  created_at: string | null
  updated_at: string | null
}

export interface SequenceUpsertInput {
  /** Nomor berikutnya yang akan terbit, mis. 81 bila penomoran sudah ke 80. */
  start_number?: number
  prefix?: string
  format?: string
}

function unwrap<T>(response: { data: { data: T } }): T {
  return response.data.data
}

export function useLetterSequences(year?: number, enabled = true) {
  const params = year ? { year } : {}
  return useQuery({
    queryKey: queryKeys.lettering.sequences(year),
    queryFn: async () =>
      unwrap<LetterSequence[]>(
        await apiClient.get("/lettering/sequences", { params }),
      ),
    enabled,
  })
}

/** Simpan pengaturan sequence (termasuk nomor mulai). */
export function useUpsertLetterSequence() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      segment,
      year,
      payload,
    }: {
      segment: string
      year: number
      payload: SequenceUpsertInput
    }) =>
      unwrap<LetterSequence>(
        await apiClient.put(`/lettering/sequences/${segment}`, payload, {
          params: { year },
        }),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.lettering.all() })
    },
  })
}

/** Kembalikan penomoran segmen ke 1. */
export function useResetLetterSequence() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ segment, year }: { segment: string; year: number }) =>
      unwrap<LetterSequence>(
        await apiClient.post(`/lettering/sequences/${segment}/reset`, undefined, {
          params: { year },
        }),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.lettering.all() })
    },
  })
}
