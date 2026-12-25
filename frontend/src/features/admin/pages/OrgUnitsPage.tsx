import { useEffect, useMemo, useRef, useState } from "react"
import { Check } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { usePlatformOverview, useTenantOverview } from "@/features/auth/api/useAuthMutations"
import {
  downloadPlatformExport,
  downloadTextFile,
  parseImportFile,
  useCreateDepartment,
  useImportDepartments,
  useSoftDeleteDepartment,
  useUpdateDepartment,
} from "@/features/tenants/api/useTenantAdmin"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

const PRESET_COLORS = [
  "#10B981", // Emerald
  "#059669", // Emerald Dark
  "#3B82F6", // Blue
  "#2563EB", // Royal Blue
  "#6366F1", // Indigo
  "#8B5CF6", // Violet
  "#EC4899", // Pink
  "#F43F5E", // Rose
  "#EF4444", // Red
  "#F97316", // Orange
  "#F59E0B", // Amber
  "#14B8A6", // Teal
  "#06B6D4", // Cyan
  "#64748B", // Slate
]

function normalizeHex(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, "").toUpperCase()
  if (/^[0-9A-F]{6}$/.test(cleaned)) return `#${cleaned}`
  if (/^[0-9A-F]{3}$/.test(cleaned)) {
    const [r, g, b] = cleaned
    return `#${r}${r}${g}${g}${b}${b}`
  }
  return null
}

function QuickColorPicker({
  value,
  disabled,
  onSave,
}: {
  value?: string | null
  disabled?: boolean
  onSave: (hex: string) => void | Promise<void>
}) {
  const current = (value || "#94A3B8").toUpperCase()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(current)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setDraft(current)
  }, [current])

  useEffect(() => {
    if (!open) return
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", handleClickOutside)
    document.addEventListener("keydown", handleEscape)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
      document.removeEventListener("keydown", handleEscape)
    }
  }, [open])

  const handleApply = async (raw: string) => {
    const normalized = normalizeHex(raw)
    if (!normalized) {
      setDraft(current)
      return
    }
    setDraft(normalized)
    if (normalized !== current) {
      await onSave(normalized)
    }
    setOpen(false)
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text")
    const normalized = normalizeHex(pasted)
    if (normalized) {
      e.preventDefault()
      void handleApply(normalized)
    }
  }

  const previewColor = normalizeHex(draft) ?? current

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center gap-1.5 rounded-md border bg-background px-1.5 py-1"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        disabled={disabled}
        title="Pilih warna dari palet"
        onClick={() => setOpen((prev) => !prev)}
        className="h-4 w-4 shrink-0 rounded-full border border-black/15 transition hover:scale-110 disabled:opacity-50"
        style={{ backgroundColor: previewColor }}
      />

      <input
        type="text"
        disabled={disabled}
        value={draft}
        onChange={(e) => setDraft(e.target.value.toUpperCase())}
        onPaste={handlePaste}
        onBlur={() => void handleApply(draft)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            e.currentTarget.blur()
          }
          if (e.key === "Escape") {
            setDraft(current)
            e.currentTarget.blur()
          }
        }}
        placeholder="#10B981"
        maxLength={7}
        aria-label="Kode warna hex"
        className="w-[70px] bg-transparent font-mono text-[11px] uppercase outline-none disabled:opacity-50"
      />

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-56 space-y-3 rounded-md border bg-popover p-3 text-popover-foreground shadow-md">
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-muted-foreground">Pilih warna cepat</p>
            <div className="grid grid-cols-7 gap-1.5">
              {PRESET_COLORS.map((hex) => {
                const active = current === hex.toUpperCase()
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => void handleApply(hex)}
                    className="relative flex h-6 w-6 items-center justify-center rounded-full border border-black/10 transition hover:scale-110"
                    style={{ backgroundColor: hex }}
                    title={hex}
                  >
                    {active && <Check className="h-3 w-3 text-white drop-shadow" />}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 border-t pt-2.5">
            <input
              type="color"
              value={previewColor}
              onChange={(e) => void handleApply(e.target.value)}
              className="h-7 w-full cursor-pointer rounded border bg-transparent p-0.5"
              aria-label="Pilih warna kustom"
            />
          </div>
        </div>
      )}
    </div>
  )
}

export default function OrgUnitsPage() {
  useDocumentTitle("Organisasi & Departemen")
  const { user, tenant } = usePintasAuthStore()
  const isPlatform = Boolean(user?.is_platform_admin)

  const platformQ = usePlatformOverview(isPlatform)
  const tenantQ = useTenantOverview(!isPlatform ? tenant?.slug : null)
  const createDept = useCreateDepartment()
  const updateDept = useUpdateDepartment()
  const deleteDept = useSoftDeleteDepartment()
  const importDepts = useImportDepartments()

  const [selectedTenantFilter, setSelectedTenantFilter] = useState<string>("all")

  const tenants = platformQ.data?.tenants ?? []
  const rawUnits = isPlatform
    ? (platformQ.data?.departments ?? [])
    : (tenantQ.data?.departments ?? []).map((d) => ({
        ...d,
        tenant_id: tenant?.id ?? "",
        tenant_name: tenant?.name ?? "",
      }))

  const filteredUnits = useMemo(() => {
    if (!isPlatform || selectedTenantFilter === "all") return rawUnits
    return rawUnits.filter((d) => d.tenant_id === selectedTenantFilter)
  }, [isPlatform, rawUnits, selectedTenantFilter])

  type OrgRow = (typeof rawUnits)[number] & Record<string, unknown>

  const columns = useMemo<DataTableColumn<OrgRow>[]>(
    () => [
      {
        key: "color_hex",
        label: "Warna",
        editable: true,
        inputType: "color",
        defaultValue: "#10B981",
        sortable: false,
        render: (d) => (
          <QuickColorPicker
            value={d.color_hex}
            disabled={updateDept.isPending}
            onSave={async (hex) => {
              await updateDept.mutateAsync({
                id: d.id,
                color_hex: hex,
              })
            }}
          />
        ),
      },
      ...(isPlatform
        ? ([
            {
              key: "tenant_id",
              label: "Tenant / Institusi",
              editable: true,
              inputType: "select" as const,
              defaultValue: tenants[0]?.id ?? "",
              options: tenants.map((t) => ({ value: t.id, label: `${t.name} (${t.code})` })),
              getValue: (d: OrgRow) => (d as { tenant_name?: string }).tenant_name ?? d.tenant_id,
              render: (d: OrgRow) => (
                <span className="text-muted-foreground">
                  {(d as { tenant_name?: string }).tenant_name ?? d.tenant_id}
                </span>
              ),
            },
          ] as DataTableColumn<OrgRow>[])
        : []),
      {
        key: "type",
        label: "Tingkatan",
        editable: true,
        inputType: "select",
        defaultValue: "laboratory",
        options: [
          { value: "faculty", label: "Faculty" },
          { value: "study_program", label: "Study Program" },
          { value: "laboratory", label: "Laboratory" },
          { value: "department", label: "Department" },
        ],
        render: (d) => <span className="uppercase text-[11px] font-medium">{d.type}</span>,
      },
      {
        key: "code",
        label: "Kode",
        editable: true,
        placeholder: "LAB-SI",
        render: (d) => <span className="font-mono font-semibold">{d.code}</span>,
      },
      {
        key: "name",
        label: "Nama Organisasi / Dept",
        editable: true,
        placeholder: "Lab Sistem Informasi",
        render: (d) => <span className="font-medium">{d.name}</span>,
      },
    ],
    [isPlatform, tenants, updateDept],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organisasi, Fakultas & Departemen"
        subtitle={
          isPlatform
            ? "Kelola struktur organisasi dan laboratorium lintas tenant (CRUD, Soft Delete, & Import/Export)."
            : `Kelola fakultas, prodi, dan laboratorium pada ${tenant?.name ?? "tenant aktif"}.`
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Unit Organisasi ({filteredUnits.length})</CardTitle>
          <CardDescription>
            Paste kode hex langsung di kolom Warna (contoh: #10B981) atau klik titik warna untuk memilih dari palet.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            tableId={isPlatform ? "platform_org_units" : "tenant_org_units"}
            columns={columns}
            data={filteredUnits as OrgRow[]}
            getRowId={(d) => d.id}
            isLoading={isPlatform ? platformQ.isLoading : tenantQ.isLoading}
            searchPlaceholder="Cari kode atau nama unit..."
            createLabel="Tambah Unit / Dept"
            toolbarExtra={
              isPlatform ? (
                <select
                  aria-label="Filter tenant"
                  value={selectedTenantFilter}
                  onChange={(e) => setSelectedTenantFilter(e.target.value)}
                  className="h-8 rounded-md border bg-background px-2.5 text-xs"
                >
                  <option value="all">Semua Tenant</option>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.code})
                    </option>
                  ))}
                </select>
              ) : undefined
            }
            onInlineCreate={async (values) => {
              await createDept.mutateAsync({
                tenant_id: isPlatform ? values.tenant_id || tenants[0]?.id : (tenant?.id ?? ""),
                type: (values.type || "laboratory") as
                  | "faculty"
                  | "study_program"
                  | "laboratory"
                  | "department",
                code: (values.code ?? "").trim(),
                name: (values.name ?? "").trim(),
                color_hex: normalizeHex(values.color_hex ?? "") ?? "#10B981",
              })
            }}
            onInlineUpdate={async (row, values) => {
              await updateDept.mutateAsync({
                id: row.id,
                type: values.type as "faculty" | "study_program" | "laboratory" | "department",
                code: values.code?.trim(),
                name: values.name?.trim(),
                color_hex: normalizeHex(values.color_hex ?? "") ?? values.color_hex,
              })
            }}
            onInlineDelete={async (row) => {
              await deleteDept.mutateAsync(row.id)
            }}
            onExportCsv={
              isPlatform
                ? () =>
                    void downloadPlatformExport(
                      `/platform/departments/export?format=csv${selectedTenantFilter !== "all" ? `&tenant_id=${selectedTenantFilter}` : ""}`,
                      "org-units-export.csv",
                    )
                : undefined
            }
            onExportJson={
              isPlatform
                ? () =>
                    void downloadPlatformExport(
                      `/platform/departments/export?format=json${selectedTenantFilter !== "all" ? `&tenant_id=${selectedTenantFilter}` : ""}`,
                      "org-units-export.json",
                    )
                : undefined
            }
            onDownloadTemplate={
              isPlatform
                ? () =>
                    downloadTextFile(
                      "tenant_slug,type,code,name,color_hex\nsinflab,laboratory,LAB-AI,Lab AI,#10B981\n",
                      "template-import-org-units.csv",
                    )
                : undefined
            }
            onImportFile={
              isPlatform
                ? async (file) => {
                    const rows = await parseImportFile(file)
                    await importDepts.mutateAsync(rows)
                  }
                : undefined
            }
          />
        </CardContent>
      </Card>
    </div>
  )
}
