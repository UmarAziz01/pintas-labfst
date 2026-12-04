import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { Hourglass, UserCheck, Eye, CheckCircle, XCircle, Clock } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/PageHeader"
import { DataTable } from "@/components/DataTable"
import {
  useApprovals,
} from "@/api/hooks"
import type { SuratApproval } from "@/api/endpoints/api.service"

const DECISION_META: Record<string, { label: string; className: string }> = {
  PENDING: { label: "Menunggu", className: "border-amber-400 text-amber-600" },
  APPROVED: { label: "Disetujui", className: "bg-green-600" },
  REJECTED: { label: "Ditolak", className: "bg-red-600" },
}

function formatUnix(ts: number | null | undefined): string {
  if (!ts) return "—"
  return new Date(ts * 1000).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function getWaitHours(createdAt: number | null | undefined): number {
  if (!createdAt) return 0
  return Math.floor((Date.now() - createdAt * 1000) / (1000 * 60 * 60))
}

interface QueueRow {
  id: string
  surat_id: string
  documentNumber: string | null
  submittedAt: number | null
  requester: string | null
  lab: string | null
  purpose: string
  step: number
  status: string
  notes: string | null
  reviewedAt: number | null
  approverFullName: string | null
  waitHours: number
}

export default function ApprovalQueuePage() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)
  const [statusFilter, setStatusFilter] = useState("")

  // Fetch pending approvals for current user
  const approvalsQ = useApprovals({
    page,
    page_size: pageSize,
    status: statusFilter || undefined,
  })

  const approvalRows: SuratApproval[] = approvalsQ.data?.data ?? []
  const total = approvalsQ.data?.total ?? 0

  // Convert to queue rows
  const rows: QueueRow[] = approvalRows.map((a) => ({
    id: a.id,
    surat_id: a.surat_id,
    documentNumber: null,
    submittedAt: a.created_at ?? null,
    requester: null,
    lab: null,
    purpose: "—",
    step: a.step,
    status: a.status,
    notes: a.notes ?? null,
    reviewedAt: a.reviewed_at ?? null,
    approverFullName: a.approver_full_name ?? null,
    waitHours: getWaitHours(a.created_at),
  }))

  const columns = [
    {
      key: "surat_id",
      label: "Surat ID",
      render: (r: QueueRow) => (
        <span className="font-mono text-[11px] font-semibold text-primary">
          {r.surat_id.slice(0, 8)}…
        </span>
      ),
    },
    {
      key: "step",
      label: "Step",
      render: (r: QueueRow) => (
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-bold">
          {r.step}
        </span>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (r: QueueRow) => {
        const meta = DECISION_META[r.status] ?? DECISION_META["PENDING"]
        return (
          <Badge
            variant={r.status === "APPROVED" ? "default" : r.status === "REJECTED" ? "destructive" : "outline"}
            className={meta.className}
          >
            {r.status === "APPROVED" ? (
              <CheckCircle className="h-3 w-3 mr-1" />
            ) : r.status === "REJECTED" ? (
              <XCircle className="h-3 w-3 mr-1" />
            ) : (
              <Clock className="h-3 w-3 mr-1" />
            )}
            {meta.label}
          </Badge>
        )
      },
    },
    {
      key: "approver",
      label: "Approver",
      render: (r: QueueRow) => (
        <span className="flex items-center gap-1 text-sm">
          <UserCheck className="h-3 w-3 text-zinc-400" />
          {r.approverFullName ?? "—"}
        </span>
      ),
    },
    {
      key: "submittedAt",
      label: "Masuk",
      render: (r: QueueRow) => (
        <span className="font-mono text-[11px]">{formatUnix(r.submittedAt)}</span>
      ),
    },
    {
      key: "reviewedAt",
      label: "Direview",
      render: (r: QueueRow) => (
        <span className="font-mono text-[11px]">{formatUnix(r.reviewedAt)}</span>
      ),
    },
    {
      key: "waitHours",
      label: "Durasi",
      render: (r: QueueRow) => {
        if (r.status !== "PENDING") return <span className="text-xs text-zinc-400">—</span>
        return (
          <span className="flex items-center gap-1 text-amber-700 dark:text-amber-300 font-medium text-xs">
            <Hourglass className="h-3 w-3" />
            {r.waitHours}h
          </span>
        )
      },
    },
    {
      key: "notes",
      label: "Catatan",
      render: (r: QueueRow) => (
        <span className="text-xs text-zinc-500 italic line-clamp-1 max-w-[200px]">
          {r.notes ?? "—"}
        </span>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (r: QueueRow) => (
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(`/surat/${r.surat_id}`)}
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
          { label: "Operasional" },
          { label: "Antrean Approval" },
        ]}
        title="Antrean Approval"
        description={`${total} pengajuan dalam pipeline persetujuan`}
      />

      <DataTable
        serverSide
        currentPage={page}
        pageSize={pageSize}
        total={total}
        loading={approvalsQ.isLoading}
        columns={columns}
        data={rows}
        onPageChange={setPage}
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
          </select>
        }
      />
    </div>
  )
}
