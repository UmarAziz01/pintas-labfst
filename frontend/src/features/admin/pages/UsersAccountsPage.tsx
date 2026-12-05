import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Building2, Check, FlaskConical, KeyRound, Shield, UserCheck, Users, X } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable"
import { usePintasAuthStore } from "@/core/auth/authStore"
import {
  usePlatformOverview,
  useTenantOverview,
  useWorkspaces,
} from "@/features/auth/api/useAuthMutations"
import {
  useAssignPlatformUserAccess,
  useCreateManagedUser,
  useManagedUsers,
  useResetManagedUserPassword,
  useRevokePlatformUserAccess,
  useSoftDeleteManagedUser,
  useUpdateManagedUser,
  type ManagedUserRow,
} from "@/features/tenants/api/useTenantAdmin"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

type HierarchyTier = "platform" | "tenant" | "org" | "department" | "member"

export default function UsersAccountsPage() {
  useDocumentTitle("Akun & Pengguna")
  const { user, tenant, activeDepartment } = usePintasAuthStore()
  const workspacesQ = useWorkspaces()
  const activeMembership = (workspacesQ.data?.tenants ?? []).find((t) => t.id === tenant?.id)
  const roleCodes = activeMembership?.role_codes ?? []

  const tier: HierarchyTier = useMemo(() => {
    if (user?.is_platform_admin) return "platform"
    if (roleCodes.includes("TENANT_ADMIN")) return "tenant"
    if (roleCodes.includes("DEKAN_KAPRODI")) return "org"
    if (roleCodes.some((r) => ["KALAB", "ASLAB"].includes(r))) return "department"
    return "member"
  }, [user?.is_platform_admin, roleCodes])

  const usersQ = useManagedUsers()
  const platformOverviewQ = usePlatformOverview(tier === "platform")
  const tenantOverviewQ = useTenantOverview(tier !== "platform" ? tenant?.slug : null)
  const createUser = useCreateManagedUser()
  const updateUser = useUpdateManagedUser()
  const resetPassword = useResetManagedUserPassword()
  const deleteUser = useSoftDeleteManagedUser()
  const assignAccess = useAssignPlatformUserAccess()
  const revokeAccess = useRevokePlatformUserAccess()

  const [memberTypeFilter, setMemberTypeFilter] = useState<"all" | "internal" | "external">("all")
  const [unitFilter, setUnitFilter] = useState<string>("all")
  const [resetTargetId, setResetTargetId] = useState<string | null>(null)
  const [newPassword, setNewPassword] = useState("")

  // Platform Admin inline access assignment state
  const [accessUserId, setAccessUserId] = useState<string | null>(null)
  const [accessTenantId, setAccessTenantId] = useState<string>("")
  const [accessOrgUnitId, setAccessOrgUnitId] = useState<string>("")
  const [accessRoleCode, setAccessRoleCode] = useState<string>("TENANT_ADMIN")
  const [accessMemberType, setAccessMemberType] = useState<"internal" | "external">("internal")
  const [bulkBusy, setBulkBusy] = useState(false)

  const allUsers = usersQ.data ?? []
  const platformTenants = platformOverviewQ.data?.tenants ?? []
  const platformDepts = platformOverviewQ.data?.departments ?? []
  const orgUnits = tenantOverviewQ.data?.departments ?? []
  const accessTargetUser = allUsers.find((u) => u.id === accessUserId) ?? null
  const deptsForAccessTenant = platformDepts.filter((d) => d.tenant_id === accessTenantId)

  const scopedUsers = useMemo(() => {
    return allUsers.filter((u) => {
      if (memberTypeFilter !== "all" && u.member_type !== memberTypeFilter) return false
      if (unitFilter !== "all" && u.org_unit_id !== unitFilter) return false
      if ((tier === "org" || tier === "department") && activeDepartment && u.org_unit_id) {
        return u.org_unit_id === activeDepartment.id
      }
      return true
    })
  }, [allUsers, memberTypeFilter, unitFilter, tier, activeDepartment])

  const internalCount = allUsers.filter((u) => u.member_type === "internal").length
  const externalCount = allUsers.filter((u) => u.member_type === "external").length

  type UserTableRow = ManagedUserRow & Record<string, unknown>

  // 4. MEMBER VIEW (Internal Dosen/Mahasiswa & External Guest)
  if (tier === "member") {
    const isExternal = activeMembership?.member_type === "external"
    return (
      <div className="space-y-6">
        <PageHeader
          title="Akun & Keanggotaan Saya"
          subtitle="Ringkasan akun pribadi, tipe keanggotaan (Internal/Eksternal), dan unit terhubung."
          icon={UserCheck}
        />

        <div className="grid md:grid-cols-2 gap-4">
    <Card>
            <CardHeader>
              <CardTitle className="text-base">{user?.full_name ?? "Pengguna"}</CardTitle>
              <CardDescription>{user?.email}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1 border-b">
                <span className="text-muted-foreground">Username</span>
                <span className="font-mono font-medium">{user?.username ?? "-"}</span>
              </div>
              <div className="flex justify-between py-1 border-b">
                <span className="text-muted-foreground">Tipe Anggota</span>
                <StatusBadge status={isExternal ? "external" : "internal"} />
              </div>
              <div className="flex justify-between py-1 border-b">
                <span className="text-muted-foreground">Tenant / Institusi</span>
                <span className="font-medium">{tenant?.name ?? "Belum terhubung"}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-muted-foreground">Organisasi / Departemen</span>
                <span className="font-medium">{activeDepartment?.name ?? "Semua Unit Terbuka"}</span>
              </div>
            </CardContent>
          </Card>

    <Card>
            <CardHeader>
              <CardTitle className="text-base">Pengaturan Akun & Tampilan</CardTitle>
              <CardDescription>
                Kelola profil pribadi, preferensi bahasa, tema tampilan, dan keamanan akun Anda.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" render={<Link to="/profil" />}>
                Lihat Profil Lengkap
              </Button>
              <Button size="sm" render={<Link to="/settings/general" />}>
                Preferensi Tema & Bahasa
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  const roleOptions =
    tier === "tenant"
      ? [
          { value: "TENANT_ADMIN", label: "Tenant Admin" },
          { value: "DEKAN_KAPRODI", label: "Org Admin (Dekan/Kaprodi)" },
          { value: "KALAB", label: "Kepala Lab (KALAB)" },
          { value: "ASLAB", label: "Asisten Lab (ASLAB)" },
          { value: "DOSEN", label: "Dosen (Internal)" },
          { value: "MAHASISWA", label: "Mahasiswa (Internal)" },
          { value: "EXTERNAL_GUEST", label: "Eksternal (Guest)" },
        ]
      : tier === "org"
        ? [
            { value: "KALAB", label: "Kepala Lab (KALAB)" },
            { value: "ASLAB", label: "Asisten Lab (ASLAB)" },
            { value: "DOSEN", label: "Dosen (Internal)" },
            { value: "MAHASISWA", label: "Mahasiswa (Internal)" },
            { value: "EXTERNAL_GUEST", label: "Eksternal (Guest)" },
          ]
        : [
            { value: "ASLAB", label: "Asisten Lab (ASLAB)" },
            { value: "DOSEN", label: "Dosen (Internal)" },
            { value: "MAHASISWA", label: "Mahasiswa (Internal)" },
            { value: "EXTERNAL_GUEST", label: "Eksternal (Guest)" },
          ]

  const columns: DataTableColumn<UserTableRow>[] = [
    {
      key: "full_name",
      label: "Nama Lengkap",
      editable: true,
      placeholder: "Nama Pengguna",
      render: (u) => <span className="font-semibold">{u.full_name}</span>,
    },
    {
      key: "username",
      label: "Username",
      editable: true,
      placeholder: "username_unik",
      getValue: (u) => u.username ?? "",
      render: (u) => <span className="font-mono text-muted-foreground">{u.username || "-"}</span>,
    },
    {
      key: "email",
      label: "Email",
      editable: true,
      inputType: "email",
      placeholder: "user@uinsa.ac.id",
    },
    {
      key: "phone",
      label: "No. Telepon",
      editable: true,
      placeholder: "0812...",
      getValue: (u) => u.phone ?? "",
      render: (u) => <span className="text-muted-foreground">{u.phone || "-"}</span>,
    },
    ...(tier === "platform"
      ? ([
          {
            key: "tenant_id",
            label: "Akses Tenant & Org",
            editable: true,
            editableOnEdit: false,
            inputType: "select" as const,
            defaultValue: "",
            options: [
              { value: "", label: "— Tanpa Tenant (Global) —" },
              ...platformTenants.map((t) => ({ value: t.id, label: `${t.name} (${t.code})` })),
            ],
            getValue: (u: UserTableRow) =>
              (u.memberships ?? []).map((m) => `${m.tenant_code} ${m.tenant_name}`).join(", ") || "-",
            render: (u: UserTableRow) => {
              const list = u.memberships ?? []
              if (list.length === 0) {
                return <span className="text-muted-foreground">Belum terhubung</span>
              }
              return (
                <div className="flex flex-wrap gap-1">
                  {list.map((m) => (
                    <span
                      key={m.tenant_id}
                      className="inline-flex items-center gap-1 rounded border bg-muted/50 px-1.5 py-0.5 text-[10px]"
                    >
                      <strong>{m.tenant_code}</strong>
                      <span className="text-muted-foreground">
                        ({m.roles.map((r) => `${r.role_code}${r.org_unit_code ? `@${r.org_unit_code}` : ""}`).join(", ") || m.member_type})
                      </span>
                    </span>
                  ))}
                </div>
              )
            },
          },
          {
            key: "role_code",
            label: "Role Awal",
            defaultVisible: false,
            editable: true,
            editableOnEdit: false,
            inputType: "select" as const,
            defaultValue: "TENANT_ADMIN",
            options: [
              { value: "TENANT_ADMIN", label: "Tenant Admin" },
              { value: "DEKAN_KAPRODI", label: "Org Admin (Dekan/Kaprodi)" },
              { value: "KALAB", label: "Kepala Lab (KALAB)" },
              { value: "ASLAB", label: "Asisten Lab (ASLAB)" },
              { value: "DOSEN", label: "Dosen (Internal)" },
              { value: "MAHASISWA", label: "Mahasiswa (Internal)" },
              { value: "EXTERNAL_GUEST", label: "Eksternal (Guest)" },
            ],
            getValue: () => "",
            render: () => <span className="text-muted-foreground">-</span>,
          },
        ] as DataTableColumn<UserTableRow>[])
      : [
          {
            key: "member_type",
            label: "Tipe Member",
            editable: true,
            inputType: "select" as const,
            defaultValue: "internal",
            options: [
              { value: "internal", label: "Internal" },
              { value: "external", label: "Eksternal" },
            ],
            getValue: (u: UserTableRow) => u.member_type ?? "internal",
            render: (u: UserTableRow) => <StatusBadge status={u.member_type ?? "internal"} />,
          },
          {
            key: "org_unit_id",
            label: "Org / Dept",
            editable: true,
            inputType: "select" as const,
            defaultValue: activeDepartment?.id ?? orgUnits[0]?.id ?? "",
            options: orgUnits.map((ou) => ({
              value: ou.id,
              label: `${ou.code} — ${ou.name}`,
            })),
            getValue: (u: UserTableRow) => u.org_unit_name ?? "-",
            render: (u: UserTableRow) => (
              <span className="text-muted-foreground">
                {u.org_unit_code ? `${u.org_unit_code} — ${u.org_unit_name}` : "-"}
              </span>
            ),
          },
          {
            key: "role_code",
            label: "Role",
            editable: true,
            inputType: "select" as const,
            defaultValue: roleOptions[0]?.value ?? "MAHASISWA",
            options: roleOptions,
            getValue: (u: UserTableRow) => (u.role_codes ?? []).join(", ") || "-",
            render: (u: UserTableRow) => (
              <span className="font-mono text-[11px]">{(u.role_codes ?? []).join(", ") || "-"}</span>
            ),
          },
        ]),
    {
      key: "status",
      label: "Status",
      editable: true,
      inputType: "select",
      defaultValue: "active",
      options: [
        { value: "active", label: "Active" },
        { value: "suspended", label: "Suspended" },
        { value: "inactive", label: "Inactive" },
      ],
      render: (u) => <StatusBadge status={u.status} />,
    },
    {
      key: "password",
      label: "Password Awal",
      defaultVisible: false,
      editable: true,
      editableOnEdit: false,
      placeholder: "Min. 8 karakter",
      getValue: () => "",
      render: () => <span className="text-muted-foreground">••••••••</span>,
    },
  ]

  const headerMeta: Record<Exclude<HierarchyTier, "member">, { title: string; subtitle: string; icon: typeof Users }> = {
    platform: {
      title: "Akun & Pengguna Global (Level Platform)",
      subtitle: "Kelola seluruh akun lintas tenant: buat akun, ubah username/email/nama, reset password, dan soft delete.",
      icon: Shield,
    },
    tenant: {
      title: `Akun & Member Tenant (${tenant?.name ?? "Tenant"})`,
      subtitle: "Level Tenant: kelola seluruh akun organisasi, departemen, member internal, dan peserta eksternal.",
      icon: Building2,
    },
    org: {
      title: `Akun Organisasi (${activeDepartment?.name ?? tenant?.name ?? "Organisasi"})`,
      subtitle: "Level Organisasi (Fakultas/Prodi): kelola akun departemen/lab dan member di bawah organisasi ini.",
      icon: Users,
    },
    department: {
      title: `Akun Departemen / Lab (${activeDepartment?.name ?? "Unit Lab"})`,
      subtitle: "Level Departemen/Lab: kelola asisten lab, dosen, mahasiswa praktikan, dan peserta eksternal unit ini.",
      icon: FlaskConical,
    },
  }

  const activeHeader = headerMeta[tier]

  return (
    <div className="space-y-6">
      <PageHeader title={activeHeader.title} subtitle={activeHeader.subtitle} icon={activeHeader.icon} />

      {/* Ringkasan Hierarki untuk Tenant / Org / Dept */}
      {tier !== "platform" && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
    <Card>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">Total Member</CardDescription>
              <CardTitle className="text-xl">{allUsers.length}</CardTitle>
            </CardHeader>
          </Card>
    <Card>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">Member Internal</CardDescription>
              <CardTitle className="text-xl text-primary">{internalCount}</CardTitle>
            </CardHeader>
          </Card>
    <Card>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">Member Eksternal</CardDescription>
              <CardTitle className="text-xl">{externalCount}</CardTitle>
            </CardHeader>
          </Card>
    <Card>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">Org & Departemen</CardDescription>
              <CardTitle className="text-xl">{orgUnits.length}</CardTitle>
            </CardHeader>
          </Card>
        </div>
      )}

      {/* Panel Inline Atur Akses Tenant & Org untuk Platform Admin */}
      {tier === "platform" && accessTargetUser && (
        <Card className="border-primary/30 bg-primary/5">
          <CardHeader className="pb-3 flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" />
                Atur Akses Tenant & Organisasi: {accessTargetUser.full_name}
              </CardTitle>
              <CardDescription className="text-xs">
                {accessTargetUser.email} — Berikan akses ke Tenant, Organisasi/Departemen, dan Role tertentu.
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => setAccessUserId(null)}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Akses aktif saat ini */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold">Akses Saat Ini:</div>
              {(accessTargetUser.memberships ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">User ini belum memiliki akses tenant.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(accessTargetUser.memberships ?? []).map((m) => (
                    <div
                      key={m.tenant_id}
                      className="inline-flex items-center gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-xs"
                    >
                      <span>
                        <strong>{m.tenant_name}</strong> ({m.member_type}) —{" "}
                        {m.roles
                          .map((r) => `${r.role_code}${r.org_unit_code ? ` @ ${r.org_unit_code}` : ""}`)
                          .join(", ") || "Member"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void revokeAccess.mutateAsync({
                            userId: accessTargetUser.id,
                            tenantId: m.tenant_id,
                          })
                        }
                        className="text-destructive hover:bg-destructive/10 rounded p-0.5"
                        title="Cabut akses dari tenant ini"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Form tambah akses inline */}
            <div className="grid sm:grid-cols-5 gap-2 items-end pt-2 border-t">
              <div className="space-y-1">
                <label className="text-[11px] font-medium">Tenant</label>
                <select
                  value={accessTenantId}
                  onChange={(e) => {
                    setAccessTenantId(e.target.value)
                    setAccessOrgUnitId("")
                  }}
                  className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                >
                  {platformTenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium">Organisasi / Dept</label>
                <select
                  value={accessOrgUnitId}
                  onChange={(e) => setAccessOrgUnitId(e.target.value)}
                  className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                >
                  <option value="">Seluruh Tenant (Root)</option>
                  {deptsForAccessTenant.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name} ({d.type})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium">Role</label>
                <select
                  value={accessRoleCode}
                  onChange={(e) => setAccessRoleCode(e.target.value)}
                  className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                >
                  <option value="TENANT_ADMIN">TENANT_ADMIN</option>
                  <option value="DEKAN_KAPRODI">DEKAN_KAPRODI (Org)</option>
                  <option value="KALAB">KALAB (Dept/Lab)</option>
                  <option value="ASLAB">ASLAB</option>
                  <option value="DOSEN">DOSEN</option>
                  <option value="MAHASISWA">MAHASISWA</option>
                  <option value="EXTERNAL_GUEST">EXTERNAL_GUEST</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium">Tipe Member</label>
                <select
                  value={accessMemberType}
                  onChange={(e) => setAccessMemberType(e.target.value as "internal" | "external")}
                  className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                >
                  <option value="internal">Internal</option>
                  <option value="external">Eksternal</option>
                </select>
              </div>
              <Button
                size="sm"
                className="h-8 text-xs"
                disabled={!accessTenantId || assignAccess.isPending}
                onClick={async () => {
                  await assignAccess.mutateAsync({
                    userId: accessTargetUser.id,
                    tenant_id: accessTenantId,
                    org_unit_id: accessOrgUnitId || null,
                    role_code: accessRoleCode,
                    member_type: accessMemberType,
                    include_descendants: true,
                  })
                }}
              >
                <Check className="h-3.5 w-3.5 mr-1" /> Berikan Akses
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Akun ({scopedUsers.length})</CardTitle>
          <CardDescription>
            Ubah nama, username, email, nomor telepon, tipe member (internal/eksternal), atau reset password langsung di tabel.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            tableId={`users_${tier}`}
            columns={columns}
            data={scopedUsers as UserTableRow[]}
            getRowId={(u) => u.id}
            isLoading={usersQ.isLoading}
            enableSelection
            searchPlaceholder="Cari nama, username, atau email..."
            createLabel="Buat Akun Baru"
            renderBulkActions={({ selectedIds, clearSelection }) => (
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <span className="rounded-full bg-primary text-primary-foreground px-2.5 py-0.5">
                    {selectedIds.length} user dipilih
                  </span>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="text-muted-foreground hover:text-foreground underline font-normal"
                  >
                    Batal
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {tier === "platform" && (
                    <>
                      <select
                        aria-label="Bulk Tenant"
                        value={accessTenantId || platformTenants[0]?.id || ""}
                        onChange={(e) => {
                          setAccessTenantId(e.target.value)
                          setAccessOrgUnitId("")
                        }}
                        className="h-8 rounded-md border bg-background px-2 text-xs"
                      >
                        {platformTenants.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.code})
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Bulk Org/Dept"
                        value={accessOrgUnitId}
                        onChange={(e) => setAccessOrgUnitId(e.target.value)}
                        className="h-8 rounded-md border bg-background px-2 text-xs"
                      >
                        <option value="">Seluruh Tenant</option>
                        {platformDepts
                          .filter((d) => d.tenant_id === (accessTenantId || platformTenants[0]?.id))
                          .map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.code} — {d.name}
                            </option>
                          ))}
                      </select>
                      <select
                        aria-label="Bulk Role"
                        value={accessRoleCode}
                        onChange={(e) => setAccessRoleCode(e.target.value)}
                        className="h-8 rounded-md border bg-background px-2 text-xs"
                      >
                        <option value="TENANT_ADMIN">TENANT_ADMIN</option>
                        <option value="DEKAN_KAPRODI">DEKAN_KAPRODI</option>
                        <option value="KALAB">KALAB</option>
                        <option value="ASLAB">ASLAB</option>
                        <option value="STAFF_LAB">STAFF_LAB</option>
                        <option value="DOSEN">DOSEN</option>
                        <option value="MAHASISWA">MAHASISWA</option>
                        <option value="EXTERNAL_GUEST">EXTERNAL_GUEST</option>
                      </select>
                      <select
                        aria-label="Bulk Tipe Member"
                        value={accessMemberType}
                        onChange={(e) => setAccessMemberType(e.target.value as "internal" | "external")}
                        className="h-8 rounded-md border bg-background px-2 text-xs"
                      >
                        <option value="internal">Internal</option>
                        <option value="external">Eksternal</option>
                      </select>
                      <Button
                        size="sm"
                        className="h-8 text-xs"
                        disabled={bulkBusy || !(accessTenantId || platformTenants[0]?.id)}
                        onClick={async () => {
                          const targetT = accessTenantId || platformTenants[0]?.id
                          if (!targetT) return
                          setBulkBusy(true)
                          try {
                            for (const uid of selectedIds) {
                              await assignAccess.mutateAsync({
                                userId: uid,
                                tenant_id: targetT,
                                org_unit_id: accessOrgUnitId || null,
                                role_code: accessRoleCode,
                                member_type: accessMemberType,
                                include_descendants: true,
                              })
                            }
                            clearSelection()
                          } finally {
                            setBulkBusy(false)
                          }
                        }}
                      >
                        <Check className="h-3.5 w-3.5 mr-1" /> Assign Akses
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs text-destructive hover:text-destructive"
                        disabled={bulkBusy || !(accessTenantId || platformTenants[0]?.id)}
                        onClick={async () => {
                          const targetT = accessTenantId || platformTenants[0]?.id
                          if (!targetT) return
                          setBulkBusy(true)
                          try {
                            for (const uid of selectedIds) {
                              await revokeAccess.mutateAsync({ userId: uid, tenantId: targetT })
                            }
                            clearSelection()
                          } finally {
                            setBulkBusy(false)
                          }
                        }}
                      >
                        Cabut Akses Tenant
                      </Button>
                    </>
                  )}
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-8 text-xs"
                    disabled={bulkBusy}
                    onClick={async () => {
                      setBulkBusy(true)
                      try {
                        for (const uid of selectedIds) {
                          await deleteUser.mutateAsync(uid)
                        }
                        clearSelection()
                      } finally {
                        setBulkBusy(false)
                      }
                    }}
                  >
                    Soft Delete ({selectedIds.length})
                  </Button>
                </div>
              </div>
            )}
            toolbarExtra={
              tier !== "platform" ? (
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Filter tipe member"
                    value={memberTypeFilter}
                    onChange={(e) => setMemberTypeFilter(e.target.value as "all" | "internal" | "external")}
                    className="h-8 rounded-md border bg-background px-2 text-xs"
                  >
                    <option value="all">Semua Member</option>
                    <option value="internal">Internal</option>
                    <option value="external">Eksternal</option>
                  </select>
                  {tier === "tenant" && orgUnits.length > 0 && (
                    <select
                      aria-label="Filter org/dept"
                      value={unitFilter}
                      onChange={(e) => setUnitFilter(e.target.value)}
                      className="h-8 rounded-md border bg-background px-2 text-xs"
                    >
                      <option value="all">Semua Org/Dept</option>
                      {orgUnits.map((ou) => (
                        <option key={ou.id} value={ou.id}>
                          {ou.code} — {ou.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ) : undefined
            }
            onInlineCreate={async (values) => {
              await createUser.mutateAsync({
                email: (values.email ?? "").trim(),
                username: values.username?.trim() || undefined,
                full_name: (values.full_name ?? "").trim(),
                phone: values.phone?.trim() || undefined,
                password: values.password?.trim() || "Sinflab123!",
                member_type: (values.member_type || "internal") as "internal" | "external",
                tenant_id: tier === "platform" && values.tenant_id ? values.tenant_id : undefined,
                role_code: values.role_code || undefined,
                org_unit_id:
                  tier !== "platform"
                    ? values.org_unit_id || activeDepartment?.id || undefined
                    : undefined,
              })
            }}
            onInlineUpdate={async (row, values) => {
              await updateUser.mutateAsync({
                id: row.id,
                email: values.email?.trim(),
                username: values.username?.trim() || undefined,
                full_name: values.full_name?.trim(),
                phone: values.phone?.trim() || undefined,
                status: values.status as "active" | "suspended" | "inactive",
                member_type: values.member_type as "internal" | "external" | undefined,
              })
            }}
            onInlineDelete={async (row) => {
              await deleteUser.mutateAsync(row.id)
            }}
            rowActions={(row) =>
              resetTargetId === row.id ? (
                <div className="inline-flex items-center gap-1">
                  <Input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Password baru (min 8)"
                    className="h-7 w-36 text-xs"
                  />
                  <Button
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={newPassword.length < 8 || resetPassword.isPending}
                    onClick={async () => {
                      await resetPassword.mutateAsync({ id: row.id, new_password: newPassword })
                      setResetTargetId(null)
                      setNewPassword("")
                    }}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => {
                      setResetTargetId(null)
                      setNewPassword("")
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5">
                  {tier === "platform" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        setAccessUserId(row.id)
                        setAccessTenantId(platformTenants[0]?.id ?? "")
                        setAccessOrgUnitId("")
                      }}
                    >
                      <Building2 className="h-3 w-3 mr-1" /> Akses Tenant/Org
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    onClick={() => {
                      setResetTargetId(row.id)
                      setNewPassword("")
                    }}
                  >
                    <KeyRound className="h-3 w-3 mr-1" /> Reset Password
                  </Button>
                </div>
              )
            }
          />
        </CardContent>
      </Card>
    </div>
  )
}
