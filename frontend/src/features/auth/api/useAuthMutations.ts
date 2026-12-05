import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"
import {
  usePintasAuthStore,
  type AuthTenant,
  type AuthUser,
  type WorkspaceDepartment,
} from "@/core/auth/authStore"

export interface AuthTokenPayload {
  access_token: string
  refresh_token: string
  token_type: string
  expires_in: number
  user: AuthUser
  tenant: AuthTenant | null
}

export interface LoginInput {
  identifier: string
  password: string
  tenant_slug?: string | null
}

export interface RegisterInput {
  email: string
  username?: string | null
  password: string
  full_name: string
  phone?: string | null
  tenant_slug?: string | null
  member_type?: "internal" | "external"
}

export interface WorkspaceTenant extends AuthTenant {
  member_type: string
  role_codes: string[]
  permissions: string[]
  departments: WorkspaceDepartment[]
}

export interface WorkspacesPayload {
  is_platform_admin: boolean
  tenants: WorkspaceTenant[]
}

export interface PlatformOverviewPayload {
  tenants: Array<{
    id: string
    code: string
    slug: string
    name: string
    email?: string | null
    institution_type?: string | null
    is_active: boolean
  }>
  departments: WorkspaceDepartment[]
  users: Array<{
    id: string
    email: string
    username?: string | null
    full_name: string
    status: string
  }>
}

export interface TenantOverviewPayload {
  tenant: AuthTenant
  departments: WorkspaceDepartment[]
  members: Array<{
    id: string
    email: string
    username?: string | null
    full_name: string
    member_type: string
    status: string
  }>
}

export function useMe(options?: { enabled?: boolean }) {
  const { isAuthenticated } = usePintasAuthStore()
  return useQuery({
    queryKey: queryKeys.auth.me(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: AuthUser }>("/auth/me")
      return resp.data.data
    },
    enabled: (options?.enabled ?? true) && isAuthenticated,
    retry: false,
  })
}

export function useLoginLocal() {
  const setSession = usePintasAuthStore((s) => s.setSession)

  return useMutation({
    mutationFn: async (input: LoginInput) => {
      const resp = await apiClient.post<{ data: AuthTokenPayload }>("/auth/login", input)
      return resp.data.data
    },
    onSuccess: (data) => {
      setSession({
        user: data.user,
        tenant: data.tenant,
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
      })
    },
  })
}

export function useRegisterLocal() {
  const setSession = usePintasAuthStore((s) => s.setSession)

  return useMutation({
    mutationFn: async (input: RegisterInput) => {
      const resp = await apiClient.post<{ data: AuthTokenPayload }>("/auth/register", input)
      return resp.data.data
    },
    onSuccess: (data) => {
      setSession({
        user: data.user,
        tenant: data.tenant,
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
      })
    },
  })
}

export function useLogout() {
  const { refreshToken, clearSession } = usePintasAuthStore()

  return useMutation<void, Error, boolean | undefined>({
    mutationFn: async (allSessions = false) => {
      try {
        await apiClient.post("/auth/logout", {
          refresh_token: refreshToken,
          all_sessions: allSessions,
        })
      } catch {
        // Always clear local session even if token already expired
      }
    },
    onSettled: () => {
      clearSession()
    },
  })
}

export function useSsoAuthorize() {
  return useMutation({
    mutationFn: async (tenantSlug?: string) => {
      const resp = await apiClient.get<{
        data: { authorization_url: string; state: string; provider: string }
      }>("/auth/sso/login", {
        params: tenantSlug ? { tenant_slug: tenantSlug } : undefined,
      })
      return resp.data.data
    },
  })
}

export function useOidcCallback() {
  const setSession = usePintasAuthStore((s) => s.setSession)

  return useMutation({
    mutationFn: async ({ code, state }: { code: string; state: string }) => {
      const resp = await apiClient.get<{ data: AuthTokenPayload }>("/auth/sso/callback", {
        params: { code, state },
      })
      return resp.data.data
    },
    onSuccess: (data) => {
      setSession({
        user: data.user,
        tenant: data.tenant,
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
      })
    },
  })
}

export function useWorkspaces() {
  const { isAuthenticated, user } = usePintasAuthStore()
  return useQuery({
    queryKey: ["auth", "workspaces", user?.id ?? "anon"],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: WorkspacesPayload }>("/auth/workspaces")
      return resp.data.data
    },
    enabled: Boolean(isAuthenticated && user),
  })
}

export function useJoinTenant() {
  const queryClient = useQueryClient()
  const { user, setActiveWorkspace } = usePintasAuthStore()

  return useMutation({
    mutationFn: async (tenantCodeOrSlug: string) => {
      const resp = await apiClient.post<{ data: WorkspacesPayload }>("/auth/join-tenant", {
        tenant_code_or_slug: tenantCodeOrSlug,
      })
      return resp.data.data
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["auth", "workspaces", user?.id ?? "anon"] })
      if (data.tenants.length > 0) {
        const last = data.tenants[data.tenants.length - 1]
        setActiveWorkspace(
          { id: last.id, code: last.code, slug: last.slug, name: last.name },
          last.departments[0] ?? null,
        )
      }
    },
  })
}

export function usePlatformOverview(enabled = true) {
  const { isAuthenticated, user } = usePintasAuthStore()
  return useQuery({
    queryKey: ["platform", "overview", user?.id ?? "anon"],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PlatformOverviewPayload }>("/platform/overview")
      return resp.data.data
    },
    enabled: Boolean(isAuthenticated && user?.is_platform_admin && enabled),
  })
}

export function useTenantOverview(tenantSlug?: string | null) {
  const { isAuthenticated } = usePintasAuthStore()
  return useQuery({
    queryKey: ["tenant", "overview", tenantSlug ?? "none"],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: TenantOverviewPayload }>("/tenant/overview")
      return resp.data.data
    },
    enabled: Boolean(isAuthenticated && tenantSlug),
  })
}
