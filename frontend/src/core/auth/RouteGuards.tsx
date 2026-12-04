import type { ReactNode } from "react"
import { Navigate, Outlet, useLocation } from "react-router-dom"
import { usePintasAuthStore } from "@/core/auth/authStore"

export function ProtectedRoute() {
  const { accessToken, user } = usePintasAuthStore()
  const location = useLocation()

  if (!accessToken || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return <Outlet />
}

export function GuestOnlyRoute() {
  const { accessToken, user } = usePintasAuthStore()
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  const isAddingAccount = params.get("addAccount") === "1"

  if (accessToken && user && !isAddingAccount) {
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

export function PermissionGuard({ permission, children, fallback = null }: PermissionGuardProps) {
  const { user, effectivePermissions } = usePintasAuthStore()

  if (!user) return <>{fallback}</>
  if (user.is_platform_admin) return <>{children}</>
  if (effectivePermissions.length === 0) return <>{children}</>

  const allowed =
    effectivePermissions.includes("*") ||
    effectivePermissions.includes(permission) ||
    effectivePermissions.some((p) => p.endsWith(":*") && permission.startsWith(p.slice(0, -1)))

  return allowed ? <>{children}</> : <>{fallback}</>
}
