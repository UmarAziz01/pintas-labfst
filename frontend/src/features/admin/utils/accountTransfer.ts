import * as XLSX from "xlsx"
import type { WorkspaceDepartment } from "@/core/auth/authStore"
import type { ManagedUserRow, PlatformRoleSummary } from "@/features/tenants/api/useTenantAdmin"

export type TransferFormat = "xlsx" | "csv" | "json"
export type TransferDataset = "users" | "departments"

export interface TenantSummary {
  id: string
  code: string
  name: string
}

export const ACCOUNT_COLUMNS = [
  "full_name",
  "email",
  "username",
  "phone",
  "member_type",
  "status",
  "role_code",
  "org_unit_code",
] as const

export const ACCOUNT_IMPORT_COLUMNS = [...ACCOUNT_COLUMNS, "password"] as const

export const DEPARTMENT_COLUMNS = [
  "tenant_code",
  "code",
  "name",
  "type",
  "parent_code",
] as const

export const DATASET_LABEL: Record<TransferDataset, string> = {
  users: "Akun Pengguna",
  departments: "Departemen / Lab",
}

/** Baris ekspor akun: memakai kode role & kode unit, bukan ID. */
export function accountExportRows(users: ManagedUserRow[]): Array<Record<string, string>> {
  return users.map((u) => ({
    full_name: u.full_name ?? "",
    email: u.email ?? "",
    username: u.username ?? "",
    phone: u.phone ?? "",
    member_type: u.member_type ?? "internal",
    status: u.status ?? "active",
    role_code: (u.role_codes ?? []).join(", "),
    org_unit_code: u.org_unit_code ?? "",
  }))
}

/** Baris ekspor unit organisasi: memakai kode tenant/kode unit. */
export function departmentExportRows(
  orgUnits: WorkspaceDepartment[],
  tenantByCode: Map<string, TenantSummary>,
): Array<Record<string, string>> {
  return orgUnits.map((ou) => ({
    tenant_code: tenantByCode.get(ou.tenant_id)?.code ?? "",
    code: ou.code ?? "",
    name: ou.name ?? "",
    type: ou.type ?? "other",
    parent_code: "",
  }))
}

/** Sheet Katalog: kode role, kode departemen/lab, dan kode tenant yang valid. */
export function catalogRows(
  roles: PlatformRoleSummary[],
  orgUnits: WorkspaceDepartment[],
  tenants: TenantSummary[],
): Array<Record<string, string>> {
  const rows: Array<Record<string, string>> = []
  for (const r of roles) {
    rows.push({
      kategori: "Role",
      kode: r.code,
      nama: r.name ?? "",
      keterangan: (r.allowed_scope_types ?? []).join(", ") || "seluruh tenant",
    })
  }
  for (const ou of orgUnits) {
    rows.push({
      kategori: "Departemen / Lab",
      kode: ou.code ?? "",
      nama: ou.name ?? "",
      keterangan: ou.type ?? "",
    })
  }
  for (const t of tenants) {
    rows.push({ kategori: "Tenant", kode: t.code, nama: t.name, keterangan: "" })
  }
  return rows
}

/** Sheet Petunjuk: tata cara import + arti setiap kolom. */
export function petunjukRows(dataset: TransferDataset): Array<Record<string, string>> {
  const steps = [
    ["1", "Isi hanya sheet 'Data'. Jangan ubah nama kolom header."],
    ["2", "Kolom 'role_code' dan 'org_unit_code' wajib memakai KODE dari sheet 'Katalog', bukan ID/UUID."],
    ["3", "Kolom 'email' wajib diisi dan unik. Jika email sudah terdaftar, data akun diperbarui, bukan dibuat baru."],
    ["4", "Kolom 'password' hanya dipakai untuk akun baru (minimal 8 karakter). Kosongkan bila ingin memakai kata sandi bawaan 'Sinflab123!'."],
    ["5", "Isi 'member_type' dengan internal atau external, 'status' dengan active, suspended, atau inactive."],
    ["6", "Simpan file sebagai XLSX atau CSV, lalu unggah kembali lewat tombol Import."],
    ["7", "Baris yang tidak valid dilewati dan ditampilkan pada laporan galat."],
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

/** Template XLSX berisi sheet Data, Petunjuk, dan Katalog. */
export function buildTemplateWorkbook(
  dataset: TransferDataset,
  sample: Record<string, string>,
  headers: readonly string[],
  catalog: Array<Record<string, string>>,
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.json_to_sheet([sample])
  ws["!cols"] = headers.map((h) => ({ wch: Math.max(14, h.length + 4) }))
  XLSX.utils.book_append_sheet(wb, ws, "Data")
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(petunjukRows(dataset)), "Petunjuk")
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(catalog), "Katalog")
  return wb
}

/** Unduh baris data sebagai XLSX / CSV / JSON. */
export function downloadRows(
  rows: Array<Record<string, string>>,
  headers: readonly string[],
  format: TransferFormat,
  filenameBase: string,
): void {
  if (format === "json") {
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" })
    triggerDownload(blob, `${filenameBase}.json`)
    return
  }
  if (format === "csv") {
    const lines = [
      headers.join(","),
      ...rows.map((r) => headers.map((h) => csvCell(r[h] ?? "")).join(",")),
    ]
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" })
    triggerDownload(blob, `${filenameBase}.csv`)
    return
  }
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [emptyRow(headers)])
  XLSX.utils.book_append_sheet(wb, ws, "Data")
  XLSX.writeFile(wb, `${filenameBase}.xlsx`)
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function csvCell(value: string): string {
  if (/[",\n;]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

export function emptyRow(headers: readonly string[]): Record<string, string> {
  return Object.fromEntries(headers.map((h) => [h, ""]))
}

/** Ambil nilai pertama yang terisi dari beberapa nama kolom. */
export function pick(row: Record<string, string>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key]
    if (value !== undefined && value !== "") return value.trim()
  }
  return ""
}
