import { useMemo, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { Download, FileText, Plus, RefreshCw, RotateCcw, Search } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  ALL_FILTER_VALUE,
  DataTable,
  type DataTableColumn,
} from "@/components/ui/data-table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PublicTicketTracker } from "@/features/service-requests/components/PublicTicketTracker"
import { ServiceRequestDrawer } from "@/features/service-requests/components/ServiceRequestDrawer"
import {
  TOOL_STATUS_OPTIONS,
  VIEW_TABS,
  useRegenerateServiceRequestLetter,
  useServiceRequestDetail,
  useServiceRequestSummary,
  useServiceRequests,
  useServiceTypes,
  type ApprovalStatus,
  type RequestView,
  type ServiceRequest,
  type ToolStatusFilter,
} from "@/features/service-requests/api/useServiceRequests"
import { isPracticumCode } from "@/features/service-requests/data/serviceProfiles"
import { useLetterDownloadUrl } from "@/features/letters/api/useLetters"
import { normalizeApiError } from "@/core/api/errorHandler"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { formatDate, formatTimeRange } from "@/features/service-requests/lib/format"
import {
  approvalTone,
  liabilityTone,
  pickupTone,
  returnTone,
  toolStatusText,
} from "@/features/service-requests/lib/status"
import { useDebouncedValue } from "@/hooks/useDebouncedValue"
import { useUrlState } from "@/hooks/useUrlState"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

/** Kategori aktif pada sidebar: semua pengajuan / internal / eksternal. */
type CategoryScope = "all" | "internal" | "external"

const SCOPE_META: Record<
  CategoryScope,
  { title: string; subtitle: string; breadcrumb: string }
> = {
  all: {
    title: "Semua Pengajuan Layanan",
    subtitle: "Tracing terpusat seluruh layanan internal & eksternal Lab-FST.",
    breadcrumb: "Semua Pengajuan",
  },
  internal: {
    title: "Layanan Internal",
    subtitle:
      "Praktikum (P), Penelitian Mhs (PM), Penelitian Dosen (PD), Ruang Non-Praktikum (K), Alat Lapangan (PAL), Lembur (L).",
    breadcrumb: "Layanan Internal",
  },
  external: {
    title: "Layanan Eksternal",
    subtitle:
      "Praktikum Eksternal (PE), Penelitian Eksternal (PNE), Pengujian (PG), Peminjaman Alat Eksternal (PAE).",
    breadcrumb: "Layanan Eksternal",
  },
}

const APPROVAL_FILTER_OPTIONS: { label: string; value: ApprovalStatus }[] = [
  { label: "Pending Approval", value: "pending" },
  { label: "Approved", value: "approved" },
  { label: "Rejected", value: "rejected" },
  { label: "Cancelled", value: "cancelled" },
]

const LIABILITY_FILTER_OPTIONS: { label: string; value: string }[] = [
  { label: "Komplit", value: "none" },
  { label: "Tidak Komplit", value: "pending" },
  { label: "Komplit (selesai)", value: "complete" },
]

export default function ServiceRequestsPage() {
  useDocumentTitle("Pengajuan Layanan")

  const [searchParams] = useSearchParams()
  // Scope mengikuti query param `category` dari sidebar
  // (`/services`, `/services?category=internal`, `/services?category=external`).
  const scopeParam = searchParams.get("category")
  const scope: CategoryScope =
    scopeParam === "internal" || scopeParam === "external" ? scopeParam : "all"
  // Tab status tersimpan di query string (?view=...) supaya tab tetap sama
  // setelah refresh dan saat link dibagikan.
  const [view, setView] = useUrlState<RequestView>(
    "view",
    VIEW_TABS.map((t) => t.key),
    "ALL",
  )
  const [toolStatus, setToolStatus] = useState<ToolStatusFilter | "">("")
  const [serviceCode, setServiceCode] = useState("")
  const [search, setSearch] = useState("")
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null)
  const [letterRequestId, setLetterRequestId] = useState<string | null>(null)
  const [trackerOpen, setTrackerOpen] = useState(false)

  const debouncedSearch = useDebouncedValue(search, 350)
  const category = scope === "all" ? null : scope

  const requestsQ = useServiceRequests({
    category,
    view,
    toolStatus: toolStatus || null,
    serviceCode: serviceCode || null,
    search: debouncedSearch || undefined,
    perPage: 50,
  })
  const summaryQ = useServiceRequestSummary(category)
  const typesQ = useServiceTypes(category)
  const letterQ = useServiceRequestDetail(letterRequestId)
  const regenerate = useRegenerateServiceRequestLetter()
  const downloadPdf = useLetterDownloadUrl()
  const pushToast = useFeedbackStore((state) => state.pushToast)

  const letterRequest = letterQ.data
  const letter = letterRequest?.letter ?? null
  const letterItems = letterRequest?.items ?? []
  const canRegenerate = letterRequest?.approval_status === "approved"

  const handleRegenerate = async (requestId: string) => {
    try {
      const result = await regenerate.mutateAsync(requestId)
      pushToast({
        severity: "success",
        title: "Surat diterbitkan ulang",
        message: `Surat ${result.letter_no ?? ""} kini memuat data terbaru, termasuk daftar alat/bahan.`,
      })
    } catch (error) {
      pushToast({
        severity: "error",
        title: "Gagal menerbitkan ulang surat",
        message: normalizeApiError(error).message,
      })
    }
  }

  const handleDownloadPdf = async (objectId: string) => {
    try {
      const result = await downloadPdf.mutateAsync(objectId)
      window.open(result.url, "_blank", "noopener,noreferrer")
    } catch (error) {
      pushToast({
        severity: "error",
        title: "Gagal mengunduh surat",
        message: normalizeApiError(error).message,
      })
    }
  }

  const rows = requestsQ.data?.items ?? []
  const byView = summaryQ.data?.by_view ?? ({} as Record<RequestView, number>)

  const serviceOptions = useMemo(
    () =>
      (typesQ.data ?? []).map((t) => ({
        value: t.code,
        label: `[${t.code}] ${t.label}`,
      })),
    [typesQ.data],
  )

  const toolOptions = useMemo(
    () => TOOL_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
    [],
  )

  const resetFilters = () => {
    setSearch("")
    setServiceCode("")
    setToolStatus("")
    setView("ALL")
  }

  const columns = useMemo<DataTableColumn<ServiceRequest>[]>(
    () => [
      {
        key: "ticket",
        label: "Nomor Tiket & Nomor Surat",
        accessor: (r) => r.ticket_code,
        render: (request) => (
          <div className="whitespace-nowrap">
            <div className="font-mono text-xs font-semibold group-hover:text-emerald-700">
              {request.ticket_code}
            </div>
            <div className="mt-1 inline-block rounded border border-teal-200 bg-teal-50/80 px-1.5 py-0.5 font-mono text-[11px] text-teal-800">
              {request.letter_no}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              {formatDate(request.submitted_at)}
            </div>
          </div>
        ),
      },
      {
        key: "applicant",
        label: "Pemohon",
        accessor: (r) => r.applicant_name,
        render: (request) => (
          <div className="max-w-xs">
            <div className="text-sm font-medium">{request.applicant_name}</div>
            <div className="text-xs text-muted-foreground">
              {request.applicant_id}
              {request.applicant_batch ? ` • ${request.applicant_batch}` : ""}
            </div>
            <div className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
              {request.title}
            </div>
            {request.assignees.length > 0 ? (
              <div className="mt-1 text-[11px] text-muted-foreground">
                Asprak:{" "}
                <span className="font-medium text-foreground">
                  {request.assignees.map((a) => a.name).join(", ")}
                </span>
              </div>
            ) : request.members.length > 0 ? (
              <div className="mt-1 text-[11px] font-medium text-teal-700">
                Tim Kolektif: {request.members.length + 1} Peserta
              </div>
            ) : null}
          </div>
        ),
      },
      {
        key: "category",
        label: "Kategori",
        accessor: (r) => r.category,
        sortable: true,
        groupable: true,
        filterable: true,
        filterOptions: [
          { label: "Internal", value: "internal" },
          { label: "Eksternal", value: "external" },
        ],
        render: (request) => (
          <Badge variant="outline" className="uppercase text-[10px]">
            {request.category}
          </Badge>
        ),
      },
      {
        key: "service",
        label: "Layanan",
        accessor: (r) => r.service_label,
        groupable: true,
        render: (request) => (
          <span className="text-xs font-semibold">{request.service_label}</span>
        ),
      },
      {
        key: "schedule",
        label: "Jadwal & Ruang",
        accessor: (r) => r.scheduled_date ?? "",
        render: (request) => (
          <div className="whitespace-nowrap">
            <div className="text-xs font-medium">{request.room_name ?? "-"}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {formatDate(request.scheduled_date)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {formatTimeRange(request.scheduled_start, request.scheduled_end)}
            </div>
          </div>
        ),
      },
      {
        key: "approval",
        label: "Status Pengajuan",
        accessor: (r) => r.approval_status,
        groupable: true,
        filterable: true,
        filterOptions: APPROVAL_FILTER_OPTIONS,
        render: (request) => {
          const approval = approvalTone(request.approval_status)
          return (
            <div className="whitespace-nowrap">
              <span
                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${approval.className}`}
              >
                {approval.dotClassName && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${approval.dotClassName}`}
                  />
                )}
                {approval.label}
              </span>
              {request.approval_status === "pending" && (
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {request.approval_stage_label ?? "Menunggu verifikasi"}
                </div>
              )}
              {request.approval_status === "approved" && request.approved_at && (
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {formatDate(request.approved_at)}
                </div>
              )}
              {request.approval_status === "rejected" && (
                <div
                  className="mt-1 line-clamp-1 text-[11px] font-medium text-rose-600"
                  title={request.rejection_reason ?? ""}
                >
                  {request.rejection_reason || "Alasan terlampir"}
                </div>
              )}
            </div>
          )
        },
      },
      {
        key: "tools",
        label: "Status Alat & Tanggungan",
        accessor: (r) => r.liability_status,
        groupable: true,
        filterable: true,
        filterOptions: LIABILITY_FILTER_OPTIONS,
        render: (request) => {
          const pickup = pickupTone(request.pickup_status)
          const liability = liabilityTone(request.liability_status)
          const hasTools = request.items.length > 0
          if (!hasTools) {
            return (
              <div className="whitespace-nowrap">
                <div className="text-xs text-muted-foreground">Tanpa Alat</div>
                {isPracticumCode(request.service_code) &&
                request.approval_status === "approved" ? (
                  <div
                    className={`mt-0.5 text-[11px] font-medium ${
                      request.practicum_completed
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {request.practicum_completed
                      ? "✓ Praktikum Selesai"
                      : "• Belum Konfirm Selesai"}
                  </div>
                ) : (
                  <span className="mt-1 inline-block rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                    Komplit
                  </span>
                )}
              </div>
            )
          }
          return (
            <div className="whitespace-nowrap">
              <div className="text-xs font-medium">{toolStatusText(request)}</div>
              <span
                className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium ${liability.className}`}
              >
                Tanggungan: {liability.label}
              </span>
              {request.pickup_status === "taken" &&
                request.return_status === "not_returned" && (
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    {pickup.label}
                  </div>
                )}
              {request.return_status !== "not_returned" && (
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {returnTone(request.return_status).label}
                </div>
              )}
            </div>
          )
        },
      },
    ],
    []
  )

  const meta = SCOPE_META[scope]

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <PageHeader
          breadcrumbs={[
            { label: "Pengajuan Layanan" },
            { label: meta.breadcrumb },
          ]}
          title={meta.title}
          subtitle={meta.subtitle}
        />
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            onClick={() => setTrackerOpen(true)}
            className="border-zinc-300"
          >
            <Search className="h-4 w-4 text-teal-700" />
            Cek Status Tiket (Tampilan Pemohon)
          </Button>
          <Button render={<Link to="/forms" />}>
            <Plus className="h-4 w-4" />
            Form Pengajuan Publik (Tanpa Login)
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto border-b">
        <Tabs
          value={view}
          onValueChange={(value) => setView(value as RequestView)}
          className="w-full"
        >
          <TabsList variant="underline" className="w-max min-w-full h-auto gap-1">
            {VIEW_TABS.map((tab) => {
              const count = byView[tab.key] ?? 0
              const isIssue = tab.key === "ISSUE" && count > 0
              return (
                <TabsTrigger
                  key={tab.key}
                  value={tab.key}
                  className="h-auto flex-none gap-1.5 px-3.5 py-2.5"
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                      isIssue
                        ? "bg-rose-100 text-rose-700"
                        : view === tab.key
                          ? "bg-emerald-700 text-white"
                          : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {count}
                  </span>
                </TabsTrigger>
              )
            })}
          </TabsList>
        </Tabs>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        isLoading={requestsQ.isLoading}
        loadingText="Memuat pengajuan..."
        emptyTitle="Tidak ada pengajuan ditemukan"
        emptyDescription="Ubah filter pencarian atau pilih tab status lainnya."
        minWidthClass="min-w-[80rem]"
        storageKey="service-requests"
        exportFilename="pengajuan-layanan"
        pageSizeOptions={[10, 25, 50, 100]}
        defaultPageSize={50}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari No. Tiket, No. Surat (/Lab-FST/...), Nama, NIM/NIP, Judul/MK..."
        filters={[
          {
            key: "serviceCode",
            label: "Jenis Layanan",
            value: serviceCode || ALL_FILTER_VALUE,
            options: serviceOptions,
            onChange: (v) => setServiceCode(v === ALL_FILTER_VALUE ? "" : v),
          },
          {
            key: "toolStatus",
            label: "Status Alat",
            value: toolStatus || ALL_FILTER_VALUE,
            options: toolOptions,
            onChange: (v) => setToolStatus(v === ALL_FILTER_VALUE ? "" : (v as ToolStatusFilter)),
          },
        ]}
        toolbarActions={
          <Button
            variant="outline"
            size="sm"
            onClick={resetFilters}
            title="Reset filter"
            aria-label="Reset filter"
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Reset
          </Button>
        }
        onRowClick={(request) => setActiveRequestId(request.id)}
        rowClassName={() => "group"}
        renderActions={(request) => (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={(e) => {
                e.stopPropagation()
                setLetterRequestId(request.id)
              }}
              title="Lihat & terbitkan ulang surat pengajuan"
            >
              <FileText className="mr-1.5 h-3.5 w-3.5" />
              Surat
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={(e) => {
                e.stopPropagation()
                setActiveRequestId(request.id)
              }}
            >
              Kelola
            </Button>
          </div>
        )}
      />

      <ServiceRequestDrawer
        requestId={activeRequestId}
        open={Boolean(activeRequestId)}
        onOpenChange={(open) => {
          if (!open) setActiveRequestId(null)
        }}
      />

      <Dialog
        open={Boolean(letterRequestId)}
        onOpenChange={(open) => {
          if (!open) setLetterRequestId(null)
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <Badge
              variant="outline"
              className="w-fit border-teal-200 bg-teal-50 text-[11px] uppercase text-teal-800"
            >
              Surat Pengajuan
            </Badge>
            <DialogTitle className="mt-1">
              {letterRequest
                ? `${letterRequest.ticket_code} — ${letterRequest.service_label}`
                : "Surat Pengajuan"}
            </DialogTitle>
            <DialogDescription>
              Nomor surat dan token QR tetap sama; isi, lampiran, dan daftar
              alat/bahan diperbarui dari data pengajuan terbaru.
            </DialogDescription>
          </DialogHeader>

          {letterQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Memuat data surat...</p>
          ) : !letterRequest ? (
            <p className="text-sm text-muted-foreground">
              Data pengajuan tidak ditemukan.
            </p>
          ) : (
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Pemohon</dt>
                  <dd className="font-medium">{letterRequest.applicant_name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Nomor Surat</dt>
                  <dd className="font-mono text-xs font-semibold">
                    {letter?.letter_no ?? letterRequest.letter_no}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Status Surat</dt>
                  <dd>
                    {letter ? (
                      <Badge variant="outline" className="uppercase text-[10px]">
                        {letter.status}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Belum dibuat
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Walu Terbit</dt>
                  <dd className="text-xs">
                    {letter?.issued_at ? formatDate(letter.issued_at) : "-"}
                  </dd>
                </div>
              </dl>

              <div className="rounded-md border bg-muted/30 p-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Alat/Bahan pada pengajuan ({letterItems.length})
                </p>
                {letterItems.length === 0 ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Pengajuan ini tidak mencantumkan alat/bahan.
                  </p>
                ) : (
                  <ul className="mt-1 space-y-0.5 text-xs">
                    {letterItems.map((item) => (
                      <li key={item.id}>
                        {item.item_name} — {item.quantity} {item.unit}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                {letter?.id && (
                  <Button variant="outline" render={<Link to={`/letters/${letter.id}/edit`} />}>
                    <FileText className="mr-1.5 h-4 w-4" />
                    Detail Surat
                  </Button>
                )}
                {letter?.pdf_object_id && (
                  <Button
                    variant="outline"
                    onClick={() => void handleDownloadPdf(letter.pdf_object_id as string)}
                    disabled={downloadPdf.isPending}
                  >
                    <Download className="mr-1.5 h-4 w-4" />
                    Unduh PDF
                  </Button>
                )}
                <Button
                  onClick={() => void handleRegenerate(letterRequest.id)}
                  disabled={!canRegenerate || regenerate.isPending}
                  title={
                    canRegenerate
                      ? "Terbitkan ulang surat dengan data terbaru"
                      : "Hanya pengajuan yang sudah disetujui yang bisa diterbitkan ulang"
                  }
                >
                  <RefreshCw
                    className={`mr-1.5 h-4 w-4 ${regenerate.isPending ? "animate-spin" : ""}`}
                  />
                  Terbitkan Ulang Surat
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={trackerOpen} onOpenChange={setTrackerOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <Badge
              variant="outline"
              className="w-fit border-teal-200 bg-teal-50 text-[11px] uppercase text-teal-800"
            >
              Portal Publik Pemohon
            </Badge>
            <DialogTitle className="mt-1">
              Cek Status Pengajuan &amp; Bukti Tiket
            </DialogTitle>
            <DialogDescription>
              Tampilan yang sama dengan yang dilihat pemohon di portal publik.
            </DialogDescription>
          </DialogHeader>
          <PublicTicketTracker />
        </DialogContent>
      </Dialog>
    </div>
  )
}
