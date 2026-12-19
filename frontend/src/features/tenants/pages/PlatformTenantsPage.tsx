import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Building2, FlaskConical, Globe, KeyRound } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/PageHeader"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable"
import { usePlatformOverview } from "@/features/auth/api/useAuthMutations"
import {
  downloadPlatformExport,
  downloadTextFile,
  parseImportFile,
  useCreateDepartment,
  useCreateTenant,
  useImportDepartments,
  useImportTenants,
  useSoftDeleteDepartment,
  useSoftDeleteTenant,
  useUpdateDepartment,
  useUpdateTenant,
  type TenantCreateInput,
} from "@/features/tenants/api/useTenantAdmin"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export default function PlatformTenantsPage() {
  useDocumentTitle("Kelola Tenant & Seluruh Lab")
  const overviewQ = usePlatformOverview(true)
  const createTenant = useCreateTenant()
  const updateTenant = useUpdateTenant()
  const deleteTenant = useSoftDeleteTenant()
  const importTenants = useImportTenants()

  const createDept = useCreateDepartment()
  const updateDept = useUpdateDepartment()
  const deleteDept = useSoftDeleteDepartment()
  const importDepts = useImportDepartments()

  const [selectedTenantFilter, setSelectedTenantFilter] = useState<string>("all")

  const tenants = overviewQ.data?.tenants ?? []
  const departments = overviewQ.data?.departments ?? []

  const filteredDepartments = useMemo(
    () =>
      selectedTenantFilter === "all"
        ? departments
        : departments.filter((d) => d.tenant_id === selectedTenantFilter),
    [departments, selectedTenantFilter],
  )

  type TenantRow = (typeof tenants)[number] & Record<string, unknown>
  type DeptRow = (typeof departments)[number] & Record<string, unknown>

  const tenantColumns = useMemo<DataTableColumn<TenantRow>[]>(
    () => [
      {
        key: "code",
        label: "Kode",
        editable: true,
        placeholder: "UINSA",
        render: (t) => <span className="font-mono font-semibold">{t.code}</span>,
      },
      {
        key: "slug",
        label: "Slug",
        editable: true,
        placeholder: "uinsa",
        render: (t) => <span className="font-mono text-muted-foreground">{t.slug}</span>,
      },
      {
        key: "name",
        label: "Nama Tenant",
        editable: true,
        placeholder: "UIN Sunan Ampel Surabaya",
        render: (t) => <span className="font-semibold">{t.name}</span>,
      },
      {
        key: "institution_type",
        label: "Tipe",
        editable: true,
        inputType: "select",
        defaultValue: "university",
        options: [
          { value: "university", label: "University" },
          { value: "school", label: "School" },
          { value: "company", label: "Company" },
          { value: "government", label: "Government" },
        ],
        getValue: (t) => String((t as { institution_type?: string }).institution_type ?? "university"),
      },
      {
        key: "email",
        label: "Email",
        editable: true,
        inputType: "email",
        placeholder: "admin@uinsa.ac.id",
        getValue: (t) => t.email ?? "",
        render: (t) => <span className="text-muted-foreground">{t.email || "-"}</span>,
      },
      {
        key: "is_active",
        label: "Status",
        editable: true,
        inputType: "select",
        defaultValue: "true",
        options: [
          { value: "true", label: "Active" },
          { value: "false", label: "Suspended" },
        ],
        getValue: (t) => (t.is_active ? "true" : "false"),
        render: (t) => <StatusBadge status={t.is_active ? "active" : "suspended"} />,
      },
    ],
    [],
  )

  const deptColumns = useMemo<DataTableColumn<DeptRow>[]>(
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
      {
        key: "tenant_id",
        label: "Tenant",
        editable: true,
        inputType: "select",
        defaultValue: tenants[0]?.id ?? "",
        options: tenants.map((t) => ({ value: t.id, label: `${t.name} (${t.code})` })),
        getValue: (d) => (d as { tenant_name?: string }).tenant_name ?? d.tenant_id,
        render: (d) => (
          <span className="text-muted-foreground">
            {(d as { tenant_name?: string }).tenant_name ?? d.tenant_id}
          </span>
        ),
      },
      {
        key: "type",
        label: "Tipe",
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
        label: "Kode Unit",
        editable: true,
        placeholder: "LAB-RPL",
        render: (d) => <span className="font-mono font-semibold">{d.code}</span>,
      },
      {
        key: "name",
        label: "Nama Unit / Lab",
        editable: true,
        placeholder: "Lab Rekayasa Perangkat Lunak",
        render: (d) => <span className="font-medium">{d.name}</span>,
      },
    ],
    [tenants],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manajemen Tenant & Seluruh Lab"
        subtitle="CRUD langsung di tabel (Create, Edit, Soft Delete), pengaturan kolom, serta Import/Export massal CSV & JSON."
        // icon={Globe}
      />

      {/* Daftar Tenant (Inline CRUD + Soft Delete + Import/Export) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" /> Daftar Tenant ({tenants.length})
          </CardTitle>
          <CardDescription>
            Tambah, ubah, atau soft-delete tenant langsung pada tabel; gunakan Import/Export untuk data massal.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            tableId="platform_tenants"
            columns={tenantColumns}
            data={tenants as TenantRow[]}
            getRowId={(t) => t.id}
            isLoading={overviewQ.isLoading}
            searchPlaceholder="Cari kode, slug, atau nama tenant..."
            createLabel="Buat Tenant"
            onInlineCreate={async (values) => {
              await createTenant.mutateAsync({
                code: (values.code ?? "").trim(),
                slug: (values.slug ?? "").trim(),
                name: (values.name ?? "").trim(),
                institution_type: (values.institution_type || "university") as
                  | "university"
                  | "school"
                  | "company"
                  | "government",
                email: values.email?.trim() || undefined,
              })
            }}
            onInlineUpdate={async (row, values) => {
              await updateTenant.mutateAsync({
                id: row.id,
                code: values.code?.trim(),
                slug: values.slug?.trim(),
                name: values.name?.trim(),
                institution_type: values.institution_type as TenantCreateInput["institution_type"],
                email: values.email?.trim() || undefined,
                is_active: values.is_active === "true",
              })
            }}
            onInlineDelete={async (row) => {
              await deleteTenant.mutateAsync(row.id)
            }}
            onExportCsv={() => void downloadPlatformExport("/platform/tenants/export?format=csv", "tenants-export.csv")}
            onExportJson={() => void downloadPlatformExport("/platform/tenants/export?format=json", "tenants-export.json")}
            onDownloadTemplate={() =>
              downloadTextFile(
                "code,slug,name,institution_type,email\nCONTOH,contoh-lab,Laboratorium Contoh,university,admin@contoh.ac.id\n",
                "template-import-tenant.csv",
              )
            }
            onImportFile={async (file) => {
              const rows = await parseImportFile(file)
              const items: TenantCreateInput[] = rows.map((r) => ({
                code: r.code ?? "",
                slug: r.slug ?? "",
                name: r.name ?? "",
                institution_type: (r.institution_type || "university") as TenantCreateInput["institution_type"],
                email: r.email || undefined,
              }))
              await importTenants.mutateAsync(items)
            }}
            rowActions={(t) => (
              <div className="inline-flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setSelectedTenantFilter(t.id)}
                >
                  Filter Lab
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  render={<Link to={`/settings/sso?tenantId=${t.id}`} />}
                >
                  <KeyRound className="h-3 w-3 mr-1" /> SSO
                </Button>
              </div>
            )}
          />
        </CardContent>
      </Card>

      {/* Seluruh Lab & Departemen (Inline CRUD + Soft Delete + Import/Export) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-primary" /> Seluruh Lab & Departemen ({filteredDepartments.length})
          </CardTitle>
          <CardDescription>
            Unit organisasi, program studi, dan laboratorium lintas tenant. Soft delete otomatis menonaktifkan unit turunan.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            tableId="platform_departments"
            columns={deptColumns}
            data={filteredDepartments as DeptRow[]}
            getRowId={(d) => d.id}
            isLoading={overviewQ.isLoading}
            searchPlaceholder="Cari kode atau nama unit/lab..."
            createLabel="Tambah Lab / Dept"
            toolbarExtra={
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
            }
            onInlineCreate={async (values) => {
              await createDept.mutateAsync({
                tenant_id: values.tenant_id || tenants[0]?.id,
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
            onExportCsv={() =>
              void downloadPlatformExport(
                `/platform/departments/export?format=csv${selectedTenantFilter !== "all" ? `&tenant_id=${selectedTenantFilter}` : ""}`,
                "departments-export.csv",
              )
            }
            onExportJson={() =>
              void downloadPlatformExport(
                `/platform/departments/export?format=json${selectedTenantFilter !== "all" ? `&tenant_id=${selectedTenantFilter}` : ""}`,
                "departments-export.json",
              )
            }
            onDownloadTemplate={() =>
              downloadTextFile(
                "tenant_slug,type,code,name,color_hex\nsinflab,laboratory,LAB-AI,Lab Kecerdasan Buatan,#10B981\n",
                "template-import-lab.csv",
              )
            }
            onImportFile={async (file) => {
              const rows = await parseImportFile(file)
              await importDepts.mutateAsync(rows)
            }}
          />
        </CardContent>
      </Card>
    </div>
  )
}
