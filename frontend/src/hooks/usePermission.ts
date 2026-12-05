import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"

/**
 * Cek apakah user aktif memiliki permission tertentu.
 *
 * Sumber kebenaran: `GET /auth/workspaces` → `tenants[].permissions`
 * (hasil resolusi Scoped RBAC + user override + ABAC backend).
 *
 * - Platform admin → selalu `true` (backend memakai wildcard `*`).
 * - Permission `*` → lolos semua.
 * - Wildcard `modul:*` → cocok dengan `modul:apa_saja`.
 * - Data permission belum termuat → `false` (fail-closed), bukan
 *   menampilkan menu yang akhirnya ditolak backend.
 */
export function usePermission(permission: string): boolean {
  const permissions = useEffectivePermissions()

  if (!permissions || permissions.length === 0) return false
  if (permissions.includes("*")) return true
  if (permissions.includes(permission)) return true

  return permissions.some((p) => p.endsWith(":*") && permission.startsWith(p.slice(0, -1)))
}
