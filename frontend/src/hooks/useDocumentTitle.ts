import { useEffect } from "react"
import { usePintasAuthStore } from "@/core/auth/authStore"

export function useDocumentTitle(title: string) {
  const tenantName = usePintasAuthStore((s) => s.tenant?.name)

  useEffect(() => {
    const suffix = tenantName ? `${tenantName} — Pintas` : "Pintas — One Gate SIM Lab"
    document.title = title ? `${title} | ${suffix}` : suffix
  }, [title, tenantName])
}
