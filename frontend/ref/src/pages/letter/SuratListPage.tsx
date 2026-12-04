import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { Plus, Eye, CheckCircle, XCircle, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/PageHeader"
import { DataTable } from "@/components/DataTable"
import { useSurat } from "@/api/hooks"
import type { SuratPeminjaman } from "@/api/endpoints/api.service"

const STATUS_META: Record<string, { variant: "default" | "secondary" | "outline" | "destructive"; label: string; className: string }> = {
  PENDING: { variant: "outline" as const, label: "Menunggu", className: "border-amber-400 text-amber-600 dark:text-amber-400" },
  APPROVED: { variant: "default" as const, label: "Disetujui", className: "bg-green-600" },
  REJECTED: { variant: "destructive" as const, label: "Ditolak", className: "" },
  DRAFT: { variant: "secondary" as const, label: "Draft", className: "" },
}

function formatUnix(ts: number | null | undefined): string {
  if (!ts) return "—"
  return new Date(ts * 1000).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? STATUS_META["DRAFT"]
  const icon = status === "APPROVED" ? <CheckCircle className="h-3 w-3" />
    : status === "REJECTED" ? <XCircle className="h-3 w-3" />
    : <Clock className="h-3 w-3" />
  return (
    <Badge variant={meta.variant} className={`gap-1 ${meta.className}`}>
      {icon}
      {meta.label}
    </Badge>
  )
}

export default function SuratListPage() {
  const navigate = useNavigate()

  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)
  const [statusFilter, setStatusFilter] = useState("")

  const suratQ = useSurat({
    page,
    page_size: pageSize,
    search: search || undefined,
    status: statusFilter || undefined,
  })

  const surat: SuratPeminjaman[] = suratQ.data?.data ?? []
  const total = suratQ.data?.total ?? 0

  const columns = [
    {
      key: "document_number",
      label: "No. Surat",
      render: (row: SuratPeminjaman) => (
        <span className="font-mono text-xs">{row.document_number ?? "—"}</span>
      ),
    },
    {
      key: "user",
      label: "Pemohon",
      render: (row: SuratPeminjaman) => (
        <span className="text-sm">{row.user_full_name ?? "—"}</span>
      ),
    },
    {
      key: "lab",
      label: "Lab",
      render: (row: SuratPeminjaman) => (
        <span className="text-sm text-zinc-600 dark:text-zinc-400">{row.laboratory_name ?? "—"}</span>
      ),
    },
    {
      key: "purpose",
      label: "Keperluan",
      render: (row: SuratPeminjaman) => (
        <span className="text-sm line-clamp-1 max-w-xs">{row.purpose ?? "—"}</span>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (row: SuratPeminjaman) => <StatusBadge status={row.status ?? "DRAFT"} />,
    },
    {
      key: "date",
      label: "Tanggal",
      render: (row: SuratPeminjaman) => (
        <span className="text-xs text-zinc-500">{formatUnix(row.created_at)}</span>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (row: SuratPeminjaman) => (
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(`/surat/${row.id}`)}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Surat" },
        ]}
        title="Daftar Surat"
        description="Lacak semua pengajuan surat peminjaman laboratorium"
        actions={
          <Button size="sm" onClick={() => navigate("/surat/new")}>
            <Plus className="h-3.5 w-3.5 mr-1" />
            Ajukan Surat
          </Button>
        }
      />

      <DataTable
        serverSide
        currentPage={page}
        pageSize={pageSize}
        total={total}
        loading={suratQ.isLoading}
        columns={columns}
        data={surat}
        onPageChange={setPage}
        onSearchChange={setSearch}
        searchPlaceholder="Cari no. surat, pemohon..."
        toolbar={
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1) }}
            className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="">Semua Status</option>
            <option value="PENDING">Menunggu</option>
            <option value="APPROVED">Disetujui</option>
            <option value="REJECTED">Ditolak</option>
            <option value="DRAFT">Draft</option>
          </select>
        }
      />
    </div>
  )
}
