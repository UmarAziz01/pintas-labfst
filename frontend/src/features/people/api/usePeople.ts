/**
 * @features/people/api/usePeople
 *
 * Hook React Query untuk modul "People" (direktori Asprak & tenaga
 * laboratorium): profil Asprak, penugasan mata kuliah, pengajuan ke Kaprodi,
 * penugasan laboratorium, sertifikat, dan rekap honorarium.
 *
 * Backend: prefix `/api/v1/people`.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { getActiveTenantSlug } from "@/core/tenant/tenantResolver"

/** Slug tenant aktif — dipakai sebagai bagian dari cache key modul people. */
function tenantSlug(): string {
  return getActiveTenantSlug()
}

// ------------------------------------------------------------------- types

export type AsprakStatus = "active" | "on_leave" | "graduated" | "inactive"
export type SubmissionStatus = "submitted" | "approved" | "rejected"
export type LabRole = "coordinator" | "assistant" | "technician"
export type LabStatus = "active" | "ended"
export type CertificateType = "praktikum" | "kelas" | "sertifikat_kompetensi"
export type CertificateStatus = "issued" | "revoked"

export const ASPRAK_STATUS_LABEL: Record<AsprakStatus, string> = {
  active: "Aktif",
  on_leave: "Cuti",
  graduated: "Lulus",
  inactive: "Tidak Aktif",
}

export const SUBMISSION_STATUS_LABEL: Record<SubmissionStatus, string> = {
  submitted: "Menunggu Review Kaprodi",
  approved: "Disetujui",
  rejected: "Ditolak",
}

export const LAB_ROLE_LABEL: Record<LabRole, string> = {
  coordinator: "Koordinator",
  assistant: "Asisten",
  technician: "Teknisi",
}

export const LAB_STATUS_LABEL: Record<LabStatus, string> = {
  active: "Aktif",
  ended: "Selesai",
}

export const CERTIFICATE_TYPE_LABEL: Record<CertificateType, string> = {
  praktikum: "Praktikum",
  kelas: "Kelas",
  sertifikat_kompetensi: "Sertifikat Kompetensi",
}

export const CERTIFICATE_STATUS_LABEL: Record<CertificateStatus, string> = {
  issued: "Diterbitkan",
  revoked: "Dicabut",
}

/** Profil Asprak di direktori. */
export interface AsprakProfile {
  id: string
  tenant_id: string
  user_id: string | null
  full_name: string
  student_id: string
  study_program: string | null
  class_name: string | null
  cohort_year: number | null
  current_semester: number | null
  status: AsprakStatus
  phone: string | null
  email: string | null
  assigned_to_org_unit_id: string | null
  assigned_to_org_unit_name: string | null
  notes: string | null
  created_at: string | null
  updated_at: string | null
}

/** Pengguna yang memegang role Asprak — sumber daftar Asprak di katalog. */
export interface AsprakUser {
  user_id: string
  full_name: string
  email: string | null
  nim: string | null
  member_group: string | null
  role_codes: string[]
  /** Terisi kalau user ini sudah punya baris di direktori Asprak. */
  asprak_profile_id: string | null
}

/** Penugasan mata kuliah yang diampu sebuah Asprak. */
export interface SubjectAssignment {
  id: string
  tenant_id: string
  asprak_profile_id: string
  practicum_course_id: string | null
  practicum_course_code: string | null
  practicum_course_title: string | null
  subject_code: string
  subject_name: string
  class_name: string | null
  academic_period: string
  is_active: boolean
  created_at: string | null
  updated_at: string | null
}

/** Pengajuan Asprak ke Kaprodi. */
export interface AsprakSubmission {
  id: string
  tenant_id: string
  asprak_profile_id: string | null
  proposed_full_name: string | null
  proposed_student_id: string | null
  proposed_study_program: string | null
  proposed_cohort_year: number | null
  academic_period: string
  subject_code: string | null
  subject_name: string | null
  status: SubmissionStatus
  submitted_by: string | null
  submitted_at: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  review_note: string | null
  sk_document_ref: string | null
  created_at: string | null
}

/** Hasil persetujuan pengajuan — profil & penugasan yang terbentuk. */
export interface ApprovedSubmission extends AsprakSubmission {
  asprak_profile?: AsprakProfile
  subject_assignment?: SubjectAssignment
}

/** Penugasan tenaga laboratorium pada satu periode. */
export interface LabAssignment {
  id: string
  tenant_id: string
  user_id: string
  user_name: string | null
  org_unit_id: string
  org_unit_name: string | null
  role_in_lab: LabRole
  academic_period: string
  valid_from: string | null
  valid_until: string | null
  status: LabStatus
  sk_document_ref: string | null
  notes: string | null
  created_at: string | null
  updated_at: string | null
}

/** Sertifikat Asprak yang sudah terbit. */
export interface AsprakCertificate {
  id: string
  tenant_id: string
  asprak_profile_id: string
  asprak_name: string | null
  student_id: string | null
  certificate_type: CertificateType
  academic_period: string
  subject_name: string
  serial_number: string
  qr_token: string
  issued_at: string | null
  issued_by: string | null
  payload: Record<string, unknown>
  status: CertificateStatus
  revoked_at: string | null
  revocation_reason: string | null
  created_at: string | null
}

/** Baris rekap honorarium per Asprak. */
export interface HonorariumReportRow {
  asprak_profile_id: string
  full_name: string
  student_id: string
  study_program: string | null
  cohort_year: number | null
  status: AsprakStatus
  practicum_sessions: number
  certificates_issued: number
}

/** Rekap honorarium —Sessions praktikum + sertifikat terbit. */
export interface HonorariumReport {
  academic_period: string | null
  items: HonorariumReportRow[]
  total_asprak: number
  notes: string | null
}

/** Metadata paginasi dari envelope backend (`PaginationMeta`). */
export interface PeopleListMeta {
  page: number
  per_page: number
  total: number
  total_pages: number
}

// -------------------------------------------------------------- filter types

export interface AsprakFilters {
  orgUnitId?: string | null
  cohortYear?: number | null
  status?: AsprakStatus | null
  studyProgram?: string | null
  search?: string | null
  page?: number
  perPage?: number
}

export interface SubjectAssignmentFilters {
  asprakProfileId?: string | null
  subjectCode?: string | null
  academicPeriod?: string | null
  isActive?: boolean | null
  page?: number
  perPage?: number
}

export interface SubmissionFilters {
  status?: SubmissionStatus | null
  academicPeriod?: string | null
  page?: number
  perPage?: number
}

export interface LabAssignmentFilters {
  academicPeriod?: string | null
  orgUnitId?: string | null
  status?: LabStatus | null
  roleInLab?: LabRole | null
  page?: number
  perPage?: number
}

export interface CertificateFilters {
  asprakProfileId?: string | null
  academicPeriod?: string | null
  certificateType?: CertificateType | null
  status?: CertificateStatus | null
  page?: number
  perPage?: number
}

// ------------------------------------------------------------ payload types

export interface AsprakInput {
  user_id?: string | null
  full_name: string
  student_id: string
  study_program?: string | null
  class_name?: string | null
  cohort_year?: number | null
  current_semester?: number | null
  status?: AsprakStatus
  phone?: string | null
  email?: string | null
  assigned_to_org_unit_id?: string | null
  notes?: string | null
}

export interface SubjectAssignmentInput {
  /** Boleh kosong kalau `practicum_course_id` diisi — server mengisinya. */
  subject_code?: string
  subject_name?: string
  practicum_course_id?: string | null
  class_name?: string | null
  academic_period: string
  is_active?: boolean
}

export interface SubmissionInput {
  asprak_profile_id?: string | null
  proposed_full_name?: string | null
  proposed_student_id?: string | null
  proposed_study_program?: string | null
  proposed_cohort_year?: number | null
  academic_period: string
  subject_code?: string | null
  subject_name?: string | null
  sk_document_ref?: string | null
}

export interface SubmissionReviewInput {
  review_note?: string | null
  sk_document_ref?: string | null
}

export interface LabAssignmentInput {
  user_id: string
  org_unit_id: string
  role_in_lab?: LabRole
  academic_period: string
  valid_from?: string | null
  valid_until?: string | null
  status?: LabStatus
  sk_document_ref?: string | null
  notes?: string | null
}

export interface CertificateInput {
  asprak_profile_id: string
  certificate_type?: CertificateType
  academic_period: string
  subject_name: string
  payload?: Record<string, unknown> | null
}

// -------------------------------------------------------------------- keys

const peopleKeys = {
  all: (tenantSlug: string) => ["people", tenantSlug] as const,
  asprakList: (tenantSlug: string, filters: AsprakFilters) =>
    ["people", tenantSlug, "asprak", "list", filters] as const,
  asprakDetail: (tenantSlug: string, id: string | null) =>
    ["people", tenantSlug, "asprak", "detail", id] as const,
  asprakUsers: (tenantSlug: string) =>
    ["people", tenantSlug, "asprakUsers"] as const,
  subjectAssignments: (tenantSlug: string, filters: SubjectAssignmentFilters) =>
    ["people", tenantSlug, "subjectAssignments", filters] as const,
  submissions: (tenantSlug: string, filters: SubmissionFilters) =>
    ["people", tenantSlug, "submissions", filters] as const,
  labAssignments: (tenantSlug: string, filters: LabAssignmentFilters) =>
    ["people", tenantSlug, "labAssignments", filters] as const,
  labAssignmentDetail: (tenantSlug: string, id: string | null) =>
    ["people", tenantSlug, "labAssignments", "detail", id] as const,
  currentLabAssignments: (tenantSlug: string, academicPeriod: string) =>
    ["people", tenantSlug, "labAssignments", "current", academicPeriod] as const,
  certificates: (tenantSlug: string, filters: CertificateFilters) =>
    ["people", tenantSlug, "certificates", filters] as const,
  certificateDetail: (tenantSlug: string, id: string | null) =>
    ["people", tenantSlug, "certificates", "detail", id] as const,
  honorarium: (tenantSlug: string, academicPeriod: string | null) =>
    ["people", tenantSlug, "honorarium", academicPeriod ?? "all"] as const,
}

// ------------------------------------------------------------------ helper

function unwrap<T>(response: { data: { data: T } }): T {
  return response.data.data
}

function readMeta(response: { data: { meta?: unknown } }): PeopleListMeta | null {
  return (response.data.meta ?? null) as PeopleListMeta | null
}

// ------------------------------------------------------------ asprak profile

/** Daftar Asprak di direktori. */
export function useAsprakProfiles(filters: AsprakFilters = {}) {
  const params: Record<string, string | number> = {}
  if (filters.orgUnitId) params.org_unit_id = filters.orgUnitId
  if (filters.cohortYear) params.cohort_year = filters.cohortYear
  if (filters.status) params.status = filters.status
  if (filters.studyProgram) params.study_program = filters.studyProgram
  if (filters.search) params.search = filters.search
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 20

  return useQuery({
    queryKey: peopleKeys.asprakList(tenantSlug(), filters),
    queryFn: async () => {
      const resp = await apiClient.get("/people/asprak", { params })
      return { items: unwrap<AsprakProfile[]>(resp), meta: readMeta(resp) }
    },
  })
}

/** Daftar Asprak dari user yang memegang role Asprak. */
export function useAsprakUsers() {
  return useQuery({
    queryKey: peopleKeys.asprakUsers(tenantSlug()),
    queryFn: async () => unwrap<AsprakUser[]>(await apiClient.get("/people/asprak-users")),
  })
}

/** Detail satu profil Asprak. */
export function useAsprakProfile(id: string | null) {
  return useQuery({
    queryKey: peopleKeys.asprakDetail(tenantSlug(), id),
    queryFn: async () =>
      unwrap<AsprakProfile>(await apiClient.get(`/people/asprak/${id}`)),
    enabled: Boolean(id),
  })
}

/** Tambah Asprak ke direktori. */
export function useCreateAsprak() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: AsprakInput) =>
      unwrap<AsprakProfile>(await apiClient.post("/people/asprak", input)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

/** Ubah profil Asprak. */
export function useUpdateAsprak() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: Partial<AsprakInput> }) =>
      unwrap<AsprakProfile>(await apiClient.patch(`/people/asprak/${id}`, input)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

/** Hapus (soft) profil Asprak. */
export function useDeleteAsprak() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string }>(await apiClient.delete(`/people/asprak/${id}`)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

// -------------------------------------------------------- subject assignment

/** Daftar penugasan mata kuliah. */
export function useSubjectAssignments(filters: SubjectAssignmentFilters = {}) {
  const params: Record<string, string | number | boolean> = {}
  if (filters.asprakProfileId) params.asprak_profile_id = filters.asprakProfileId
  if (filters.subjectCode) params.subject_code = filters.subjectCode
  if (filters.academicPeriod) params.academic_period = filters.academicPeriod
  if (filters.isActive !== undefined && filters.isActive !== null) {
    params.is_active = filters.isActive
  }
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 20

  return useQuery({
    queryKey: peopleKeys.subjectAssignments(tenantSlug(), filters),
    queryFn: async () => {
      const resp = await apiClient.get("/people/subject-assignments", { params })
      return { items: unwrap<SubjectAssignment[]>(resp), meta: readMeta(resp) }
    },
  })
}

/** Catat penugasan mata kuliah untuk seorang Asprak. */
export function useCreateSubjectAssignment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      asprakProfileId,
      input,
    }: {
      asprakProfileId: string
      input: SubjectAssignmentInput
    }) =>
      unwrap<SubjectAssignment>(
        await apiClient.post(`/people/asprak/${asprakProfileId}/subject-assignments`, input),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

/** Catat penugasan mata kuliah untuk user ber-role Asprak. */
export function useCreateSubjectAssignmentForUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      userId,
      input,
    }: {
      userId: string
      input: SubjectAssignmentInput
    }) =>
      unwrap<SubjectAssignment>(
        await apiClient.post(`/people/asprak-users/${userId}/subject-assignments`, input),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

/** Ubah penugasan mata kuliah. */
export function useUpdateSubjectAssignment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      input,
    }: {
      id: string
      input: Partial<SubjectAssignmentInput>
    }) =>
      unwrap<SubjectAssignment>(
        await apiClient.patch(`/people/subject-assignments/${id}`, input),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

/** Hapus (soft) penugasan mata kuliah. */
export function useDeleteSubjectAssignment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string }>(
        await apiClient.delete(`/people/subject-assignments/${id}`),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

// ---------------------------------------------------------------- submissions

/** Daftar pengajuan Asprak. */
export function useAsprakSubmissions(filters: SubmissionFilters = {}) {
  const params: Record<string, string | number> = {}
  if (filters.status) params.status = filters.status
  if (filters.academicPeriod) params.academic_period = filters.academicPeriod
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 20

  return useQuery({
    queryKey: peopleKeys.submissions(tenantSlug(), filters),
    queryFn: async () => {
      const resp = await apiClient.get("/people/asprak-submissions", { params })
      return { items: unwrap<AsprakSubmission[]>(resp), meta: readMeta(resp) }
    },
  })
}

/** Ajukan Asprak ke Kaprodi. */
export function useCreateAsprakSubmission() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: SubmissionInput) =>
      unwrap<AsprakSubmission>(await apiClient.post("/people/asprak-submissions", input)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

/** Setujui pengajuan — profil Asprak & penugasan mata kuliah terbentuk. */
export function useApproveAsprakSubmission() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      input,
    }: {
      id: string
      input?: SubmissionReviewInput
    }) =>
      unwrap<ApprovedSubmission>(
        await apiClient.post(`/people/asprak-submissions/${id}/approve`, input ?? {}),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

/** Tolak pengajuan Asprak. */
export function useRejectAsprakSubmission() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      input,
    }: {
      id: string
      input?: SubmissionReviewInput
    }) =>
      unwrap<AsprakSubmission>(
        await apiClient.post(`/people/asprak-submissions/${id}/reject`, input ?? {}),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

// ----------------------------------------------------------- lab assignments

/** Daftar penugasan tenaga laboratorium. */
export function useLabAssignments(filters: LabAssignmentFilters = {}) {
  const params: Record<string, string | number> = {}
  if (filters.academicPeriod) params.academic_period = filters.academicPeriod
  if (filters.orgUnitId) params.org_unit_id = filters.orgUnitId
  if (filters.status) params.status = filters.status
  if (filters.roleInLab) params.role_in_lab = filters.roleInLab
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 20

  return useQuery({
    queryKey: peopleKeys.labAssignments(tenantSlug(), filters),
    queryFn: async () => {
      const resp = await apiClient.get("/people/lab-assignments", { params })
      return { items: unwrap<LabAssignment[]>(resp), meta: readMeta(resp) }
    },
  })
}

/** Struktur kepengurusan laboratorium aktif pada satu periode. */
export function useCurrentLabAssignments(academicPeriod: string | null) {
  return useQuery({
    queryKey: peopleKeys.currentLabAssignments(tenantSlug(), academicPeriod ?? ""),
    queryFn: async () =>
      unwrap<LabAssignment[]>(
        await apiClient.get("/people/lab-assignments/current", {
          params: { academic_period: academicPeriod },
        }),
      ),
    enabled: Boolean(academicPeriod),
  })
}

/** Detail satu penugasan laboratorium. */
export function useLabAssignment(id: string | null) {
  return useQuery({
    queryKey: peopleKeys.labAssignmentDetail(tenantSlug(), id),
    queryFn: async () =>
      unwrap<LabAssignment>(await apiClient.get(`/people/lab-assignments/${id}`)),
    enabled: Boolean(id),
  })
}

/** Tunjuk tenaga laboratorium untuk satu periode. */
export function useCreateLabAssignment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: LabAssignmentInput) =>
      unwrap<LabAssignment>(await apiClient.post("/people/lab-assignments", input)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

/** Ubah penugasan laboratorium. */
export function useUpdateLabAssignment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      input,
    }: {
      id: string
      input: Partial<LabAssignmentInput>
    }) =>
      unwrap<LabAssignment>(
        await apiClient.patch(`/people/lab-assignments/${id}`, input),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

/** Hapus (soft) penugasan laboratorium. */
export function useDeleteLabAssignment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string }>(await apiClient.delete(`/people/lab-assignments/${id}`)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

// -------------------------------------------------------------- certificates

/** Daftar sertifikat Asprak. */
export function useCertificates(filters: CertificateFilters = {}) {
  const params: Record<string, string | number> = {}
  if (filters.asprakProfileId) params.asprak_profile_id = filters.asprakProfileId
  if (filters.academicPeriod) params.academic_period = filters.academicPeriod
  if (filters.certificateType) params.certificate_type = filters.certificateType
  if (filters.status) params.status = filters.status
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 20

  return useQuery({
    queryKey: peopleKeys.certificates(tenantSlug(), filters),
    queryFn: async () => {
      const resp = await apiClient.get("/people/certificates", { params })
      return { items: unwrap<AsprakCertificate[]>(resp), meta: readMeta(resp) }
    },
  })
}

/** Detail satu sertifikat. */
export function useCertificate(id: string | null) {
  return useQuery({
    queryKey: peopleKeys.certificateDetail(tenantSlug(), id),
    queryFn: async () =>
      unwrap<AsprakCertificate>(await apiClient.get(`/people/certificates/${id}`)),
    enabled: Boolean(id),
  })
}

/** Terbitkan sertifikat untuk seorang Asprak. */
export function useIssueCertificate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: CertificateInput) =>
      unwrap<AsprakCertificate>(await apiClient.post("/people/certificates", input)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

/** Cabut sertifikat yang sudah terbit. */
export function useRevokeCertificate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) =>
      unwrap<AsprakCertificate>(
        await apiClient.post(`/people/certificates/${id}/revoke`, {
          revocation_reason: reason,
        }),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all(tenantSlug()) })
    },
  })
}

// ------------------------------------------------------------------ reports

/** Rekap honorarium per Asprak. */
export function useHonorariumReport(academicPeriod: string | null) {
  return useQuery({
    queryKey: peopleKeys.honorarium(tenantSlug(), academicPeriod),
    queryFn: async () =>
      unwrap<HonorariumReport>(
        await apiClient.get("/people/reports/honorarium", {
          params: academicPeriod ? { academic_period: academicPeriod } : undefined,
        }),
      ),
  })
}
