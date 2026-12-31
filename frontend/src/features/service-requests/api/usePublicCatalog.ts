/**
 * @features/service-requests/api/usePublicCatalog
 *
 * Hook React Query untuk endpoint publik yang dipakai form pengajuan tanpa
 * login: daftar ruang, daftar alat/bahan, dan daftar verifikator.
 *
 * Endpoint admin (/rooms, /assets/items) tidak bisa dipakai di sini karena
 * mewajibkan login — pemohon anonim harus memakai versi publik.
 */

import { useQuery } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"

export interface PublicRoom {
  id: string
  code: string
  name: string
  room_type: string
  capacity: number | null
  is_bookable: boolean
}

export interface PublicAssetItem {
  id: string
  code: string | null
  name: string
  pool: string
  unit_name: string | null
  available_qty: number
  tracking_mode: string
}

export interface PublicVerifier {
  id: string
  name: string
  email: string
  nip: string | null
  member_group: string | null
  role_code: string | null
  role_codes: string[]
}

export interface OneClickApprovalInfo {
  action: "approve" | "reject"
  expires_at: string
  ticket_code: string
  letter_no: string
  service_label: string
  applicant_name: string
  title: string
  scheduled_date: string | null
  scheduled_time: string | null
  room_name: string | null
  items_summary: string | null
  approval_status: string
}

export interface PublicPracticumProgram {
  id: string
  code: string
  name: string
}

export interface PublicPracticumSubject {
  id: string
  code: string
  name: string
}

/** Program studi asal mahasiswa — scope ``student``. */
export interface PublicStudyProgram {
  id: string
  code: string
  name: string
  /** Kode prodi pada NIM UINSA (mis. "06" = Sistem Informasi). */
  nim_code: string | null
}

/** Hasil pencarian identitas pemohon dari NIM/NIP. */
export interface PublicIdentityLookup {
  /** Sumber data: ``member``, ``asprak``, atau ``nim`` (NIM tak terdaftar). */
  source: "member" | "asprak" | "nim"
  full_name: string | null
  email: string | null
  phone: string | null
  study_program: {
    id: string | null
    code: string | null
    name: string | null
    nim_code: string | null
  } | null
  cohort_year: number | null
  member_group: string | null
  identifier: string | null
  nim: {
    nim: string
    faculty_code: string
    faculty_name: string | null
    entry_path_code: string
    entry_path_name: string | null
    study_program_code: string
    study_program_name: string | null
    cohort_year: number | null
    sequence: string
  } | null
}

export interface PublicPracticumCourse {
  id: string
  code: string
  title: string
  study_program_id: string
  study_program_name: string | null
  /** Mata kuliah yang dipakai acara ini. */
  subject_id: string | null
  subject_name: string | null
  /** Kelas-kelas yang diampu acara ini; pemohon memilih satu. */
  class_names: string[]
  /** Jam mulai bawaan acara, format "HH:MM". */
  start_time: string | null
  /** Unit lab yang dipakai acara ini. */
  org_unit_id: string | null
  org_unit_name: string | null
  /** Ruang lab yang dipakai acara ini. */
  rooms: Array<{
    id: string
    code: string
    name: string
    capacity: number | null
    room_type: string
  }>
  supervisors: Array<{ id: string; full_name: string; email: string | null }>
  /** Asisten praktikum yang terdaftar di acara ini. */
  asprak: Array<{ id: string; full_name: string }>
}

export interface PublicPracticumItem {
  asset_item_id: string | null
  item_code: string | null
  item_name: string
  item_type: string
  pool: string | null
  quantity: number | null
  unit: string
}

export interface PublicPracticumModule {
  id: string
  title: string
  items: PublicPracticumItem[]
}

export function usePublicRooms() {
  return useQuery({
    queryKey: queryKeys.public.rooms(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicRoom[] }>("/public/rooms")
      return resp.data.data
    },
    staleTime: 5 * 60_000,
  })
}

export function usePublicAssetItems(pool?: string | null) {
  return useQuery({
    queryKey: queryKeys.public.assetItems(pool),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicAssetItem[] }>(
        "/public/assets/items",
        { params: { pool: pool || undefined } },
      )
      return resp.data.data
    },
    staleTime: 60_000,
  })
}

export function usePublicVerifiers() {
  return useQuery({
    queryKey: queryKeys.public.verifiers(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicVerifier[] }>("/public/verifiers")
      return resp.data.data
    },
    staleTime: 10 * 60_000,
  })
}

export function usePublicStudyPrograms(enabled = true) {
  return useQuery({
    queryKey: queryKeys.public.studyPrograms(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicStudyProgram[] }>(
        "/public/study-programs",
        { params: { scope: "student" } },
      )
      return resp.data.data
    },
    enabled,
    staleTime: 10 * 60_000,
  })
}

export function usePublicIdentityLookup(identifier: string | null) {
  const key = identifier?.trim() ?? ""
  return useQuery({
    queryKey: queryKeys.public.identityLookup(key),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicIdentityLookup }>(
        "/public/identity/lookup",
        { params: { nim_or_nip: key } },
      )
      return resp.data.data
    },
    enabled: key.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  })
}

export function usePublicPracticumPrograms(enabled = true) {
  return useQuery({
    queryKey: queryKeys.public.practicumPrograms(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicPracticumProgram[] }>(
        "/public/practicums/programs",
      )
      return resp.data.data
    },
    enabled,
    staleTime: 5 * 60_000,
  })
}

export function usePublicPracticumSubjects(
  studyProgramId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.public.practicumSubjects(studyProgramId),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicPracticumSubject[] }>(
        "/public/practicums/subjects",
        { params: { study_program_id: studyProgramId || undefined } },
      )
      return resp.data.data
    },
    enabled,
    staleTime: 5 * 60_000,
  })
}

export function usePublicPracticumCourses(
  studyProgramId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.public.practicumCourses(studyProgramId),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicPracticumCourse[] }>(
        "/public/practicums/courses",
        { params: { study_program_id: studyProgramId || undefined } },
      )
      return resp.data.data
    },
    enabled,
    staleTime: 5 * 60_000,
  })
}

export function usePublicPracticumModules(courseId: string | null, enabled = true) {
  return useQuery({
    queryKey: queryKeys.public.practicumModules(courseId),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PublicPracticumModule[] }>(
        `/public/practicums/courses/${courseId}/modules`,
      )
      return resp.data.data
    },
    enabled: enabled && Boolean(courseId),
    staleTime: 5 * 60_000,
  })
}

export function useOneClickApprovalInfo(token: string | null) {
  return useQuery({
    queryKey: queryKeys.public.approvalInfo(token),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: OneClickApprovalInfo }>(
        "/public/approvals/one-click",
        { params: { token } },
      )
      return resp.data.data
    },
    enabled: Boolean(token),
    retry: false,
  })
}
