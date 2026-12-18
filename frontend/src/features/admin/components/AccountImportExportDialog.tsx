import { useMemo, useRef, useState } from "react"
import * as XLSX from "xlsx"
import { Download, FileDown, Upload } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import type { WorkspaceDepartment } from "@/core/auth/authStore"
import {
  downloadTextFile,
  parseImportFile,
  useCreateManagedUser,
  useImportDepartments,
  useUpdateManagedUser,
  type ManagedUserRow,
  type PlatformRoleSummary,
} from "@/features/tenants/api/useTenantAdmin"

type DatasetId = "users" | "departments"
type ExportFormat = "xlsx" | "csv" | "json"

interface TenantSummary {
  id: string
  code: string
  name: string
}

interface AccountImportExportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Akun yang sedang ditampilkan di halaman (scope tenant/platform). */
  users: ManagedUserRow[]
  /** Katalog role (kode role) untuk validasi & isi sheet Katalog. */
  roles: PlatformRoleSummary[]
  /** Katalog unit organisasi (kode dept/lab). */
  orgUnits: WorkspaceDepartment[]
  /** Daftar tenant (dipakai untuk ekspor/impor unit organisasi). */
  tenants?: TenantSummary[]
  /** Izinkan impor unit organisasi (khusus platform admin). */
  canManageDepartments?: boolean
}

const USER_COLUMNS = [
  "full_name",
  "email",
  "username",
  "phone",
  "member_type",
  "status",
  "role_code",
  "org_unit_code",
] as const

const USER_IMPORT_COLUMNS = [...USER_COLUMNS, "password"] as const

const DEPARTMENT_COLUMNS = [
  "tenant_code",
  "code",
  "name",
  "type",
  "parent_code",
] as const

const MEMBER_TYPES = ["internal", "external"]
const USER_STATUSES = ["active", "suspended", "inactive"]

interface RowIssue {
  row: number
  error: string
}

interface ParsedRow {
  row: number
  data: Record<string, string>
  issues: string[]
}

const DATASET_LABEL: Record<DatasetId, string> = {
  users: "Akun Pengguna",
  departments: "Departemen / Lab",
}

export function AccountImportExportDialog({
  open,
  onOpenChange,
  users,
  roles,
  orgUnits,
  tenants = [],
  canManageDepartments = false,
}: AccountImportExportDialogProps) {
  const createUser = useCreateManagedUser()
  const updateUser = useUpdateManagedUser()
  const importDepartments = useImportDepartments()

  const [dataset, setDataset] = useState<DatasetId>("users")
  const [format, setFormat] = useState<ExportFormat>("xlsx")
  const [rows, setRows] = useState<ParsedRow[] | null>(null)
  const [fileName, setFileName] = useState<string>("")
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const datasetOptions = useMemo(() => {
    const options = [{ value: "users", label: "Akun Pengguna" }]
    if (canManageDepartments) options.push({ value: "departments", label: "Departemen / Lab" })
    return options
  }, [canManageDepartments])

  const roleCodes = useMemo(() => new Set(roles.map((r) => r.code)), [roles])
  const orgUnitByCode = useMemo(() => {
    const map = new Map<string, WorkspaceDepartment>()
    for (const ou of orgUnits) if (!map.has(ou.code)) map.set(ou.code, ou)
    return map
  }, [orgUnits])
  const tenantByCode = useMemo(() => {
    const map = new Map<string, TenantSummary>()
    for (const t of tenants) map.set(t.code, t)
    return map
  }, [tenants])

  const reset = () => {
    setRows(null)
    setFileName("")
    setResult(null)
    if (fileRef.current) fileRef.current.value = ""
  }

  /* ---------------- ekspor ---------------- */

  const buildUserRows = (): Array<Record<string, string>> =>
    users.map((u) => ({
      full_name: u.full_name ?? "",
      email: u.email ?? "",
      username: u.username ?? "",
      phone: u.phone ?? "",
      member_type: u.member_type ?? "internal",
      status: u.status ?? "active",
      role_code: (u.role_codes ?? []).join(", "),
      org_unit_code: u.org_unit_code ?? "",
    }))

  const buildDepartmentRows = (): Array<Record<string, string>> =>
    orgUnits.map((ou) => ({
      tenant_code: tenantByCode.get(
        tenants.find((t) => t.id === ou.tenant_id)?.code ?? "",
      )?.code ?? "",
      code: ou.code ?? "",
      name: ou.name ?? "",
      type: ou.type ?? "other",
      parent_code: "",
    }))

  const currentRows = useMemo(
    () => (dataset === "users" ? buildUserRows() : buildDepartmentRows()),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- daftar ikut berubah saat data/filter berubah
    [dataset, users, orgUnits, tenantByCode]
  )

  const handleExport = () => {
    if (format === "json") {
      downloadTextFile(
        JSON.stringify(currentRows, null, 2),
        `ekspor-${dataset}.json`,
        "application/json",
      )
      return
    }
    if (format === "csv") {
      const headers = dataset === "users" ? USER_COLUMNS : DEPARTMENT_COLUMNS
      const lines = [headers.join(","), ...currentRows.map((r) => headers.map((h) => csvCell(r[h] ?? "")).join(","))]
      downloadTextFile(lines.join("\n"), `ekspor-${dataset}.csv`)
      return
    }
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.json_to_sheet(
      currentRows.length ? currentRows : [emptyRow(dataset === "users" ? USER_COLUMNS : DEPARTMENT_COLUMNS)],
    )
    XLSX.utils.book_append_sheet(wb, ws, "Data")
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(catalogRows()), "Katalog")
    XLSX.writeFile(wb, `ekspor-${dataset}.xlsx`)
  }

  const handleTemplate = () => {
    const wb = XLSX.utils.book_new()
    const headers = dataset === "users" ? USER_IMPORT_COLUMNS : DEPARTMENT_COLUMNS
    const sample =
      dataset === "users"
        ? {
            full_name: "Budi Santoso",
            email: "budi.santoso@example.com",
            username: "budi.santoso",
            phone: "081234567890",
            member_type: "internal",
            status: "active",
            role_code: roles[0]?.code ?? "MAHASISWA",
            org_unit_code: orgUnits[0]?.code ?? "",
            password: "Sinflab123!",
          }
        : {
            tenant_code: tenants[0]?.code ?? "",
            code: "LAB-SI-1",
            name: "Laboratorium Sistem Informasi 1",
            type: "laboratory",
            parent_code: "",
          }
    const ws = XLSX.utils.json_to_sheet([sample])
    ws["!cols"] = headers.map((h) => ({ wch: Math.max(14, h.length + 4) }))
    XLSX.utils.book_append_sheet(wb, ws, "Data")
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(petunjukRows()), "Petunjuk")
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(catalogRows()), "Katalog")
    XLSX.writeFile(wb, `template-${dataset}.xlsx`)
  }

  const catalogRows = () => {
    const rowsOut: Array<Record<string, string>> = []
    for (const r of roles) {
      rowsOut.push({
        kategori: "Role",
        kode: r.code,
        nama: r.name ?? "",
        keterangan: (r.allowed_scope_types ?? []).join(", ") || "seluruh tenant",
      })
    }
    for (const ou of orgUnits) {
      rowsOut.push({
        kategori: "Departemen / Lab",
        kode: ou.code ?? "",
        nama: ou.name ?? "",
        keterangan: ou.type ?? "",
      })
    }
    for (const t of tenants) {
      rowsOut.push({ kategori: "Tenant", kode: t.code, nama: t.name, keterangan: "" })
    }
    return rowsOut
  }

  const petunjukRows = () => {
    const steps = [
      ["1", "Isi hanya sheet 'Data'. Jangan ubah nama kolom header."],
      ["2", "Kolom 'kode_role' dan 'kode_org_dept' wajib memakai KODE dari sheet 'Katalog', bukan ID/UUID."],
      ["3", "Kolom 'email' wajib diisi dan unik. Jika email sudah terdaftar, data akun diperbarui, bukan dibuat baru."],
      ["4", "Kolom 'password' hanya dipakai untuk akun baru (minimal 8 karakter). Kosongkan bila ingin memakai kata sandi bawaan 'Sinflab123!'."],
      ["5", "Isi 'tipe_member' dengan internal atau external, 'status' dengan active, suspended, atau inactive."],
      ["6", "Simpan file sebagai XLSX atau CSV, lalu unggah kembali lewat tombol 'Impor Data'."],
      ["7", "Baris yang tidak valid dilewati dan ditampilkan pada laporan galat di bawah tabel."],
    ]
    const fields =
      dataset === "users"
        ? [
            ["full_name", "Nama lengkap akun (wajib, minimal 2 karakter)."],
            ["email", "Email akun (wajib, kunci pencocokan)."],
            ["username", "Username unik, opsional (a-z, 0-9, titik, garis bawah, minus)."],
            ["phone", "Nomor telepon, opsional."],
            ["member_type", "internal atau external."],
            ["status", "active, suspended, atau inactive."],
            ["role_code", "Kode role sesuai sheet Katalog."],
            ["org_unit_code", "Kode departemen/lab sesuai sheet Katalog."],
            ["password", "Kata sandi awal untuk akun baru."],
          ]
        : [
            ["tenant_code", "Kode tenant sesuai sheet Katalog (wajib)."],
            ["code", "Kode unit organisasi, unik per tenant (wajib)."],
            ["name", "Nama unit organisasi (wajib)."],
            ["type", "faculty, study_program, laboratory, department, atau other."],
            ["parent_code", "Kode unit induk, opsional."],
          ]
    return [
      { bagian: "Tata Cara", langkah: "Keterangan", kode: "", nama: "", keterangan: "" },
      ...steps.map(([langkah, ket]) => ({
        bagian: "Tata Cara",
        langkah,
        kode: "",
        nama: "",
        keterangan: ket,
      })),
      { bagian: "Arti Kolom", langkah: "", kode: "", nama: "", keterangan: "" },
      ...fields.map(([kol, ket]) => ({
        bagian: "Arti Kolom",
        langkah: "",
        kode: kol,
        nama: "",
        keterangan: ket,
      })),
    ]
  }

  /* ---------------- impor ---------------- */

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setFileName(file.name)
    setResult(null)
    try {
      const parsed = await parseImportFile(file)
      const validated = dataset === "users" ? validateUsers(parsed) : validateDepartments(parsed)
      setRows(validated)
    } catch (e) {
      setRows([])
      setResult((e as Error).message || "Gagal membaca file.")
    }
  }

  const validateUsers = (raw: Array<Record<string, string>>): ParsedRow[] =>
    raw.map((data, index) => {
      const issues: string[] = []
      const fullName = pick(data, "full_name", "nama_lengkap", "name")
      const email = pick(data, "email")
      if (!fullName) issues.push("full_name wajib diisi")
      if (!email) issues.push("email wajib diisi")
      else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) issues.push("email tidak valid")
      const memberType = pick(data, "member_type", "tipe_member")
      if (memberType && !MEMBER_TYPES.includes(memberType)) {
        issues.push(`tipe_member harus ${MEMBER_TYPES.join(" / ")}`)
      }
      const status = pick(data, "status")
      if (status && !USER_STATUSES.includes(status)) {
        issues.push(`status harus ${USER_STATUSES.join(" / ")}`)
      }
      const roleCode = pick(data, "role_code", "kode_role")
      if (roleCode && !roleCodes.has(roleCode)) {
        issues.push(`kode_role "${roleCode}" tidak ada di Katalog`)
      }
      const orgUnitCode = pick(data, "org_unit_code", "kode_org_dept")
      if (orgUnitCode && !orgUnitByCode.has(orgUnitCode)) {
        issues.push(`kode_org_dept "${orgUnitCode}" tidak ada di Katalog`)
      }
      const password = pick(data, "password", "kata_sandi")
      if (password && password.length < 8) issues.push("password minimal 8 karakter")
      return { row: index + 2, data, issues }
    })

  const validateDepartments = (raw: Array<Record<string, string>>): ParsedRow[] =>
    raw.map((data, index) => {
      const issues: string[] = []
      const code = pick(data, "code", "kode")
      const name = pick(data, "name", "nama")
      const tenantCode = pick(data, "tenant_code", "kode_tenant")
      if (!code) issues.push("code wajib diisi")
      if (!name) issues.push("name wajib diisi")
      if (!tenantCode) issues.push("tenant_code wajib diisi")
      else if (!tenantByCode.has(tenantCode)) {
        issues.push(`tenant_code "${tenantCode}" tidak ada di Katalog`)
      }
      return { row: index + 2, data, issues }
    })

  const validRows = rows?.filter((r) => r.issues.length === 0) ?? []
  const invalidRows = rows?.filter((r) => r.issues.length > 0) ?? []

  const handleImport = async () => {
    if (!validRows.length) return
    setBusy(true)
    setResult(null)
    let created = 0
    let updated = 0
    const errors: RowIssue[] = []

    if (dataset === "departments") {
      const items = validRows.map((r) => ({
        tenant_code: pick(r.data, "tenant_code", "kode_tenant"),
        code: pick(r.data, "code", "kode"),
        name: pick(r.data, "name", "nama"),
        type: pick(r.data, "type") || "other",
        parent_code: pick(r.data, "parent_code", "kode_induk") || null,
      }))
      try {
        const res = await importDepartments.mutateAsync(items)
        created = res.created
        updated = res.skipped
        for (const err of res.errors) errors.push({ row: err.row, error: err.error })
      } catch (e) {
        errors.push({ row: 0, error: (e as Error).message || "Gagal mengimpor unit organisasi." })
      }
      setBusy(false)
      setResult(
        `Impor selesai: ${created} unit dibuat, ${updated} dilewati${
          errors.length ? `, ${errors.length} baris gagal` : ""
        }.`,
      )
      return
    }

    for (const row of validRows) {
      try {
        const email = pick(row.data, "email")
        const fullName = pick(row.data, "full_name", "nama_lengkap", "name")
        const username = pick(row.data, "username")
        const phone = pick(row.data, "phone", "no_telepon")
        const memberType = pick(row.data, "member_type", "tipe_member") || "internal"
        const status = pick(row.data, "status") || "active"
        const roleCode = pick(row.data, "role_code", "kode_role")
        const orgUnitCode = pick(row.data, "org_unit_code", "kode_org_dept")
        const password = pick(row.data, "password", "kata_sandi")
        const orgUnit = orgUnitCode ? orgUnitByCode.get(orgUnitCode) : undefined

        const existing = users.find((u) => u.email?.toLowerCase() === email.toLowerCase())
        if (existing) {
          await updateUser.mutateAsync({
            id: existing.id,
            email,
            username: username || undefined,
            full_name: fullName,
            phone: phone || undefined,
            status: status as "active" | "suspended" | "inactive",
            member_type: memberType as "internal" | "external",
            role_code: roleCode || undefined,
            org_unit_id: orgUnit?.id ?? existing.org_unit_id ?? null,
          })
          updated += 1
        } else {
          await createUser.mutateAsync({
            email,
            username: username || undefined,
            full_name: fullName,
            phone: phone || undefined,
            password: password || "Sinflab123!",
            member_type: memberType as "internal" | "external",
            role_code: roleCode || undefined,
            org_unit_id: orgUnit?.id,
          })
          created += 1
        }
      } catch (e) {
        errors.push({ row: row.row, error: (e as Error).message || "Gagal menyimpan baris." })
      }
    }

    setBusy(false)
    setResult(
      `Impor selesai: ${created} akun dibuat, ${updated} diperbarui${
        errors.length ? `, ${errors.length} baris gagal` : ""
      }.`,
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset()
        onOpenChange(next)
      }}
    >
      <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Impor &amp; Ekspor Data</DialogTitle>
          <DialogDescription>
            Pilih data yang ingin diekspor atau diimpor. Gunakan kode role dan kode departemen/lab
            dari sheet Katalog, bukan ID internal.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="io-dataset">Data</Label>
              <OptionSelect
                id="io-dataset"
                value={dataset}
                onChange={(next) => {
                  setDataset(next as DatasetId)
                  reset()
                }}
                options={datasetOptions}
                placeholder="Pilih data"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="io-format">Format Ekspor</Label>
              <OptionSelect
                id="io-format"
                value={format}
                onChange={(next) => setFormat(next as ExportFormat)}
                options={[
                  { value: "xlsx", label: "Excel (.xlsx)" },
                  { value: "csv", label: "CSV (.csv)" },
                  { value: "json", label: "JSON (.json)" },
                ]}
              />
            </div>
          </div>

          <section className="space-y-2 rounded-lg border p-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Ekspor {DATASET_LABEL[dataset]}
            </h3>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={handleExport}>
                <Download className="mr-1 h-3.5 w-3.5" /> Unduh Ekspor ({currentRows.length} baris)
              </Button>
              <Button size="sm" variant="outline" onClick={handleTemplate}>
                <FileDown className="mr-1 h-3.5 w-3.5" /> Unduh Template + Petunjuk + Katalog
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Template berisi sheet Data, sheet Petunjuk (tata cara), dan sheet Katalog (kode role
              serta kode departemen/lab yang valid).
            </p>
          </section>

          <section className="space-y-2 rounded-lg border p-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Impor {DATASET_LABEL[dataset]}
            </h3>
            <Input
              ref={fileRef}
              type="file"
              accept=".csv,.xlsx,.xls,.json"
              onChange={(e) => handleFile(e.target.files?.[0])}
              className="h-9 cursor-pointer file:mr-2 file:rounded file:border-0 file:bg-muted file:px-2 file:text-xs"
            />
            {fileName && (
              <p className="text-[11px] text-muted-foreground">
                {fileName} — {rows?.length ?? 0} baris terbaca, {validRows.length} valid,{" "}
                {invalidRows.length} bermasalah.
              </p>
            )}
            {invalidRows.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded border">
                <table className="w-full text-[11px]">
                  <thead className="bg-muted/40 text-left">
                    <tr>
                      <th className="px-2 py-1 font-medium">Baris</th>
                      <th className="px-2 py-1 font-medium">Masalah</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invalidRows.map((r) => (
                      <tr key={r.row} className="border-t">
                        <td className="px-2 py-1 align-top font-mono">{r.row}</td>
                        <td className="px-2 py-1 align-top text-destructive">
                          {r.issues.join("; ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={handleImport} disabled={busy || validRows.length === 0}>
                <Upload className="mr-1 h-3.5 w-3.5" />
                {busy ? "Mengimpor..." : `Impor Data (${validRows.length})`}
              </Button>
              {rows && (
                <Button size="sm" variant="ghost" onClick={reset}>
                  Bersihkan
                </Button>
              )}
            </div>
            {result && <p className="text-xs text-muted-foreground">{result}</p>}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/* ---------------- util ---------------- */

function pick(row: Record<string, string>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key]
    if (value !== undefined && value !== "") return value.trim()
  }
  return ""
}

function csvCell(value: string): string {
  if (/[",\n;]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

function emptyRow(headers: readonly string[]): Record<string, string> {
  return Object.fromEntries(headers.map((h) => [h, ""]))
}
