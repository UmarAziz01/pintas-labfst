/**
 * @core/auth/useEffectivePermissions
 *
 * Mengambil daftar permission EFEKTIF user pada tenant aktif.
 *
 * Sumber: `GET /auth/workspaces` → `tenants[].permissions`, yang sudah
 * merupakan hasil resolusi Scoped RBAC + user override (deny > allow)
 * oleh backend. Platform admin mendapat `["*"]`.
 *
 * Dipakai bersama oleh Sidebar, CommandPalette, dan route guard agar
 * visibilitas menu konsisten dengan enforcement backend.
 */

import { useMemo } from "react"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useWorkspaces } from "@/core/auth/useWorkspaces"

/**
 * @returns daftar permission untuk tenant aktif, atau `undefined` bila
 *          data belum termuat (loading / belum punya tenant).
 */
export function useEffectivePermissions(): string[] | undefined {
  const { user, tenant } = usePintasAuthStore()
  const workspacesQ = useWorkspaces()

  return useMemo(() => {
    if (!user) return undefined
    if (user.is_platform_admin) return ["*"]
    if (!tenant) return []
    const membership = (workspacesQ.data?.tenants ?? []).find((t) => t.id === tenant.id)
    if (!membership) return workspacesQ.isLoading ? undefined : []
    return membership.permissions
  }, [user, tenant, workspacesQ.data, workspacesQ.isLoading])
}
