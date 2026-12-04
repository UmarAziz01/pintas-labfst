import { CalendarDays, MapPin, UserCheck } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"

type ScheduleRow = {
  id: string
  date: string
  start: string
  end: string
  lab: string
  prodi: string
  requester: string
  purpose: string
  status: "Approved" | "Pending" | "Rejected" | "Done"
}

const ROWS: ScheduleRow[] = [
  { id: "SCH-001", date: "2026-09-12", start: "08:00", end: "10:00", lab: "Lab Komputer 1", prodi: "Teknik Informatika", requester: "Ahmad Fauzi", purpose: "Praktikum Basis Data", status: "Approved" },
  { id: "SCH-002", date: "2026-09-12", start: "10:30", end: "12:00", lab: "Lab Multimedia", prodi: "DKV", requester: "Budi Santoso", purpose: "Workshop Editing", status: "Approved" },
  { id: "SCH-003", date: "2026-09-12", start: "13:00", end: "15:00", lab: "Lab Jaringan", prodi: "Teknik Komputer", requester: "Rian Hidayat", purpose: "Praktikum Routing", status: "Pending" },
  { id: "SCH-004", date: "2026-09-13", start: "08:00", end: "10:30", lab: "Lab Komputer 2", prodi: "Sistem Informasi", requester: "Dewi Lestari", purpose: "Praktikum RPL", status: "Approved" },
  { id: "SCH-005", date: "2026-09-13", start: "14:00", end: "16:00", lab: "Lab IoT", prodi: "Teknik Elektro", requester: "Dr. Hendra Wijaya", purpose: "Demo Sensor", status: "Pending" },
  { id: "SCH-006", date: "2026-09-14", start: "09:00", end: "11:00", lab: "Lab Komputer 1", prodi: "Teknik Informatika", requester: "Siti Nurhaliza", purpose: "Ujian Tengah Praktikum", status: "Done" },
  { id: "SCH-007", date: "2026-09-15", start: "08:00", end: "12:00", lab: "Lab Robotik", prodi: "Teknik Mesin", requester: "Fajar Pratama", purpose: "Pelatihan ARM", status: "Rejected" },
]

const STATUS_BADGE: Record<ScheduleRow["status"], { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  Approved: { label: "Disetujui", variant: "default" },
  Pending: { label: "Menunggu", variant: "outline" },
  Rejected: { label: "Ditolak", variant: "destructive" },
  Done: { label: "Selesai", variant: "secondary" },
}

const COLUMNS: Column<ScheduleRow>[] = [
  {
    key: "date",
    label: "Tanggal",
    render: (r) => (
      <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
        {r.date}
      </span>
    ),
  },
  {
    key: "start",
    label: "Jam",
    sortable: false,
    render: (r) => (
      <span className="text-xs text-zinc-700 dark:text-zinc-300">
        {r.start}–{r.end}
      </span>
    ),
  },
  {
    key: "lab",
    label: "Lab",
    render: (r) => (
      <span className="flex items-center gap-1 text-zinc-700 dark:text-zinc-300">
        <MapPin className="h-3 w-3 text-zinc-400" />
        {r.lab}
      </span>
    ),
  },
  {
    key: "prodi",
    label: "Prodi",
    render: (r) => <Badge variant="outline">{r.prodi}</Badge>,
  },
  {
    key: "requester",
    label: "Pengaju",
    sortable: false,
    render: (r) => (
      <span className="flex items-center gap-1 text-zinc-700 dark:text-zinc-300">
        <UserCheck className="h-3 w-3 text-zinc-400" />
        {r.requester}
      </span>
    ),
  },
  { key: "purpose", label: "Keperluan", sortable: false },
  {
    key: "status",
    label: "Status",
    render: (r) => {
      const b = STATUS_BADGE[r.status]
      return <Badge variant={b.variant}>{b.label}</Badge>
    },
  },
]

export default function ReservationsSchedulePage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Reservasi Lab", href: "/laboratorium/jadwal" },
          { label: "Jadwal Reservasi" },
        ]}
        title="Jadwal Reservasi Laboratorium"
        description="Daftar booking lab yang sudah masuk antrean persetujuan FSM."
        actions={
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary/10 text-primary text-xs font-medium">
            <CalendarDays className="h-3.5 w-3.5" />
            {ROWS.filter((r) => r.status !== "Done").length} jadwal aktif
          </span>
        }
      />

      <DataTable
        data={ROWS}
        columns={COLUMNS}
        searchable
        searchPlaceholder="Cari lab, prodi, pengaju..."
        searchKeys={["lab", "prodi", "requester", "purpose"]}
        enableExport
        enableImport
        enableTemplate
        csvFilename="reservation_schedule"
        description={`Total ${ROWS.length} entri • sinkron dengan modul Persetujuan FSM`}
      />
    </div>
  )
}
