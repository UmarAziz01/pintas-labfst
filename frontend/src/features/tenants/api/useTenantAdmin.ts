import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import * as XLSX from "xlsx"
import { apiClient } from "@/core/api/client"
import { usePintasAuthStore } from "@/core/auth/authStore"

export interface TenantCreateInput {
  code: string
  slug: string
  name: string
  institution_type: "university" | "school" | "company" | "government"
  email?: string
  phone?: string
  address?: string
}

export interface DepartmentCreateInput {
  tenant_id: string
  parent_id?: string | null
  type: "faculty" | "study_program" | "laboratory" | "department" | "other"
  code: string
  name: string
  color_hex?: string
}

export interface TenantSSOConfig {
  configured: boolean
  id?: string
  tenant_id: string
  tenant_slug: string
  tenant_name: string
  provider: "keycloak" | "authentik" | "cloudflare" | "google" | "custom_oidc"
  display_name: string
  issuer_url: string
  client_id: string
  has_client_secret: boolean
  scopes: string
  claim_mapping: Record<string, string>
  auto_provision_user: boolean
  is_active: boolean
}

export interface TenantSSOUpsertInput {
  provider: "keycloak" | "authentik" | "cloudflare" | "google" | "custom_oidc"
  display_name: string
  issuer_url: string
  client_id: string
  client_secret?: string
  scopes: string
  auto_provision_user: boolean
  is_active: boolean
}

export interface TenantUpdateInput {
  id: string
  code?: string
  slug?: string
  name?: string
  institution_type?: "university" | "school" | "company" | "government"
  email?: string
  is_active?: boolean
}

export interface DepartmentUpdateInput {
  id: string
  type?: "faculty" | "study_program" | "laboratory" | "department" | "other"
  code?: string
  name?: string
  color_hex?: string
  is_active?: boolean
}

export interface BulkImportResult {
  created: number
  skipped: number
  errors: Array<{ row: number; error: string }>
}

export interface PlatformMembershipSummary {
  tenant_id: string
  tenant_code: string
  tenant_slug: string
  tenant_name: string
  member_type: "internal" | "external"
  roles: Array<{
    role_code: string
    org_unit_id?: string | null
    org_unit_code?: string | null
    org_unit_name?: string | null
  }>
}

export interface PlatformAccessGrant {
  id: string
  tenant_id: string
  role_code: string
  org_unit_id?: string | null
  org_unit_code?: string | null
  org_unit_name?: string | null
  include_descendants?: boolean
}

export interface PlatformRoleSummary {
  id: string
  tenant_id: string
  code: string
  name: string
  description?: string | null
  /** Tipe unit organisasi yang boleh dipakai sebagai scope role ini (null = seluruh tenant). */
  allowed_scope_types?: string[] | null
  is_system?: boolean
}

export interface ManagedUserRow {
  id: string
  email: string
  username?: string | null
  full_name: string
  phone?: string | null
  status: "active" | "suspended" | "inactive"
  member_type?: "internal" | "external" | null
  role_codes?: string[]
  org_unit_id?: string | null
  org_unit_code?: string | null
  org_unit_name?: string | null
  org_unit_type?: string | null
  memberships?: PlatformMembershipSummary[]
  access_grants?: PlatformAccessGrant[]
}

export function useManagedUsers() {
  const { isAuthenticated, user, tenant } = usePintasAuthStore()
  const isPlatform = Boolean(user?.is_platform_admin)
  return useQuery({
    queryKey: ["managed-users", isPlatform ? "platform" : tenant?.slug ?? "none"],
    queryFn: async () => {
      const url = isPlatform ? "/platform/users" : "/tenant/members"
      const resp = await apiClient.get<{ data: ManagedUserRow[] }>(url)
      return resp.data.data
    },
    enabled: Boolean(isAuthenticated && (isPlatform || tenant?.slug)),
  })
}

export function useCreateManagedUser() {
  const queryClient = useQueryClient()
  const { user } = usePintasAuthStore()
  const isPlatform = Boolean(user?.is_platform_admin)
  return useMutation({
    mutationFn: async (payload: {
      email: string
      username?: string
      full_name: string
      phone?: string
      password: string
      member_type?: "internal" | "external"
      tenant_id?: string
      role_code?: string
      org_unit_id?: string
    }) => {
      const url = isPlatform ? "/platform/users" : "/tenant/members"
      const resp = await apiClient.post(url, payload)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["managed-users"] })
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["tenant", "overview"] })
    },
  })
}

export function useUpdateManagedUser() {
  const queryClient = useQueryClient()
  const { user } = usePintasAuthStore()
  const isPlatform = Boolean(user?.is_platform_admin)
  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: {
      id: string
      email?: string
      username?: string
      full_name?: string
      phone?: string
      status?: "active" | "suspended" | "inactive"
      member_type?: "internal" | "external"
      role_code?: string
      org_unit_id?: string | null
    }) => {
      const url = isPlatform ? `/platform/users/${id}` : `/tenant/members/${id}`
      const resp = await apiClient.patch(url, payload)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["managed-users"] })
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["tenant", "overview"] })
    },
  })
}

export function useResetManagedUserPassword() {
  const { user } = usePintasAuthStore()
  const isPlatform = Boolean(user?.is_platform_admin)
  return useMutation({
    mutationFn: async ({ id, new_password }: { id: string; new_password: string }) => {
      const url = isPlatform
        ? `/platform/users/${id}/reset-password`
        : `/tenant/members/${id}/reset-password`
      const resp = await apiClient.post(url, { new_password })
      return resp.data.data
    },
  })
}

export function useSoftDeleteManagedUser() {
  const queryClient = useQueryClient()
  const { user } = usePintasAuthStore()
  const isPlatform = Boolean(user?.is_platform_admin)
  return useMutation({
    mutationFn: async (id: string) => {
      const url = isPlatform ? `/platform/users/${id}` : `/tenant/members/${id}`
      const resp = await apiClient.delete(url)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["managed-users"] })
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["tenant", "overview"] })
    },
  })
}

export function useAssignPlatformUserAccess() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      userId,
      ...payload
    }: {
      userId: string
      tenant_id: string
      org_unit_id?: string | null
      role_code: string
      member_type: "internal" | "external"
      include_descendants?: boolean
    }) => {
      const resp = await apiClient.post(`/platform/users/${userId}/access`, payload)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["managed-users"] })
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
    },
  })
}

export function useRevokePlatformUserAccess() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, tenantId }: { userId: string; tenantId: string }) => {
      const resp = await apiClient.delete(`/platform/users/${userId}/access/${tenantId}`)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["managed-users"] })
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
    },
  })
}

export function useUpdatePlatformUserAccess() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      userId,
      grantId,
      ...payload
    }: {
      userId: string
      grantId: string
      role_code: string
      org_unit_id?: string | null
      member_type: "internal" | "external"
      include_descendants?: boolean
    }) => {
      const resp = await apiClient.put(
        `/platform/users/${userId}/access-grants/${grantId}`,
        payload,
      )
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["managed-users"] })
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
    },
  })
}

export function useRevokePlatformUserAccessGrant() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, grantId }: { userId: string; grantId: string }) => {
      const resp = await apiClient.delete(`/platform/users/${userId}/access-grants/${grantId}`)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["managed-users"] })
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
    },
  })
}

export function useCreateTenant() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: TenantCreateInput) => {
      const resp = await apiClient.post("/platform/tenants", input)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["auth", "workspaces"] })
    },
  })
}

export function useCreateDepartment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: DepartmentCreateInput) => {
      const resp = await apiClient.post("/tenant/departments", input)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["tenant", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["auth", "workspaces"] })
    },
  })
}

export function useUpdateTenant() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...payload }: TenantUpdateInput) => {
      const resp = await apiClient.patch(`/platform/tenants/${id}`, payload)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["auth", "workspaces"] })
    },
  })
}

export function useSoftDeleteTenant() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const resp = await apiClient.delete(`/platform/tenants/${id}`)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["auth", "workspaces"] })
    },
  })
}

export function useImportTenants() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (items: TenantCreateInput[]) => {
      const resp = await apiClient.post<{ data: BulkImportResult }>("/platform/tenants/import", {
        items,
      })
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["auth", "workspaces"] })
    },
  })
}

export function useUpdateDepartment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...payload }: DepartmentUpdateInput) => {
      const resp = await apiClient.patch(`/platform/departments/${id}`, payload)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["tenant", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["auth", "workspaces"] })
    },
  })
}

export function useSoftDeleteDepartment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const resp = await apiClient.delete(`/platform/departments/${id}`)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["tenant", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["auth", "workspaces"] })
    },
  })
}

export function useImportDepartments() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (items: Array<Record<string, unknown>>) => {
      const resp = await apiClient.post<{ data: BulkImportResult }>(
        "/platform/departments/import",
        { items },
      )
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["platform", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["tenant", "overview"] })
      queryClient.invalidateQueries({ queryKey: ["auth", "workspaces"] })
    },
  })
}

export async function downloadPlatformExport(path: string, filename: string): Promise<void> {
  const resp = await apiClient.get(path, { responseType: "blob" })
  const url = URL.createObjectURL(resp.data as Blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function downloadTextFile(content: string, filename: string, mime = "text/csv;charset=utf-8"): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export async function parseImportFile(file: File): Promise<Array<Record<string, string>>> {
  const lower = file.name.toLowerCase()
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    const buf = await file.arrayBuffer()
    const wb = XLSX.read(buf, { type: "array" })
    const sheet = wb.Sheets[wb.SheetNames[0]]
    if (!sheet) return []
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" })
    return rows.map((r) => {
      const out: Record<string, string> = {}
      for (const [k, v] of Object.entries(r)) {
        const str = String(v ?? "").trim()
        if (str !== "") out[k.trim()] = str
      }
      return out
    })
  }

  const text = await file.text()
  if (lower.endsWith(".json")) {
    const parsed = JSON.parse(text) as unknown
    if (Array.isArray(parsed)) {
      return parsed as Array<Record<string, string>>
    }
    throw new Error("File JSON harus berupa array objek.")
  }

  // Simple RFC-4180-friendly CSV parser
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length < 2) return []

  const firstLine = lines[0]
  const delimiter = firstLine.includes(";") && !firstLine.includes(",") ? ";" : ","

  const splitCsvLine = (line: string): string[] => {
    const out: string[] = []
    let cur = ""
    let inQuotes = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === '"') {
        inQuotes = !inQuotes
      } else if (ch === delimiter && !inQuotes) {
        out.push(cur.trim())
        cur = ""
      } else {
        cur += ch
      }
    }
    out.push(cur.trim())
    return out
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.replace(/^"|"$/g, "").trim())
  return lines.slice(1).map((line) => {
    const cols = splitCsvLine(line)
    const obj: Record<string, string> = {}
    headers.forEach((h, idx) => {
      const val = (cols[idx] ?? "").replace(/^"|"$/g, "").trim()
      if (val !== "") obj[h] = val
    })
    return obj
  })
}

export function useTenantSsoConfig(tenantId?: string | null) {
  const { isAuthenticated, user, tenant } = usePintasAuthStore()
  const isPlatform = Boolean(user?.is_platform_admin)
  const effectiveId = tenantId || tenant?.id
  return useQuery({
    queryKey: ["sso-config", isPlatform ? effectiveId : tenant?.slug ?? "none"],
    queryFn: async () => {
      const url = isPlatform ? `/platform/tenants/${effectiveId}/sso` : "/tenant/sso"
      const resp = await apiClient.get<{ data: TenantSSOConfig }>(url)
      return resp.data.data
    },
    enabled: Boolean(isAuthenticated && (isPlatform ? effectiveId : tenant?.slug)),
  })
}

export function useSaveTenantSsoConfig(tenantId?: string | null) {
  const queryClient = useQueryClient()
  const { user, tenant } = usePintasAuthStore()
  const isPlatform = Boolean(user?.is_platform_admin)
  const effectiveId = tenantId || tenant?.id
  return useMutation({
    mutationFn: async (input: TenantSSOUpsertInput) => {
      if (isPlatform && !effectiveId) throw new Error("Tenant belum dipilih.")
      const url = isPlatform ? `/platform/tenants/${effectiveId}/sso` : "/tenant/sso"
      const resp = await apiClient.put<{ data: TenantSSOConfig }>(url, input)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["sso-config", isPlatform ? effectiveId : tenant?.slug ?? "none"],
      })
    },
  })
}
