import { useState, useMemo, useEffect } from "react"
import {
  Shield,
  KeyRound,
  UserCheck,
  Plus,
  Grid,
  UserPlus,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/Tabs"
import { CrudLayout } from "@/components/CrudLayout"
import { SplitEditor } from "@/components/SplitEditor"
import { useCrudMutation } from "@/lib/queryAdapter"
import { splitEditorStore } from "@/stores/useSplitEditorStore"
import { useSearchParams } from "react-router-dom"
import {
  useRbacStore,
  type RoleItem,
  type PermissionItem,
  type UserRoleItem,
} from "@/stores/useRbacStore"
import { useUserStore } from "@/stores/useUserStore"
import { useAcademicLabStore } from "@/stores/useAcademicLabStore"
import { useUserRoles } from "@/api/hooks"
import {
  useUserPermissions,
  useCreateUserPermission,
  useDeleteUserPermission,
  useRolePermissions,
  useToggleRolePermission
} from "@/api/hooks"
import type { UserPermissionItem } from "@/api/endpoints/api.service"

// GANTI baris 29:
type Tab = "roles" | "permissions" | "role-permissions" | "assignments" | "user-permissions"

const EMPTY_ROLE: Omit<RoleItem, "id"> = {
  code: "",
  name: "",
  description: "",
  is_scoped: false,
  is_active: true,
  authentik_group_id: "",
}

const EMPTY_PERM: Omit<PermissionItem, "id"> = {
  code: "",
  name: "",
  module: "",
  description: "",
  is_active: true,
}

const EMPTY_UR: Omit<UserRoleItem, "id" | "assigned_at"> = {
  user_id: "",
  role_id: "",
  scope_type: "",
  scope_id: undefined,
  is_active: true,
  revoked_at: null,
}

// ── Roles Tab ──────────────────────────────────────────────────────────────────

function RolesTab() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const rbac = useRbacStore({ page, page_size: pageSize })
  const { roles, addRole, updateRole, deleteRole } = rbac

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Omit<RoleItem, "id">>(EMPTY_ROLE)

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const addMut = useCrudMutation({
    mutator: (item: Omit<RoleItem, "id">) => addRole(item),
    invalidateKey: ["rbac", "roles"],
  })
  const updateMut = useCrudMutation({
    mutator: (p: { id: string; item: Partial<RoleItem> }) =>
      updateRole(p.id, p.item),
    invalidateKey: ["rbac", "roles"],
  })
  const deleteMut = useCrudMutation({
    mutator: (id: string) => deleteRole(id),
    invalidateKey: ["rbac", "roles"],
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.code || !form.name) return
    if (editingId) {
      updateMut.mutate({ id: editingId, item: form })
    } else {
      addMut.mutate(form)
    }
    setEditingId(null)
    setForm(EMPTY_ROLE)
  }

  const edit = (r: RoleItem) => {
    setEditingId(r.id)
    setForm({
      code: r.code,
      name: r.name,
      description: r.description || "",
      is_scoped: r.is_scoped,
      is_active: r.is_active,
      authentik_group_id: r.authentik_group_id || "",
    })
  }

  const close = () => { setEditingId(null); setForm(EMPTY_ROLE) }
  const openAdd = () => { splitEditorStore.openPanel(); setEditingId(""); setForm(EMPTY_ROLE) }
  const openEdit = (r: RoleItem) => { splitEditorStore.openPanel(); edit(r) }

  const columns: Column<RoleItem>[] = [
    {
      key: "code",
      label: "Kode",
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-primary">
          {r.code}
        </span>
      ),
    },
    {
      key: "name",
      label: "Nama Role",
      render: (r) => (
        <div className="flex flex-col">
          <span className="font-medium text-zinc-900 dark:text-zinc-100">
            {r.name}
          </span>
          {r.description && (
            <span className="text-[11px] text-zinc-500">{r.description}</span>
          )}
        </div>
      ),
    },
    {
      key: "is_scoped",
      label: "Scope",
      render: (r) =>
        r.is_scoped ? (
          <Badge variant="outline">Scoped</Badge>
        ) : (
          <Badge variant="secondary">Global</Badge>
        ),
    },
    {
      key: "is_active",
      label: "Status",
      render: (r) =>
        r.is_active ? (
          <Badge>Aktif</Badge>
        ) : (
          <Badge variant="secondary">Non-Aktif</Badge>
        ),
    },
  ]

  return (
    <CrudLayout
      panel={
        <SplitEditor
          open={isOpen}
          title={isAdd ? "Tambah Role" : "Edit Role"}
          onClose={close}
          saveLabel={isAdd ? "Simpan" : "Perbarui"}
          footerActions={
            <Button type="submit" form="editor-form" size="sm">
              {isAdd ? "Simpan" : "Perbarui"}
            </Button>
          }
        >
          <form id="editor-form" onSubmit={submit} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Kode Role *
                </label>
                <Input
                  value={form.code}
                  onChange={(e) =>
                    setForm({ ...form, code: e.target.value.toUpperCase() })
                  }
                  placeholder="ASLAB"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Authentik Group
                </label>
                <Input
                  value={form.authentik_group_id}
                  onChange={(e) =>
                    setForm({ ...form, authentik_group_id: e.target.value })
                  }
                  placeholder="grp_aslab"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Nama Role *
              </label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Asisten Laboratorium"
                required
              />
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Deskripsi
              </label>
              <Input
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
              />
            </div>

            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_scoped}
                  onChange={(e) =>
                    setForm({ ...form, is_scoped: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-zinc-300 text-primary focus:ring-primary"
                />
                <span>Scoped (per-Lab / per-Prodi)</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) =>
                    setForm({ ...form, is_active: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-zinc-300 text-primary focus:ring-primary"
                />
                <span>Aktif</span>
              </label>
            </div>
          </form>
        </SplitEditor>
      }
    >
      <DataTable
        data={roles}
        columns={columns}
        searchable
        searchPlaceholder="Cari kode / nama role..."
        enableExport
        enableImport
        enableTemplate
        csvFilename="roles"
        description={`${rbac.total} role terdaftar`}
        serverSide
        currentPage={page}
        pageSize={pageSize}
        total={rbac.total}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n)
          setPage(1)
        }}
          actions={
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah</span>
            </button>
          }
        onImport={(rows) => {
          rows.forEach((r) => {
            if (!r.Kode || !r["Nama Role"]) return
            addMut.mutate({
              code: r.Kode,
              name: r["Nama Role"],
              description: r.Deskripsi ?? "",
              is_scoped: r.Scope === "Scoped",
              is_active: r.Status === "Aktif",
              authentik_group_id: r["Authentik Group"] ?? "",
            })
          })
        }}
        onEdit={openEdit}
        onDelete={(r) => deleteMut.mutate(r.id)}
      />
    </CrudLayout>
  )
}

// ── Permissions Tab ────────────────────────────────────────────────────────────

function PermissionsTab() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const rbac = useRbacStore({ page, page_size: pageSize })
  const { permissions, addPermission, updatePermission, deletePermission } = rbac

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Omit<PermissionItem, "id">>(EMPTY_PERM)

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const addMut = useCrudMutation({
    mutator: (item: Omit<PermissionItem, "id">) => addPermission(item),
    invalidateKey: ["rbac", "permissions"],
  })
  const updateMut = useCrudMutation({
    mutator: (p: { id: string; item: Partial<PermissionItem> }) =>
      updatePermission(p.id, p.item),
    invalidateKey: ["rbac", "permissions"],
  })
  const deleteMut = useCrudMutation({
    mutator: (id: string) => deletePermission(id),
    invalidateKey: ["rbac", "permissions"],
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.code || !form.name || !form.module) return
    if (editingId) {
      updateMut.mutate({ id: editingId, item: form })
    } else {
      addMut.mutate(form)
    }
    setEditingId(null)
    setForm(EMPTY_PERM)
  }

  const edit = (p: PermissionItem) => {
    setEditingId(p.id)
    setForm({
      code: p.code,
      name: p.name,
      module: p.module,
      description: p.description || "",
      is_active: p.is_active,
    })
  }

  const close = () => { setEditingId(null); setForm(EMPTY_PERM) }
  const openAdd = () => { splitEditorStore.openPanel(); setEditingId(""); setForm(EMPTY_PERM) }
  const openEdit = (p: PermissionItem) => { splitEditorStore.openPanel(); edit(p) }

  const columns: Column<PermissionItem>[] = [
    {
      key: "code",
      label: "Code",
      render: (p) => (
        <span className="font-mono text-xs font-semibold text-primary">
          {p.code}
        </span>
      ),
    },
    {
      key: "name",
      label: "Nama",
      render: (p) => (
        <div className="flex flex-col">
          <span className="font-medium text-zinc-900 dark:text-zinc-100">
            {p.name}
          </span>
          {p.description && (
            <span className="text-[11px] text-zinc-500">{p.description}</span>
          )}
        </div>
      ),
    },
    {
      key: "module",
      label: "Module",
      render: (p) => <Badge variant="outline">{p.module}</Badge>,
    },
    {
      key: "is_active",
      label: "Status",
      render: (p) =>
        p.is_active ? (
          <Badge>Aktif</Badge>
        ) : (
          <Badge variant="secondary">Non-Aktif</Badge>
        ),
    },
  ]

  return (
    <CrudLayout
      panel={
        <SplitEditor
          open={isOpen}
          title={isAdd ? "Tambah Permission" : "Edit Permission"}
          onClose={close}
          saveLabel={isAdd ? "Simpan" : "Perbarui"}
          footerActions={
            <Button type="submit" form="editor-form" size="sm">
              {isAdd ? "Simpan" : "Perbarui"}
            </Button>
          }
        >
          <form id="editor-form" onSubmit={submit} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Code *
              </label>
              <Input
                value={form.code}
                onChange={(e) =>
                  setForm({ ...form, code: e.target.value.toLowerCase() })
                }
                placeholder="asset:create"
                required
              />
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Nama Tampil *
              </label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Buat Aset"
                required
              />
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Module *
              </label>
              <select
                className="mt-1 w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                value={form.module}
                onChange={(e) => setForm({ ...form, module: e.target.value })}
                required
              >
                <option value="">Pilih modul</option>
                <option value="Reservasi">Reservasi</option>
                <option value="Inventaris">Inventaris</option>
                <option value="Monitoring">Monitoring</option>
                <option value="RBAC">RBAC</option>
                <option value="Maintenance">Maintenance</option>
                <option value="System">System</option>
                <option value="Master">Master</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Deskripsi
              </label>
              <Input
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) =>
                  setForm({ ...form, is_active: e.target.checked })
                }
                className="h-4 w-4 rounded border-zinc-300 text-primary focus:ring-primary"
              />
              <span>Aktif</span>
            </label>
          </form>
        </SplitEditor>
      }
    >
      <DataTable
        data={permissions}
        columns={columns}
        searchable
        searchPlaceholder="Cari kode / nama..."
        enableExport
        enableImport
        enableTemplate
        csvFilename="permissions"
        description={`${rbac.total} permission`}
        serverSide
        currentPage={page}
        pageSize={pageSize}
        total={rbac.total}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n)
          setPage(1)
        }}
          actions={
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah</span>
            </button>
          }
        onImport={(rows) => {
          rows.forEach((r) => {
            if (!r.Code || !r.Nama || !r.Module) return
            addMut.mutate({
              code: r.Code,
              name: r.Nama,
              module: r.Module,
              description: r.Deskripsi ?? "",
              is_active: r.Status === "Aktif",
            })
          })
        }}
        onEdit={openEdit}
        onDelete={(p) => deleteMut.mutate(p.id)}
      />
    </CrudLayout>
  )
}

// ── User Roles Tab ─────────────────────────────────────────────────────────────

function UserRolesTab({
  users,
  roles,
  userRoles,
  prodiList,
  labList,
  addUserRole,
  deleteUserRole,
}: {
  users: Array<{ id: string; full_name: string; username: string }>
  roles: RoleItem[]
  userRoles: UserRoleItem[]
  prodiList: Array<{ id: string; name: string; code: string }>
  labList: Array<{ id: string; name: string; code: string }>
  addUserRole: (item: Omit<UserRoleItem, "id" | "assigned_at">) => void
  deleteUserRole: (id: string) => void
}) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const urQ = useUserRoles({ page, page_size: pageSize })
  const paginatedUserRoles = urQ.data?.data
    ? (urQ.data.data as unknown as UserRoleItem[]).map((ur: any) => ({
        id: ur.id,
        user_id: ur.user_id,
        role_id: ur.role_id,
        scope_type: (ur.scope_type as UserRoleItem["scope_type"]) ?? "",
        scope_id: ur.scope_id ?? undefined,
        is_active: ur.is_active,
        assigned_at: ur.assigned_at
          ? new Date(ur.assigned_at * 1000).toISOString().slice(0, 10)
          : "",
        revoked_at: ur.revoked_at
          ? new Date(ur.revoked_at * 1000).toISOString().slice(0, 10)
          : null,
      }))
    : userRoles
  const total = urQ.data?.total ?? userRoles.length
  const [form, setForm] = useState<Omit<UserRoleItem, "id" | "assigned_at">>(
    EMPTY_UR
  )
  const isOpen = splitEditorStore.isOpen

  const addMut = useCrudMutation({
    mutator: (item: Omit<UserRoleItem, "id" | "assigned_at">) =>
      addUserRole(item),
    invalidateKey: ["rbac", "user-roles"],
  })
  const deleteMut = useCrudMutation({
    mutator: (id: string) => deleteUserRole(id),
    invalidateKey: ["rbac", "user-roles"],
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.user_id || !form.role_id) return
    addMut.mutate({
      user_id: form.user_id,
      role_id: form.role_id,
      scope_type: form.scope_type || (undefined as "study_program" | "laboratory" | undefined),
      scope_id: form.scope_id || undefined,
      is_active: true,
      revoked_at: null,
    })
    setForm(EMPTY_UR)
  }

  const close = () => setForm(EMPTY_UR)
  const openAdd = () => { splitEditorStore.openPanel(); setForm(EMPTY_UR) }

  const findUser = (id: string) => users.find((u) => u.id === id)
  const findRole = (id: string) => roles.find((r) => r.id === id)
  const findScope = (type: string, id?: string) => {
    if (!id) return "-"
    if (type === "study_program") {
      const p = prodiList.find((x) => x.id === id)
      return p ? `${p.code} - ${p.name}` : "-"
    }
    if (type === "laboratory") {
      const l = labList.find((x) => x.id === id)
      return l ? `${l.code} - ${l.name}` : "-"
    }
    return "-"
  }

  const columns: Column<UserRoleItem>[] = [
    {
      key: "user_id",
      label: "Pengguna",
      render: (ur) => {
        const user = findUser(ur.user_id)
        return (
          <div className="flex flex-col">
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              {user?.full_name || (
                <span className="text-zinc-400 italic">deleted</span>
              )}
            </span>
            <span className="text-[10px] text-zinc-400 font-mono">
              {user?.username}
            </span>
          </div>
        )
      },
    },
    {
      key: "role_id",
      label: "Role",
      render: (ur) => {
        const role = findRole(ur.role_id)
        return role ? (
          <Badge
            variant={role.is_scoped ? "outline" : "default"}
            className="font-mono"
          >
            {role.code}
          </Badge>
        ) : (
          <span className="text-zinc-400 italic">deleted</span>
        )
      },
    },
    {
      key: "scope_id",
      label: "Scope",
      render: (ur) => {
        const scopeLabel = findScope(ur.scope_type || "", ur.scope_id)
        return (
          <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300">
            {ur.scope_type === "study_program" && (
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              </svg>
            )}
            {ur.scope_type === "laboratory" && (
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18" />
              </svg>
            )}
            <span>{scopeLabel}</span>
          </div>
        )
      },
    },
    {
      key: "assigned_at",
      label: "Assigned",
      render: (ur) => (
        <span className="font-mono text-xs text-zinc-500">
          {ur.assigned_at}
        </span>
      ),
    },
    {
      key: "is_active",
      label: "Status",
      render: (ur) =>
        ur.is_active ? (
          <Badge>Aktif</Badge>
        ) : (
          <Badge variant="secondary">Revoked</Badge>
        ),
    },
  ]

  return (
    <CrudLayout
      panel={
        <SplitEditor
          open={isOpen}
          title="Tugaskan Role"
          onClose={close}
          saveLabel="Tugaskan"
          footerActions={
            <Button type="submit" form="editor-form" size="sm">
              Tugaskan
            </Button>
          }
        >
          <form id="editor-form" onSubmit={submit} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Pengguna *
              </label>
              <select
                className="mt-1 w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                value={form.user_id}
                onChange={(e) =>
                  setForm({ ...form, user_id: e.target.value })
                }
                required
              >
                <option value="">Pilih pengguna</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.username})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Role *
              </label>
              <select
                className="mt-1 w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                value={form.role_id}
                onChange={(e) =>
                  setForm({ ...form, role_id: e.target.value })
                }
                required
              >
                <option value="">Pilih role</option>
                {roles
                  .filter((r) => r.is_active)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.code} — {r.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Tipe Scope
              </label>
              <select
                className="mt-1 w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                value={form.scope_type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    scope_type: e.target.value as typeof form.scope_type,
                    scope_id: undefined,
                  })
                }
              >
                <option value="">Global (tanpa scope)</option>
                <option value="study_program">Per-Prodi</option>
                <option value="laboratory">Per-Lab</option>
              </select>
            </div>

            {form.scope_type === "study_program" && (
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Program Studi
                </label>
                <select
                  className="mt-1 w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                  value={form.scope_id || ""}
                  onChange={(e) =>
                    setForm({ ...form, scope_id: e.target.value })
                  }
                  required
                >
                  <option value="">Pilih prodi</option>
                  {prodiList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} - {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {form.scope_type === "laboratory" && (
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Laboratorium
                </label>
                <select
                  className="mt-1 w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                  value={form.scope_id || ""}
                  onChange={(e) =>
                    setForm({ ...form, scope_id: e.target.value })
                  }
                  required
                >
                  <option value="">Pilih lab</option>
                  {labList.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code} - {l.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </form>
        </SplitEditor>
      }
    >
      <DataTable
        data={paginatedUserRoles}
        columns={columns}
        searchable
        searchPlaceholder="Cari pengguna / role..."
        enableExport
        enableImport
        enableTemplate
        csvFilename="user_roles"
        description={`${total} entri`}
        serverSide
        currentPage={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n)
          setPage(1)
        }}
        actions={
          <Button size="sm" onClick={openAdd} className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0">
            <Plus className="h-3.5 w-3.5" />
            Tugaskan
          </Button>
        }
        rowActions={(ur) => (
          <div className="inline-flex items-center gap-1 justify-end">
            {ur.is_active ? (
              <Badge variant="secondary">Aktif</Badge>
            ) : (
              <Badge variant="outline">Revoked</Badge>
            )}
            <Button
              size="icon-xs"
              variant="ghost"
              className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
              onClick={() => deleteMut.mutate(ur.id)}
              title="Hapus penugasan"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6" />
                <path d="M10 11v6" />
                <path d="M14 11v6" />
                <path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
              </svg>
            </Button>
          </div>
        )}
      />
    </CrudLayout>
  )
}

function RolePermissionsTab({
  roles,
  permissions,
}: {
  roles: RoleItem[]
  permissions: PermissionItem[]
}) {
  const [selectedRoleId, setSelectedRoleId] = useState<string>(roles[0]?.id || "")
  useEffect(() => {
    if (!selectedRoleId && roles.length > 0) {
      setSelectedRoleId(roles[0].id)
    }
  }, [roles, selectedRoleId])

  // 1. Fetch permission yang aktif untuk role yang dipilih
  const { data: activePerms = [] } = useRolePermissions(selectedRoleId)

  // 2. Gunakan mutation toggle
  const toggleMut = useToggleRolePermission()

  // 3. Mapping ID permission aktif (handle kemungkinan response 'id' atau 'permission_id')
  const activePermIds = useMemo(() => {
    return new Set(
      activePerms.map((p: any) => p.id || p.permission_id)
    )
  }, [activePerms])

  // 4. Handle toggle (otomatis add jika belum ada, delete jika sudah ada)
  const handleToggle = (permissionId: string) => {
    if (!selectedRoleId || toggleMut.isPending) return

    toggleMut.mutate({
      role_id: selectedRoleId,
      permission_id: permissionId,
    })
  }

  return (
    <div className="bg-white dark:bg-zinc-950 p-6 rounded-lg border border-zinc-200 dark:border-zinc-800 space-y-6">
      <div className="flex items-center gap-4">
        <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Pilih Role Target:
        </label>
        <select
          value={selectedRoleId}
          onChange={(e) => setSelectedRoleId(e.target.value)}
          className="h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
        >
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.code} — {r.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {permissions.map((p) => {
          const isChecked = activePermIds.has(p.id)
          return (
            <label
              key={p.id}
              className={`flex items-start gap-3 p-3 border rounded-md cursor-pointer transition-colors ${
                isChecked
                  ? "border-primary/50 bg-primary/5 dark:bg-primary/10"
                  : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900"
              }`}
            >
              <input
                type="checkbox"
                checked={isChecked}
                disabled={toggleMut.isPending}
                onChange={() => handleToggle(p.id)}
                className="mt-1 h-4 w-4 rounded text-primary border-zinc-300 dark:border-zinc-700 focus:ring-primary cursor-pointer disabled:opacity-50"
              />
              <div className="select-none">
                <p className="text-xs font-mono font-semibold text-primary">{p.code}</p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">{p.name}</p>
              </div>
            </label>
          )
        })}
      </div>
    </div>
  )
}
// ── User Direct Permissions Tab ────────────────────────────────────────────────


const EMPTY_UP: Omit<UserPermissionItem, "id" | "assigned_at"> = {
  user_id: "",
  permission_id: "",
  is_active: true,
}



function UserPermissionsTab({
  users,
  permissions,
}: {
  users: Array<{ id: string; full_name: string; username: string }>
  permissions: PermissionItem[]
}) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  // 1. GANTI mock useState dengan query React Query (fetch data server)
  const upQ = useUserPermissions({ page, page_size: pageSize })
  const userPermissions = (upQ.data?.data as unknown as UserPermissionItem[]) ?? []
  const total = upQ.data?.total ?? 0

  // 2. Pasang mutation hooks
  const createMut = useCreateUserPermission()
  const deleteMut = useDeleteUserPermission()

  const [form, setForm] = useState<Omit<UserPermissionItem, "id" | "assigned_at">>(EMPTY_UP)
  const isOpen = splitEditorStore.isOpen

  const close = () => {
    setForm(EMPTY_UP)
    splitEditorStore.closePanel()
  }

  const openAdd = () => {
    splitEditorStore.openPanel()
    setForm(EMPTY_UP)
  }

  const findUser = (id: string) => users.find((u) => u.id === id)
  const findPermission = (id: string) => permissions.find((p) => p.id === id)

  // 3. GANTI submit: kirim HTTP POST via mutation
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.user_id || !form.permission_id) return

    createMut.mutate(
      {
        user_id: form.user_id,
        permission_id: form.permission_id,
      },
      {
        onSuccess: () => {
          close()
        },
      }
    )
  }

  // 4. GANTI handleDelete: kirim HTTP DELETE via mutation
  const handleDelete = (up: UserPermissionItem) => {
  deleteMut.mutate({
    user_id: up.user_id,
    permission_id: up.permission_id,
  })
}

  const columns: Column<UserPermissionItem>[] = [
    {
      key: "user_id",
      label: "Pengguna",
      render: (up) => {
        const user = findUser(up.user_id)
        return (
          <div className="flex flex-col">
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              {user?.full_name || <span className="text-zinc-400 italic">User tidak ditemukan</span>}
            </span>
            <span className="text-[10px] text-zinc-400 font-mono">
              {user?.username}
            </span>
          </div>
        )
      },
    },
    {
      key: "permission_id",
      label: "Permission Code",
      render: (up) => {
        const perm = findPermission(up.permission_id)
        const code = perm?.code || up.permission_code
        const name = perm?.name || up.permission_name
        return code ? (
          <div className="flex flex-col">
            <Badge variant="outline" className="font-mono text-xs w-fit">
              {code}
            </Badge>
            {name && <span className="text-[11px] text-zinc-500 mt-0.5">{name}</span>}
          </div>
        ) : (
          <span className="text-zinc-400 italic">Permission tidak ditemukan</span>
        )
      },
    },
    {
      key: "assigned_at",
      label: "Assigned",
      render: (up) => (
        <span className="font-mono text-xs text-zinc-500">
          {up.assigned_at
            ? typeof up.assigned_at === "number"
              ? new Date(up.assigned_at * 1000).toISOString().slice(0, 10)
              : String(up.assigned_at).slice(0, 10)
            : "-"}
        </span>
      ),
    },
    {
      key: "is_active",
      label: "Status",
      render: (up) =>
        up.is_active ? (
          <Badge>Aktif</Badge>
        ) : (
          <Badge variant="secondary">Revoked</Badge>
        ),
    },
  ]

  return (
    <CrudLayout
      panel={
        <SplitEditor
          open={isOpen}
          title="Tugaskan Izin Khusus (Direct)"
          onClose={close}
          saveLabel="Tugaskan"
          footerActions={
            <Button
              type="submit"
              form="user-perm-form"
              size="sm"
              disabled={createMut.isPending}
            >
              {createMut.isPending ? "Menyimpan..." : "Tugaskan"}
            </Button>
          }
        >
          <form id="user-perm-form" onSubmit={submit} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Pengguna *
              </label>
              <select
                className="mt-1 w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                value={form.user_id}
                onChange={(e) => setForm({ ...form, user_id: e.target.value })}
                required
              >
                <option value="">Pilih pengguna</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.username})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Permission *
              </label>
              <select
                className="mt-1 w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                value={form.permission_id}
                onChange={(e) => setForm({ ...form, permission_id: e.target.value })}
                required
              >
                <option value="">Pilih permission</option>
                {permissions
                  .filter((p) => p.is_active)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name} ({p.module})
                    </option>
                  ))}
              </select>
            </div>
          </form>
        </SplitEditor>
      }
    >
      <DataTable
        data={userPermissions}
        columns={columns}
        searchable
        searchPlaceholder="Cari pengguna / izin..."
        enableExport
        enableImport
        enableTemplate
        csvFilename="user_permissions"
        description={`${total} entri izin khusus`}
        serverSide
        currentPage={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n)
          setPage(1)
        }}
        actions={
          <Button
            size="sm"
            onClick={openAdd}
            className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Tugaskan Izin
          </Button>
        }
        rowActions={(up) => (
          <div className="inline-flex items-center gap-1 justify-end">
            <Button
              size="icon-xs"
              variant="ghost"
              disabled={deleteMut.isPending}
              className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
              onClick={() => handleDelete(up)}
              title="Hapus izin khusus"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6" />
                <path d="M10 11v6" />
                <path d="M14 11v6" />
                <path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
              </svg>
            </Button>
          </div>
        )}
      />
    </CrudLayout>
  )
}
// ── Main Page ─────────────────────────────────────────────────────────────────

export default function RolesPermissionsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = (searchParams.get("tab") as Tab) || "roles"

  const handleTabChange = (val: string) => {
    setSearchParams(
      (prev) => {
        prev.set("tab", val)
        return prev
      },
      { replace: true }
    )
  }

  // Data referensi (users, prodi/lab) dibutuhkan oleh AssignmentsTab
  // untuk dropdown dan lookup; muat dengan pagination besar (200).
  const rbac = useRbacStore({ page: 1, page_size: 200 })
  const { users } = useUserStore({ page: 1, page_size: 200 })
  const { prodiList, labList } = useAcademicLabStore({ page: 1, page_size: 200 })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Hak Akses & T-RBAC", href: "/admin/roles-permissions" },
          { label: "Role & Permission Matrix" },
        ]}
        title="Role & Permission Matrix"
        description="Master data peran, granular permission, dan penugasan T-RBAC (scoped: study_program / laboratory)."
      />

      <Tabs
        value={activeTab}
        onValueChange={handleTabChange}
        variant="underline"
      >
        <TabsList>
          <TabsTrigger value="roles" icon={<Shield className="h-4 w-4" />}>
            Roles
          </TabsTrigger>
          <TabsTrigger
            value="permissions"
            icon={<KeyRound className="h-4 w-4" />}
          >
            Permissions
          </TabsTrigger>
          <TabsTrigger value="role-permissions" icon={<Grid className="h-4 w-4" />}>
            Role Permissions
          </TabsTrigger>
          <TabsTrigger
            value="assignments"
            icon={<UserCheck className="h-4 w-4" />}
          >
            User Role Assignments
          </TabsTrigger>
          <TabsTrigger value="user-permissions" icon={<UserPlus className="h-4 w-4" />}>
            User Permissions
          </TabsTrigger>
        </TabsList>

        <TabsContent value="roles">
          <RolesTab />
        </TabsContent>
        <TabsContent value="permissions">
          <PermissionsTab />
        </TabsContent>
        <TabsContent value="role-permissions">
          <RolePermissionsTab roles={rbac.roles} permissions={rbac.permissions} />
        </TabsContent>
        <TabsContent value="assignments">
          <UserRolesTab
            users={users.map((u) => ({ id: u.id, full_name: u.full_name, username: u.username }))}
            roles={rbac.roles}
            userRoles={rbac.userRoles}
            prodiList={prodiList.map((p) => ({ id: p.id, name: p.name, code: p.code }))}
            labList={labList.map((l) => ({ id: l.id, name: l.name, code: l.code }))}
            addUserRole={rbac.addUserRole}
            deleteUserRole={rbac.deleteUserRole}
          />
        </TabsContent>
        <TabsContent value="user-permissions">
  <UserPermissionsTab users={users} permissions={rbac.permissions} />
</TabsContent>
      </Tabs>
    </div>
  )
}
