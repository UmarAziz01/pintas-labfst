/**
 * useFacultyProdiStore
 * --------------------
 * Backward-compatible facade di atas `useAcademicLabStore`.
 *
 * Halaman lama pakai hook ini dengan nama field `faculties` (plural,
 * tanpa "List") — `useAcademicLabStore` saat ini return-nya `facultyList`.
 * Kita re-export dari AcademicLabStore dan alias namanya supaya halaman
 * FacultiesProdiPage tidak perlu diubah.
 *
 * Data sudah melalui backend lewat useAcademicLabStore (Faculty +
 * StudyProgram hooks). Tidak ada localStorage.
 *
 * Field opsional di-coerce dari `string | null | undefined` jadi
 * `string | undefined` supaya <Input value={...}> & array indexing
 * tetap type-safe untuk UI lama.
 *
 * Server-side pagination: hook menerima `params` (page, page_size) dan
 * mengembalikan data halaman saat ini + meta. State pagination sendiri
 * (page, pageSize) dipegang oleh halaman masing-masing.
 */

import { useMemo } from "react"
import { useAcademicLabStore } from "./useAcademicLabStore"
import type {
  Faculty,
  PageQuery,
  StudyProgram,
} from "@/api/endpoints/api.service"

type CoerceNullable<T> = {
  [K in keyof T]: null extends T[K] ? Exclude<T[K], null> | undefined : T[K]
}

export type FacultyItem = Faculty
export type StudyProgramItem = CoerceNullable<StudyProgram>

export function useFacultyProdiStore(params?: PageQuery) {
  const lab = useAcademicLabStore(params)

  return useMemo(
    () => ({
      faculties: lab.facultyList,
      prodiList: lab.prodiList as unknown as StudyProgramItem[],
      total: lab.total,
      totalPage: lab.totalPage,
      isLoading: lab.isLoading,
      isError: lab.isError,
      refetch: lab.refetch,

      // Faculty CRUD
      addFaculty: (data: Omit<FacultyItem, "id">) => lab.addFaculty(data),
      updateFaculty: (id: string, data: Partial<FacultyItem>) =>
        lab.updateFaculty(id, data),
      deleteFaculty: (id: string) => lab.deleteFaculty(id),

      // Prodi CRUD — translate FacultyItem ke ProdiItem bila form
      // mengirim `faculty` sebagai nama (lihat useAcademicLabStore.addProdi).
      addProdi: (data: Omit<StudyProgramItem & { faculty?: string }, "id">) =>
        lab.addProdi(data as Parameters<typeof lab.addProdi>[0]),
      updateProdi: (
        id: string,
        data: Partial<StudyProgramItem & { faculty?: string }>,
      ) => lab.updateProdi(id, data as Parameters<typeof lab.updateProdi>[1]),
      deleteProdi: (id: string) => lab.deleteProdi(id),
    }),
    [
      lab.facultyList,
      lab.prodiList,
      lab.total,
      lab.totalPage,
      lab.isLoading,
      lab.isError,
      lab.refetch,
      lab.addFaculty,
      lab.updateFaculty,
      lab.deleteFaculty,
      lab.addProdi,
      lab.updateProdi,
      lab.deleteProdi,
    ],
  )
}
