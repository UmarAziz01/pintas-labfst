import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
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

export function useTenantSsoConfig(tenantId?: string | null) {
  const { accessToken, user, tenant } = usePintasAuthStore()
  const isPlatform = Boolean(user?.is_platform_admin)
  const effectiveId = tenantId || tenant?.id
  return useQuery({
    queryKey: ["sso-config", isPlatform ? effectiveId : tenant?.slug ?? "none"],
    queryFn: async () => {
      const url = isPlatform ? `/platform/tenants/${effectiveId}/sso` : "/tenant/sso"
      const resp = await apiClient.get<{ data: TenantSSOConfig }>(url)
      return resp.data.data
    },
    enabled: Boolean(accessToken && (isPlatform ? effectiveId : tenant?.slug)),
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
