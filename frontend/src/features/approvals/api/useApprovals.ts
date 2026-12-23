/**
 * @features/approvals/api/useApprovals
 *
 * Hook React Query untuk modul "Mesin Persetujuan" (approvals) di backend:
 * template alur berjenjang (flow + step), penerapan alur atas sebuah subjek
 * (approval request), tugas keputusan per approver (task), serta kotak masuk
 * tugas yang menunggu keputusan pengguna saat ini.
 *
 * Semua respons backend dibungkus envelope `{ success, message, data, meta? }`
 * sehingga payload diambil dari `resp.data.data`.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"
import { getActiveTenantSlug } from "@/core/tenant/tenantResolver"

// ------------------------------------------------------------------- types

/** Status sebuah approval request (lihat `REQUEST_STATUSES` backend). */
export type ApprovalRequestStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "returned"
  | "cancelled"

/** Status satu tugas approval (lihat `TASK_STATUSES` backend). */
export type ApprovalTaskStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "returned"
  | "skipped"
  | "cancelled"

/** Cara pencarian approver untuk sebuah tahap. */
export type ApproverType =
  | "subject_unit"
  | "requester_unit"
  | "fixed_unit"
  | "specific_user"
  | "role_holder"
  | "request_verifier"

/**
 * Metadata satu jenis approver dari backend (`GET /approvals/approver-types`).
 * `requires_role_code` / `requires_ref` menentukan kolom mana yang wajib
 * diisi pada form konfigurasi tahap.
 */
export interface ApproverTypeMeta {
  value: ApproverType
  label: string
  description: string
  requires_role_code: boolean
  requires_ref: boolean
}

/** Orang yang bisa dipilih sebagai approver (`GET /approvals/approver-candidates`). */
export interface ApproverCandidate {
  id: string
  full_name: string
  username: string | null
  email: string
  role_codes: string[]
  org_unit_names: string[]
}

/** Peran yang bisa dipilih sebagai kode peran approver (`GET /approvals/approver-roles`). */
export interface ApproverRole {
  code: string
  name: string
}

/** Keputusan yang boleh diberikan approver atas satu tugas. */
export type ApprovalDecision = "approve" | "reject" | "return"

/** Satu tahap dalam template alur (`serialize_step`). */
export interface ApprovalFlowStep {
  id: string
  flow_id: string
  step_order: number
  name: string
  approver_type: ApproverType
  approver_ref: string | null
  approver_role_code: string | null
  min_approvals: number
  condition: Record<string, unknown> | null
  sla_hours: number | null
  allow_return: boolean
  created_at: string | null
  updated_at: string | null
}

/**
 * Tahap dalam snapshot alur yang dibekukan saat request dibuat.
 * Bentuknya mengikuti `build_flow_snapshot` — tidak punya `id`.
 */
export interface ApprovalRequestStep {
  step_order: number
  name: string
  approver_type: ApproverType
  approver_ref: string | null
  approver_role_code: string | null
  min_approvals: number
  condition: Record<string, unknown> | null
  sla_hours: number | null
  allow_return: boolean
}

/** Template alur persetujuan (`serialize_flow`). */
export interface ApprovalFlow {
  id: string
  tenant_id: string
  name: string
  description: string | null
  entity_type: string
  is_active: boolean
  created_by: string | null
  steps: ApprovalFlowStep[]
  created_at: string | null
  updated_at: string | null
}

/** Satu tugas keputusan untuk satu approver (`serialize_task`). */
export interface ApprovalTask {
  id: string
  approval_request_id: string
  step_order: number
  assignee_user_id: string | null
  assignee_role_code: string | null
  assignee_unit_id: string | null
  status: ApprovalTaskStatus
  decision_note: string | null
  decided_at: string | null
  decided_by: string | null
  signature_hash: string | null
  due_at: string | null
  created_at: string | null
}

/** Satu event timeline request (`serialize_timeline`). */
export interface ApprovalTimelineEvent {
  id: string
  approval_request_id: string
  event_code: string
  title: string
  description: string | null
  from_status: string | null
  to_status: string | null
  actor_user_id: string | null
  actor_name: string | null
  created_at: string | null
}

/** Penerapan sebuah alur atas sebuah subjek (`serialize_request`). */
export interface ApprovalRequest {
  id: string
  tenant_id: string
  flow_id: string | null
  flow_name: string | null
  entity_type: string
  entity_id: string
  requester_user_id: string | null
  requester_unit_id: string | null
  subject_unit_id: string | null
  status: ApprovalRequestStatus
  current_step_order: number | null
  due_at: string | null
  started_at: string | null
  completed_at: string | null
  context: Record<string, unknown>
  steps: ApprovalRequestStep[]
  tasks: ApprovalTask[]
  timeline: ApprovalTimelineEvent[]
  created_at: string | null
  updated_at: string | null
}

/** Ringkasan request yang menyertai item kotak masuk. */
export interface ApprovalInboxRequest {
  id: string
  entity_type: string
  entity_id: string
  status: ApprovalRequestStatus
  current_step_order: number | null
  due_at: string | null
  requester_user_id: string | null
  requester_name: string | null
  context: Record<string, unknown>
}

/** Satu baris kotak masuk: tugas yang menunggu keputusan pengguna ini. */
export interface ApprovalInboxItem {
  task: ApprovalTask
  request: ApprovalInboxRequest
}

/** Metadata paginasi bawaan backend. */
export interface ApprovalListMeta {
  page: number
  per_page: number
  total: number
  total_pages: number
}

/** Filter daftar approval request. */
export interface ApprovalRequestFilters {
  status?: ApprovalRequestStatus | null
  entityType?: string | null
  entityId?: string | null
  flowId?: string | null
  mine?: boolean
  page?: number
  perPage?: number
  enabled?: boolean
}

/** Payload satu tahap saat membuat atau menambah tahap alur. */
export interface ApprovalFlowStepInput {
  name: string
  approver_type: ApproverType
  approver_ref?: string | null
  approver_role_code?: string | null
  min_approvals?: number
  sla_hours?: number | null
  allow_return?: boolean
}

/** Payload pembuatan template alur. */
export interface ApprovalFlowCreateInput {
  name: string
  description?: string | null
  entity_type: string
  is_active?: boolean
  steps?: ApprovalFlowStepInput[]
}

/** Payload pembaruan template alur. */
export interface ApprovalFlowUpdateInput {
  name?: string
  description?: string | null
  entity_type?: string
  is_active?: boolean
  steps?: ApprovalFlowStepInput[]
}

/** Payload pembuatan approval request. */
export interface ApprovalRequestCreateInput {
  flow_id: string
  entity_type: string
  entity_id: string
  context?: Record<string, unknown>
  requester_user_id?: string | null
  requester_unit_id?: string | null
  subject_unit_id?: string | null
}

/** Payload keputusan atas satu tugas. */
export interface ApprovalDecisionInput {
  taskId: string
  decision: ApprovalDecision
  note?: string | null
}

// -------------------------------------------------------------- label maps

export const APPROVAL_REQUEST_STATUS_LABEL: Record<ApprovalRequestStatus, string> = {
  pending: "Menunggu Persetujuan",
  approved: "Disetujui",
  rejected: "Ditolak",
  returned: "Dikembalikan",
  cancelled: "Dibatalkan",
}

export const APPROVAL_TASK_STATUS_LABEL: Record<ApprovalTaskStatus, string> = {
  pending: "Menunggu",
  approved: "Disetujui",
  rejected: "Ditolak",
  returned: "Dikembalikan",
  skipped: "Dilewati",
  cancelled: "Dibatalkan",
}

export const APPROVAL_DECISION_LABEL: Record<ApprovalDecision, string> = {
  approve: "Setujui",
  reject: "Tolak",
  return: "Kembalikan",
}

// ------------------------------------------------------------------ utils

/** Envelope respons backend: `{ success, message, data, meta? }`. */
interface ApiEnvelope<T> {
  success: boolean
  message: string
  data: T
  meta?: ApprovalListMeta | null
}

/** Ambil judul/subjek dari `context` request (backend menyimpannya bebas). */
export function approvalContextTitle(context: Record<string, unknown> | null | undefined) {
  if (!context) return null
  const title = context.title ?? context.subject ?? context.name
  return typeof title === "string" && title.length > 0 ? title : null
}

/**
 * Kode yang dibaca manusia dari `context` request.
 *
 * Id request hanya jadi cadangan — nomor tiket lebih berguna bagi approver.
 */
export function approvalContextCode(context: Record<string, unknown> | null | undefined) {
  if (!context) return null
  const code = context.ticket_code ?? context.letter_no
  return typeof code === "string" && code.length > 0 ? code : null
}

// ---------------------------------------------------------------- queries

/** Daftar template alur persetujuan. */
export function useApprovalFlows(
  options: {
    entityType?: string | null
    includeInactive?: boolean
    enabled?: boolean
  } = {},
) {
  const params: Record<string, string> = {}
  if (options.entityType) params.entity_type = options.entityType
  if (options.includeInactive) params.include_inactive = "true"

  return useQuery({
    queryKey: queryKeys.approvals.flows(),
    queryFn: async () => {
      const resp = await apiClient.get<ApiEnvelope<ApprovalFlow[]>>("/approvals/flows", {
        params,
      })
      return resp.data.data
    },
    enabled: options.enabled ?? true,
  })
}

/** Detail satu template alur beserta langkah-langkahnya. */
export function useApprovalFlow(flowId: string | null, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["approvals", getActiveTenantSlug(), "flow", flowId ?? "none"],
    queryFn: async () => {
      const resp = await apiClient.get<ApiEnvelope<ApprovalFlow>>(
        `/approvals/flows/${flowId}`,
      )
      return resp.data.data
    },
    enabled: Boolean(flowId) && (options.enabled ?? true),
  })
}

/** Daftar approval request sesuai filter (mis. hanya yang sedang berjalan). */
export function useApprovalRequests(filters: ApprovalRequestFilters = {}) {
  const params: Record<string, string | number> = {}
  if (filters.status) params.status = filters.status
  if (filters.entityType) params.entity_type = filters.entityType
  if (filters.entityId) params.entity_id = filters.entityId
  if (filters.flowId) params.flow_id = filters.flowId
  if (filters.mine) params.mine = "true"
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 20

  return useQuery({
    queryKey: ["approvals", getActiveTenantSlug(), "requests", filters],
    queryFn: async () => {
      const resp = await apiClient.get<ApiEnvelope<ApprovalRequest[]>>(
        "/approvals/requests",
        { params },
      )
      return {
        items: resp.data.data,
        meta: resp.data.meta ?? null,
      }
    },
    enabled: filters.enabled ?? true,
  })
}

/** Detail satu approval request: langkah, tugas, dan timeline. */
export function useApprovalRequest(
  requestId: string | null,
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: ["approvals", getActiveTenantSlug(), "request", requestId ?? "none"],
    queryFn: async () => {
      const resp = await apiClient.get<ApiEnvelope<ApprovalRequest>>(
        `/approvals/requests/${requestId}`,
      )
      return resp.data.data
    },
    enabled: Boolean(requestId) && (options.enabled ?? true),
  })
}

/** Kotak masuk: tugas yang menunggu keputusan pengguna saat ini. */
export function useApprovalInbox(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.approvals.inbox(),
    queryFn: async () => {
      const resp = await apiClient.get<ApiEnvelope<ApprovalInboxItem[]>>("/approvals/inbox")
      return resp.data.data
    },
    enabled: options.enabled ?? true,
  })
}

/**
 * Metadata jenis approver. Sumbernya backend supaya label, penjelasan, dan
 * kolom yang wajib diisi tidak perlu diduplikasi di frontend.
 */
export function useApproverTypes(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.approvals.approverTypes(),
    queryFn: async () => {
      const resp = await apiClient.get<ApiEnvelope<ApproverTypeMeta[]>>(
        "/approvals/approver-types",
      )
      return resp.data.data
    },
    enabled: options.enabled ?? true,
    staleTime: 5 * 60 * 1000,
  })
}

/** Orang-orang yang bisa dipilih sebagai approver pada tenant aktif. */
export function useApproverCandidates(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.approvals.approverCandidates(),
    queryFn: async () => {
      const resp = await apiClient.get<ApiEnvelope<ApproverCandidate[]>>(
        "/approvals/approver-candidates",
      )
      return resp.data.data
    },
    enabled: options.enabled ?? true,
    staleTime: 60 * 1000,
  })
}

/** Peran yang bisa dipilih sebagai kode peran approver pada tenant aktif. */
export function useApproverRoles(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.approvals.approverRoles(),
    queryFn: async () => {
      const resp = await apiClient.get<ApiEnvelope<ApproverRole[]>>(
        "/approvals/approver-roles",
      )
      return resp.data.data
    },
    enabled: options.enabled ?? true,
    staleTime: 60 * 1000,
  })
}

// --------------------------------------------------------------- mutations

/** Invalidasi seluruh cache approvals (prefix `["approvals"]`). */
function useInvalidateApprovals() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: ["approvals"] })
  }
}

/** Buat template alur baru (beserta daftar langkahnya). */
export function useCreateApprovalFlow() {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: async (input: ApprovalFlowCreateInput) => {
      const resp = await apiClient.post<ApiEnvelope<ApprovalFlow>>("/approvals/flows", {
        name: input.name,
        description: input.description ?? null,
        entity_type: input.entity_type,
        is_active: input.is_active ?? true,
        steps: input.steps ?? [],
      })
      return resp.data.data
    },
    onSuccess: invalidate,
  })
}

/** Ubah nama/deskripsi/status aktif sebuah template alur. */
export function useUpdateApprovalFlow() {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: async ({
      flowId,
      input,
    }: {
      flowId: string
      input: ApprovalFlowUpdateInput
    }) => {
      const resp = await apiClient.put<ApiEnvelope<ApprovalFlow>>(
        `/approvals/flows/${flowId}`,
        input,
      )
      return resp.data.data
    },
    onSuccess: invalidate,
  })
}

/** Hapus (soft delete) template alur. */
export function useDeleteApprovalFlow() {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: async (flowId: string) => {
      await apiClient.delete(`/approvals/flows/${flowId}`)
    },
    onSuccess: invalidate,
  })
}

/** Tambah satu tahap ke template alur yang sudah ada. */
export function useCreateApprovalFlowStep() {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: async ({
      flowId,
      input,
    }: {
      flowId: string
      input: ApprovalFlowStepInput
    }) => {
      const resp = await apiClient.post<ApiEnvelope<ApprovalFlow>>(
        `/approvals/flows/${flowId}/steps`,
        {
          name: input.name,
          approver_type: input.approver_type,
          approver_ref: input.approver_ref ?? null,
          approver_role_code: input.approver_role_code ?? null,
          min_approvals: input.min_approvals ?? 1,
          sla_hours: input.sla_hours ?? null,
          allow_return: input.allow_return ?? true,
        },
      )
      return resp.data.data
    },
    onSuccess: invalidate,
  })
}

/** Ubah satu tahap alur. */
export function useUpdateApprovalFlowStep() {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: async ({
      stepId,
      input,
    }: {
      stepId: string
      input: Partial<ApprovalFlowStepInput>
    }) => {
      const resp = await apiClient.put<ApiEnvelope<ApprovalFlow>>(
        `/approvals/steps/${stepId}`,
        input,
      )
      return resp.data.data
    },
    onSuccess: invalidate,
  })
}

/** Hapus satu tahap alur. */
export function useDeleteApprovalFlowStep() {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: async (stepId: string) => {
      await apiClient.delete(`/approvals/steps/${stepId}`)
    },
    onSuccess: invalidate,
  })
}

/** Mulai persetujuan untuk sebuah subjek (snapshot alur + buat tugas). */
export function useCreateApprovalRequest() {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: async (input: ApprovalRequestCreateInput) => {
      const resp = await apiClient.post<ApiEnvelope<ApprovalRequest>>(
        "/approvals/requests",
        {
          flow_id: input.flow_id,
          entity_type: input.entity_type,
          entity_id: input.entity_id,
          context: input.context ?? {},
          requester_user_id: input.requester_user_id ?? null,
          requester_unit_id: input.requester_unit_id ?? null,
          subject_unit_id: input.subject_unit_id ?? null,
        },
      )
      return resp.data.data
    },
    onSuccess: invalidate,
  })
}

/** Putuskan satu tugas approval (setujui / tolak / kembalikan). */
export function useDecideApprovalTask() {
  const invalidate = useInvalidateApprovals()
  return useMutation({
    mutationFn: async ({ taskId, decision, note }: ApprovalDecisionInput) => {
      const resp = await apiClient.post<ApiEnvelope<ApprovalRequest>>(
        `/approvals/tasks/${taskId}/decide`,
        { decision, note: note ?? null },
      )
      return resp.data.data
    },
    onSuccess: invalidate,
  })
}
