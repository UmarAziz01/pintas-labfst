const TENANT_STORAGE_KEY = "pintas_active_tenant_slug"

const RESERVED_SUBDOMAINS = new Set(["www", "api", "sso", "admin", "pintas"])

export function resolveTenantSlugFromHost(
  hostname: string = typeof window !== "undefined" ? window.location.hostname : "",
): string | null {
  const rootDomain = (import.meta.env.VITE_ROOT_DOMAIN || "sinflab.my.id").toLowerCase().trim()
  const host = hostname.toLowerCase().trim()
  if (!host || host === "localhost" || host === "127.0.0.1" || host === rootDomain) {
    return null
  }
  if (!host.endsWith(`.${rootDomain}`)) {
    return null
  }
  const sub = host.slice(0, -(rootDomain.length + 1)).split(".")[0]
  if (!sub || RESERVED_SUBDOMAINS.has(sub)) {
    return null
  }
  return sub
}

export function getStoredTenantSlug(): string | null {
  if (typeof window === "undefined") return null
  const stored = localStorage.getItem(TENANT_STORAGE_KEY)
  return stored && stored.trim().length > 0 ? stored.trim() : null
}

export function getActiveTenantSlug(): string {
  const fromHost = resolveTenantSlugFromHost()
  if (fromHost) return fromHost

  const stored = getStoredTenantSlug()
  if (stored) return stored

  return (import.meta.env.VITE_DEFAULT_TENANT_SLUG || "sinflab").trim()
}

export function setActiveTenantSlug(slug: string | null): void {
  if (typeof window === "undefined") return
  if (!slug || !slug.trim()) {
    localStorage.removeItem(TENANT_STORAGE_KEY)
    return
  }
  localStorage.setItem(TENANT_STORAGE_KEY, slug.trim())
}
