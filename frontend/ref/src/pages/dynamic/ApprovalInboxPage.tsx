// ============================================================
// ApprovalInboxPage — pending submissions waiting on me.
// Route: /inbox
// ============================================================
import { useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  Eye,
  Clock,
  RefreshCw,
  ListChecks,
} from "lucide-react"

import { PageHeader } from "@/components/PageHeader"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/DataTable"
import { Spinner } from "@/components/Spinner"

import { useInbox } from "@/api/hooks"
import type { PendingItem } from "@/api/endpoints/dynamicForms"
import { cn } from "@/lib/utils"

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

export default function ApprovalInboxPage() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)
  const inboxQ = useInbox({ page, page_size: pageSize })
  const rows: PendingItem[] = inboxQ.data?.data ?? []
  const total = inboxQ.data?.total ?? 0

  const columns = [
    {
      key: "form",
      label: "Form",
      render: (r: PendingItem) => (
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">
            {r.form_template_name ?? r.form_template_id}
          </p>
          {r.submitter_name && (
            <p className="text-[10px] text-zinc-500 truncate">
              dari {r.submitter_name}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "step",
      label: "Step",
      render: (r: PendingItem) => (
        <Badge variant="secondary" className="text-[10px]">
          Step {r.current_step}
        </Badge>
      ),
    },
    {
      key: "label",
      label: "Step Label",
      render: (r: PendingItem) => (
        <span className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
          {r.step_label ?? "—"}
        </span>
      ),
    },
    {
      key: "state",
      label: "State",
      render: (r: PendingItem) => (
        <Badge variant="outline" className="text-[10px]">
          {r.state}
        </Badge>
      ),
    },
    {
      key: "submitted",
      label: "Dikirim",
      render: (r: PendingItem) => (
        <span className="text-xs text-zinc-500">
          {formatUnix(r.submitted_at)}
        </span>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (r: PendingItem) => (
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={() => navigate(`/submissions/${r.id}`)}
          title="Buka submission"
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
          { label: "Approval Inbox" },
        ]}
        title="Approval Inbox"
        description="Submission yang menunggu approval Anda."
        actions={
          <Button
            size="sm"
            variant="ghost"
            onClick={() => inboxQ.refetch()}
            disabled={inboxQ.isFetching}
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                inboxQ.isFetching && "animate-spin",
              )}
            />
          </Button>
        }
      />

      {inboxQ.isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner size="md" />
        </div>
      ) : (
        <DataTable
          serverSide
          currentPage={page}
          pageSize={pageSize}
          total={total}
          loading={inboxQ.isFetching}
          columns={columns}
          data={rows}
          onPageChange={setPage}
          searchPlaceholder="Cari nama form, pengaju..."
          emptyMessage="Tidak ada submission yang menunggu approval Anda. "
          emptyIcon={<ListChecks className="h-8 w-8 text-zinc-300 dark:text-zinc-700" />}
        />
      )}

      {!inboxQ.isLoading && rows.length === 0 && (
        <div className="text-center text-xs text-zinc-500 -mt-3 flex items-center justify-center gap-1">
          <Clock className="h-3 w-3" />
          Anda sudah selesai! Semua submission sudah diproses.
        </div>
      )}
    </div>
  )
}