/**
 * useStudentsStore
 * ----------------
 * Facade di atas API hooks untuk StudentProfile (mahasiswa).
 * Data lewat backend Go Fiber; tidak ada local state.
 *
 * Server-side pagination: hook menerima `params` (page, page_size).
 */

import { useMemo } from "react"
import type {
  PageQuery,
  StudentProfile,
} from "@/api/endpoints/api.service"
import {
  useCreateStudent,
  useDeleteStudent,
  useStudents,
  useUpdateStudent,
} from "@/api/hooks"

export type StudentProfileItem = StudentProfile

export function useStudentsStore(params?: PageQuery) {
  const q = useStudents(params)
  const createM = useCreateStudent()
  const updateM = useUpdateStudent()
  const deleteM = useDeleteStudent()

  return useMemo(
    () => ({
      items: q.data?.data ?? [],
      total: q.data?.total ?? 0,
      totalPage: q.data?.totalPage ?? 1,
      isLoading: q.isLoading,
      isError: q.isError,
      refetch: () => q.refetch(),
      addStudent: (data: StudentProfileCreateInput) => createM.mutateAsync(data),
      updateStudent: (id: string, data: Partial<StudentProfileCreateInput>) =>
        updateM.mutateAsync({ id, data }),
      deleteStudent: (id: string) => deleteM.mutateAsync(id),
    }),
    [q.data, q.isLoading, q.isError, q.refetch, createM, updateM, deleteM],
  )
}

export type StudentProfileCreateInput = Omit<
  StudentProfile,
  | "id"
  | "created_at"
  | "user_full_name"
  | "user_email"
  | "faculty_name"
  | "study_program_name"
>
