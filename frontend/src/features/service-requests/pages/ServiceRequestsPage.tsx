import { useMemo, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import {
  ClipboardList,
  Loader2,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react"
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
import { Input } from "@/components/ui/input"
import { OptionSelect } from "@/components/ui/option-select"
import { PublicTicketTracker } from "@/features/service-requests/components/PublicTicketTracker"
import { ServiceRequestDrawer } from "@/features/service-requests/components/ServiceRequestDrawer"
import {
  TOOL_STATUS_OPTIONS,
  VIEW_TABS,
  useServiceRequestSummary,
  useServiceRequests,
  useServiceTypes,
  type RequestView,
  type ToolStatusFilter,
} from "@/features/service-requests/api/useServiceRequests"
import { formatDate, formatTimeRange } from "@/features/service-requests/lib/format"
import {
  approvalTone,
  liabilityTone,
  pickupTone,
  returnTone,
  toolStatusText,
} from "@/features/service-requests/lib/status"
import { useDebouncedValue } from "@/hooks/useDebouncedValue"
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

export default function ServiceRequestsPage() {
  useDocumentTitle("Pengajuan Layanan")

  const [searchParams] = useSearchParams()
  // Scope mengikuti query param `category` dari sidebar
  // (`/services`, `/services?category=internal`, `/services?category=external`).
  const scopeParam = searchParams.get("category")
  const scope: CategoryScope =
    scopeParam === "internal" || scopeParam === "external" ? scopeParam : "all"
  const [view, setView] = useState<RequestView>("ALL")
  const [toolStatus, setToolStatus] = useState<ToolStatusFilter | "">("")
  const [serviceCode, setServiceCode] = useState("")
  const [search, setSearch] = useState("")
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null)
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

  const rows = requestsQ.data?.items ?? []
  const byView = summaryQ.data?.by_view ?? ({} as Record<RequestView, number>)

  const serviceOptions = useMemo(
    () => [
      { value: "", label: "Semua Jenis Layanan" },
      ...(typesQ.data ?? []).map((t) => ({
        value: t.code,
        label: `[${t.code}] ${t.label}`,
      })),
    ],
    [typesQ.data],
  )

  const toolOptions = useMemo(
    () => [
      { value: "", label: "Semua Status Alat" },
      ...TOOL_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
    ],
    [],
  )

  const resetFilters = () => {
    setSearch("")
    setServiceCode("")
    setToolStatus("")
    setView("ALL")
  }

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
          icon={ClipboardList}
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
          <Button render={<Link to="/public/requests" />}>
            <Plus className="h-4 w-4" />
            Form Pengajuan Publik (Tanpa Login)
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto border-b">
        <div className="flex min-w-max items-center gap-1 pb-px">
          {VIEW_TABS.map((tab) => {
            const active = view === tab.key
            const count = byView[tab.key] ?? 0
            const isIssue = tab.key === "ISSUE" && count > 0
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setView(tab.key)}
                className={`flex cursor-pointer items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-emerald-700 text-emerald-900"
                    : "border-transparent text-muted-foreground hover:border-zinc-300 hover:text-foreground"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                    isIssue
                      ? "bg-rose-100 text-rose-700"
                      : active
                        ? "bg-emerald-700 text-white"
                        : "bg-muted text-muted-foreground"
                  }`}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="rounded-xl border bg-card p-3.5">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="relative lg:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari No. Tiket, No. Surat (/Lab-FST/...), Nama, NIM/NIP, Judul/MK..."
              className="pl-9"
              aria-label="Cari pengajuan"
            />
          </div>
          <div className="lg:col-span-4">
            <OptionSelect
              value={serviceCode}
              onChange={setServiceCode}
              options={serviceOptions}
              aria-label="Filter jenis layanan"
            />
          </div>
          <div className="flex items-center gap-2 lg:col-span-3">
            <OptionSelect
              value={toolStatus}
              onChange={(v) => setToolStatus(v as ToolStatusFilter | "")}
              options={toolOptions}
              aria-label="Filter status alat"
            />
            <Button
              variant="outline"
              size="icon-sm"
              onClick={resetFilters}
              title="Reset filter"
              aria-label="Reset filter"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Nomor Tiket &amp; Nomor Surat</th>
                <th className="px-4 py-3">Pemohon &amp; Layanan</th>
                <th className="px-4 py-3">Jadwal &amp; Ruang</th>
                <th className="px-4 py-3">Status Pengajuan</th>
                <th className="px-4 py-3">Status Alat &amp; Tanggungan</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {requestsQ.isLoading && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    <span className="inline-flex items-center gap-2 text-sm">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Memuat pengajuan...
                    </span>
                  </td>
                </tr>
              )}
              {!requestsQ.isLoading && rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="text-sm font-medium">Tidak ada pengajuan ditemukan</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Ubah filter pencarian atau pilih tab status lainnya.
                    </p>
                  </td>
                </tr>
              )}
              {rows.map((request) => {
                const approval = approvalTone(request.approval_status)
                const pickup = pickupTone(request.pickup_status)
                const liability = liabilityTone(request.liability_status)
                const hasTools = request.items.length > 0
                return (
                  <tr
                    key={request.id}
                    onClick={() => setActiveRequestId(request.id)}
                    className="group cursor-pointer transition-colors hover:bg-muted/40"
                  >
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      <div className="font-mono text-xs font-semibold group-hover:text-emerald-700">
                        {request.ticket_code}
                      </div>
                      <div className="mt-1 inline-block rounded border border-teal-200 bg-teal-50/80 px-1.5 py-0.5 font-mono text-[11px] text-teal-800">
                        {request.letter_no}
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        {formatDate(request.submitted_at)}
                      </div>
                    </td>
                    <td className="max-w-xs px-4 py-3.5 align-top">
                      <div className="text-sm font-medium">{request.applicant_name}</div>
                      <div className="text-xs text-muted-foreground">
                        {request.applicant_id}
                        {request.applicant_batch ? ` • ${request.applicant_batch}` : ""}
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className="uppercase text-[10px]"
                        >
                          {request.category}
                        </Badge>
                        <span className="text-xs font-semibold">
                          {request.service_label}
                        </span>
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
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      <div className="text-xs font-medium">
                        {request.room_name ?? "-"}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {formatDate(request.scheduled_date)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {formatTimeRange(
                          request.scheduled_start,
                          request.scheduled_end,
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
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
                          Menunggu verifikasi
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
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      {!hasTools ? (
                        <>
                          <div className="text-xs text-muted-foreground">Tanpa Alat</div>
                          {request.service_code === "P" &&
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
                        </>
                      ) : (
                        <>
                          <div className="text-xs font-medium">
                            {toolStatusText(request)}
                          </div>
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
                        </>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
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
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ServiceRequestDrawer
        requestId={activeRequestId}
        open={Boolean(activeRequestId)}
        onOpenChange={(open) => {
          if (!open) setActiveRequestId(null)
        }}
      />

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
