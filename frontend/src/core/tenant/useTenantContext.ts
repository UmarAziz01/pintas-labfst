import { useCallback, useState } from "react"
import {
  getActiveTenantSlug,
  resolveTenantSlugFromHost,
  setActiveTenantSlug,
} from "@/core/tenant/tenantResolver"

export interface TenantMetadata {
  id?: string
  code?: string
  slug: string
  name: string
}

export function useTenantContext() {
  const [tenantSlug, setSlugState] = useState<string>(() => getActiveTenantSlug())
  const hostSlug = resolveTenantSlugFromHost()

  const switchTenant = useCallback((nextSlug: string) => {
    setActiveTenantSlug(nextSlug)
    setSlugState(nextSlug)
  }, [])

  return {
    tenantSlug,
    isSubdomainLocked: Boolean(hostSlug),
    switchTenant,
  }
}
