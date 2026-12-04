import { useMemo } from "react"
import { useParams, useNavigate } from "react-router-dom"
import {
  ArrowLeft,
  CheckCircle,
  XCircle,
  Clock,
  FileText,
  User,
  Building2,
  Calendar,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/PageHeader"
import { Card, CardContent } from "@/components/ui/card"
import {
  useSuratById,
  useSuratApprovals,
} from "@/api/hooks"
import type { LetterTemplate, SuratPeminjaman, SuratApproval } from "@/api/endpoints/api.service"

const STATUS_META: Record<string, { label: string; className: string }> = {
  PENDING: { label: "Menunggu", className: "border-amber-400 text-amber-600 dark:text-amber-400" },
  APPROVED: { label: "Disetujui", className: "bg-green-600" },
  REJECTED: { label: "Ditolak", className: "" },
  DRAFT: { label: "Draft", className: "" },
}

function formatUnix(ts: number | null | undefined): string {
  if (!ts) return "—"
  return new Date(ts * 1000).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

interface ApprovalStep {
  step: number
  role: string
  label: string
}

function parseApprovalSchema(
  raw?: string | null,
): { steps: ApprovalStep[] } {
  if (!raw) return { steps: [] }
  try {
    return JSON.parse(raw)
  } catch {
    return { steps: [] }
  }
}

function renderTemplateHtml(
  html: string | undefined | null,
  dynamicData: Record<string, string>,
  meta: { userName: string; labName: string; purpose: string; date: string; startTime: string; endTime: string },
): string {
  if (!html) return ""
  const vars: Record<string, string> = {
    "user.full_name": meta.userName,
    "surat.purpose": meta.purpose,
    "surat.start_time": meta.startTime,
    "surat.end_time": meta.endTime,
    "surat.created_at": meta.date,
    "lab.name": meta.labName,
    ...dynamicData,
  }
  return html.replace(/\{\{([^}]+)\}\}/g, (_, key) => {
    const trimmed = key.trim()
    return vars[trimmed]
      ? `<span class="bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 px-1 rounded border border-amber-300 dark:border-amber-700 font-mono text-sm">${vars[trimmed]}</span>`
      : `<span class="text-zinc-400 font-mono text-sm">{{${key}}}</span>`
  })
}

function ApprovalTimeline({
  steps,
  approvals,
  surat,
}: {
  steps: ApprovalStep[]
  approvals: SuratApproval[]
  surat: SuratPeminjaman
}) {
  if (steps.length === 0) {
    return (
      <p className="text-sm text-zinc-500">Tidak ada alur approval.</p>
    )
  }

  const approvalMap = new Map(
    approvals.map((a) => [a.step, a]),
  )
  const currentStep = surat.current_approval_step ?? 1

  return (
    <div className="space-y-0">
      {steps.map((s, i) => {
        const approval = approvalMap.get(s.step)
        const isApproved = approval?.status === "APPROVED"
        const isRejected = approval?.status === "REJECTED"
        const isPending = !isApproved && !isRejected
        const isCurrent = s.step === currentStep && isPending
        const isFuture = s.step > currentStep

        let dotClass = "bg-zinc-200 dark:bg-zinc-700"
        let lineClass = "bg-zinc-200 dark:bg-zinc-700"
        if (isApproved) dotClass = "bg-green-500"
        else if (isRejected) dotClass = "bg-red-500"
        else if (isCurrent) dotClass = "bg-amber-500"

        if (isApproved) lineClass = "bg-green-500"
        else if (isRejected) lineClass = "bg-red-500"

        return (
          <div key={s.step} className="relative flex gap-4">
            {/* Connector line */}
            {i < steps.length - 1 && (
              <div
                className={`absolute left-[15px] top-8 w-0.5 h-8 ${lineClass}`}
              />
            )}

            {/* Dot */}
            <div className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-white dark:border-zinc-900">
              <div className={`h-3 w-3 rounded-full ${dotClass}`} />
            </div>

            {/* Content */}
            <div className="flex-1 pb-6 pt-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="outline" className="font-mono text-[10px]">
                  {s.role}
                </Badge>
                <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {s.label}
                </span>
                {isApproved && (
                  <Badge variant="default" className="bg-green-600 text-[10px] gap-1">
                    <CheckCircle className="h-2.5 w-2.5" /> Disetujui
                  </Badge>
                )}
                {isRejected && (
                  <Badge variant="destructive" className="text-[10px] gap-1">
                    <XCircle className="h-2.5 w-2.5" /> Ditolak
                  </Badge>
                )}
                {isCurrent && (
                  <Badge variant="outline" className="border-amber-400 text-amber-600 dark:text-amber-400 text-[10px] gap-1">
                    <Clock className="h-2.5 w-2.5" /> Menunggu
                  </Badge>
                )}
                {isFuture && (
                  <Badge variant="secondary" className="text-[10px] text-zinc-500">
                    Belum reached
                  </Badge>
                )}
              </div>

              {approval && (
                <div className="mt-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/40 p-3 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                    <User className="h-3 w-3" />
                    {approval.approver_full_name ?? "—"}
                  </div>
                  {approval.notes && (
                    <p className="text-xs text-zinc-700 dark:text-zinc-300 italic">
                      &ldquo;{approval.notes}&rdquo;
                    </p>
                  )}
                  <div className="text-[11px] text-zinc-400">
                    {formatUnix(approval.reviewed_at ?? approval.created_at)}
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default function SuratDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const suratQ = useSuratById(id!)
  const surat: SuratPeminjaman | undefined = suratQ.data
  const template: LetterTemplate | undefined = (suratQ.data as any)?.template

  const approvalsQ = useSuratApprovals(id!)
  const approvals: SuratApproval[] = approvalsQ.data ?? []

  const renderedHtml = useMemo(() => {
    if (!surat || !template?.template_html) return ""
    let dynamicData: Record<string, string> = {}
    try {
      dynamicData = JSON.parse(surat.dynamic_data ?? "{}")
    } catch { /* no-op */ }

    const startTs = surat.start_time
      ? formatUnix(surat.start_time)
      : "—"
    const endTs = surat.end_time ? formatUnix(surat.end_time) : "—"

    return renderTemplateHtml(template.template_html, dynamicData, {
      userName: surat.user_full_name ?? "—",
      labName: surat.laboratory_name ?? "—",
      purpose: surat.purpose ?? "—",
      date: formatUnix(surat.created_at),
      startTime: startTs,
      endTime: endTs,
    })
  }, [surat, template])

  const approvalSteps = useMemo<ApprovalStep[]>(
    () => parseApprovalSchema(template?.approval_flow_schema).steps,
    [template],
  )

  if (suratQ.isLoading) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <p className="text-sm text-zinc-500">Memuat...</p>
      </div>
    )
  }

  if (!surat) {
    return (
      <div className="flex flex-col items-center justify-center min-h-64 gap-4">
        <p className="text-sm text-zinc-500">Surat tidak ditemukan.</p>
        <Button variant="outline" size="sm" onClick={() => navigate("/surat")}>
          <ArrowLeft className="h-3.5 w-3.5 mr-1" />
          Kembali
        </Button>
      </div>
    )
  }

  const statusMeta = STATUS_META[surat.status ?? "DRAFT"] ?? STATUS_META["DRAFT"]
  const description = surat.document_number ?? undefined

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Surat", href: "/surat" },
          { label: surat.document_number ?? "Detail Surat" },
        ]}
        title={template?.name ?? "Detail Surat"}
        description={description}
        actions={
          <Button variant="outline" size="sm" onClick={() => navigate("/surat")}>
            <ArrowLeft className="h-3.5 w-3.5 mr-1" />
            Kembali
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: document */}
        <div className="lg:col-span-2 flex flex-col gap-5">
          {/* Meta card */}
          <Card>
            <CardContent className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Informasi Pengajuan
                </h3>
                <Badge
                  variant={surat.status === "APPROVED" ? "default" : surat.status === "REJECTED" ? "destructive" : "outline"}
                  className={statusMeta.className}
                >
                  {statusMeta.label}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div className="flex items-start gap-2">
                  <User className="h-4 w-4 mt-0.5 text-zinc-400 shrink-0" />
                  <div>
                    <p className="text-xs text-zinc-500">Pemohon</p>
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">
                      {surat.user_full_name ?? "—"}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Building2 className="h-4 w-4 mt-0.5 text-zinc-400 shrink-0" />
                  <div>
                    <p className="text-xs text-zinc-500">Laboratorium</p>
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">
                      {surat.laboratory_name ?? "—"}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Calendar className="h-4 w-4 mt-0.5 text-zinc-400 shrink-0" />
                  <div>
                    <p className="text-xs text-zinc-500">Diajukan</p>
                    <p className="text-zinc-700 dark:text-zinc-300">
                      {formatUnix(surat.created_at)}
                    </p>
                  </div>
                </div>
                {surat.start_time && (
                  <div className="flex items-start gap-2">
                    <Clock className="h-4 w-4 mt-0.5 text-zinc-400 shrink-0" />
                    <div>
                      <p className="text-xs text-zinc-500">Waktu Peminjaman</p>
                      <p className="text-zinc-700 dark:text-zinc-300 text-xs">
                        {formatUnix(surat.start_time)}
                        {surat.end_time ? ` — ${formatUnix(surat.end_time)}` : ""}
                      </p>
                    </div>
                  </div>
                )}
              </div>
              {surat.purpose && (
                <div>
                  <p className="text-xs text-zinc-500 mb-1">Keperluan</p>
                  <p className="text-sm text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800/50 rounded-md px-3 py-2">
                    {surat.purpose}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Rendered HTML */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-6">
            <div className="flex items-center gap-2 mb-4">
              <FileText className="h-4 w-4 text-zinc-400" />
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Isi Surat
              </h3>
            </div>
            <div
              className="prose prose-sm dark:prose-invert max-w-none"
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          </div>
        </div>

        {/* Right: approval timeline */}
        <div className="flex flex-col gap-5">
          <Card>
            <CardContent className="p-5">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-4">
                Alur Approval
              </h3>
              <ApprovalTimeline
                steps={approvalSteps}
                approvals={approvals}
                surat={surat}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
