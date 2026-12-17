/**
 * @features/service-requests/api/useNavBadgeCounters
 *
 * Sumber angka badge pada sidebar (kategori pengajuan layanan).
 *
 * Angka diambil dari endpoint ringkasan yang sama dengan halaman tracing,
 * sehingga badge dan isi tabel tidak pernah berbeda. Query hanya dijalankan
 * bila user punya izin `request:list` dan sudah berada pada sebuah tenant —
 * tanpa itu endpoint akan menolak dengan 403.
 */

import { useMemo } from "react"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { hasPermission, type NavBadgeCounters } from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import { useServiceRequestSummary } from "./useServiceRequests"

export function useNavBadgeCounters(): NavBadgeCounters {
  const { tenant } = usePintasAuthStore()
  const permissions = useEffectivePermissions()

  const canList = Boolean(tenant) && hasPermission(permissions, ["request:list"])
  const summaryQ = useServiceRequestSummary(null, { enabled: canList })

  return useMemo(() => {
    const summary = summaryQ.data
    if (!summary) return {}
    return {
      "requests.all": summary.all,
      "requests.internal": summary.internal,
      "requests.external": summary.external,
    }
  }, [summaryQ.data])
}
