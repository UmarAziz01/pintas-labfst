/**
 * @features/service-requests/api/useServiceRequests
 *
 * Hook React Query untuk modul "Pengajuan Layanan" (service requests):
 * katalog jenis layanan, daftar tiket untuk halaman tracing admin, ringkasan
 * jumlah per kategori & tab status, detail tiket beserta timeline, dan seluruh
 * mutasi operasional (verifikasi, tolak, serah terima, pengembalian).
 *
 * Endpoint publik (form pengajuan tanpa login & lacak tiket) memakai
 * {@link usePublicServiceTypes}, {@link useSubmitPublicServiceRequest}, dan
 * {@link useTrackPublicServiceRequest}.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"
import type { FieldCondition } from "@/features/service-requests/data/formFields"

export type ServiceCategory = "internal" | "external"
export type ApprovalStatus = "pending" | "approved" | "rejected" | "cancelled"
export type PickupStatus = "not_taken" | "taken" | "not_required"
export type ReturnStatus = "not_returned" | "returned_complete" | "returned_incomplete"
export type LiabilityStatus = "none" | "pending" | "complete"
export type RequestStatus =
  | "submitted"
  | "pending_approval"
  | "approved"
  | "picked_up"
  | "returned"
  | "closed"
  | "rejected"
  | "cancelled"

/** Tab status cepat pada halaman tracing (sesuai rancangan di ref.html). */
export type RequestView =
  | "ALL"
  | "PENDING"
  | "APPROVED_READY"
  | "ONGOING"
  | "ISSUE"
  | "CLOSED"

/** Filter status alat pada halaman tracing. */
export type ToolStatusFilter =
  | "not_taken"
  | "taken"
  | "not_required"
  | "not_returned"
  | "returned_incomplete"
  | "returned_complete"
  | "no_tools"

export const APPROVAL_STATUS_LABEL: Record<ApprovalStatus, string> = {
  pending: "Pending Approval",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
}

export const PICKUP_STATUS_LABEL: Record<PickupStatus, string> = {
  not_taken: "Belum Diambil",
  taken: "Sudah Diambil",
  not_required: "Tanpa Alat",
}

export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
  not_returned: "Belum Dikembalikan",
  returned_complete: "Dikembalikan Lengkap",
  returned_incomplete: "Dikembalikan Belum Lengkap",
}

export const LIABILITY_STATUS_LABEL: Record<LiabilityStatus, string> = {
  none: "Komplit",
  pending: "Tidak Komplit",
  complete: "Komplit",
}

export const CATEGORY_LABEL: Record<ServiceCategory, string> = {
  internal: "Internal",
  external: "Eksternal",
}

export const VIEW_TABS: { key: RequestView; label: string }[] = [
  { key: "ALL", label: "Semua" },
  { key: "PENDING", label: "Pending Approval" },
  { key: "APPROVED_READY", label: "Approved / Siap" },
  { key: "ONGOING", label: "Sedang Berjalan" },
  { key: "ISSUE", label: "Bermasalah (Tanggungan)" },
  { key: "CLOSED", label: "Selesai / Ditolak / Batal" },
]

export const TOOL_STATUS_OPTIONS: { value: ToolStatusFilter; label: string }[] = [
  { value: "not_taken", label: "Belum Diambil" },
  { value: "taken", label: "Sudah Diambil" },
  { value: "not_required", label: "Tanpa Alat (Ditandai)" },
  { value: "not_returned", label: "Belum Dikembalikan" },
  { value: "returned_incomplete", label: "Dikembalikan Belum Lengkap" },
  { value: "returned_complete", label: "Dikembalikan Lengkap" },
  { value: "no_tools", label: "Tanpa Alat" },
]

/** Aturan validasi jawaban per pertanyaan. */
export interface ValidationRules {
  min_length?: number
  max_length?: number
  min?: number
  max?: number
  pattern?: string
  max_files?: number
  max_choices?: number
  allowed_mime?: string[]
}

/** Pengaturan satu pertanyaan form pengajuan per jenis layanan. */
export interface ServiceTypeFieldSetting {
  key: string
  label?: string
  placeholder?: string
  hint?: string
  description?: string
  required?: boolean
  /** Tampilkan pertanyaan ini di form layanan tersebut. */
  visible?: boolean
  /** Tipe jawaban untuk pertanyaan tambahan. */
  type?: "text" | "longtext" | "number" | "date" | "choice" | "multi" | "file"
  /** Daftar nilai yang tersedia untuk jawaban pertanyaan. */
  options?: string[]
  /** Aturan validasi jawaban. */
  validation?: ValidationRules
  /** Syarat kemunculan pertanyaan. */
  condition?: FieldCondition | null
}

export interface ServiceType {
  id: string
  tenant_id: string
  category: ServiceCategory
  code: string
  sub_type: string | null
  label: string
  pool: string | null
  needs_approval: boolean
  requires_tools: boolean
  requires_room: boolean
  requires_members: boolean
  requires_schedule: boolean
  /** Minimal jarak hari pengajuan terhadap tanggal kegiatan (1 = minimal H-1). */
  min_days_before: number
  /** Maksimal jarak hari pengajuan terhadap tanggal kegiatan (null = tanpa batas). */
  max_days_before: number | null
  /** Kelompok kerja layanan (praktikum, penelitian, peminjaman, lembur, clearance). */
  group: string | null
  /** Ruangan boleh diisi "Lapangan / Outdoor" — untuk kegiatan di luar lab. */
  allows_field_location: boolean
  /** Urutan blok isian form pengajuan untuk layanan ini. */
  field_order: string[] | null
  /** Metadata per pertanyaan: kalimat, contoh, panduan, deskripsi, wajib. */
  field_settings: ServiceTypeFieldSetting[] | null
  is_active: boolean
  /** Alur persetujuan berjenjang yang dipakai layanan ini (null = verifikator tunggal). */
  approval_flow_id: string | null
}

export interface ServiceRequestItem {
  id: string
  request_id: string
  asset_item_id: string | null
  item_code: string | null
  item_name: string
  item_type: string
  pool: string | null
  quantity: number
  unit: string
  released_qty: number
  returned_qty: number
  condition_required: string
  unit_condition: string | null
  status: string
  origin?: string
  revision_no?: number
  /** Unit inventaris yang terkunci untuk item ini saat pengajuan disetujui. */
  locked_units?: { unit_id: string | null; status: string }[]
}

export interface ServiceRequestAssignee {
  id: string
  request_id: string
  user_id: string | null
  name: string
  student_id: string | null
  subject: string | null
  status: string
}

export interface ServiceRequestMember {
  id: string
  request_id: string
  name: string
  member_id: string | null
  is_leader: boolean
}

export interface ServiceRequestTimeline {
  id: string
  request_id: string
  event_code: string
  title: string
  description: string | null
  from_status: string | null
  to_status: string | null
  actor_name: string | null
  visibility: string
  metadata: Record<string, unknown>
  created_at: string | null
}

/** Satu tahap alur persetujuan beserta statusnya. */
export type ApprovalStepStatus =
  | "waiting"
  | "pending"
  | "approved"
  | "rejected"
  | "returned"
  | "skipped"
  | "cancelled"

export interface ApprovalStep {
  step_order: number
  name: string
  approver_type: string
  approver_role_code: string | null
  approver_label: string
  approver_names: string[]
  status: ApprovalStepStatus
  status_label: string
  decided_at: string | null
}

/** Surat yang dibuat dari sebuah pengajuan layanan. */
export interface ServiceRequestLetter {
  id: string
  letter_no: string | null
  status: string
  subject: string | null
  doc_code: string | null
  pdf_object_id: string | null
  issued_at: string | null
}

export interface ServiceRequest {
  id: string
  tenant_id: string
  ticket_code: string
  letter_no: string
  letter_year: number
  service_type_id: string
  category: ServiceCategory
  service_code: string
  service_label: string
  title: string
  applicant_name: string
  applicant_id: string
  applicant_batch: string | null
  applicant_email: string | null
  applicant_phone: string | null
  applicant_org: string | null
  requester_user_id: string | null
  org_unit_id: string | null
  room_id: string | null
  room_name: string | null
  scheduled_date: string | null
  scheduled_start: string | null
  scheduled_end: string | null
  form_data: Record<string, unknown>
  verifier_user_id: string | null
  verifier_name: string | null
  verifier_email: string | null
  verifier_nip: string | null
  approval_status: ApprovalStatus
  approved_at: string | null
  rejection_reason: string | null
  pickup_status: PickupStatus
  picked_up_at: string | null
  pickup_note: string | null
  return_status: ReturnStatus
  returned_at: string | null
  return_note: string | null
  liability_status: LiabilityStatus
  is_practicum: boolean
  practicum_completed: boolean
  status: RequestStatus
  submitted_at: string | null
  closed_at: string | null
  items: ServiceRequestItem[]
  assignees: ServiceRequestAssignee[]
  members: ServiceRequestMember[]
  timeline: ServiceRequestTimeline[]
  approval_steps?: ApprovalStep[]
  approval_stage_label?: string
  /** Surat pengikut pengajuan — null kalau surat belum pernah dibuat. */
  letter?: ServiceRequestLetter | null
}

export interface ServiceRequestSummary {
  all: number
  internal: number
  external: number
  by_status: Record<string, number>
  by_view: Record<RequestView, number>
}

export interface ServiceRequestListMeta {
  page: number
  per_page: number
  total: number
  total_pages: number
}

export interface ServiceRequestFilters {
  category?: ServiceCategory | null
  view?: RequestView | null
  toolStatus?: ToolStatusFilter | null
  serviceCode?: string | null
  search?: string
  page?: number
  perPage?: number
  enabled?: boolean
}

export interface RequestItemInput {
  asset_item_id?: string | null
  item_code?: string | null
  item_name: string
  item_type?: string
  pool?: string | null
  quantity?: number
  unit?: string
  condition_required?: string
}

export interface MemberInput {
  name: string
  member_id?: string | null
  is_leader?: boolean
}

export interface AssigneeInput {
  user_id?: string | null
  name: string
  student_id?: string | null
  subject?: string | null
}

export interface PublicServiceRequestInput {
  service_type_id: string
  title: string
  applicant_name: string
  applicant_id: string
  applicant_batch?: string | null
  applicant_email?: string | null
  applicant_phone?: string | null
  applicant_org?: string | null
  room_id?: string | null
  /** Wajib untuk layanan berjadwal; kosong untuk layanan tanpa jadwal. */
  scheduled_date?: string | null
  scheduled_start?: string | null
  scheduled_end?: string | null
  /** Isian khas per jenis layanan (mis. "keperluan"). */
  form_data?: Record<string, unknown>
  /** ID pengguna pembimbing — diambil dari daftar yang tersedia di server. */
  verifier_user_id?: string | null
  verifier_name?: string | null
  /** Email verifikator — dipakai untuk mengirim email persetujuan satu-klik. */
  verifier_email?: string | null
  items?: RequestItemInput[]
  assignees?: AssigneeInput[]
  members?: MemberInput[]
  /** Honeypot — biarkan kosong. */
  website?: string | null
}

export interface PublicSubmitResult {
  ticket_code: string
  letter_no: string
  status: RequestStatus
  tracking_token: string
  tracking_url: string
}

/** Hasil lacak publik — serializer tiket + label siap tampil. */
export type PublicTrackResult = Omit<
  ServiceRequest,
  "applicant_email" | "applicant_phone"
> & {
  approval_status_label: string
  approval_stage_label: string
  approval_steps: ApprovalStep[]
  pickup_status_label: string
  return_status_label: string
  liability_status_label: string
}

/** Data tiket lama untuk diisi ulang form pengajuan ("Ajukan Ulang"). */
export interface PublicPrefillResult {
  ticket_code: string
  service_type_id: string
  category: ServiceCategory
  service_code: string
  service_label: string
  title: string
  applicant_name: string
  applicant_id: string
  applicant_batch: string | null
  applicant_org: string | null
  room_id: string | null
  scheduled_date: string | null
  scheduled_start: string | null
  scheduled_end: string | null
  form_data: Record<string, unknown>
  verifier_user_id: string | null
  verifier_name: string | null
  verifier_email: string | null
  verifier_nip: string | null
  items: ServiceRequestItem[]
  members: ServiceRequestMember[]
  assignees: ServiceRequestAssignee[]
}

function unwrap<T>(response: { data: { data: T } }): T {
  return response.data.data
}

// ------------------------------------------------------------------ queries

export function useServiceTypes(category?: ServiceCategory | null) {
  return useQuery({
    queryKey: queryKeys.serviceRequests.serviceTypes(category),
    queryFn: async () =>
      unwrap<ServiceType[]>(
        await apiClient.get("/service-types", {
          params: category ? { category } : undefined,
        }),
      ),
  })
}

/** Simpan pengaturan jenis layanan (batas waktu & urutan blok isian). */
export function useUpdateServiceType() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: {
        min_days_before?: number
        max_days_before?: number | null
        field_order?: string[]
        field_settings?: ServiceTypeFieldSetting[]
      }
    }) => unwrap<ServiceType>(await apiClient.patch(`/service-types/${id}`, payload)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["serviceRequests"] })
    },
  })
}

export function useServiceRequests(filters: ServiceRequestFilters = {}) {
  const params: Record<string, string | number> = {}
  if (filters.category) params.category = filters.category
  if (filters.view && filters.view !== "ALL") params.view = filters.view
  if (filters.toolStatus) params.tool_status = filters.toolStatus
  if (filters.serviceCode) params.service_code = filters.serviceCode
  if (filters.search) params.search = filters.search
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 50

  return useQuery({
    queryKey: queryKeys.serviceRequests.list(filters),
    queryFn: async () => {
      const resp = await apiClient.get("/service-requests", { params })
      return {
        items: unwrap<ServiceRequest[]>(resp),
        meta: (resp.data.meta ?? null) as ServiceRequestListMeta | null,
      }
    },
    enabled: filters.enabled ?? true,
  })
}

export function useServiceRequestSummary(
  category?: ServiceCategory | null,
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: queryKeys.serviceRequests.summary(category),
    queryFn: async () =>
      unwrap<ServiceRequestSummary>(
        await apiClient.get("/service-requests/stats/summary", {
          params: category ? { category } : undefined,
        }),
      ),
    enabled: options.enabled ?? true,
  })
}

export function useServiceRequestDetail(id: string | null) {
  return useQuery({
    queryKey: queryKeys.serviceRequests.detail(id),
    queryFn: async () => unwrap<ServiceRequest>(await apiClient.get(`/service-requests/${id}`)),
    enabled: Boolean(id),
  })
}

// ---------------------------------------------------------------- mutations

function useInvalidateRequests() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: queryKeys.serviceRequests.all() })
  }
}

/** Setujui tiket yang menunggu verifikasi. */
export function useApproveServiceRequest() {
  const invalidate = useInvalidateRequests()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<ServiceRequest>(await apiClient.post(`/service-requests/${id}/verify`)),
    onSuccess: invalidate,
  })
}

/** Terbitkan ulang surat pengikut pengajuan dengan data terbaru. */
export function useRegenerateServiceRequestLetter() {
  const invalidate = useInvalidateRequests()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{
        letter: ServiceRequestLetter | null
        letter_id: string | null
        letter_no: string | null
        pdf_object_id: string | null
      }>(await apiClient.post(`/service-requests/${id}/letter/regenerate`)),
    onSuccess: () => {
      invalidate()
      void qc.invalidateQueries({ queryKey: queryKeys.letters.list() })
    },
  })
}

/** Tolak tiket — alasan wajib diisi. */
export function useRejectServiceRequest() {
  const invalidate = useInvalidateRequests()
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) =>
      unwrap<ServiceRequest>(
        await apiClient.post(`/service-requests/${id}/reject`, { reason }),
      ),
    onSuccess: invalidate,
  })
}

/** Batalkan tiket (ganti jadwal/ruang). */
export function useCancelServiceRequest() {
  const invalidate = useInvalidateRequests()
  return useMutation({
    mutationFn: async ({ id, note }: { id: string; note: string }) =>
      unwrap<ServiceRequest>(
        await apiClient.post(`/service-requests/${id}/cancel`, {
          title: "Tiket dibatalkan",
          description: note,
        }),
      ),
    onSuccess: invalidate,
  })
}

/** Serahkan alat/bahan — status menjadi "Sudah Diambil". */
export function usePickupServiceRequest() {
  const invalidate = useInvalidateRequests()
  return useMutation({
    mutationFn: async ({
      id,
      note,
      items,
    }: {
      id: string
      note?: string | null
      /** Rincian barang yang diserahkan; kosong = serah terima seluruh alat. */
      items?: { item_id: string; quantity: number }[]
    }) =>
      unwrap<ServiceRequest>(
        await apiClient.post(`/service-requests/${id}/pickup`, {
          note: note ?? null,
          items: items ?? [],
        }),
      ),
    onSuccess: invalidate,
  })
}

/** Catat pengembalian alat & settlement tanggungan. */
export function useReturnServiceRequest() {
  const invalidate = useInvalidateRequests()
  return useMutation({
    mutationFn: async ({
      id,
      completeness,
      condition,
      note,
      items,
    }: {
      id: string
      completeness: "returned_complete" | "returned_incomplete"
      condition: "good" | "light_damage" | "heavy_damage" | "lost"
      note?: string | null
      /** Hasil pemeriksaan per item; kosong = seluruh sisa alat dianggap kembali. */
      items?: { item_id: string; returned_qty: number; condition: string }[]
    }) =>
      unwrap<ServiceRequest>(
        await apiClient.post(`/service-requests/${id}/return`, {
          completeness,
          condition,
          note: note ?? null,
          items: items ?? [],
        }),
      ),
    onSuccess: invalidate,
  })
}

/** Tambah bahan susulan pada tiket yang sedang berjalan. */
export function useAddServiceRequestItem() {
  const invalidate = useInvalidateRequests()
  return useMutation({
    mutationFn: async ({ id, item }: { id: string; item: RequestItemInput }) =>
      unwrap<ServiceRequest>(
        await apiClient.post(`/service-requests/${id}/items`, item),
      ),
    onSuccess: invalidate,
  })
}

/** Konfirmasi praktikum selesai untuk tiket tanpa alat. */
export function useCompletePracticum() {
  const invalidate = useInvalidateRequests()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<ServiceRequest>(
        await apiClient.post(`/service-requests/${id}/practicum-complete`),
      ),
    onSuccess: invalidate,
  })
}

/** Catat catatan manual pada timeline tracing. */
export function useAddTimelineNote() {
  const invalidate = useInvalidateRequests()
  return useMutation({
    mutationFn: async ({
      id,
      title,
      description,
    }: {
      id: string
      title: string
      description?: string | null
    }) =>
      unwrap<ServiceRequest>(
        await apiClient.post(`/service-requests/${id}/timeline`, {
          title,
          description: description ?? null,
          visibility: "internal",
        }),
      ),
    onSuccess: invalidate,
  })
}

// -------------------------------------------------------------- public APIs

export function usePublicServiceTypes(category?: ServiceCategory | null) {
  return useQuery({
    queryKey: queryKeys.serviceRequests.serviceTypes(category),
    queryFn: async () =>
      unwrap<ServiceType[]>(
        await apiClient.get("/public/service-types", {
          params: category ? { category } : undefined,
        }),
      ),
  })
}

/** Kirim pengajuan layanan tanpa login. */
export function useSubmitPublicServiceRequest() {
  return useMutation({
    mutationFn: async (input: PublicServiceRequestInput) =>
      unwrap<PublicSubmitResult>(
        await apiClient.post("/public/service-requests", input),
      ),
  })
}

/** Ambil data tiket lama untuk mengisi ulang form ("Ajukan Ulang"). */
export function usePublicPrefill(
  ticketCode: string | null,
  applicantId: string | null,
) {
  return useQuery({
    queryKey: ["serviceRequests", "public", "prefill", ticketCode, applicantId],
    queryFn: async () =>
      unwrap<PublicPrefillResult>(
        await apiClient.get(`/public/service-requests/${ticketCode}/prefill`, {
          params: { applicant_id: applicantId },
        }),
      ),
    enabled: Boolean(ticketCode && applicantId),
  })
}

/** Lacak tiket secara publik (butuh tiket + nomor surat/NIM). */
export function useTrackPublicServiceRequest() {
  return useMutation({
    mutationFn: async (params: {
      ticket_code: string
      letter_no?: string | null
      applicant_id?: string | null
    }) =>
      unwrap<PublicTrackResult>(
        await apiClient.get("/public/service-requests/track", {
          params: {
            ticket_code: params.ticket_code,
            letter_no: params.letter_no || undefined,
            applicant_id: params.applicant_id || undefined,
          },
        }),
      ),
  })
}

/** Satu barang tambahan yang diminta pemohon. */
export interface PublicAdditionalItemInput {
  item_name: string
  quantity: number
  unit: string
}

/** Hasil proses permintaan tambahan alat/bahan. */
export interface PublicAdditionalItemsResult {
  ticket_code: string
  revision_no: number
  additional_status: string
  approved: PublicAdditionalItemInput[]
  rejected: PublicAdditionalItemInput[]
  letter_revised: boolean
}

/** Ajukan tambahan alat/bahan pada tiket yang sudah disetujui (tanpa login). */
export function useAddPublicServiceRequestItems() {
  return useMutation({
    mutationFn: async (params: {
      ticket_code: string
      tracking_token: string
      applicant_id: string
      reason: string
      items: PublicAdditionalItemInput[]
    }) =>
      unwrap<PublicAdditionalItemsResult>(
        await apiClient.post(
          `/public/service-requests/${params.ticket_code}/additional`,
          {
            tracking_token: params.tracking_token,
            applicant_id: params.applicant_id,
            reason: params.reason,
            items: params.items,
          },
        ),
      ),
  })
}
