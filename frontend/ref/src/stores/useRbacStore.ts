/**
 * useRbacStore
 * ------------
 * Backward-compatible facade di atas API hooks.
 * Pages pakai hook ini seperti biasa — semua state + CRUD
 * sekarang lewat backend Go Fiber, bukan localStorage.
 *
 * Field translation untuk UserRoleItem:
 *   - `assigned_at` (string YYYY-MM-DD di FE) <-> BE int64 unix seconds
 *   - `revoked_at`  (string | null di FE) <-> BE number | null
 *   - `scope_type` tetap string bebas — UI FE form memvalidasinya.
 *
 * Server-side pagination: hook menerima `params` (page, page_size) yang
 * dipakai bersama oleh ketiga sub-hook (roles, permissions, user-roles).
 */

import { useMemo } from "react"
import type { PageQuery, Permission, Role, UserRole } from "@/api/endpoints/api.service"
import {
  useCreatePermission,
  useCreateRole,
  useCreateUserRole,
  useDeletePermission,
  useDeleteRole,
  useDeleteUserRole,
  usePermissions,
  useRoles,
  useUpdatePermission,
  useUpdateRole,
  useUserRoles,
} from "@/api/hooks"

type CoerceNullable<T> = {
  [K in keyof T]: null extends T[K] ? Exclude<T[K], null> | undefined : T[K]
}

export type RoleItem = CoerceNullable<Role>
export type PermissionItem = CoerceNullable<Permission>

export interface UserRoleItem {
  id: string
  user_id: string
  role_id: string
  scope_type?: "study_program" | "laboratory" | "" | string
  scope_id?: string
  is_active: boolean
  assigned_at: string
  revoked_at?: string | null
}

function unixToDateString(unixSeconds: number | null | undefined): string {
  if (!unixSeconds || !Number.isFinite(unixSeconds) || unixSeconds <= 0) return ""
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10)
}

function dateStringToUnix(date: string | null | undefined): number {
  if (!date) return 0
  const ms = Date.parse(`${date}T00:00:00Z`)
  return Number.isNaN(ms) ? 0 : Math.floor(ms / 1000)
}

function urToFE(ur: UserRole): UserRoleItem {
  return {
    id: ur.id,
    user_id: ur.user_id,
    role_id: ur.role_id,
    scope_type: (ur.scope_type as UserRoleItem["scope_type"]) ?? "",
    scope_id: ur.scope_id ?? undefined,
    is_active: ur.is_active,
    assigned_at: unixToDateString(ur.assigned_at),
    revoked_at: ur.revoked_at ? unixToDateString(ur.revoked_at) : null,
  }
}

type URCreate = Omit<UserRoleItem, "id" | "assigned_at">

function urToBECreate(data: URCreate | Partial<UserRoleItem>): Partial<UserRole> {
  const out: Partial<UserRole> = {}
  if (data.user_id !== undefined) out.user_id = data.user_id
  if (data.role_id !== undefined) out.role_id = data.role_id
  if (data.scope_type !== undefined) {
    out.scope_type = data.scope_type === "" ? null : data.scope_type
  }
  if (data.scope_id !== undefined) {
    out.scope_id = data.scope_id || null
  }
  if (data.is_active !== undefined) out.is_active = data.is_active
  if ((data as Partial<UserRoleItem>).revoked_at !== undefined) {
    out.revoked_at = dateStringToUnix(
      (data as Partial<UserRoleItem>).revoked_at ?? null,
    )
  }
  return out
}

function roleToFE(r: Role): RoleItem {
  const { description, authentik_group_id, ...rest } = r
  return {
    ...rest,
    description: description ?? undefined,
    authentik_group_id: authentik_group_id ?? undefined,
  }
}

function permToFE(p: Permission): PermissionItem {
  const { description, ...rest } = p
  return { ...rest, description: description ?? undefined }
}

export function useRbacStore(params?: PageQuery) {
  const rolesQ = useRoles(params)
  const permsQ = usePermissions(params)
  const urQ = useUserRoles(params)

  const createRoleM = useCreateRole()
  const updateRoleM = useUpdateRole()
  const deleteRoleM = useDeleteRole()

  const createPermM = useCreatePermission()
  const updatePermM = useUpdatePermission()
  const deletePermM = useDeletePermission()

  const createUrM = useCreateUserRole()
  const deleteUrM = useDeleteUserRole()

  return useMemo(
    () => ({
      roles: (rolesQ.data?.data ?? []).map(roleToFE),
      permissions: (permsQ.data?.data ?? []).map(permToFE),
      userRoles: (urQ.data?.data ?? []).map(urToFE),

      total:
        Math.max(
          rolesQ.data?.total ?? 0,
          permsQ.data?.total ?? 0,
          urQ.data?.total ?? 0,
        ) || 0,
      totalPage:
        Math.max(
          rolesQ.data?.totalPage ?? 0,
          permsQ.data?.totalPage ?? 0,
          urQ.data?.totalPage ?? 0,
        ) || 1,

      isLoading: rolesQ.isLoading || permsQ.isLoading || urQ.isLoading,
      isError: rolesQ.isError || permsQ.isError || urQ.isError,
      refetch: () => {
        rolesQ.refetch()
        permsQ.refetch()
        urQ.refetch()
      },

      addRole: (data: Omit<RoleItem, "id">) => createRoleM.mutateAsync(data),
      updateRole: (id: string, data: Partial<RoleItem>) =>
        updateRoleM.mutateAsync({ id, data }),
      deleteRole: (id: string) => deleteRoleM.mutateAsync(id),

      addPermission: (data: Omit<PermissionItem, "id">) =>
        createPermM.mutateAsync(data),
      updatePermission: (id: string, data: Partial<PermissionItem>) =>
        updatePermM.mutateAsync({ id, data }),
      deletePermission: (id: string) => deletePermM.mutateAsync(id),

      addUserRole: (data: URCreate) =>
        createUrM.mutateAsync(urToBECreate(data) as Omit<UserRole, "id" | "assigned_at">),
      updateUserRole: (_id: string, _data: Partial<UserRoleItem>) =>
        Promise.reject(new Error("updateUserRole belum didukung — gunakan revokeUserRole / deleteUserRole")),
      revokeUserRole: (_id: string) =>
        Promise.reject(new Error("revokeUserRole belum didukung — gunakan deleteUserRole atau tambahkan endpoint PATCH di backend")),
      deleteUserRole: (id: string) => deleteUrM.mutateAsync(id),
    }),
    [
      rolesQ.data,
      permsQ.data,
      urQ.data,
      rolesQ.isLoading,
      permsQ.isLoading,
      urQ.isLoading,
      rolesQ.isError,
      permsQ.isError,
      urQ.isError,
      rolesQ.refetch,
      permsQ.refetch,
      urQ.refetch,
      createRoleM,
      updateRoleM,
      deleteRoleM,
      createPermM,
      updatePermM,
      deletePermM,
      createUrM,
      deleteUrM,
    ],
  )
}
