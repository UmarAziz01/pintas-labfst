import { useEffect, useMemo, useState } from "react"
import * as XLSX from "xlsx"
import { Link } from "react-router-dom"
import {
  Building2,
  Download,
  IdCard,
  KeyRound,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { OptionSelect } from "@/components/ui/option-select"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  ColumnConfigMenu,
  useColumnConfig,
} from "@/components/shared/columnConfig"
import { PageHeader } from "@/components/PageHeader"
import { Spinner } from "@/components/Spinner"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { hasPermission } from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import {
  usePlatformOverview,
  useTenantOverview,
  useWorkspaces,
} from "@/features/auth/api/useAuthMutations"
import { MemberIdentityDialog } from "@/features/admin/components/MemberIdentityDialog"
import { AccountImportExportDialog } from "@/features/admin/components/AccountImportExportDialog"
import {
  ACCOUNT_COLUMNS,
  ACCOUNT_IMPORT_COLUMNS,
  accountExportRows,
  buildTemplateWorkbook,
  catalogRows,
  downloadRows,
  type TransferFormat,
} from "@/features/admin/utils/accountTransfer"
import { MemberEmailList } from "@/features/members/components/MemberEmailList"
import { AccessManagementDialog } from "@/features/admin/components/AccessManagementDialog"
import {
  useCreateManagedUser,
  useManagedUsers,
  useResetManagedUserPassword,
  useSoftDeleteManagedUser,
  useUpdateManagedUser,
  type ManagedUserRow,
} from "@/features/tenants/api/useTenantAdmin"
import {
  MEMBER_GROUP_LABEL,
  useMemberProfiles,
  type MemberProfile,
} from "@/features/tenants/api/useMemberIdentities"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

type HierarchyTier = "platform" | "tenant" | "org" | "department" | "member"
type MemberType = "internal" | "external"
type UserStatus = "active" | "suspended" | "inactive"

type FormState = {
  full_name: string
  username: string
  email: string
  phone: string
  member_type: MemberType
  role_code: string
  org_unit_id: string
  status: UserStatus
  tenant_id: string
  password: string
}

type PanelState = { mode: "create" } | { mode: "edit"; id: string } | null

const selectCls = "h-9 text-sm"

/** Kolom tabel akun; urutan & visibilitas disimpan per pengguna di localStorage. */
const ACCOUNT_COLUMN_DEFS = [
  { key: "full_name", label: "Nama Lengkap" },
  { key: "username", label: "Username" },
  { key: "member_type", label: "Tipe" },
  { key: "role", label: "Role" },
  { key: "status", label: "Status" },
  { key: "org_unit", label: "Org / Dept", defaultVisible: false },
]

/**
 * Urutan wewenang role untuk penugasan member. Level makin kecil berarti
 * wewenang makin tinggi; suatu role hanya boleh ditunjuk oleh role berlevel
 * lebih kecil. Role di luar daftar (mis. role kustom tenant) hanya boleh
 * ditunjuk oleh tenant admin.
 */
const ROLE_GRANT_LEVEL: Record<string, number> = {
  TENANT_ADMIN: 0,
  DEKAN_KAPRODI: 1,
  KALAB: 2,
  ASLAB: 3,
  STAFF_LAB: 4,
  DOSEN: 4,
  MAHASISWA: 5,
  EXTERNAL_GUEST: 6,
}
const UNRANKED_ROLE_LEVEL = Number.MAX_SAFE_INTEGER

/* ---------- Panel slide-in (masuk & keluar dengan animasi) ---------- */
function SlideOver({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  const [mounted, setMounted] = useState(open)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (open) {
      setMounted(true)
      const raf = requestAnimationFrame(() => setVisible(true))
      return () => cancelAnimationFrame(raf)
    }
    setVisible(false)
    const t = setTimeout(() => setMounted(false), 300)
    return () => clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  if (!mounted) return null

  return (
    <div className="fixed inset-0 z-50">
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/40 transition-opacity duration-300 ${
          visible ? "opacity-100" : "opacity-0"
        }`}
      />
      <aside
        className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-background shadow-2xl transition-transform duration-300 ease-in-out ${
          visible ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b p-5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold">{title}</h2>
            {subtitle && <p className="truncate font-mono text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 space-y-6 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t p-4">{footer}</div>}
      </aside>
    </div>
  )
}

/** Isi sel tabel akun sesuai kolom yang tampil. */
function renderAccountCell(key: string, u: ManagedUserRow) {
  switch (key) {
    case "full_name":
      return (
        <div>
          <div className="font-semibold">{u.full_name}</div>
          <div className="text-xs text-muted-foreground">{u.email}</div>
        </div>
      )
    case "username":
      return <span className="font-mono text-xs text-muted-foreground">{u.username || "-"}</span>
    case "member_type":
      return <StatusBadge status={u.member_type ?? "internal"} />
    case "role":
      return (
        <span className="font-mono text-[11px]">{(u.role_codes ?? []).join(", ") || "-"}</span>
      )
    case "status":
      return <StatusBadge status={u.status} />
    case "org_unit":
      return (
        <span className="font-mono text-[11px]">
          {u.org_unit_code ? `${u.org_unit_code} — ${u.org_unit_name ?? ""}` : "-"}
        </span>
      )
    default:
      return "-"
  }
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

function InfoCard({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 break-words text-sm">{value || "-"}</div>
    </div>
  )
}

/* ---------- Halaman ---------- */
export default function UsersAccountsPage() {
  useDocumentTitle("Akun & Pengguna")
  const { user, tenant, activeDepartment } = usePintasAuthStore()
  const workspacesQ = useWorkspaces()
  const activeMembership = (workspacesQ.data?.tenants ?? []).find((t) => t.id === tenant?.id)
  const roleCodes = activeMembership?.role_codes ?? []

  const effectivePermissions = useEffectivePermissions()
  const canManageMembers = hasPermission(effectivePermissions, ["member:manage"])
  const canReadMembers = hasPermission(effectivePermissions, ["member:read"])

  const tier: HierarchyTier = useMemo(() => {
    if (user?.is_platform_admin) return "platform"
    if (roleCodes.includes("TENANT_ADMIN")) return "tenant"
    if (roleCodes.includes("DEKAN_KAPRODI")) return "org"
    if (roleCodes.some((r) => ["KALAB", "ASLAB"].includes(r))) return "department"
    if (canManageMembers) return "department"
    return "member"
  }, [user?.is_platform_admin, roleCodes, canManageMembers])

  const usersQ = useManagedUsers()
  const platformOverviewQ = usePlatformOverview(tier === "platform")
  const tenantOverviewQ = useTenantOverview(tier !== "platform" ? tenant?.slug : null)
  const createUser = useCreateManagedUser()
  const updateUser = useUpdateManagedUser()
  const resetPassword = useResetManagedUserPassword()
  const deleteUser = useSoftDeleteManagedUser()

  const canManageIdentities = tier !== "platform" && canManageMembers
  const profilesQ = useMemberProfiles(canReadMembers)

  const [search, setSearch] = useState("")
  const [memberTypeFilter, setMemberTypeFilter] = useState<"all" | MemberType>("all")
  const [unitFilter, setUnitFilter] = useState<string>("all")
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const [panel, setPanel] = useState<PanelState>(null)
  const [form, setForm] = useState<FormState | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [newPassword, setNewPassword] = useState("")
  const [identityOpen, setIdentityOpen] = useState(false)
  const [accessOpen, setAccessOpen] = useState(false)
  const [importExportOpen, setImportExportOpen] = useState(false)

  const accountColumns = useColumnConfig("users_accounts", ACCOUNT_COLUMN_DEFS)
  const tableColSpan = accountColumns.visibleColumns.length + (canManageMembers ? 1 : 0)
  const [accessUserIds, setAccessUserIds] = useState<string[]>([])
  const [bulkBusy, setBulkBusy] = useState(false)

  const allUsers = usersQ.data ?? []
  const platformTenants = platformOverviewQ.data?.tenants ?? []
  const platformDepts = platformOverviewQ.data?.departments ?? []
  const platformRoles = platformOverviewQ.data?.roles ?? []
  const orgUnits = tenantOverviewQ.data?.departments ?? []

  const profileByUser = useMemo(() => {
    const map = new Map<string, MemberProfile>()
    for (const p of profilesQ.data ?? []) map.set(p.user_id, p)
    return map
  }, [profilesQ.data])

  const scopedUsers = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allUsers.filter((u) => {
      if (memberTypeFilter !== "all" && u.member_type !== memberTypeFilter) return false
      if (unitFilter !== "all" && u.org_unit_id !== unitFilter) return false
      if ((tier === "org" || tier === "department") && activeDepartment && u.org_unit_id) {
        if (u.org_unit_id !== activeDepartment.id) return false
      }
      if (q) {
        const hay = `${u.full_name} ${u.username ?? ""} ${u.email ?? ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [allUsers, search, memberTypeFilter, unitFilter, tier, activeDepartment])

  // Di tier unit lab, angka ringkasan mengikuti daftar yang terlihat (unit ini).
  const statsSource = tier === "department" ? scopedUsers : allUsers
  const internalCount = statsSource.filter((u) => u.member_type === "internal").length
  const externalCount = statsSource.filter((u) => u.member_type === "external").length

  const apiRoles = useMemo(
    () =>
      tier === "platform"
        ? platformOverviewQ.data?.roles ?? []
        : tenantOverviewQ.data?.roles ?? [],
    [tier, platformOverviewQ.data?.roles, tenantOverviewQ.data?.roles],
  )

  /**
   * Level wewenang role milik viewer; 0 = tenant admin (semua role boleh
   * ditunjuk). Hanya role management (tenant admin/dekan/kalab) yang dipakai
   * sebagai patokan; role lain jatuh ke default sesuai tier halaman.
   */
  const viewerLevel = useMemo(() => {
    const management = roleCodes
      .map((code) => ROLE_GRANT_LEVEL[code])
      .filter((level): level is number => level !== undefined && level <= 2)
    if (management.length) return Math.min(...management)
    if (tier === "tenant") return 0
    if (tier === "org") return 1
    if (tier === "department") return 2
    return 3
  }, [roleCodes, tier])

  const roleOptions = useMemo(() => {
    const levelOf = (code: string) => ROLE_GRANT_LEVEL[code] ?? UNRANKED_ROLE_LEVEL
    return [...apiRoles]
      .sort((a, b) => levelOf(a.code) - levelOf(b.code))
      .filter((r) => viewerLevel === 0 || levelOf(r.code) > viewerLevel)
      .map((r) => ({ value: r.code, label: `${r.code} — ${r.name}` }))
  }, [apiRoles, viewerLevel])

  const selectedRole = useMemo(
    () => apiRoles.find((r) => r.code === form?.role_code) ?? null,
    [apiRoles, form?.role_code],
  )

  /** Unit organisasi yang boleh dipakai role terpilih (scope role dari API). */
  const orgUnitOptions = useMemo(() => {
    const allowed = selectedRole?.allowed_scope_types ?? null
    if (!allowed?.length) return orgUnits
    return orgUnits.filter((ou) => allowed.includes(ou.type))
  }, [orgUnits, selectedRole])

  /** Role/unit yang sedang tersimpan tetap ditampilkan walau di luar daftar. */
  const roleSelectOptions = useMemo(() => {
    const current = form?.role_code
    if (!current || roleOptions.some((o) => o.value === current)) return roleOptions
    const known = apiRoles.find((r) => r.code === current)
    return [
      { value: current, label: known ? `${known.code} — ${known.name}` : current },
      ...roleOptions,
    ]
  }, [form?.role_code, roleOptions, apiRoles])

  const orgUnitSelectOptions = useMemo(() => {
    const current = form?.org_unit_id
    if (!current || orgUnitOptions.some((ou) => ou.id === current)) return orgUnitOptions
    const known = orgUnits.find((ou) => ou.id === current)
    return known ? [known, ...orgUnitOptions] : orgUnitOptions
  }, [form?.org_unit_id, orgUnitOptions, orgUnits])

  const handleRoleChange = (code: string) => {
    if (!form) return
    const allowed = apiRoles.find((r) => r.code === code)?.allowed_scope_types ?? null
    const unit = orgUnits.find((ou) => ou.id === form.org_unit_id)
    const stillAllowed = !allowed?.length || !unit || allowed.includes(unit.type)
    setForm({ ...form, role_code: code, org_unit_id: stillAllowed ? form.org_unit_id : "" })
  }

  const headerMeta: Record<HierarchyTier, { title: string; subtitle: string }> = {
    platform: {
      title: "Akun & Pengguna Global",
      subtitle: "Kelola seluruh akun lintas tenant.",
    },
    tenant: {
      title: `Akun & Member Tenant (${tenant?.name ?? "Tenant"})`,
      subtitle: "Kelola seluruh akun organisasi, departemen, dan member.",
    },
    org: {
      title: `Akun Organisasi (${activeDepartment?.name ?? tenant?.name ?? "Organisasi"})`,
      subtitle: "Kelola akun departemen/lab dan member di bawah organisasi ini.",
    },
    department: {
      title: `Akun Departemen / Lab (${activeDepartment?.name ?? "Unit Lab"})`,
      subtitle: "Kelola asisten lab, dosen, mahasiswa, dan peserta eksternal unit ini.",
    },
    member: {
      title: `Akun & Member (${tenant?.name ?? "Tenant"})`,
      subtitle: "Direktori akun anggota tenant ini.",
    },
  }

  /* ----- aksi panel ----- */
  const defaultForm = (): FormState => {
    const roleCode = roleOptions[0]?.value ?? "MAHASISWA"
    const allowed =
      apiRoles.find((r) => r.code === roleCode)?.allowed_scope_types ?? null
    const units = allowed?.length ? orgUnits.filter((ou) => allowed.includes(ou.type)) : orgUnits
    const preferred =
      activeDepartment && units.some((ou) => ou.id === activeDepartment.id)
        ? activeDepartment.id
        : units[0]?.id ?? ""
    return {
      full_name: "",
      username: "",
      email: "",
      phone: "",
      member_type: "internal",
      role_code: roleCode,
      org_unit_id: preferred,
      status: "active",
      tenant_id: "",
      password: "",
    }
  }

  const openCreate = () => {
    setForm(defaultForm())
    setFormError(null)
    setNewPassword("")
    setPanel({ mode: "create" })
  }

  const openEdit = (u: ManagedUserRow) => {
    setForm({
      full_name: u.full_name ?? "",
      username: u.username ?? "",
      email: u.email ?? "",
      phone: u.phone ?? "",
      member_type: (u.member_type as MemberType) ?? "internal",
      role_code: u.role_codes?.[0] ?? "",
      org_unit_id: u.org_unit_id ?? "",
      status: (u.status as UserStatus) ?? "active",
      tenant_id: "",
      password: "",
    })
    setFormError(null)
    setNewPassword("")
    setPanel({ mode: "edit", id: u.id })
  }

  const closePanel = () => setPanel(null)

  const selectedUser =
    panel?.mode === "edit" ? allUsers.find((u) => u.id === panel.id) ?? null : null
  const selectedProfile = selectedUser ? profileByUser.get(selectedUser.id) ?? null : null

  const handleSave = async () => {
    if (!form) return
    setSaving(true)
    setFormError(null)
    try {
      if (panel?.mode === "create") {
        await createUser.mutateAsync({
          email: form.email.trim(),
          username: form.username.trim() || undefined,
          full_name: form.full_name.trim(),
          phone: form.phone.trim() || undefined,
          password: form.password.trim() || "Sinflab123!",
          member_type: form.member_type,
          tenant_id: tier === "platform" && form.tenant_id ? form.tenant_id : undefined,
          role_code: form.role_code || undefined,
          org_unit_id: tier !== "platform" ? form.org_unit_id || undefined : undefined,
        })
      } else if (panel?.mode === "edit") {
        await updateUser.mutateAsync({
          id: panel.id,
          email: form.email.trim(),
          username: form.username.trim() || undefined,
          full_name: form.full_name.trim(),
          phone: form.phone.trim() || undefined,
          status: form.status,
          member_type: form.member_type,
          role_code: tier !== "platform" && form.role_code ? form.role_code : undefined,
          org_unit_id: tier !== "platform" && form.org_unit_id ? form.org_unit_id : undefined,
        })
      }
      closePanel()
    } catch (e) {
      setFormError((e as Error).message || "Gagal menyimpan data.")
    } finally {
      setSaving(false)
    }
  }

  const handleResetPassword = async () => {
    if (panel?.mode !== "edit" || newPassword.length < 8) return
    await resetPassword.mutateAsync({ id: panel.id, new_password: newPassword })
    setNewPassword("")
  }

  const handleDelete = async () => {
    if (panel?.mode !== "edit") return
    if (!window.confirm("Soft delete akun ini?")) return
    await deleteUser.mutateAsync(panel.id)
    closePanel()
  }

  const toggleSelect = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  const allVisibleSelected =
    scopedUsers.length > 0 && scopedUsers.every((u) => selectedIds.includes(u.id))

  const toggleSelectAll = () =>
    setSelectedIds(allVisibleSelected ? [] : scopedUsers.map((u) => u.id))

  const bulkSoftDelete = async () => {
    if (!window.confirm(`Soft delete ${selectedIds.length} akun?`)) return
    setBulkBusy(true)
    try {
      for (const id of selectedIds) await deleteUser.mutateAsync(id)
      setSelectedIds([])
    } finally {
      setBulkBusy(false)
    }
  }

  /* ----- ekspor & template akun ----- */
  const handleExport = (format: TransferFormat) => {
    downloadRows(
      accountExportRows(scopedUsers),
      ACCOUNT_COLUMNS,
      format,
      "akun-pengguna",
    )
  }

  const handleDownloadTemplate = () => {
    const sample: Record<string, string> = {
      full_name: "Budi Santoso",
      email: "budi.santoso@example.com",
      username: "budi.santoso",
      phone: "081234567890",
      member_type: "internal",
      status: "active",
      role_code: apiRoles[0]?.code ?? "MAHASISWA",
      org_unit_code: orgUnits[0]?.code ?? "",
      password: "Sinflab123!",
    }
    const wb = buildTemplateWorkbook(
      "users",
      sample,
      ACCOUNT_IMPORT_COLUMNS,
      catalogRows(apiRoles, orgUnits, platformTenants),
    )
    XLSX.writeFile(wb, "template-akun-pengguna.xlsx")
  }

  /* ----- guard (setelah semua hook) ----- */
  if (effectivePermissions === undefined) {
    return (
      <div className="flex justify-center py-16">
        <Spinner size="md" />
      </div>
    )
  }

  if (!canReadMembers) {
    return (
      <div className="space-y-6">
        <PageHeader title="Akun & Keanggotaan" subtitle="Daftar akun anggota tenant." icon={Users} />
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Anda belum memiliki izin untuk melihat direktori anggota tenant ini.
            <div className="mt-4 flex justify-center">
              <Button size="sm" variant="outline" render={<Link to="/profil" />}>
                Buka Profil Saya
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  const activeHeader = headerMeta[tier]
  const isCreate = panel?.mode === "create"
  const isOpen = panel !== null

  return (
    <div className="space-y-6">
      <PageHeader title={activeHeader.title} subtitle={activeHeader.subtitle} />

      {tier !== "platform" && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">Total Member</CardDescription>
              <CardTitle className="text-xl">{statsSource.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">Internal</CardDescription>
              <CardTitle className="text-xl text-primary">{internalCount}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">Eksternal</CardDescription>
              <CardTitle className="text-xl">{externalCount}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">
                {tier === "department" ? "Unit Lab" : "Org & Departemen"}
              </CardDescription>
              <CardTitle className="text-xl">
                {tier === "department"
                  ? activeDepartment?.code ?? "—"
                  : orgUnits.length}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>
      )}

      <div className="space-y-3">
        {/* Toolbar: pencarian + filter (kiri), import/export/kolom (kanan) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, username, atau email..."
                className="pl-8 h-8 text-xs"
              />
            </div>
            {tier !== "platform" && (
              <>
                <OptionSelect
                  aria-label="Filter tipe member"
                  value={memberTypeFilter}
                  onChange={(next) => setMemberTypeFilter(next as "all" | MemberType)}
                  options={[
                    { value: "all", label: "Semua Member" },
                    { value: "internal", label: "Internal" },
                    { value: "external", label: "Eksternal" },
                  ]}
                  className="h-8 w-auto min-w-[150px]"
                />
                {tier === "tenant" && orgUnits.length > 0 && (
                  <OptionSelect
                    aria-label="Filter org/dept"
                    value={unitFilter}
                    onChange={setUnitFilter}
                    options={[
                      { value: "all", label: "Semua Org/Dept" },
                      ...orgUnits.map((ou) => ({
                        value: ou.id,
                        label: `${ou.code} — ${ou.name}`,
                      })),
                    ]}
                    className="h-8 w-auto min-w-[200px]"
                  />
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {canManageMembers && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                      <Upload className="h-3.5 w-3.5" />
                      <span>Import</span>
                    </Button>
                  }
                />
                <DropdownMenuContent align="end" className="w-52 p-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => setImportExportOpen(true)}
                    className="w-full text-left rounded px-2 py-1.5 text-xs hover:bg-accent"
                  >
                    Pilih File XLSX / CSV / JSON...
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="w-full text-left rounded px-2 py-1.5 text-xs hover:bg-accent text-muted-foreground"
                  >
                    Unduh Template XLSX
                  </button>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                      <Download className="h-3.5 w-3.5" />
                      <span>Export</span>
                    </Button>
                  }
                />
                <DropdownMenuContent align="end" className="w-40 p-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => handleExport("xlsx")}
                    className="w-full text-left rounded px-2 py-1.5 text-xs hover:bg-accent font-medium"
                  >
                    Export XLSX
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport("csv")}
                    className="w-full text-left rounded px-2 py-1.5 text-xs hover:bg-accent"
                  >
                    Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport("json")}
                    className="w-full text-left rounded px-2 py-1.5 text-xs hover:bg-accent"
                  >
                    Export JSON
                  </button>
                </DropdownMenuContent>
              </DropdownMenu>

              <ColumnConfigMenu
                orderedColumns={accountColumns.orderedColumns}
                hiddenKeys={accountColumns.hiddenKeys}
                visibleCount={accountColumns.visibleColumns.length}
                totalCount={ACCOUNT_COLUMN_DEFS.length}
                onToggle={accountColumns.toggleColumnVisibility}
                onMove={accountColumns.moveColumn}
                onReset={accountColumns.resetColumns}
              />

              {canManageMembers && (
                <Button size="sm" className="h-8 text-xs gap-1.5" onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>Buat Akun Baru</span>
                </Button>
              )}
            </div>
          </div>

        <Card>
          {/* <CardHeader className="pb-3">
            <CardTitle className="text-base">Daftar Akun ({scopedUsers.length})</CardTitle>
            <CardDescription>Klik baris untuk melihat detail.</CardDescription>
          </CardHeader> */}

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 border-b">
                  <tr>
                    {canManageMembers && (
                      <th className="w-9 px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          aria-label="Pilih semua baris"
                          checked={allVisibleSelected}
                          onChange={toggleSelectAll}
                          className="rounded border-border accent-primary cursor-pointer"
                        />
                      </th>
                    )}
                    {accountColumns.visibleColumns.map((col) => (
                      <th key={col.key} className="text-left font-semibold px-3 py-2.5 whitespace-nowrap">
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {usersQ.isLoading && (
                    <tr>
                      <td colSpan={tableColSpan} className="px-3 py-8 text-center">
                        <Spinner size="sm" />
                      </td>
                    </tr>
                  )}
                  {!usersQ.isLoading && scopedUsers.length === 0 && (
                    <tr>
                      <td colSpan={tableColSpan} className="px-3 py-8 text-center text-muted-foreground">
                        Tidak ada akun yang cocok.
                      </td>
                    </tr>
                  )}
                  {scopedUsers.map((u) => {
                    const checked = selectedIds.includes(u.id)
                    return (
                      <tr
                        key={u.id}
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return
                          openEdit(u)
                        }}
                        className={`hover:bg-muted/30 transition-colors cursor-pointer ${checked ? "bg-primary/5" : ""}`}
                      >
                        {canManageMembers && (
                          <td className="px-3 py-2.5 text-center align-middle">
                            <input
                              type="checkbox"
                              aria-label={`Pilih ${u.full_name}`}
                              checked={checked}
                              onChange={() => toggleSelect(u.id)}
                              className="rounded border-border accent-primary cursor-pointer"
                            />
                          </td>
                        )}
                        {accountColumns.visibleColumns.map((col) => (
                          <td key={col.key} className="px-3 py-2.5 align-middle">
                            {renderAccountCell(col.key, u)}
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bulk action bar */}
      {canManageMembers && selectedIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 flex-wrap items-center justify-between gap-3 rounded-xl border bg-background/95 p-3 shadow-lg backdrop-blur">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span className="rounded-full bg-primary px-2.5 py-0.5 text-primary-foreground">
              {selectedIds.length} user dipilih
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="font-normal text-muted-foreground underline hover:text-foreground"
            >
              Batal
            </button>
          </div>
          <div className="flex items-center gap-2">
            {tier === "platform" && (
              <Button
                size="sm"
                className="h-8 text-xs"
                disabled={bulkBusy}
                onClick={() => {
                  setAccessUserIds(selectedIds)
                  setAccessOpen(true)
                }}
              >
                <Building2 className="mr-1 h-3.5 w-3.5" /> Atur Akses ({selectedIds.length})
              </Button>
            )}
            <Button size="sm" variant="destructive" className="h-8 text-xs" disabled={bulkBusy} onClick={bulkSoftDelete}>
              <Trash2 className="mr-1 h-3.5 w-3.5" /> Soft Delete ({selectedIds.length})
            </Button>
          </div>
        </div>
      )}

      {/* Panel detail / buat akun */}
      <SlideOver
        open={isOpen}
        onClose={closePanel}
        title={isCreate ? "Buat Akun Baru" : selectedUser?.full_name ?? "Detail Akun"}
        subtitle={isCreate ? undefined : selectedUser?.username ? `@${selectedUser.username}` : selectedUser?.email}
        footer={
          isCreate || !selectedUser ? (
            <>
              <Button variant="outline" size="sm" onClick={closePanel}>
                Batal
              </Button>
              <Button size="sm" disabled={saving || !form} onClick={handleSave}>
                {saving ? "Menyimpan..." : "Buat Akun"}
              </Button>
            </>
          ) : (
            <>
              {canManageIdentities && (
                <Button variant="outline" size="sm" onClick={() => setIdentityOpen(true)}>
                  <IdCard className="mr-1 h-3.5 w-3.5" /> Data Pengenal
                </Button>
              )}
              {tier === "platform" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setAccessUserIds([selectedUser.id])
                    setAccessOpen(true)
                  }}
                >
                  <Building2 className="mr-1 h-3.5 w-3.5" /> Akses
                </Button>
              )}
              {canManageMembers && (
                <>
                  <Button variant="destructive" size="sm" onClick={handleDelete}>
                    <Trash2 className="mr-1 h-3.5 w-3.5" /> Hapus
                  </Button>
                  <Button size="sm" disabled={saving || !form} onClick={handleSave}>
                    {saving ? "Menyimpan..." : "Simpan"}
                  </Button>
                </>
              )}
            </>
          )
        }
      >
        {/* Ringkasan (read-only) */}
        {!isCreate && selectedUser && (
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Ringkasan</h3>
            <div className="grid grid-cols-2 gap-2">
              <InfoCard
                label="Kelompok"
                value={selectedProfile?.has_profile ? MEMBER_GROUP_LABEL[selectedProfile.member_group] : "Belum diisi"}
              />
              <InfoCard
                label="NIP / NIM / ID"
                value={selectedProfile?.nip ?? selectedProfile?.nim ?? selectedProfile?.external_id ?? "—"}
              />
              <InfoCard
                label="Organisasi"
                value={selectedUser.org_unit_code ? `${selectedUser.org_unit_code} — ${selectedUser.org_unit_name}` : "Seluruh Tenant"}
              />
              <InfoCard label="Role" value={(selectedUser.role_codes ?? []).join(", ")} />
            </div>
            <div className="rounded-lg border p-3">
              <div className="mb-2 text-[11px] uppercase tracking-wide text-muted-foreground">Email & Notifikasi</div>
              <MemberEmailList
                accountEmail={selectedProfile?.email ?? selectedUser.email}
                emails={selectedProfile?.emails ?? []}
                notifyAccountEmail={selectedProfile?.notify_account_email ?? true}
              />
            </div>
            {tier === "platform" && (selectedUser.memberships ?? []).length > 0 && (
              <div className="rounded-lg border p-3">
                <div className="mb-2 text-[11px] uppercase tracking-wide text-muted-foreground">Akses Tenant</div>
                <div className="flex flex-wrap gap-1.5">
                  {(selectedUser.memberships ?? []).map((m) => (
                    <span key={m.tenant_id} className="rounded border bg-muted/50 px-1.5 py-0.5 text-[11px]">
                      <strong>{m.tenant_code}</strong>{" "}
                      <span className="text-muted-foreground">
                        ({m.roles.map((r) => `${r.role_code}${r.org_unit_code ? `@${r.org_unit_code}` : ""}`).join(", ") || m.member_type})
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Form edit / buat */}
        {form && (
          <section className="space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Data Akun</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Nama Lengkap">
                <Input value={form.full_name} placeholder="Nama Pengguna" onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              </Field>
              <Field label="Username">
                <Input value={form.username} placeholder="username_unik" className="font-mono" onChange={(e) => setForm({ ...form, username: e.target.value })} />
              </Field>
              <Field label="Email">
                <Input type="email" value={form.email} placeholder="user@uinsa.ac.id" onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
              <Field label="No. Telepon">
                <Input value={form.phone} placeholder="0812..." onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </Field>
              <Field label="Tipe Member">
                <OptionSelect
                  value={form.member_type}
                  onChange={(next) => setForm({ ...form, member_type: next as MemberType })}
                  options={[
                    { value: "internal", label: "Internal" },
                    { value: "external", label: "Eksternal" },
                  ]}
                  className={selectCls}
                />
              </Field>
              {!isCreate && (
                <Field label="Status">
                  <OptionSelect
                    value={form.status}
                    onChange={(next) => setForm({ ...form, status: next as UserStatus })}
                    options={[
                      { value: "active", label: "Active" },
                      { value: "suspended", label: "Suspended" },
                      { value: "inactive", label: "Inactive" },
                    ]}
                    className={selectCls}
                  />
                </Field>
              )}
              {tier !== "platform" && (
                <>
                  <Field label="Role">
                    <OptionSelect
                      value={form.role_code}
                      onChange={handleRoleChange}
                      options={roleSelectOptions}
                      className={selectCls}
                    />
                  </Field>
                  <Field label="Org / Dept">
                    <OptionSelect
                      value={form.org_unit_id}
                      onChange={(next) => setForm({ ...form, org_unit_id: next })}
                      options={[
                        { value: "", label: "Seluruh Tenant (Root)" },
                        ...orgUnitSelectOptions.map((ou) => ({
                          value: ou.id,
                          label: `${ou.code} — ${ou.name}`,
                        })),
                      ]}
                      className={selectCls}
                    />
                  </Field>
                </>
              )}
              {isCreate && tier === "platform" && (
                <Field label="Tenant">
                  <OptionSelect
                    value={form.tenant_id}
                    onChange={(next) => setForm({ ...form, tenant_id: next })}
                    options={[
                      { value: "", label: "— Tanpa Tenant (Global) —" },
                      ...platformTenants.map((t) => ({
                        value: t.id,
                        label: `${t.name} (${t.code})`,
                      })),
                    ]}
                    className={selectCls}
                  />
                </Field>
              )}
              {isCreate && (
                <Field label="Password Awal">
                  <Input type="password" value={form.password} placeholder="Min. 8 karakter" onChange={(e) => setForm({ ...form, password: e.target.value })} />
                </Field>
              )}
            </div>
            {formError && <p className="text-xs text-destructive">{formError}</p>}
          </section>
        )}

        {/* Reset password */}
        {!isCreate && selectedUser && canManageMembers && (
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Reset Password</h3>
            <div className="flex items-center gap-2">
              <Input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Password baru (min 8)"
              />
              <Button size="sm" variant="outline" disabled={newPassword.length < 8 || resetPassword.isPending} onClick={handleResetPassword}>
                <KeyRound className="mr-1 h-3.5 w-3.5" /> Reset
              </Button>
            </div>
          </section>
        )}
      </SlideOver>

      {selectedUser && (
        <MemberIdentityDialog
          member={selectedProfile}
          open={identityOpen}
          onOpenChange={(next) => !next && setIdentityOpen(false)}
          canDelete={canManageMembers}
        />
      )}

      {tier === "platform" && (
        <AccessManagementDialog
          key={accessUserIds.join(",")}
          open={accessOpen}
          onOpenChange={setAccessOpen}
          mode={accessUserIds.length > 1 ? "bulk" : "single"}
          users={accessUserIds
            .map((id) => allUsers.find((u) => u.id === id))
            .filter((u): u is ManagedUserRow => Boolean(u))}
          tenants={platformTenants}
          departments={platformDepts}
          roles={platformRoles}
          onCompleted={() => {
            if (accessUserIds.length > 1) setSelectedIds([])
          }}
        />
      )}

      {canManageMembers && (
        <AccountImportExportDialog
          open={importExportOpen}
          onOpenChange={setImportExportOpen}
          users={scopedUsers}
          existingUsers={allUsers}
          roles={apiRoles}
          orgUnits={tier === "platform" ? platformDepts : orgUnits}
          tenants={platformTenants}
          canManageDepartments={tier === "platform"}
        />
      )}
    </div>
  )
}