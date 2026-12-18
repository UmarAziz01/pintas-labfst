import { useMemo, useState } from "react"
import { Check, Pencil, ShieldCheck, Trash2, Users } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { OptionSelect, type OptionSelectOption } from "@/components/ui/option-select"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { normalizeApiError } from "@/core/api/errorHandler"
import type { WorkspaceDepartment } from "@/core/auth/authStore"
import {
  useAssignPlatformUserAccess,
  useRevokePlatformUserAccess,
  useRevokePlatformUserAccessGrant,
  useUpdatePlatformUserAccess,
  type ManagedUserRow,
  type PlatformAccessGrant,
  type PlatformRoleSummary,
} from "@/features/tenants/api/useTenantAdmin"

interface PlatformTenantOption {
  id: string
  code: string
  name: string
}

export interface AccessManagementDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** `single` = satu user, `bulk` = beberapa user terpilih di tabel. */
  mode: "single" | "bulk"
  users: ManagedUserRow[]
  tenants: PlatformTenantOption[]
  departments: WorkspaceDepartment[]
  roles: PlatformRoleSummary[]
  onCompleted?: () => void
}

/**
 * Manage hak akses user lintas tenant.
 *
 * Nilai tenant/unit/role selalu diambil dari data yang sudah ada — saat grant
 * yang ada diedit, form terisi nilai lama, bukan default. Unit organisasi
 * disaring sesuai scope role (`allowed_scope_types`), jadi role yang wajib
 * ter-scope tidak lagi bisa disimpan tanpa unit.
 */
export function AccessManagementDialog({
  open,
  onOpenChange,
  mode,
  users,
  tenants,
  departments,
  roles,
  onCompleted,
}: AccessManagementDialogProps) {
  const assignAccess = useAssignPlatformUserAccess()
  const updateAccess = useUpdatePlatformUserAccess()
  const revokeGrant = useRevokePlatformUserAccessGrant()
  const revokeTenantAccess = useRevokePlatformUserAccess()

  const targetUser = mode === "single" ? (users[0] ?? null) : null
  const grants = targetUser?.access_grants ?? []

  const [tenantId, setTenantId] = useState("")
  const [roleCode, setRoleCode] = useState("")
  const [orgUnitId, setOrgUnitId] = useState("")
  const [memberType, setMemberType] = useState<"internal" | "external">(
    targetUser?.member_type ?? "internal",
  )
  const [editingGrantId, setEditingGrantId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const tenantOptions: OptionSelectOption[] = useMemo(
    () => tenants.map((t) => ({ value: t.id, label: `${t.name} (${t.code})` })),
    [tenants],
  )

  const roleOptions: OptionSelectOption[] = useMemo(
    () =>
      roles
        .filter((r) => r.tenant_id === tenantId)
        .map((r) => ({
          value: r.code,
          label: `${r.code} — ${r.name}`,
          description: r.allowed_scope_types?.length
            ? `Scope: ${r.allowed_scope_types.join(", ")}`
            : "Scope: seluruh tenant",
        })),
    [roles, tenantId],
  )

  const selectedRole = useMemo(
    () => roles.find((r) => r.tenant_id === tenantId && r.code === roleCode) ?? null,
    [roles, tenantId, roleCode],
  )

  const allowedScopeTypes = selectedRole?.allowed_scope_types ?? null

  const orgOptions: OptionSelectOption[] = useMemo(() => {
    const list = departments.filter((d) => d.tenant_id === tenantId)
    const scoped = allowedScopeTypes?.length
      ? list.filter((d) => allowedScopeTypes.includes(d.type))
      : list
    return scoped.map((d) => ({
      value: d.id,
      label: `${d.code} — ${d.name}`,
      description: d.type,
    }))
  }, [departments, tenantId, allowedScopeTypes])

  /**
   * "Seluruh Tenant (Root)" selalu bisa dipilih — ada tenant tanpa unit
   * bertipe `faculty`/`study_program`, jadi DEKAN hanya bisa di-scope ke root.
   * Root tidak pernah menjadi default otomatis: bila ada unit yang cocok
   * dengan tipe scope role, unit itu yang dipilih.
   */
  const orgSelectOptions: OptionSelectOption[] = useMemo(
    () => [{ value: "", label: "Seluruh Tenant (Root)" }, ...orgOptions],
    [orgOptions],
  )

  /** Unit default untuk sebuah role: unit pertama yang tipenya diizinkan. */
  const orgDefaultForRole = (code: string) => {
    const role = roles.find((r) => r.tenant_id === tenantId && r.code === code)
    const allowed = role?.allowed_scope_types ?? null
    if (!allowed?.length) return ""
    const list = departments.filter(
      (d) => d.tenant_id === tenantId && allowed.includes(d.type),
    )
    return list[0]?.id ?? ""
  }

  const canSubmit = Boolean(tenantId && roleCode)

  const tenantName = (id: string) => tenants.find((t) => t.id === id)?.name ?? id

  const startEdit = (grant: PlatformAccessGrant) => {
    setEditingGrantId(grant.id)
    setTenantId(grant.tenant_id)
    setRoleCode(grant.role_code)
    setOrgUnitId(grant.org_unit_id ?? "")
    setError(null)
  }

  const cancelEdit = () => {
    setEditingGrantId(null)
    setTenantId("")
    setRoleCode("")
    setOrgUnitId("")
    setError(null)
  }

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(normalizeApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const handleAssign = () =>
    run(async () => {
      for (const u of users) {
        await assignAccess.mutateAsync({
          userId: u.id,
          tenant_id: tenantId,
          org_unit_id: orgUnitId || null,
          role_code: roleCode,
          member_type: memberType,
          include_descendants: true,
        })
      }
      cancelEdit()
      onCompleted?.()
      if (mode === "bulk") onOpenChange(false)
    })

  const handleUpdate = () =>
    run(async () => {
      if (!targetUser || !editingGrantId) return
      const grant = grants.find((g) => g.id === editingGrantId)
      if (!grant) return
      if (grant.tenant_id !== tenantId) {
        // Ganti tenant: cabut grant lama lalu buat yang baru di tenant tujuan.
        await revokeGrant.mutateAsync({ userId: targetUser.id, grantId: grant.id })
        await assignAccess.mutateAsync({
          userId: targetUser.id,
          tenant_id: tenantId,
          org_unit_id: orgUnitId || null,
          role_code: roleCode,
          member_type: memberType,
          include_descendants: true,
        })
      } else {
        await updateAccess.mutateAsync({
          userId: targetUser.id,
          grantId: grant.id,
          role_code: roleCode,
          org_unit_id: orgUnitId || null,
          member_type: memberType,
          include_descendants: true,
        })
      }
      cancelEdit()
      onCompleted?.()
    })

  const handleRevokeGrant = (grant: PlatformAccessGrant) =>
    run(async () => {
      if (!targetUser) return
      await revokeGrant.mutateAsync({ userId: targetUser.id, grantId: grant.id })
      if (editingGrantId === grant.id) cancelEdit()
    })

  const handleRevokeTenant = () =>
    run(async () => {
      for (const u of users) {
        await revokeTenantAccess.mutateAsync({ userId: u.id, tenantId })
      }
      cancelEdit()
      onCompleted?.()
      if (mode === "bulk") onOpenChange(false)
    })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" />
            {mode === "bulk" ? "Atur Akses" : "Atur Akses Tenant & Organisasi"}
          </DialogTitle>
          <DialogDescription>
            {mode === "bulk"
              ? `${users.length} user dipilih. Berikan atau cabut akses untuk semua user tersebut.`
              : targetUser
                ? `${targetUser.full_name} — ${targetUser.email}`
                : "Pilih user untuk mengatur akses."}
          </DialogDescription>
        </DialogHeader>

        {mode === "single" ? (
          <section className="space-y-2">
            <div className="text-xs font-semibold">Akses Saat Ini</div>
            {grants.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                User ini belum punya akses tenant. Tambahkan di bawah.
              </p>
            ) : (
              <div className="space-y-1.5">
                {grants.map((grant) => (
                  <div
                    key={grant.id}
                    className="flex items-center justify-between gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-xs"
                  >
                    <span>
                      <strong>{tenantName(grant.tenant_id)}</strong> — {grant.role_code}
                      {grant.org_unit_code ? ` @ ${grant.org_unit_code}` : " (seluruh tenant)"}
                    </span>
                    <span className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        disabled={busy}
                        onClick={() => startEdit(grant)}
                      >
                        <Pencil className="h-3 w-3 mr-1" /> Ubah
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                        disabled={busy}
                        onClick={() => void handleRevokeGrant(grant)}
                      >
                        <Trash2 className="h-3 w-3 mr-1" /> Cabut
                      </Button>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section className="space-y-2">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" /> User Terpilih
            </div>
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-xs"
                >
                  <span>
                    {u.full_name} <span className="text-muted-foreground">— {u.email}</span>
                  </span>
                  <StatusBadge status={u.member_type ?? "internal"} />
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-3 border-t pt-4">
          <div className="text-xs font-semibold">
            {editingGrantId ? "Ubah Akses" : "Tambah Akses"}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-[11px] font-medium">Tenant</label>
              <OptionSelect
                value={tenantId}
                onChange={(next) => {
                  setTenantId(next)
                  setRoleCode("")
                  setOrgUnitId("")
                }}
                options={tenantOptions}
                placeholder="Pilih tenant…"
                aria-label="Tenant"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium">Role</label>
              <OptionSelect
                value={roleCode}
                onChange={(next) => {
                  setRoleCode(next)
                  setOrgUnitId(orgDefaultForRole(next))
                }}
                options={roleOptions}
                placeholder={tenantId ? "Pilih role…" : "Pilih tenant dahulu"}
                disabled={!tenantId}
                aria-label="Role"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium">
                Organisasi / Departemen
              </label>
              <OptionSelect
                value={orgUnitId}
                onChange={setOrgUnitId}
                options={orgSelectOptions}
                placeholder={
                  tenantId ? "Seluruh Tenant (Root)" : "Pilih tenant dahulu"
                }
                disabled={!tenantId}
                aria-label="Organisasi atau Departemen"
              />
              {allowedScopeTypes?.length ? (
                <p className="text-[10px] text-muted-foreground">
                  Role {roleCode} boleh di-scope ke unit:{" "}
                  {allowedScopeTypes.join(", ")}. Pilih “Seluruh Tenant” bila akses
                  memang meant untuk seluruh tenant.
                </p>
              ) : null}
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium">Tipe Member</label>
              <OptionSelect
                value={memberType}
                onChange={(next) => setMemberType(next as "internal" | "external")}
                options={[
                  { value: "internal", label: "Internal" },
                  { value: "external", label: "Eksternal" },
                ]}
                aria-label="Tipe member"
              />
            </div>
          </div>

          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </section>

        <DialogFooter className="flex-col items-stretch gap-2 sm:flex-row sm:items-center">
          {editingGrantId ? (
            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={cancelEdit}>
              Batal Ubah
            </Button>
          ) : null}
          {mode === "bulk" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs text-destructive hover:text-destructive"
              disabled={busy || !tenantId}
              onClick={() => void handleRevokeTenant()}
            >
              <Trash2 className="h-3.5 w-3.5 mr-1" /> Cabut Akses Tenant
            </Button>
          ) : null}
          <Button
            size="sm"
            className="h-8 text-xs"
            disabled={busy || !canSubmit}
            onClick={() => void (editingGrantId ? handleUpdate() : handleAssign())}
          >
            <Check className="h-3.5 w-3.5 mr-1" />
            {editingGrantId
              ? "Simpan Perubahan"
              : mode === "bulk"
                ? `Berikan Akses (${users.length})`
                : "Berikan Akses"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
