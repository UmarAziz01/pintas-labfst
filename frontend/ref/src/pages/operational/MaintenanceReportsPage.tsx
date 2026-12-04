import { AlertTriangle, MapPin } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"

type ReportRow = {
  id: string
  reportedAt: string
  reporter: string
  lab: string
  assetTag: string
  category: "Hardware" | "Software" | "Network" | "Fasilitas"
  severity: "Ringan" | "Sedang" | "Berat"
  description: string
  status: "Baru" | "Diproses" | "Selesai" | "Ditolak"
}

const ROWS: ReportRow[] = [
  { id: "REP-2026-091", reportedAt: "2026-09-09 09:12", reporter: "Ahmad Fauzi", lab: "Lab Komputer 1", assetTag: "PC-007", category: "Hardware", severity: "Sedang", description: "Monitor berkedip, kemungkinan kabel VGA longgar", status: "Diproses" },
  { id: "REP-2026-092", reportedAt: "2026-09-09 10:45", reporter: "Siti Nurhaliza", lab: "Lab Multimedia", assetTag: "PC-102", category: "Software", severity: "Ringan", description: "Adobe Premiere crash saat export 4K", status: "Baru" },
  { id: "REP-2026-093", reportedAt: "2026-09-08 13:20", reporter: "Budi Santoso", lab: "Lab Jaringan", assetTag: "SW-CORE-01", category: "Network", severity: "Berat", description: "Switch core tidak merespons ping dari router", status: "Diproses" },
  { id: "REP-2026-094", reportedAt: "2026-09-07 08:00", reporter: "Dewi Lestari", lab: "Toilet Lt.2", assetTag: "—", category: "Fasilitas", severity: "Sedang", description: "Pintu toilet rusak, engsel lepas", status: "Selesai" },
  { id: "REP-2026-095", reportedAt: "2026-09-06 14:33", reporter: "Rian Hidayat", lab: "Lab IoT", assetTag: "PC-201", category: "Hardware", severity: "Ringan", description: "Mouse sering disconnect, butuh ganti baru", status: "Selesai" },
  { id: "REP-2026-096", reportedAt: "2026-09-05 11:10", reporter: "Fajar Pratama", lab: "Lab Robotik", assetTag: "ARM-CTRL-02", category: "Hardware", severity: "Berat", description: "ARM controller terbakar saat praktikum", status: "Diproses" },
]

const STATUS_BADGE: Record<ReportRow["status"], { variant: "default" | "secondary" | "destructive" | "outline" }> = {
  Baru: { variant: "destructive" },
  Diproses: { variant: "outline" },
  Selesai: { variant: "default" },
  Ditolak: { variant: "secondary" },
}

const SEVERITY_BADGE: Record<ReportRow["severity"], { variant: "default" | "secondary" | "destructive" | "outline" }> = {
  Ringan: { variant: "outline" },
  Sedang: { variant: "default" },
  Berat: { variant: "destructive" },
}

const COLUMNS: Column<ReportRow>[] = [
  {
    key: "id",
    label: "ID Laporan",
    render: (r) => (
      <span className="font-mono text-[11px] font-semibold text-primary">{r.id}</span>
    ),
  },
  {
    key: "reportedAt",
    label: "Waktu",
    render: (r) => <span className="font-mono text-[11px]">{r.reportedAt}</span>,
  },
  { key: "reporter", label: "Pelapor" },
  {
    key: "lab",
    label: "Lokasi",
    render: (r) => (
      <span className="flex items-center gap-1 text-xs">
        <MapPin className="h-3 w-3 text-zinc-400" />
        {r.lab}
      </span>
    ),
  },
  {
    key: "assetTag",
    label: "Aset",
    render: (r) => (
      <span className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
        {r.assetTag}
      </span>
    ),
  },
  { key: "category", label: "Kategori", render: (r) => <Badge variant="secondary">{r.category}</Badge> },
  {
    key: "severity",
    label: "Tingkat",
    render: (r) => <Badge variant={SEVERITY_BADGE[r.severity].variant}>{r.severity}</Badge>,
  },
  { key: "description", label: "Deskripsi", sortable: false },
  {
    key: "status",
    label: "Status",
    render: (r) => <Badge variant={STATUS_BADGE[r.status].variant}>{r.status}</Badge>,
  },
]

export default function MaintenanceReportsPage() {
  const baru = ROWS.filter((r) => r.status === "Baru").length
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Maintenance", href: "/maintenance/reports" },
          { label: "Daftar Kerusakan" },
        ]}
        title="Daftar Kerusakan"
        description={`Antrian laporan dari sivitas akademika • ${baru} laporan baru belum ditindaklanjuti`}
        actions={
          baru > 0 ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs font-medium">
              <AlertTriangle className="h-3.5 w-3.5" />
              {baru} laporan baru
            </span>
          ) : undefined
        }
      />

      <DataTable
        data={ROWS}
        columns={COLUMNS}
        searchable
        searchPlaceholder="Cari ID, lokasi, aset, deskripsi..."
        searchKeys={["id", "lab", "assetTag", "reporter", "description"]}
        enableExport
        enableImport
        enableTemplate
        csvFilename="maintenance_reports"
        description="Input kerusakan terhubung ke modul Service Request FSM."
      />
    </div>
  )
}
