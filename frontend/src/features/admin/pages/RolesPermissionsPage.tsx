import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, Lock, Plus, ShieldCheck, Trash2 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable"
import { apiClient } from "@/core/api/client"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useManagedUsers } from "@/features/tenants/api/useTenantAdmin"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

interface PermissionItem {
  id: string
  code: string
  module: string
  name: string
  description?: string | null
  level: string
}

interface RoleItem {
  id: string
  code: string
  name: string
  description?: string | null
  is_system: boolean
  is_locked: boolean
  permission_codes: string[]
}

interface OverrideItem {
  id: string
  user_id: string
  user_name: string
  user_email: string
  permission_code: string
  effect: "allow" | "deny"
  reason?: string | null
}

export default function RolesPermissionsPage() {
  useDocumentTitle("Role & Matriks Hak Akses")
  const queryClient = useQueryClient()
  const { isAuthenticated, tenant } = usePintasAuthStore()
  const [tab, setTab] = useState<"matrix" | "overrides">("matrix")
  const [selectedRoleId, setSelectedRoleId] = useState<string>("")
  const [checkedPerms, setCheckedPerms] = useState<Set<string>>(new Set())

  // Inline create custom role state
  const [showCreateRole, setShowCreateRole] = useState(false)
  const [newRoleCode, setNewRoleCode] = useState("")
  const [newRoleName, setNewRoleName] = useState("")
  const [cloneFromId, setCloneFromId] = useState("")

  const permsQ = useQuery({
    queryKey: ["iam", "permissions"],
    queryFn: async () => (await apiClient.get<{ data: PermissionItem[] }>("/iam/permissions")).data.data,
    enabled: Boolean(isAuthenticated && tenant?.slug),
  })

  const rolesQ = useQuery({
    queryKey: ["iam", "roles", tenant?.slug],
    queryFn: async () => (await apiClient.get<{ data: RoleItem[] }>("/iam/roles")).data.data,
    enabled: Boolean(isAuthenticated && tenant?.slug),
  })

  const overridesQ = useQuery({
    queryKey: ["iam", "overrides", tenant?.slug],
    queryFn: async () => (await apiClient.get<{ data: OverrideItem[] }>("/iam/overrides")).data.data,
    enabled: Boolean(isAuthenticated && tenant?.slug),
  })

  const usersQ = useManagedUsers()

  const roles = rolesQ.data ?? []
  const permissions = permsQ.data ?? []
  const overrides = overridesQ.data ?? []

  useEffect(() => {
    if (roles.length > 0 && !roles.some((r) => r.id === selectedRoleId)) {
      setSelectedRoleId(roles[0].id)
    }
  }, [roles, selectedRoleId])

  const selectedRole = roles.find((r) => r.id === selectedRoleId) ?? null

  useEffect(() => {
    if (selectedRole) {
      setCheckedPerms(new Set(selectedRole.permission_codes))
    }
  }, [selectedRole?.id, selectedRole?.permission_codes])

  const groupedPerms = useMemo(() => {
    const groups: Record<string, PermissionItem[]> = {}
    for (const p of permissions) {
      groups[p.module] = groups[p.module] ?? []
      groups[p.module].push(p)
    }
    return Object.entries(groups)
  }, [permissions])

  const saveMatrix = useMutation({
    mutationFn: async () => {
      if (!selectedRole) return
      await apiClient.put(`/iam/roles/${selectedRole.id}/permissions`, {
        permission_codes: Array.from(checkedPerms),
      })
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["iam", "roles"] }),
  })

  const createRole = useMutation({
    mutationFn: async () => {
      const resp = await apiClient.post<{ data: RoleItem }>("/iam/roles", {
        code: newRoleCode.trim().toUpperCase(),
        name: newRoleName.trim(),
        clone_from_role_id: cloneFromId || null,
      })
      return resp.data.data
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["iam", "roles"] })
      setShowCreateRole(false)
      setNewRoleCode("")
      setNewRoleName("")
      if (created?.id) setSelectedRoleId(created.id)
    },
  })

  const deleteRole = useMutation({
    mutationFn: async (roleId: string) => apiClient.delete(`/iam/roles/${roleId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["iam", "roles"] }),
  })

  const createOverride = useMutation({
    mutationFn: async (values: Record<string, string>) => {
      await apiClient.post("/iam/overrides", {
        user_id: values.user_id,
        permission_code: values.permission_code,
        effect: values.effect || "allow",
        reason: values.reason || undefined,
      })
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["iam", "overrides"] }),
  })

  const deleteOverride = useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/iam/overrides/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["iam", "overrides"] }),
  })

  type OverrideRow = OverrideItem & Record<string, unknown>
  const overrideColumns: DataTableColumn<OverrideRow>[] = [
    {
      key: "user_id",
      label: "Pengguna",
      editable: true,
      inputType: "select",
      defaultValue: usersQ.data?.[0]?.id ?? "",
      options: (usersQ.data ?? []).map((u) => ({ value: u.id, label: `${u.full_name} (${u.email})` })),
      getValue: (o) => `${o.user_name} ${o.user_email}`,
      render: (o) => (
        <div>
          <div className="font-semibold">{o.user_name}</div>
          <div className="text-[11px] text-muted-foreground">{o.user_email}</div>
        </div>
      ),
    },
    {
      key: "permission_code",
      label: "Permission",
      editable: true,
      inputType: "select",
      defaultValue: permissions[0]?.code ?? "",
      options: permissions.map((p) => ({ value: p.code, label: `${p.code} (${p.module})` })),
      render: (o) => <span className="font-mono font-semibold">{o.permission_code}</span>,
    },
    {
      key: "effect",
      label: "Efek",
      editable: true,
      inputType: "select",
      defaultValue: "allow",
      options: [
        { value: "allow", label: "Allow (Izinkan)" },
        { value: "deny", label: "Deny (Tolak Eksplisit)" },
      ],
      render: (o) => <StatusBadge status={o.effect === "allow" ? "active" : "suspended"} />,
    },
    {
      key: "reason",
      label: "Alasan",
      editable: true,
      placeholder: "Catatan pengecualian...",
      getValue: (o) => o.reason ?? "",
      render: (o) => <span className="text-muted-foreground">{o.reason || "-"}</span>,
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <PageHeader
          title="Role & Matriks Hak Akses"
          subtitle="Pisahkan Peran (Role) dan Lokasi (OrgUnit Scope). Kelola matriks permission per modul serta pengecualian per user."
          icon={ShieldCheck}
        />
        <div className="inline-flex rounded-lg border bg-card p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab("matrix")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              tab === "matrix" ? "bg-primary text-primary-foreground" : "hover:bg-accent"
            }`}
          >
            Matriks Role × Permission
          </button>
          <button
            type="button"
            onClick={() => setTab("overrides")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              tab === "overrides" ? "bg-primary text-primary-foreground" : "hover:bg-accent"
            }`}
          >
            User Override ({overrides.length})
          </button>
        </div>
      </div>

      {!tenant ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Pilih tenant aktif terlebih dahulu di dropdown sidebar untuk mengelola matriks role.
          </CardContent>
        </Card>
      ) : tab === "matrix" ? (
        <div className="grid lg:grid-cols-12 gap-4">
          {/* Daftar Role */}
          <Card className="lg:col-span-4">
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm">Daftar Role ({roles.length})</CardTitle>
                <CardDescription className="text-xs">Starter template & role custom</CardDescription>
              </div>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setShowCreateRole((v) => !v)}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Role Custom
              </Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {showCreateRole && (
                <div className="rounded-lg border bg-muted/40 p-2.5 space-y-2 mb-2">
                  <Input
                    value={newRoleCode}
                    onChange={(e) => setNewRoleCode(e.target.value)}
                    placeholder="Kode (mis. TEKNISI_ALAT)"
                    className="h-8 text-xs font-mono"
                  />
                  <Input
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                    placeholder="Nama Role"
                    className="h-8 text-xs"
                  />
                  <select
                    value={cloneFromId}
                    onChange={(e) => setCloneFromId(e.target.value)}
                    className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                  >
                    <option value="">Kosongkan permission</option>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        Clone dari {r.code}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    className="w-full h-7 text-xs"
                    disabled={!newRoleCode.trim() || !newRoleName.trim() || createRole.isPending}
                    onClick={() => void createRole.mutateAsync()}
                  >
                    Simpan Role Custom
                  </Button>
                </div>
              )}

              {roles.map((r) => (
                <div
                  key={r.id}
                  onClick={() => setSelectedRoleId(r.id)}
                  className={`flex items-center justify-between gap-2 rounded-lg border p-2.5 cursor-pointer text-xs transition-colors ${
                    r.id === selectedRoleId ? "border-primary bg-primary/10" : "hover:bg-accent/50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold flex items-center gap-1.5">
                      <span>{r.name}</span>
                      {r.is_locked && <Lock className="h-3 w-3 text-muted-foreground" />}
                    </div>
                    <div className="text-[11px] font-mono text-muted-foreground">
                      {r.code} • {r.permission_codes.length} izin
                    </div>
                  </div>
                  {!r.is_system && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        void deleteRole.mutateAsync(r.id)
                      }}
                      className="p-1 text-destructive hover:bg-destructive/10 rounded"
                      title="Hapus role custom"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Matriks Permission per Modul */}
          <Card className="lg:col-span-8">
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-3 flex-wrap">
              <div>
                <CardTitle className="text-sm">
                  Permission untuk {selectedRole?.name ?? "-"} ({checkedPerms.size})
                </CardTitle>
                <CardDescription className="text-xs">
                  {selectedRole?.is_locked
                    ? "Role sistem ini terkunci agar akses admin tenant selalu terjaga."
                    : "Centang aksi bisnis per modul yang boleh dilakukan oleh role ini."}
                </CardDescription>
              </div>
              {selectedRole && !selectedRole.is_locked && (
                <Button size="sm" className="h-8 text-xs" disabled={saveMatrix.isPending} onClick={() => void saveMatrix.mutateAsync()}>
                  <Check className="h-3.5 w-3.5 mr-1" /> Simpan Matriks
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-4 max-h-[600px] overflow-y-auto">
              {groupedPerms.map(([mod, list]) => (
                <div key={mod} className="rounded-lg border p-3 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-primary">{mod}</div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {list.map((p) => {
                      const checked = checkedPerms.has(p.code)
                      return (
                        <label
                          key={p.id}
                          className={`flex items-start gap-2 rounded-md border p-2 text-xs cursor-pointer ${
                            checked ? "border-primary/40 bg-primary/5" : "hover:bg-accent/40"
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={Boolean(selectedRole?.is_locked)}
                            checked={checked}
                            onChange={() => {
                              setCheckedPerms((prev) => {
                                const next = new Set(prev)
                                if (next.has(p.code)) next.delete(p.code)
                                else next.add(p.code)
                                return next
                              })
                            }}
                            className="mt-0.5 accent-primary"
                          />
                          <div className="min-w-0">
                            <div className="font-mono font-semibold">{p.code}</div>
                            <div className="text-[11px] text-muted-foreground">{p.name}</div>
                          </div>
                        </label>
                      )
                    })}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">User Permission Override</CardTitle>
            <CardDescription>
              Berikan izin tambahan (Allow) atau pencabutan eksplisit (Deny) ke satu pengguna tanpa membuat role baru.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              tableId="iam_overrides"
              columns={overrideColumns}
              data={overrides as OverrideRow[]}
              getRowId={(o) => o.id}
              isLoading={overridesQ.isLoading}
              searchPlaceholder="Cari nama user atau permission..."
              createLabel="Tambah Override"
              onInlineCreate={async (values) => {
                await createOverride.mutateAsync(values)
              }}
              onInlineDelete={async (row) => {
                await deleteOverride.mutateAsync(row.id)
              }}
            />
          </CardContent>
        </Card>
      )}
    </div>
  )
}
