import type { ReactNode } from "react"
import { Navigate, Outlet, useLocation } from "react-router-dom"
import { Spinner } from "@/components/Spinner"
import { usePintasAuthStore } from "@/core/auth/authStore"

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
