// ============================================================
// SubmissionsListPage — list of "my" submissions (mine).
// Route: /submissions
// ============================================================
import { useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  FileText,
  Eye,
  Send,
  Clock,
  CheckCircle,
  XCircle,
  RefreshCw,
} from "lucide-react"

import { PageHeader } from "@/components/PageHeader"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/DataTable"
import { Spinner } from "@/components/Spinner"

import { useMySubmissions } from "@/api/hooks"
import type { DynamicSubmission } from "@/api/endpoints/dynamicForms"
import { cn } from "@/lib/utils"

const STATE_META: Record<
  string,
  { variant: "default" | "secondary" | "outline" | "destructive"; label: string; icon: React.ReactNode; className: string }
> = {
  draft: {
    variant: "secondary" as const,
    label: "Draft",
    icon: <FileText className="h-3 w-3" />,
    className: "",
  },
  level_1_review: {
    variant: "outline" as const,
    label: "Review L1",
    icon: <Clock className="h-3 w-3" />,
    className: "border-amber-400 text-amber-600 dark:text-amber-400",
  },
  level_2_review: {
    variant: "outline" as const,
    label: "Review L2",
    icon: <Clock className="h-3 w-3" />,
    className: "border-amber-400 text-amber-600 dark:text-amber-400",
  },
  approved: {
    variant: "default" as const,
    label: "Disetujui",
    icon: <CheckCircle className="h-3 w-3" />,
    className: "bg-green-600",
  },
  rejected: {
    variant: "destructive" as const,
    label: "Ditolak",
    icon: <XCircle className="h-3 w-3" />,
    className: "",
  },
  withdrawn: {
    variant: "outline" as const,
    label: "Dibatalkan",
    icon: <XCircle className="h-3 w-3" />,
    className: "border-zinc-400 text-zinc-500",
  },
  letter_queued: {
    variant: "outline" as const,
    label: "Antrian Surat",
    icon: <Send className="h-3 w-3" />,
    className: "border-blue-400 text-blue-600",
  },
  letter_generated: {
    variant: "outline" as const,
    label: "Surat Terbit",
    icon: <CheckCircle className="h-3 w-3" />,
    className: "border-blue-400 text-blue-600",
  },
  letter_sent: {
    variant: "default" as const,
    label: "Surat Terkirim",
    icon: <CheckCircle className="h-3 w-3" />,
    className: "bg-blue-600",
  },
}

function StateBadge({ state }: { state: string }) {
  const meta = STATE_META[state] ?? STATE_META.draft
  return (
    <Badge variant={meta.variant} className={cn("gap-1", meta.className)}>
      {meta.icon}
      {meta.label}
    </Badge>
  )
}

function formatUnix(ts: number | null | undefined): string {
  if (!ts) return "—"
  return new Date(ts * 1000).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export default function SubmissionsListPage() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)
  const [stateFilter, setStateFilter] = useState<string>("")

  const subsQ = useMySubmissions({
    page,
    page_size: pageSize,
    state: stateFilter || undefined,
  })

  const rows: DynamicSubmission[] = subsQ.data?.data ?? []
  const total = subsQ.data?.total ?? 0

  const columns = [
    {
      key: "doc",
      label: "No. Dokumen",
      render: (r: DynamicSubmission) => (
        <span className="font-mono text-xs">{r.document_number ?? "(draft)"}</span>
      ),
    },
    {
      key: "form",
      label: "Form",
      render: (r: DynamicSubmission) => (
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">
            {r.form_template_name ?? r.form_template_id}
          </p>
          {r.form_template_slug && (
            <p className="text-[10px] font-mono text-zinc-500 truncate">
              {r.form_template_slug}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "state",
      label: "Status",
      render: (r: DynamicSubmission) => <StateBadge state={r.state} />,
    },
    {
      key: "step",
      label: "Step",
      render: (r: DynamicSubmission) => (
        <Badge variant="outline" className="text-[10px]">
          {r.current_step}
        </Badge>
      ),
    },
    {
      key: "submitted",
      label: "Dikirim",
      render: (r: DynamicSubmission) => (
        <span className="text-xs text-zinc-500">
          {formatUnix(r.submitted_at ?? r.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (r: DynamicSubmission) => (
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={() => navigate(`/submissions/${r.id}`)}
          title="Lihat detail"
        >
          <Eye className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "My Submissions" },
        ]}
        title="Pengajuan Saya"
        description="Daftar formulir yang pernah Anda ajukan dan status approval-nya."
        actions={
          <Button
            size="sm"
            variant="ghost"
            onClick={() => subsQ.refetch()}
            disabled={subsQ.isFetching}
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                subsQ.isFetching && "animate-spin",
              )}
            />
          </Button>
        }
      />

      {subsQ.isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner size="md" />
        </div>
      ) : (
        <DataTable
          serverSide
          currentPage={page}
          pageSize={pageSize}
          total={total}
          loading={subsQ.isFetching}
          columns={columns}
          data={rows}
          onPageChange={setPage}
          searchPlaceholder="Cari no dokumen, nama form..."
          toolbar={
            <select
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value)
                setPage(1)
              }}
              className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="">Semua State</option>
              <option value="draft">Draft</option>
              <option value="level_1_review">Review L1</option>
              <option value="level_2_review">Review L2</option>
              <option value="approved">Disetujui</option>
              <option value="rejected">Ditolak</option>
              <option value="withdrawn">Dibatalkan</option>
              <option value="letter_queued">Antrian Surat</option>
              <option value="letter_generated">Surat Terbit</option>
              <option value="letter_sent">Surat Terkirim</option>
            </select>
          }
          emptyMessage="Belum ada pengajuan. Buka daftar form untuk membuat."
          emptyIcon={<FileText className="h-8 w-8 text-zinc-300 dark:text-zinc-700" />}
        />
      )}
    </div>
  )
}
