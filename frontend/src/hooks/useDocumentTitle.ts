import { useEffect } from "react"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { usePublicAppConfig } from "@/core/config/usePublicAppConfig"

export function useDocumentTitle(title: string) {
  const tenantName = usePintasAuthStore((s) => s.tenant?.name)
  const { data } = usePublicAppConfig()
  const appName = data?.app.name

  useEffect(() => {
    const brand = appName || "Pintas"
    const suffix = tenantName ? `${tenantName} — ${brand}` : `${brand} — One Gate SIM Lab`
    document.title = title ? `${title} | ${suffix}` : suffix
  }, [title, tenantName, appName])
}
