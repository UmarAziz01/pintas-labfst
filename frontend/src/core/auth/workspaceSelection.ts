/**
 * @core/auth/workspaceSelection
 *
 * Memilih tenant (dan departemen) aktif secara otomatis setelah login atau
 * pemulihan sesi.
 *
 * Tanpa ini, tenant aktif tetap kosong dan request berikutnya memakai tenant
 * default — anggota pun terlihat seperti tamu walaupun ia terdaftar sebagai
 * anggota pada tenant yang hanya satu.
 */

import { apiClient } from "@/core/api/client"
import { queryClient } from "@/core/api/queryClient"
import { usePintasAuthStore, type WorkspaceDepartment } from "@/core/auth/authStore"
import { getStoredTenantSlug } from "@/core/tenant/tenantResolver"
import type { WorkspaceTenant, WorkspacesPayload } from "@/core/auth/useWorkspaces"

function matchesSlug(tenant: WorkspaceTenant, slug: string | null | undefined): boolean {
  if (!slug) return false
  return tenant.slug.toLowerCase() === slug.trim().toLowerCase()
}

/**
 * Ambil daftar workspace user lalu terapkan tenant & departemen yang cocok.
 *
 * Urutan pilihan tenant: slug dari respons login, tenant yang tersimpan,
 * slug tenant terakhir yang dipilih, lalu tenant pertama bila user hanya punya
 * satu tenant.
 *
 * Departemen hanya dipilih otomatis bila tenant tersebut punya tepat satu
 * unit — kalau banyak, user tetap memilih sendiri lewat pemilih unit.
 */
export async function ensureActiveWorkspace(
  preferredSlug?: string | null,
): Promise<WorkspaceTenant | null> {
  const current0 = usePintasAuthStore.getState()
  if (!current0.isAuthenticated || !current0.user) return null
  // Platform admin bekerja lintas tenant — tenant aktifnya dibiarkan kosong
  // agar tidak terjepit ke satu tenant.
  if (current0.user.is_platform_admin) return null

  const userId = current0.user.id
  // Cache yang sama dipakai sidebar/permission hook — tidak ada request ganda.
  const payload = await queryClient.fetchQuery<WorkspacesPayload>({
    queryKey: ["auth", "workspaces", userId],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: WorkspacesPayload }>("/auth/workspaces")
      return resp.data.data
    },
    staleTime: 30_000,
  })

  const tenants = payload?.tenants ?? []
  if (tenants.length === 0) return null

  const state = usePintasAuthStore.getState()
  const candidates = [preferredSlug, state.tenant?.slug, getStoredTenantSlug()]

  let target = tenants.find((t) => candidates.some((slug) => matchesSlug(t, slug)))
  if (!target) target = tenants[0]

  const departments = target.departments ?? []
  const current = state.activeDepartment
  let department: WorkspaceDepartment | null = null

  if (
    current &&
    current.tenant_id === target.id &&
    departments.some((d) => d.id === current.id)
  ) {
    department = current
  } else if (departments.length === 1) {
    department = departments[0]
  }

  if (state.tenant?.slug !== target.slug || state.activeDepartment?.id !== department?.id) {
    state.setActiveWorkspace(
      {
        id: target.id,
        code: target.code,
        slug: target.slug,
        name: target.name,
        logo_url: target.logo_url,
      },
      department,
    )
  }

  return target
}
