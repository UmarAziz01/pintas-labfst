import { usePintasAuthStore } from "@/core/auth/authStore"

export function usePermission(permission: string): boolean {
  const { user, effectivePermissions } = usePintasAuthStore()
  if (!user) return false
  if (user.is_platform_admin) return true
  if (effectivePermissions.length === 0) return true

  return (
    effectivePermissions.includes("*") ||
    effectivePermissions.includes(permission) ||
    effectivePermissions.some((p) => p.endsWith(":*") && permission.startsWith(p.slice(0, -1)))
  )
}
