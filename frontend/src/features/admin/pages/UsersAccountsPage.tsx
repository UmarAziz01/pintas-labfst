import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Building2, Check, FlaskConical, IdCard, KeyRound, Shield, Users, X } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import { Spinner } from "@/components/Spinner"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { hasPermission } from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import {
  usePlatformOverview,
  useTenantOverview,
  useWorkspaces,
} from "@/features/auth/api/useAuthMutations"
import { MemberIdentityDialog } from "@/features/admin/components/MemberIdentityDialog"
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

export default function UsersAccountsPage() {
  useDocumentTitle("Akun & Pengguna")
  const { user, tenant, activeDepartment } = usePintasAuthStore()
  const workspacesQ = useWorkspaces()
  const activeMembership = (workspacesQ.data?.tenants ?? []).find((t) => t.id === tenant?.id)
  const roleCodes = activeMembership?.role_codes ?? []

  const effectivePermissions = useEffectivePermissions()
  // Penentuan halaman mengikuti HAK AKSES, bukan kode role: siapa pun yang
  // memegang izin "kelola anggota" wajib melihat dan mengelola seluruh akun.
  const canManageMembers = hasPermission(effectivePermissions, ["member:manage"])
  const canReadMembers = hasPermission(effectivePermissions, ["member:read"])

  const tier: HierarchyTier = useMemo(() => {
    if (user?.is_platform_admin) return "platform"
    if (roleCodes.includes("TENANT_ADMIN")) return "tenant"
    if (roleCodes.includes("DEKAN_KAPRODI")) return "org"
    if (roleCodes.some((r) => ["KALAB", "ASLAB"].includes(r))) return "department"
    // Izin kelola anggota tetap membuka halaman akun penuh walau kode role-nya
    // tidak dikenal — mis. dari user override.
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

  // Data pengenal (NIP/NIM/KTP) hanya relevan di dalam satu tenant.
  const canManageIdentities = tier !== "platform" && canManageMembers
  const profilesQ = useMemberProfiles(canReadMembers)

  const [memberTypeFilter, setMemberTypeFilter] = useState<"all" | "internal" | "external">("all")
  const [unitFilter, setUnitFilter] = useState<string>("all")
  const [resetTargetId, setResetTargetId] = useState<string | null>(null)
  const [newPassword, setNewPassword] = useState("")
  const [identityTargetId, setIdentityTargetId] = useState<string | null>(null)

  // Manage hak akses (single user & bulk) dipusatkan di satu modal.
  const [accessDialog, setAccessDialog] = useState<{
    open: boolean
    mode: "single" | "bulk"
    userIds: string[]
  }>({ open: false, mode: "single", userIds: [] })
  const [accessSession, setAccessSession] = useState(0)
  const [bulkBusy, setBulkBusy] = useState(false)

  const openAccessDialog = (mode: "single" | "bulk", userIds: string[]) => {
    setAccessDialog({ open: true, mode, userIds })
    setAccessSession((n) => n + 1)
  }

  const allUsers = usersQ.data ?? []
  const platformTenants = platformOverviewQ.data?.tenants ?? []
  const platformDepts = platformOverviewQ.data?.departments ?? []
  const platformRoles = platformOverviewQ.data?.roles ?? []
  const orgUnits = tenantOverviewQ.data?.departments ?? []
  const accessDialogUsers = useMemo(
    () =>
      accessDialog.userIds
        .map((id) => allUsers.find((u) => u.id === id))
        .filter((u): u is ManagedUserRow => Boolean(u)),
    [accessDialog.userIds, allUsers],
  )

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

  const profileByUser = useMemo(() => {
    const map = new Map<string, MemberProfile>()
    for (const profile of profilesQ.data ?? []) {
      map.set(profile.user_id, profile)
    }
    return map
  }, [profilesQ.data])

  const rowsWithIdentity = useMemo(
    () =>
      scopedUsers.map((u) => ({
        ...u,
        identity:
          profileByUser.get(u.id) ??
          ({
            member_id: "",
            user_id: u.id,
            tenant_id: "",
            full_name: u.full_name,
            member_type: u.member_type ?? "internal",
            member_group: "external",
            external_id: null,
            nip: null,
            nim: null,
            address_line: null,
            village: null,
            district: null,
            city: null,
            province: null,
            postal_code: null,
            email: u.email,
            notes: null,
            primary_phone: u.phone ?? null,
            primary_email: null,
            notify_account_email: true,
            notification_emails: u.email ? [u.email] : [],
            has_profile: false,
            identities: [],
            phones: [],
            emails: [],
          } satisfies MemberProfile),
      })),
    [scopedUsers, profileByUser],
  )

  type UserTableRow = ManagedUserRow & Record<string, unknown>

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
        <PageHeader
          title="Akun & Keanggotaan"
          subtitle="Daftar akun anggota tenant."
          icon={Users}
        />
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Anda belum memiliki izin untuk melihat direktori anggota tenant ini.
            Data keanggotaan Anda sendiri tersedia di halaman Profil.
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
      editable: canManageMembers,
      placeholder: "Nama Pengguna",
      render: (u) => <span className="font-semibold">{u.full_name}</span>,
    },
    {
      key: "username",
      label: "Username",
      editable: canManageMembers,
      placeholder: "username_unik",
      getValue: (u) => u.username ?? "",
      render: (u) => <span className="font-mono text-muted-foreground">{u.username || "-"}</span>,
    },
    {
      key: "email",
      label: "Email",
      editable: canManageMembers,
      inputType: "email",
      placeholder: "user@uinsa.ac.id",
    },
    {
      key: "phone",
      label: "No. Telepon",
      editable: canManageMembers,
      placeholder: "0812...",
      getValue: (u) => u.phone ?? "",
      render: (u) => <span className="text-muted-foreground">{u.phone || "-"}</span>,
    },
    ...(tier === "platform"
      ? ([
          {
            key: "tenant_id",
            label: "Akses Tenant & Org",
            editable: canManageMembers,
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
            editable: canManageMembers,
            editableOnEdit: false,
            inputType: "select" as const,
            defaultValue: "",
            options: [],
            getValue: () => "",
            render: () => <span className="text-muted-foreground">-</span>,
          },
        ] as DataTableColumn<UserTableRow>[])
      : [
          {
            key: "member_type",
            label: "Tipe Member",
            editable: canManageMembers,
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
            editable: canManageMembers,
            inputType: "select" as const,
            defaultValue: activeDepartment?.id ?? orgUnits[0]?.id ?? "",
            options: [
              { value: "", label: "Seluruh Tenant (Root)" },
              ...orgUnits.map((ou) => ({
                value: ou.id,
                label: `${ou.code} — ${ou.name}`,
              })),
            ],
            getValue: (u: UserTableRow) => u.org_unit_name ?? "-",
            getEditValue: (u: UserTableRow) => u.org_unit_id ?? "",
            render: (u: UserTableRow) => (
              <span className="text-muted-foreground">
                {u.org_unit_code ? `${u.org_unit_code} — ${u.org_unit_name}` : "-"}
              </span>
            ),
          },
          {
            key: "role_code",
            label: "Role",
            editable: canManageMembers,
            inputType: "select" as const,
            defaultValue: roleOptions[0]?.value ?? "MAHASISWA",
            options: roleOptions,
            getValue: (u: UserTableRow) => (u.role_codes ?? []).join(", ") || "-",
            getEditValue: (u: UserTableRow) => u.role_codes?.[0] ?? "",
            render: (u: UserTableRow) => (
              <span className="font-mono text-[11px]">{(u.role_codes ?? []).join(", ") || "-"}</span>
            ),
          },
        ]),
    {
      key: "identity",
      label: "Data Pengenal",
      defaultVisible: true,
      getValue: (u: UserTableRow) => {
        const profile = u.identity as MemberProfile | null
        if (!profile) return "—"
        return profile.nip ?? profile.nim ?? profile.external_id ?? "—"
      },
      render: (u: UserTableRow) => {
        const profile = u.identity as MemberProfile | null
        if (!profile?.has_profile) {
          return <span className="text-muted-foreground">Belum diisi</span>
        }
        const identifier = profile.nip ?? profile.nim ?? profile.external_id
        return (
          <div className="flex flex-col items-start gap-0.5">
            <span className="inline-flex w-fit items-center rounded border bg-muted/50 px-1.5 py-0.5 text-[10px]">
              {MEMBER_GROUP_LABEL[profile.member_group]}
            </span>
            <span className="font-mono text-[11px]">{identifier ?? "—"}</span>
          </div>
        )
      },
    },
    {
      key: "member_emails",
      label: "Email & Notifikasi",
      getValue: (u: UserTableRow) => {
        const profile = u.identity as MemberProfile | null
        return [
          profile?.email ?? u.email,
          ...(profile?.emails ?? []).map((e) => e.email_address),
        ].join(" ")
      },
      render: (u: UserTableRow) => {
        const profile = u.identity as MemberProfile | null
        return (
          <MemberEmailList
            accountEmail={profile?.email ?? u.email}
            emails={profile?.emails ?? []}
            notifyAccountEmail={profile?.notify_account_email ?? true}
            compact
          />
        )
      },
    },
    {
      key: "status",
      label: "Status",
      editable: canManageMembers,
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
      editable: canManageMembers,
      editableOnEdit: false,
      placeholder: "Min. 8 karakter",
      getValue: () => "",
      render: () => <span className="text-muted-foreground">••••••••</span>,
    },
  ]

  const headerMeta: Record<HierarchyTier, { title: string; subtitle: string; icon: typeof Users }> = {
    platform: {
      title: "Akun & Pengguna Global",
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
    member: {
      title: `Akun & Member (${tenant?.name ?? "Tenant"})`,
      subtitle: "Direktori akun anggota tenant ini. Pengubahan data butuh izin “Kelola Anggota”.",
      icon: Users,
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


      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Akun ({scopedUsers.length})</CardTitle>
          <CardDescription>
            {canManageMembers
              ? "Ubah nama, username, email, nomor telepon, tipe member (internal/eksternal), atau reset password langsung di tabel."
              : "Daftar akun anggota tenant ini. Pengubahan data tersedia bagi pemegang izin “Kelola Anggota”."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            tableId={`users_${tier}`}
            columns={columns}
            data={rowsWithIdentity as UserTableRow[]}
            getRowId={(u) => u.id}
            isLoading={usersQ.isLoading}
            enableSelection={canManageMembers}
            searchPlaceholder="Cari nama, username, atau email..."
            createLabel="Buat Akun Baru"
            renderBulkActions={
              canManageMembers
                ? ({ selectedIds, clearSelection }) => (
                    <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 w-[calc(100%-2rem)] max-w-2xl rounded-xl border bg-background/95 p-3 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-background/80">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          <span className="rounded-full bg-primary px-2.5 py-0.5 text-primary-foreground">
                            {selectedIds.length} user dipilih
                          </span>
                          <button
                            type="button"
                            onClick={clearSelection}
                            className="font-normal text-muted-foreground underline hover:text-foreground"
                          >
                            Batal
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {tier === "platform" && (
                            <Button
                              size="sm"
                              className="h-8 text-xs"
                              disabled={bulkBusy}
                              onClick={() => openAccessDialog("bulk", selectedIds)}
                            >
                              <Building2 className="mr-1 h-3.5 w-3.5" /> Atur Akses ({selectedIds.length})
                            </Button>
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
                    </div>
                  )
                : undefined
            }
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
            onInlineCreate={
              canManageMembers
                ? async (values) => {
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
                  }
                : undefined
            }
            onInlineUpdate={
              canManageMembers
                ? async (row, values) => {
                    await updateUser.mutateAsync({
                      id: row.id,
                      email: values.email?.trim(),
                      username: values.username?.trim() || undefined,
                      full_name: values.full_name?.trim(),
                      phone: values.phone?.trim() || undefined,
                      status: values.status as "active" | "suspended" | "inactive",
                      member_type: values.member_type as "internal" | "external" | undefined,
                      role_code:
                        tier !== "platform" && values.role_code ? values.role_code : undefined,
                      org_unit_id:
                        tier !== "platform" && values.org_unit_id ? values.org_unit_id : undefined,
                    })
                  }
                : undefined
            }
            onInlineDelete={
              canManageMembers
                ? async (row) => {
                    await deleteUser.mutateAsync(row.id)
                  }
                : undefined
            }
            rowActions={
              canManageMembers || canManageIdentities || tier === "platform"
                ? (row) =>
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
                            onClick={() =>
                              openAccessDialog("single", [row.id])
                            }
                          >
                            <Building2 className="h-3 w-3 mr-1" /> Akses Tenant/Org
                          </Button>
                        )}
                        {canManageMembers ? (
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
                        ) : null}
                        {canManageIdentities ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => setIdentityTargetId(row.id)}
                          >
                            <IdCard className="h-3 w-3 mr-1" /> Data Pengenal
                          </Button>
                        ) : null}
                      </div>
                    )
                : undefined
            }
          />
        </CardContent>
      </Card>

      <MemberIdentityDialog
        member={
          rowsWithIdentity.find(
            (u) => u.id === identityTargetId,
          )?.identity as MemberProfile | undefined ?? null
        }
        open={identityTargetId !== null}
        onOpenChange={(next) => {
          if (!next) setIdentityTargetId(null)
        }}
        canDelete={canManageMembers}
      />

      {tier === "platform" ? (
        <AccessManagementDialog
          key={accessSession}
          open={accessDialog.open}
          onOpenChange={(next) =>
            setAccessDialog((prev) => ({ ...prev, open: next }))
          }
          mode={accessDialog.mode}
          users={accessDialogUsers}
          tenants={platformTenants}
          departments={platformDepts}
          roles={platformRoles}
          onCompleted={() => {
            if (accessDialog.mode === "bulk") {
              setAccessDialog((prev) => ({ ...prev, userIds: [] }))
            }
          }}
        />
      ) : null}
    </div>
  )
}
