// ============================================================
// LettersListPage — list of letters (mine + admin view).
// Route: /letters
// ============================================================
import { useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  ScrollText,
  Eye,
  Send,
  CheckCircle,
  XCircle,
  Clock,
  RefreshCw,
} from "lucide-react"

import { PageHeader } from "@/components/PageHeader"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/DataTable"
import { Spinner } from "@/components/Spinner"

import { useMyLetters } from "@/api/hooks"
import type { DynamicLetter } from "@/api/endpoints/dynamicForms"
import { cn } from "@/lib/utils"

const STATUS_META: Record<
  string,
  { label: string; className: string; icon: React.ReactNode }
> = {
  PENDING: {
    label: "Pending",
    className: "border-zinc-300 text-zinc-500",
    icon: <Clock className="h-3 w-3" />,
  },
  GENERATED: {
    label: "Generated",
    className: "border-blue-300 text-blue-600",
    icon: <CheckCircle className="h-3 w-3" />,
  },
  SENT: {
    label: "Sent",
    className: "bg-green-600 text-white border-transparent",
    icon: <Send className="h-3 w-3" />,
  },
  FAILED: {
    label: "Failed",
    className: "border-red-300 text-red-600",
    icon: <XCircle className="h-3 w-3" />,
  },
}

function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? STATUS_META.PENDING
  return (
    <Badge
      variant="outline"
      className={cn("gap-1 text-[10px]", meta.className)}
    >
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

export default function LettersListPage() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)

  const lettersQ = useMyLetters({ page, page_size: pageSize })
  const rows: DynamicLetter[] = lettersQ.data?.data ?? []
  const total = lettersQ.data?.total ?? 0

  const columns = [
    {
      key: "doc",
      label: "No. Dokumen",
      render: (l: DynamicLetter) => (
        <span className="font-mono text-xs">{l.document_number}</span>
      ),
    },
    {
      key: "recipient",
      label: "Penerima",
      render: (l: DynamicLetter) => (
        <div className="min-w-0">
          <p className="text-sm truncate">
            {l.recipient_name ?? <em className="text-zinc-400">—</em>}
          </p>
          {l.recipient_email && (
            <p className="text-[10px] text-zinc-500 truncate">
              {l.recipient_email}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (l: DynamicLetter) => <StatusBadge status={l.status} />,
    },
    {
      key: "generated",
      label: "Generated",
      render: (l: DynamicLetter) => (
        <span className="text-xs text-zinc-500">
          {formatUnix(l.generated_at)}
        </span>
      ),
    },
    {
      key: "sent",
      label: "Sent",
      render: (l: DynamicLetter) => (
        <span className="text-xs text-zinc-500">
          {formatUnix(l.sent_at)}
        </span>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (l: DynamicLetter) => (
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={() => navigate(`/letters/${l.id}`)}
          title="Lihat surat"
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
          { label: "Dynamic Letters" },
        ]}
        title="Surat Saya"
        description="Surat yang dihasilkan otomatis dari submission ber-approval."
        actions={
          <Button
            size="sm"
            variant="ghost"
            onClick={() => lettersQ.refetch()}
            disabled={lettersQ.isFetching}
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                lettersQ.isFetching && "animate-spin",
              )}
            />
          </Button>
        }
      />

      {lettersQ.isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner size="md" />
        </div>
      ) : (
        <DataTable
          serverSide
          currentPage={page}
          pageSize={pageSize}
          total={total}
          loading={lettersQ.isFetching}
          columns={columns}
          data={rows}
          onPageChange={setPage}
          searchPlaceholder="Cari no dokumen, nama, email..."
          emptyMessage="Belum ada surat yang dihasilkan untuk Anda."
          emptyIcon={<ScrollText className="h-8 w-8 text-zinc-300 dark:text-zinc-700" />}
        />
      )}
    </div>
  )
}