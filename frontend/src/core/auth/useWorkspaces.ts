/**
 * @core/auth/useWorkspaces
 *
 * Sumber kebenaran permission milik user: `GET /auth/workspaces`.
 *
 * Backend mengembalikan daftar tenant yang diikuti user, lengkap dengan
 * `role_codes` dan daftar `permissions` hasil resolusi Scoped RBAC +
 * user override (deny > allow) + ABAC. Inilah daftar yang dipakai untuk
 * menentukan menu mana yang boleh terlihat.
 *
 * Dipisah ke `core/` karena dipakai lintas lapisan (sidebar, command
 * palette, route guard) — bukan hanya oleh feature auth.
 */

import { useQuery } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { usePintasAuthStore, type AuthTenant, type WorkspaceDepartment } from "@/core/auth/authStore"

export interface WorkspaceTenant extends AuthTenant {
  member_type: string
  role_codes: string[]
  permissions: string[]
  departments: WorkspaceDepartment[]
  /**
   * True bila user punya role tanpa batas unit (org_unit_id NULL) — ia boleh
   * melihat seluruh departemen tenant, bukan hanya satu unit.
   */
  has_tenant_scope: boolean
}

export interface WorkspacesPayload {
  is_platform_admin: boolean
  tenants: WorkspaceTenant[]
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
