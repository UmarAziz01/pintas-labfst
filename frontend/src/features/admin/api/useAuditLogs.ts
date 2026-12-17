/**
 * @features/admin/api/useAuditLogs
 *
 * Hook React Query untuk modul "Jejak Audit" (append-only, read-only):
 * daftar entri audit dengan filter, dan detail satu entri.
 *
 * Backend: `GET /api/v1/audit-logs` dan `GET /api/v1/audit-logs/{id}`.
 * Parameter `search` tidak tersedia di backend, sehingga difilter di sisi
 * klien pada halaman yang sedang dimuat.
 */

import { useQuery } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"

/** Satu entri jejak audit — bentuk field mengikuti `serialize_audit_log`. */
export interface AuditLog {
  id: string
  tenant_id: string
  actor_user_id: string | null
  actor_name: string | null
  actor_role: string | null
  action: string
  entity_type: string
  entity_id: string
  before_data: Record<string, unknown> | null
  after_data: Record<string, unknown> | null
  ip_address: string | null
  request_id: string | null
  user_agent: string | null
  created_at: string | null
}

/** Metadata paginasi dari envelope backend (`PaginationMeta`). */
export interface AuditLogListMeta {
  page: number
  per_page: number
  total: number
  total_pages: number
}

export interface AuditLogFilters {
  actor?: string | null
  entityType?: string | null
  action?: string | null
  entityId?: string | null
  dateFrom?: string | null
  dateTo?: string | null
  /** Pencarian bebas — difilter klien pada halaman yang sedang dimuat. */
  search?: string | null
  page?: number
  perPage?: number
}

function unwrap<T>(response: { data: { data: T } }): T {
  return response.data.data
}

/** Cocokkan satu baris audit dengan kata kunci pencarian bebas. */
function matchesSearch(log: AuditLog, term: string): boolean {
  const needle = term.trim().toLowerCase()
  if (!needle) return true
  const haystack = [
    log.action,
    log.entity_type,
    log.entity_id,
    log.actor_name ?? "",
    log.actor_role ?? "",
    log.ip_address ?? "",
    log.request_id ?? "",
  ]
    .join(" ")
    .toLowerCase()
  return haystack.includes(needle)
}

/**
 * Daftar jejak audit.
 *
 * Filter `actor` diteruskan ke backend (pencocokan sebagian pada nama aktor).
 * Filter `entity_type` & `action` dicocokkan persis di backend, jadi keduanya
 * difilter klien agar input bebas tetap berguna; `search` juga difilter klien.
 * `date_from`/`date_to` diteruskan ke backend.
 */
export function useAuditLogs(filters: AuditLogFilters = {}) {
  const params: Record<string, string | number> = {}
  if (filters.actor) params.actor = filters.actor
  if (filters.entityId) params.entity_id = filters.entityId
  if (filters.dateFrom) params.date_from = filters.dateFrom
  if (filters.dateTo) params.date_to = filters.dateTo
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 20

  return useQuery({
    queryKey: [...queryKeys.settings.auditLogs(), "list", filters],
    queryFn: async () => {
      const resp = await apiClient.get("/audit-logs", { params })
      const items = unwrap<AuditLog[]>(resp)
      const meta = (resp.data.meta ?? null) as AuditLogListMeta | null
      const entityType = filters.entityType?.trim().toLowerCase() ?? ""
      const action = filters.action?.trim().toLowerCase() ?? ""
      const search = filters.search?.trim() ?? ""
      return {
        items: items.filter((log) => {
          if (entityType && !log.entity_type.toLowerCase().includes(entityType)) return false
          if (action && !log.action.toLowerCase().includes(action)) return false
          if (search && !matchesSearch(log, search)) return false
          return true
        }),
        meta,
      }
    },
  })
}

/** Detail satu entri jejak audit. */
export function useAuditLogDetail(id: string | null) {
  return useQuery({
    queryKey: [...queryKeys.settings.auditLogs(), "detail", id],
    queryFn: async () => unwrap<AuditLog>(await apiClient.get(`/audit-logs/${id}`)),
    enabled: Boolean(id),
  })
}
