import type { ReactNode } from "react"
import { Navigate, Outlet, useLocation } from "react-router-dom"
import { Spinner } from "@/components/Spinner"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import { matchesPermission } from "@/core/auth/navigation"

function SessionLoading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Spinner size="md" />
    </div>
  )
}

export function ProtectedRoute() {
  const { isAuthenticated, sessionStatus, user } = usePintasAuthStore()
  const location = useLocation()

  if (sessionStatus === "loading") {
    return <SessionLoading />
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return <Outlet />
}

export function GuestOnlyRoute() {
  const { isAuthenticated, sessionStatus, user } = usePintasAuthStore()
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  const isAddingAccount = params.get("addAccount") === "1"

  if (sessionStatus === "loading") {
    return <SessionLoading />
  }

  if (isAuthenticated && user && !isAddingAccount) {
    return <Navigate to="/beranda" replace />
  }
  return <Outlet />
}

export function PlatformAdminRoute() {
  const { user } = usePintasAuthStore()
  if (!user?.is_platform_admin) {
    return <Navigate to="/beranda" replace />
  }
  return <Outlet />
}

interface PermissionGuardProps {
  permission: string
  children: ReactNode
  fallback?: ReactNode
}
/**
 * Menahan render sampai user benar-benar punya permission.
 *
 * Sumber kebenaran: `GET /auth/workspaces` → `tenants[].permissions`.
 * Fail-closed: selama daftar permission belum termuat, konten tidak
 * dirender (fallback ditampilkan) alih-alih membocorkan UI yang akan
 * ditolak backend.
 */
export function PermissionGuard({ permission, children, fallback = null }: PermissionGuardProps) {
  const { user } = usePintasAuthStore()
  const permissions = useEffectivePermissions()

  if (!user) return <>{fallback}</>
  if (user.is_platform_admin) return <>{children}</>
  if (!permissions) return <>{fallback}</>

  const allowed =
    permissions.includes("*") ||
    permissions.includes(permission) ||
    permissions.some((p) => p.endsWith(":*") && permission.startsWith(p.slice(0, -1)))

  return allowed ? <>{children}</> : <>{fallback}</>
}

interface RequireAllPermissionsProps {
  permissions: string[]
}

/**
 * Pagar rute yang butuh SEMUA permission yang diberikan (AND).
 *
 * Dipakai untuk halaman Pengaturan Aplikasi: user harus memegang
 * `conf_app:read` *dan* `conf_app:manage`. Tanpa permission yang lengkap,
 * user diarahkan ke beranda.
 */
export function RequireAllPermissions({ permissions }: RequireAllPermissionsProps) {
  const { user, sessionStatus } = usePintasAuthStore()
  const effective = useEffectivePermissions()

  if (user?.is_platform_admin) return <Outlet />
  if (sessionStatus === "loading" || !effective) return <SessionLoading />

  const allowed = permissions.every((need) => matchesPermission(effective, need))
  if (!allowed) {
    return <Navigate to="/beranda" replace />
  }
  return <Outlet />
}
