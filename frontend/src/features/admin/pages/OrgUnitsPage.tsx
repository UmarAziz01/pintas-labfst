import { useMemo, useState } from "react"
import { Building2 } from "lucide-react"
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
          <span
            className="inline-block h-3.5 w-3.5 rounded-full border"
            style={{ backgroundColor: d.color_hex ?? "#94a3b8" }}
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
    [isPlatform, tenants],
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
        // icon={Building2}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Unit Organisasi ({filteredUnits.length})</CardTitle>
          <CardDescription>
            Tambah, ubah, atau soft-delete unit organisasi langsung di tabel. Soft delete otomatis menonaktifkan unit turunan.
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
                color_hex: values.color_hex || "#10B981",
              })
            }}
            onInlineUpdate={async (row, values) => {
              await updateDept.mutateAsync({
                id: row.id,
                type: values.type as "faculty" | "study_program" | "laboratory" | "department",
                code: values.code?.trim(),
                name: values.name?.trim(),
                color_hex: values.color_hex,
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
