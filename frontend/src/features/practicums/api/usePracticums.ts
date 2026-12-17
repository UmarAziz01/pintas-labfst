/**
 * @features/practicums/api/usePracticums
 *
 * Hook React Query untuk katalog praktikum: daftar program studi, acara
 * (judul acara), modul praktikum, berkas modul, dan preset alat/bahan.
 *
 * Modul praktikum bisa punya lebih dari satu berkas (PDF, gambar, video),
 * sehingga berkas tidak disimpan di tabel modul melainkan ditautkan ke object
 * storage yang sudah ada.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"

export type StudyProgramScope = "student" | "practicum"

export const STUDY_PROGRAM_SCOPE_LABEL: Record<StudyProgramScope, string> = {
  student: "Prodi Asal Mahasiswa",
  practicum: "Prodi Praktikum",
}

export interface StudyProgramOrgUnit {
  id: string
  code: string
  name: string
  type: string
  path?: string | null
}

export interface StudyProgram {
  id: string
  tenant_id: string
  code: string
  name: string
  scope: StudyProgramScope
  description: string | null
  is_active: boolean
  org_units: StudyProgramOrgUnit[]
  created_at: string | null
}

/** Laboratorium/departemen yang bisa ditautkan ke program studi. */
export interface OrgUnitCandidate {
  id: string
  code: string
  name: string
  type: string
}

export interface PracticumSupervisor {
  id: string
  full_name: string
  email: string | null
}

export interface PracticumModuleSummary {
  id: string
  title: string
  file_count: number
  item_count: number
}

export interface PracticumCourse {
  id: string
  tenant_id: string
  study_program_id: string
  study_program_name: string | null
  study_program_code: string | null
  code: string
  title: string
  description: string | null
  is_active: boolean
  supervisors: PracticumSupervisor[]
  module_count: number
  modules: PracticumModuleSummary[]
  created_at: string | null
}

export interface PracticumModuleFile {
  id: string
  module_id: string
  storage_object_id: string
  label: string | null
  filename: string | null
  content_type: string | null
  size_bytes: number | null
  public: boolean
  download_url: string | null
}

export interface PracticumModuleItem {
  id: string
  module_id: string
  asset_item_id: string | null
  item_code: string | null
  item_name: string
  item_type: string
  pool: string | null
  quantity: number | null
  unit: string
  sort_order: number
}

export interface PracticumModule {
  id: string
  tenant_id: string
  course_id: string
  title: string
  description: string | null
  is_active: boolean
  files: PracticumModuleFile[]
  items: PracticumModuleItem[]
  created_at: string | null
}

export interface PracticumListMeta {
  page: number
  per_page: number
  total: number
  total_pages: number
}

export interface StudyProgramFilters {
  scope?: StudyProgramScope | null
  isActive?: boolean | null
  search?: string
}

export interface PracticumCourseFilters {
  studyProgramId?: string | null
  scope?: StudyProgramScope | null
  isActive?: boolean | null
  search?: string
  page?: number
  perPage?: number
}

export interface StudyProgramInput {
  code: string
  name: string
  scope?: StudyProgramScope
  description?: string | null
  org_unit_ids?: string[]
  is_active?: boolean
}

export interface PracticumCourseInput {
  study_program_id: string
  code: string
  title: string
  description?: string | null
  supervisor_user_ids?: string[]
  is_active?: boolean
}

export interface PracticumModuleInput {
  title: string
  description?: string | null
  is_active?: boolean
}

export interface PracticumModuleItemInput {
  asset_item_id?: string | null
  item_code?: string | null
  item_name: string
  item_type?: string
  pool?: string | null
  quantity?: number
  unit?: string
  sort_order?: number
}

function unwrap<T>(response: { data: { data: T } }): T {
  return response.data.data
}

// ------------------------------------------------------------------ queries

export function useStudyPrograms(filters: StudyProgramFilters = {}) {
  const params: Record<string, string | boolean> = {}
  if (filters.scope) params.scope = filters.scope
  if (filters.isActive !== undefined && filters.isActive !== null) {
    params.is_active = filters.isActive
  }
  if (filters.search) params.search = filters.search

  return useQuery({
    queryKey: queryKeys.practicums.programs(filters),
    queryFn: async () =>
      unwrap<StudyProgram[]>(
        await apiClient.get("/practicums/study-programs", { params }),
      ),
  })
}

export function usePracticumCourses(filters: PracticumCourseFilters = {}) {
  const params: Record<string, string | number | boolean> = {}
  if (filters.studyProgramId) params.study_program_id = filters.studyProgramId
  if (filters.scope) params.scope = filters.scope
  if (filters.isActive !== undefined && filters.isActive !== null) {
    params.is_active = filters.isActive
  }
  if (filters.search) params.search = filters.search
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 50

  return useQuery({
    queryKey: queryKeys.practicums.list(filters),
    queryFn: async () => {
      const resp = await apiClient.get("/practicums/courses", { params })
      return {
        items: unwrap<PracticumCourse[]>(resp),
        meta: (resp.data.meta ?? null) as PracticumListMeta | null,
      }
    },
  })
}

export function useOrgUnitCandidates(enabled = true) {
  return useQuery({
    queryKey: queryKeys.practicums.orgUnitCandidates(),
    queryFn: async () =>
      unwrap<OrgUnitCandidate[]>(
        await apiClient.get("/practicums/org-unit-candidates"),
      ),
    enabled,
    staleTime: 5 * 60_000,
  })
}

export function usePracticumModules(courseId: string | null) {
  return useQuery({
    queryKey: queryKeys.practicums.modules(courseId),
    queryFn: async () =>
      unwrap<PracticumModule[]>(
        await apiClient.get(`/practicums/courses/${courseId}/modules`),
      ),
    enabled: Boolean(courseId),
  })
}

export function useSupervisorCandidates(enabled = true) {
  return useQuery({
    queryKey: queryKeys.practicums.supervisorCandidates(),
    queryFn: async () =>
      unwrap<PracticumSupervisor[]>(
        await apiClient.get("/practicums/supervisor-candidates"),
      ),
    enabled,
    staleTime: 5 * 60_000,
  })
}

// ---------------------------------------------------------------- mutations

export function useCreateStudyProgram() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: StudyProgramInput) =>
      unwrap<StudyProgram>(
        await apiClient.post("/practicums/study-programs", input),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useUpdateStudyProgram() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: Partial<StudyProgramInput> }) =>
      unwrap<StudyProgram>(
        await apiClient.patch(`/practicums/study-programs/${id}`, payload),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useDeleteStudyProgram() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/practicums/study-programs/${id}`),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useCreatePracticumCourse() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: PracticumCourseInput) =>
      unwrap<PracticumCourse>(await apiClient.post("/practicums/courses", input)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useUpdatePracticumCourse() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: Partial<PracticumCourseInput>
    }) =>
      unwrap<PracticumCourse>(
        await apiClient.patch(`/practicums/courses/${id}`, payload),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useDeletePracticumCourse() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/practicums/courses/${id}`),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useCreatePracticumModule() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      courseId,
      payload,
    }: {
      courseId: string
      payload: PracticumModuleInput
    }) =>
      unwrap<PracticumModule>(
        await apiClient.post(`/practicums/courses/${courseId}/modules`, payload),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useUpdatePracticumModule() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: Partial<PracticumModuleInput>
    }) =>
      unwrap<PracticumModule>(
        await apiClient.patch(`/practicums/modules/${id}`, payload),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useDeletePracticumModule() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/practicums/modules/${id}`),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useAddPracticumModuleFile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      moduleId,
      storageObjectId,
      label,
    }: {
      moduleId: string
      storageObjectId: string
      label?: string | null
    }) =>
      unwrap<PracticumModuleFile>(
        await apiClient.post(`/practicums/modules/${moduleId}/files`, {
          storage_object_id: storageObjectId,
          label: label ?? null,
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useRemovePracticumModuleFile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (fileId: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/practicums/module-files/${fileId}`),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useAddPracticumModuleItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      moduleId,
      payload,
    }: {
      moduleId: string
      payload: PracticumModuleItemInput
    }) =>
      unwrap<PracticumModuleItem>(
        await apiClient.post(`/practicums/modules/${moduleId}/items`, payload),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useUpdatePracticumModuleItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: Partial<PracticumModuleItemInput>
    }) =>
      unwrap<PracticumModuleItem>(
        await apiClient.patch(`/practicums/module-items/${id}`, payload),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useDeletePracticumModuleItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/practicums/module-items/${id}`),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}
