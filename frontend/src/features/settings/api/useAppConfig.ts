import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"
import { usePintasAuthStore } from "@/core/auth/authStore"

export type AppConfigScopeMode = "platform" | "tenant"

export interface AppConfigItemField {
  key: string
  label: string
  type: string
  required: boolean
  placeholder: string
}

export interface AppConfigCatalogSetting {
  key: string
  label: string
  group: string
  type: string
  description: string
  options: string[]
  item_fields: AppConfigItemField[]
  tenant_overridable: boolean
  live: boolean
  secret: boolean
}

export interface AppConfigGroup {
  id: string
  label: string
  settings: string[]
}

export interface AppConfigCatalog {
  groups: AppConfigGroup[]
  group_labels: Record<string, string>
  settings: AppConfigCatalogSetting[]
}

export interface AppConfigValue {
  key: string
  group: string
  value: unknown
  default: unknown
  is_overridden: boolean
  is_set: boolean
  tenant_overridable: boolean
  live: boolean
  secret: boolean
}

export interface AppConfigScope {
  scope: AppConfigScopeMode
  tenant_id: string | null
  groups: AppConfigGroup[]
  settings: AppConfigValue[]
}

export interface AppConfigUpdateInput {
  values: Record<string, unknown>
  reset: string[]
}

function buildScopeUrl(
  scope: AppConfigScopeMode,
  isPlatform: boolean,
  tenantId: string | null,
): string {
  if (scope === "platform") return "/platform/app-config"
  if (isPlatform && tenantId) return `/platform/tenants/${tenantId}/app-config`
  return "/tenant/app-config"
}

export function useAppConfigCatalog() {
  const { isAuthenticated } = usePintasAuthStore()
  return useQuery({
    queryKey: queryKeys.settings.appConfigCatalog(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: AppConfigCatalog }>("/app-config/catalog")
      return resp.data.data
    },
    enabled: Boolean(isAuthenticated),
    staleTime: 5 * 60_000,
  })
}

export function useAppConfig(scope: AppConfigScopeMode, tenantId?: string | null) {
  const { isAuthenticated, user, tenant } = usePintasAuthStore()
  const isPlatform = Boolean(user?.is_platform_admin)
  const effectiveTenantId = tenantId || tenant?.id || null

  return useQuery({
    queryKey: queryKeys.settings.appConfig(
      scope,
      isPlatform ? effectiveTenantId : null,
    ),
    queryFn: async () => {
      const url = buildScopeUrl(scope, isPlatform, effectiveTenantId)
      const resp = await apiClient.get<{ data: AppConfigScope }>(url)
      return resp.data.data
    },
    enabled: Boolean(
      isAuthenticated && (scope === "platform" ? isPlatform : isPlatform || tenant?.slug),
    ),
  })
}

export function useSaveAppConfig(scope: AppConfigScopeMode, tenantId?: string | null) {
  const queryClient = useQueryClient()
  const { user, tenant } = usePintasAuthStore()
  const isPlatform = Boolean(user?.is_platform_admin)
  const effectiveTenantId = tenantId || tenant?.id || null

  return useMutation({
    mutationFn: async (input: AppConfigUpdateInput) => {
      const url = buildScopeUrl(scope, isPlatform, effectiveTenantId)
      const resp = await apiClient.put<{ data: { updated: string[] } }>(url, input)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["app-config"] })
    },
  })
}
