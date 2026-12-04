// ============================================================
// SubmissionDetailPage — read-only RJSF + approval timeline
// + owner/approver action bar. Route: /submissions/:id
// ============================================================
import { useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import Form from "@rjsf/core"
import validator from "@rjsf/validator-ajv8"
import {
  ArrowLeft,
  FileText,
  ListTree,
  CheckCircle,
  XCircle,
  Clock,
  Send,
  Ban,
  ScrollText,
  AlertTriangle,
} from "lucide-react"
import type { RJSFSchema, UiSchema } from "@rjsf/utils"

import { PageHeader } from "@/components/PageHeader"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Spinner } from "@/components/Spinner"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import {
  useSubmission,
  useFormTemplate,
  useWithdraw,
  useDecide,
  useInbox,
  useMyLetters,
} from "@/api/hooks"
import type { DecideInput, DynamicSubmission } from "@/api/endpoints/dynamicForms"
import { cn } from "@/lib/utils"

const STATE_META: Record<
  string,
  { label: string; className: string; icon: React.ReactNode }
> = {
  draft: {
    label: "Draft",
    className: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300 border border-zinc-300",
    icon: <FileText className="h-3.5 w-3.5" />,
  },
  level_1_review: {
    label: "Review L1",
    className: "bg-amber-500/10 text-amber-600 border border-amber-300",
    icon: <Clock className="h-3.5 w-3.5" />,
  },
  level_2_review: {
    label: "Review L2",
    className: "bg-amber-500/10 text-amber-600 border border-amber-300",
    icon: <Clock className="h-3.5 w-3.5" />,
  },
  approved: {
    label: "Disetujui",
    className: "bg-green-500/10 text-green-600 border border-green-300",
    icon: <CheckCircle className="h-3.5 w-3.5" />,
  },
  rejected: {
    label: "Ditolak",
    className: "bg-red-500/10 text-red-600 border border-red-300",
    icon: <XCircle className="h-3.5 w-3.5" />,
  },
  withdrawn: {
    label: "Dibatalkan",
    className: "bg-zinc-500/10 text-zinc-500 border border-zinc-300",
    icon: <Ban className="h-3.5 w-3.5" />,
  },
  letter_queued: {
    label: "Antrian Surat",
    className: "bg-blue-500/10 text-blue-600 border border-blue-300",
    icon: <Send className="h-3.5 w-3.5" />,
  },
  letter_generated: {
    label: "Surat Terbit",
    className: "bg-blue-500/10 text-blue-600 border border-blue-300",
    icon: <CheckCircle className="h-3.5 w-3.5" />,
  },
  letter_sent: {
    label: "Surat Terkirim",
    className: "bg-blue-500/10 text-blue-600 border border-blue-300",
    icon: <CheckCircle className="h-3.5 w-3.5" />,
  },
}

function StateBanner({ state }: { state: string }) {
  const meta = STATE_META[state] ?? STATE_META.draft
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-md p-2.5 text-xs font-medium",
        meta.className,
      )}
    >
      {meta.icon}
      {meta.label}
    </div>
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

export default function SubmissionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const subQ = useSubmission(id)
  const submission: DynamicSubmission | undefined = subQ.data

  const tplQ = useFormTemplate(submission?.form_template_id)
  const tpl = tplQ.data

  const inboxQ = useInbox({ page: 1, page_size: 200 })
  const inboxItems = inboxQ.data?.data ?? []

  const lettersQ = useMyLetters({ page: 1, page_size: 50 })
  const myLetters = lettersQ.data?.data ?? []

  const withdrawMut = useWithdraw()
  const decideMut = useDecide()

  const [decideOpen, setDecideOpen] = useState(false)
  const [decideAction, setDecideAction] = useState<"APPROVE" | "REJECT" | "REQUEST_CHANGES">(
    "APPROVE",
  )
  const [decideNotes, setDecideNotes] = useState("")

  // Determine if current user is an approver of this submission
  const isApprover = submission
    ? inboxItems.some((i) => i.submission_id === submission.id)
    : false

  const isOwner = submission && submission.state === "draft"

  // Find related letter (if any)
  const myLetter = submission
    ? myLetters.find((l) => l.submission_id === submission.id)
    : undefined

  if (subQ.isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="md" />
      </div>
    )
  }

  if (!subQ.isLoading && !submission) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          breadcrumbs={[
            { label: "One Gate", href: "/dashboard" },
            { label: "Submissions", href: "/submissions" },
            { label: id ?? "" },
          ]}
          title="Submission tidak ditemukan"
        />
        <Card className="p-10 text-center">
          <AlertTriangle className="h-10 w-10 mx-auto text-amber-500 mb-2" />
          <p className="text-sm text-zinc-500">
            Submission <code className="font-mono">{id}</code> tidak ditemukan
            atau Anda tidak memiliki akses.
          </p>
        </Card>
      </div>
    )
  }

  if (!submission) return null

  const schema: RJSFSchema = (tpl?.rjsf_schema as RJSFSchema) ?? { type: "object", properties: {} }
  const uiSchema: UiSchema = (tpl?.ui_schema as UiSchema) ?? {}

  const handleWithdraw = () => {
    if (!confirm("Batalkan submission ini? Tindakan ini tidak dapat dibatalkan.")) return
    withdrawMut.mutate(submission.id)
  }

  const openDecide = (action: "APPROVE" | "REJECT" | "REQUEST_CHANGES") => {
    setDecideAction(action)
    setDecideNotes("")
    setDecideOpen(true)
  }

  const submitDecide = () => {
    const payload: DecideInput = {
      submission_id: submission.id,
      decision: decideAction,
      notes: decideNotes.trim() || undefined,
    }
    decideMut.mutate(payload, {
      onSuccess: () => setDecideOpen(false),
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Submissions", href: "/submissions" },
          { label: submission.document_number ?? submission.id },
        ]}
        title={
          submission.form_template_name ??
          submission.form_template_slug ??
          "Submission"
        }
        description={`No. Dokumen: ${submission.document_number ?? "(draft)"}`}
        actions={
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-3.5 w-3.5 mr-1" />
            Kembali
          </Button>
        }
      />

      <Card className="p-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
          <div>
            <p className="text-[10px] text-zinc-500 uppercase tracking-wider">
              State
            </p>
            <div className="mt-1">
              <StateBanner state={submission.state} />
            </div>
          </div>
          <div>
            <p className="text-[10px] text-zinc-500 uppercase tracking-wider">
              Step
            </p>
            <Badge variant="outline" className="text-xs mt-1">
              {submission.current_step}
            </Badge>
          </div>
          <div>
            <p className="text-[10px] text-zinc-500 uppercase tracking-wider">
              Versi Form
            </p>
            <p className="text-xs font-mono mt-1">v{submission.form_version}</p>
          </div>
          <div>
            <p className="text-[10px] text-zinc-500 uppercase tracking-wider">
              Dikirim
            </p>
            <p className="text-xs mt-1">
              {formatUnix(submission.submitted_at ?? submission.created_at)}
            </p>
          </div>
        </div>

        {/* Action bar */}
        <div className="mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-end gap-2 flex-wrap">
          {isOwner && (
            <Button
              size="sm"
              variant="outline"
              onClick={handleWithdraw}
              disabled={withdrawMut.isPending}
              className="text-red-600"
            >
              <Ban className="h-3.5 w-3.5 mr-1" />
              {withdrawMut.isPending ? "Membatalkan..." : "Batalkan Submission"}
            </Button>
          )}

          {myLetter && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate(`/letters/${myLetter.id}`)}
            >
              <ScrollText className="h-3.5 w-3.5 mr-1" />
              Lihat Surat
            </Button>
          )}

          {isApprover && submission.state !== "draft" && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => openDecide("REQUEST_CHANGES")}
                className="text-amber-600"
              >
                <Clock className="h-3.5 w-3.5 mr-1" />
                Request Changes
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => openDecide("REJECT")}
                className="text-red-600"
              >
                <XCircle className="h-3.5 w-3.5 mr-1" />
                Tolak
              </Button>
              <Button size="sm" onClick={() => openDecide("APPROVE")}>
                <CheckCircle className="h-3.5 w-3.5 mr-1" />
                Setujui
              </Button>
            </>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4 items-start">
        {/* ── Read-only RJSF preview ──────────────────────────── */}
        <Card>
          <CardContent className="p-5">
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-3 flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Data Submission (read-only)
            </p>
            {tplQ.isLoading ? (
              <div className="flex justify-center py-8">
                <Spinner size="sm" showDots={false} />
              </div>
            ) : (
              <div className="form-rjsf">
                <Form
                  schema={schema}
                  uiSchema={uiSchema}
                  validator={validator}
                  formData={submission.answers ?? {}}
                  readonly
                  disabled
                >
                  <></>
                </Form>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── Side: approval timeline ─────────────────────────── */}
        <Card>
          <CardContent className="p-5">
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-3 flex items-center gap-2">
              <ListTree className="h-4 w-4" />
              Alur Approval
            </p>
            <div className="space-y-2">
              {(tpl?.approval_flows ?? [])
                .slice()
                .sort((a: { ordinal: number }, b: { ordinal: number }) => a.ordinal - b.ordinal)
                .map((f: { approval_flow_id: string; ordinal: number; mode: string }) => {
                  const done = f.ordinal < submission.current_step
                  const isCurrent = f.ordinal === submission.current_step
                  return (
                    <div
                      key={f.approval_flow_id}
                      className={cn(
                        "rounded-md border p-2.5 text-xs",
                        done
                          ? "border-green-200 bg-green-50/40 dark:border-green-900/50 dark:bg-green-950/20"
                          : isCurrent
                            ? "border-amber-300 bg-amber-50/40 dark:border-amber-900/50 dark:bg-amber-950/20"
                            : "border-zinc-200 dark:border-zinc-800",
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="secondary"
                          className="text-[10px] font-mono"
                        >
                          #{f.ordinal}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          {f.mode}
                        </Badge>
                        {done && (
                          <CheckCircle className="h-3 w-3 text-green-600 ml-auto" />
                        )}
                        {isCurrent && (
                          <Clock className="h-3 w-3 text-amber-600 ml-auto" />
                        )}
                      </div>
                      <p className="mt-1.5 text-[10px] text-zinc-500 font-mono">
                        {f.approval_flow_id}
                      </p>
                    </div>
                  )
                })}
              {(!tpl?.approval_flows || tpl.approval_flows.length === 0) && (
                <p className="text-xs text-zinc-400 italic">
                  Form ini tidak memiliki alur approval.
                </p>
              )}
            </div>

            {submission.finalized_at && (
              <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                <p className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">
                  Diselesaikan
                </p>
                <p className="text-xs">{formatUnix(submission.finalized_at)}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Decide dialog */}
      <Dialog open={decideOpen} onOpenChange={setDecideOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {decideAction === "APPROVE"
                ? "Setujui Submission"
                : decideAction === "REJECT"
                  ? "Tolak Submission"
                  : "Minta Perubahan"}
            </DialogTitle>
            <DialogDescription>
              {decideAction === "APPROVE"
                ? "Submission akan pindah ke step berikutnya atau ke state approved."
                : decideAction === "REJECT"
                  ? "Submission akan ditandai ditolak dan tidak dapat diproses lebih lanjut."
                  : "Pemohon akan menerima notifikasi untuk melakukan perubahan."}
            </DialogDescription>
          </DialogHeader>
          <div>
            <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Catatan (opsional)
            </label>
            <textarea
              className="mt-1 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary resize-y"
              rows={3}
              value={decideNotes}
              onChange={(e) => setDecideNotes(e.target.value)}
              placeholder="Tambahkan komentar..."
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDecideOpen(false)}>
              Batal
            </Button>
            <Button
              onClick={submitDecide}
              disabled={decideMut.isPending}
              variant={
                decideAction === "APPROVE"
                  ? "default"
                  : decideAction === "REJECT"
                    ? "destructive"
                    : "outline"
              }
            >
              {decideMut.isPending ? "Menyimpan..." : "Konfirmasi"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
