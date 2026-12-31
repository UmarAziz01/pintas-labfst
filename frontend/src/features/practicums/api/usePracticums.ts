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

/** Satu mata kuliah praktikum di bawah program studi. */
export interface PracticumSubject {
  id: string
  tenant_id: string
  study_program_id: string
  study_program_name: string | null
  study_program_code: string | null
  code: string | null
  name: string
  description: string | null
  is_active: boolean
  course_count: number
  created_at: string | null
}

/** Asprak yang mengampu sebuah acara praktikum. */
export interface PracticumAsprak {
  assignment_id: string | null
  id: string
  full_name: string
  student_id: string | null
  class_name: string | null
  academic_period: string | null
}

/** Satu ruang lab yang dipakai sebuah acara. */
export interface PracticumRoom {
  id: string
  code: string
  name: string
  capacity: number | null
  room_type: string
}

export interface PracticumCourse {
  id: string
  tenant_id: string
  study_program_id: string
  study_program_name: string | null
  study_program_code: string | null
  subject_id: string | null
  subject_name: string | null
  subject_code: string | null
  code: string
  title: string
  description: string | null
  /** Kelas-kelas praktikum yang diampu, mis. ["A", "B"]. */
  class_names: string[]
  /** Kelas yang diringkas jadi teks, mis. "A, B". */
  class_name: string | null
  /** Jam mulai acara, format "HH:MM". */
  start_time: string | null
  /** Unit lab yang dipakai acara. */
  org_unit_id: string | null
  org_unit_name: string | null
  /** Ruang lab yang dipakai di dalam unit lab tersebut. */
  rooms: PracticumRoom[]
  is_active: boolean
  supervisors: PracticumSupervisor[]
  asprak: PracticumAsprak[]
  module_count: number
  modules: PracticumModuleSummary[]
  created_at: string | null
}

/** Pilihan kelas praktikum; `used` true kalau kelasnya sudah terpakai. */
export interface PracticumClassOption {
  value: string
  label: string
  used: boolean
}

/** Ruang lab yang bisa dipilih pada sebuah unit lab. */
export interface PracticumRoomCandidate {
  id: string
  org_unit_id: string
  code: string
  name: string
  capacity: number | null
  room_type: string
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
  subjectId?: string | null
  scope?: StudyProgramScope | null
  isActive?: boolean | null
  search?: string
  page?: number
  perPage?: number
}

export interface PracticumSubjectFilters {
  studyProgramId?: string | null
  search?: string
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
  subject_id?: string | null
  /** Kosong berarti server membuat kode otomatis, mis. `PRAK-SI-01`. */
  code?: string | null
  title: string
  description?: string | null
  /** Kelas-kelas praktikum yang diampu, mis. ["A", "B"]. */
  class_names?: string[]
  /** Jam mulai acara, format "HH:MM". Default server 08:00. */
  start_time?: string | null
  /** Unit lab yang dipakai acara. */
  org_unit_id?: string | null
  /** Ruang lab yang dipakai di dalam unit lab tersebut. */
  room_ids?: string[]
  supervisor_user_ids?: string[]
  is_active?: boolean
}

export interface PracticumSubjectInput {
  study_program_id: string
  name: string
  code?: string | null
  description?: string | null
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
  if (filters.subjectId) params.subject_id = filters.subjectId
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

/** Pilihan kelas praktikum, mengikuti kelas yang sudah terpakai di tenant. */
export function usePracticumClassOptions(studyProgramId: string | null) {
  return useQuery({
    queryKey: queryKeys.practicums.classOptions(studyProgramId),
    queryFn: async () =>
      unwrap<PracticumClassOption[]>(
        await apiClient.get("/practicums/class-options", {
          params: { study_program_id: studyProgramId ?? undefined },
        }),
      ),
    staleTime: 5 * 60_000,
  })
}

/** Ruang lab yang ada di dalam unit lab terpilih. */
export function usePracticumRoomCandidates(orgUnitId: string | null) {
  return useQuery({
    queryKey: queryKeys.practicums.roomCandidates(orgUnitId),
    queryFn: async () =>
      unwrap<PracticumRoomCandidate[]>(
        await apiClient.get("/practicums/room-candidates", {
          params: { org_unit_id: orgUnitId ?? undefined },
        }),
      ),
    enabled: Boolean(orgUnitId),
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

export function usePracticumSubjects(filters: PracticumSubjectFilters = {}) {
  const params: Record<string, string> = {}
  if (filters.studyProgramId) params.study_program_id = filters.studyProgramId
  if (filters.search) params.search = filters.search

  return useQuery({
    queryKey: queryKeys.practicums.subjects(filters),
    queryFn: async () =>
      unwrap<PracticumSubject[]>(await apiClient.get("/practicums/subjects", { params })),
  })
}

/** Pratinjau kode acara berikutnya, mis. `PRAK-SI-01`. */
export function usePracticumNextCode(studyProgramId: string | null) {
  return useQuery({
    queryKey: queryKeys.practicums.nextCode(studyProgramId),
    queryFn: async () =>
      unwrap<{ code: string }>(
        await apiClient.get("/practicums/courses/next-code", {
          params: { study_program_id: studyProgramId },
        }),
      ),
    enabled: Boolean(studyProgramId),
    staleTime: 30_000,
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

export function useCreatePracticumSubject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: PracticumSubjectInput) =>
      unwrap<PracticumSubject>(await apiClient.post("/practicums/subjects", input)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useUpdatePracticumSubject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: Partial<PracticumSubjectInput>
    }) =>
      unwrap<PracticumSubject>(
        await apiClient.patch(`/practicums/subjects/${id}`, payload),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.practicums.all() })
    },
  })
}

export function useDeletePracticumSubject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/practicums/subjects/${id}`),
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
