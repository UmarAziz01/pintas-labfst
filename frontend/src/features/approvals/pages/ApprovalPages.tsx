/**
 * @features/approvals/pages/ApprovalPages
 *
 * Dua halaman untuk modul persetujuan berjenjang:
 *
 * - `ApprovalInboxPage` — kotak masuk tugas yang menunggu keputusan saya
 *   (approve / reject / return) beserta daftar permintaan yang sedang berjalan.
 * - `ApprovalFlowsPage` — konfigurasi template alur persetujuan: buat, ubah,
 *   hapus alur beserta langkah-langkahnya.
 *
 * Data diambil dari `features/approvals/api/useApprovals` (prefix backend
 * `/api/v1/approvals`).
 */

import { useMemo, useState } from "react"
import {
  CheckSquare,
  Clock,
  GitBranch,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Undo2,
} from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { hasPermission } from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import {
  APPROVAL_DECISION_LABEL,
  APPROVAL_REQUEST_STATUS_LABEL,
  APPROVAL_TASK_STATUS_LABEL,
  APPROVER_TYPE_LABEL,
  APPROVER_TYPE_OPTIONS,
  approvalContextTitle,
  useApprovalFlow,
  useApprovalFlows,
  useApprovalInbox,
  useApprovalRequest,
  useApprovalRequests,
  useCreateApprovalFlow,
  useDeleteApprovalFlow,
  useDecideApprovalTask,
  useUpdateApprovalFlow,
  type ApprovalDecision,
  type ApprovalFlow,
  type ApprovalFlowStep,
  type ApprovalRequest,
  type ApprovalRequestStatus,
  type ApprovalTaskStatus,
  type ApproverType,
} from "@/features/approvals/api/useApprovals"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

// ------------------------------------------------------------------- util

/** Format timestamp ISO menjadi waktu lokal Indonesia. */
function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "-"
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return "-"
  return date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })
}

/** Sisa waktu terhadap tenggat SLA (tidak ada teggat → "-"). */
function slaRemaining(dueAt: string | null | undefined): string {
  if (!dueAt) return "-"
  const due = new Date(dueAt).getTime()
  if (Number.isNaN(due)) return "-"
  const diffMinutes = Math.round((due - Date.now()) / 60000)
  if (diffMinutes < 0) return `Terlambat ${Math.abs(diffMinutes)} menit`
  if (diffMinutes < 60) return `${diffMinutes} menit lagi`
  const hours = Math.floor(diffMinutes / 60)
  return `${hours} jam ${diffMinutes % 60} menit lagi`
}

/** Apakah tenggat SLA sudah terlewati. */
function isOverdue(dueAt: string | null | undefined): boolean {
  if (!dueAt) return false
  const due = new Date(dueAt).getTime()
  if (Number.isNaN(due)) return false
  return due < Date.now()
}

type BadgeVariant = "default" | "secondary" | "destructive" | "outline" | "ghost"

/** Varian badge untuk status request. */
function requestStatusVariant(status: ApprovalRequestStatus): BadgeVariant {
  switch (status) {
    case "approved":
      return "default"
    case "pending":
      return "secondary"
    case "rejected":
      return "destructive"
    default:
      return "outline"
  }
}

/** Varian badge untuk status tugas. */
function taskStatusVariant(status: ApprovalTaskStatus): BadgeVariant {
  switch (status) {
    case "approved":
      return "default"
    case "pending":
      return "secondary"
    case "rejected":
      return "destructive"
    default:
      return "outline"
  }
}

/** Teks ringkas untuk approver sebuah tahap. */
function approverText(step: {
  approver_type: ApproverType
  approver_ref: string | null
  approver_role_code: string | null
}): string {
  const role = step.approver_role_code ?? step.approver_ref ?? "-"
  return `${APPROVER_TYPE_LABEL[step.approver_type]} · ${role}`
}

// --------------------------------------------------------- detail request

/** Panel detail request: langkah, tugas, dan timeline. */
function ApprovalRequestDetail({ requestId }: { requestId: string | null }) {
  const requestQ = useApprovalRequest(requestId)
  const request = requestQ.data

  const tasksByStep = useMemo(() => {
    const map = new Map<number, ApprovalTaskStatus[]>()
    for (const task of request?.tasks ?? []) {
      const list = map.get(task.step_order) ?? []
      list.push(task.status)
      map.set(task.step_order, list)
    }
    return map
  }, [request?.tasks])

  return (
    <div className="max-h-[70vh] overflow-y-auto pr-1">
      {requestQ.isLoading && (
        <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat detail permintaan...
        </p>
      )}

      {!requestQ.isLoading && !request && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Permintaan tidak ditemukan atau tidak dapat diakses.
        </p>
      )}

      {request && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Objek / Subjek
              </p>
              <p className="text-sm font-medium">
                {approvalContextTitle(request.context) ?? request.entity_id}
              </p>
              <p className="text-xs text-muted-foreground">
                {request.entity_type} · {request.entity_id}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Alur
              </p>
              <p className="text-sm font-medium">{request.flow_name ?? "-"}</p>
              <p className="text-xs text-muted-foreground">
                Dimulai {formatDateTime(request.started_at)}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Status
              </p>
              <Badge variant={requestStatusVariant(request.status)} className="mt-1">
                {APPROVAL_REQUEST_STATUS_LABEL[request.status]}
              </Badge>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Tenggat SLA
              </p>
              <p className="text-sm">{formatDateTime(request.due_at)}</p>
              <p className="text-xs text-muted-foreground">
                {slaRemaining(request.due_at)}
              </p>
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">Langkah Persetujuan</p>
            {request.steps.length === 0 ? (
              <p className="text-xs text-muted-foreground">Tidak ada langkah.</p>
            ) : (
              <ol className="space-y-1.5">
                {request.steps.map((step) => {
                  const statuses = tasksByStep.get(step.step_order) ?? []
                  const isCurrent = request.current_step_order === step.step_order
                  return (
                    <li
                      key={step.step_order}
                      className="flex items-start gap-3 rounded-lg border p-2.5"
                    >
                      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold">
                        {step.step_order}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">{step.name}</span>
                          {isCurrent && (
                            <Badge variant="secondary" className="text-[10px]">
                              Tahap berjalan
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {approverText(step)} · Kuorum {step.min_approvals}
                          {step.sla_hours ? ` · SLA ${step.sla_hours} jam` : ""}
                        </p>
                        {statuses.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {statuses.map((status, idx) => (
                              <Badge
                                key={`${step.step_order}-${idx}`}
                                variant={taskStatusVariant(status)}
                                className="text-[10px]"
                              >
                                {APPROVAL_TASK_STATUS_LABEL[status]}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">Riwayat</p>
            {request.timeline.length === 0 ? (
              <p className="text-xs text-muted-foreground">Belum ada riwayat.</p>
            ) : (
              <ul className="space-y-1.5">
                {request.timeline.map((event) => (
                  <li key={event.id} className="rounded-lg border p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{event.title}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {formatDateTime(event.created_at)}
                      </span>
                    </div>
                    {event.description ? (
                      <p className="text-xs text-muted-foreground">{event.description}</p>
                    ) : null}
                    <p className="text-[11px] text-muted-foreground">
                      oleh {event.actor_name ?? "-"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// --------------------------------------------------------------- inbox page

export function ApprovalInboxPage() {
  useDocumentTitle("Kotak Masuk Persetujuan")

  const permissions = useEffectivePermissions()
  const canListInbox = hasPermission(permissions, ["approval:inbox:list"])
  const canListRequests = hasPermission(permissions, ["approval:request:list"])
  const canDecide = hasPermission(permissions, ["approval:task:decide"])

  const inboxQ = useApprovalInbox({ enabled: canListInbox })
  const requestsQ = useApprovalRequests({
    status: "pending",
    perPage: 20,
    enabled: canListRequests,
  })
  const decide = useDecideApprovalTask()

  const [detailId, setDetailId] = useState<string | null>(null)
  const [noteDialog, setNoteDialog] = useState<{
    taskId: string
    decision: ApprovalDecision
  } | null>(null)
  const [note, setNote] = useState("")

  const items = inboxQ.data ?? []
  const running = requestsQ.data?.items ?? []

  const decideDirect = (taskId: string, decision: ApprovalDecision) => {
    decide.mutate({ taskId, decision, note: null })
  }

  const openNoteDialog = (taskId: string, decision: ApprovalDecision) => {
    setNote("")
    setNoteDialog({ taskId, decision })
  }

  const submitNote = () => {
    if (!noteDialog) return
    decide.mutate(
      {
        taskId: noteDialog.taskId,
        decision: noteDialog.decision,
        note: note.trim() || null,
      },
      { onSuccess: () => setNoteDialog(null) },
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Perlu Persetujuan Saya"
        subtitle="Daftar pengajuan yang menunggu keputusan Anda pada setiap tahap alur persetujuan."
        // icon={CheckSquare}
        actions={
          <Button variant="outline" onClick={() => void inboxQ.refetch()}>
            <RefreshCw className="h-4 w-4" />
            Muat Ulang
          </Button>
        }
      />

      {!canListInbox ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Anda tidak memiliki izin untuk melihat kotak masuk persetujuan.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Inbox Tugas Persetujuan</CardTitle>
            <CardDescription>
              Tugas berstatus menunggu pada tahap yang sedang berjalan.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {inboxQ.isLoading && (
              <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memuat tugas persetujuan...
              </p>
            )}

            {!inboxQ.isLoading && items.length === 0 && (
              <div className="py-10 text-center">
                <p className="text-sm font-medium">Tidak ada tugas menunggu</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Semua pengajuan yang memerlukan persetujuan Anda sudah diputuskan.
                </p>
              </div>
            )}

            {items.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-3">Objek / Subjek</th>
                      <th className="px-4 py-3">Alur &amp; Tahap</th>
                      <th className="px-4 py-3">Assignee</th>
                      <th className="px-4 py-3">SLA</th>
                      <th className="px-4 py-3 text-right">Keputusan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {items.map((item) => {
                      const title =
                        approvalContextTitle(item.request.context) ?? item.request.entity_id
                      const overdue = isOverdue(item.task.due_at)
                      return (
                        <tr
                          key={item.task.id}
                          className="cursor-pointer transition-colors hover:bg-muted/40"
                          onClick={() => setDetailId(item.request.id)}
                        >
                          <td className="max-w-xs px-4 py-3.5 align-top">
                            <div className="truncate text-sm font-medium">{title}</div>
                            <div className="text-xs text-muted-foreground">
                              {item.request.entity_type} · {item.request.entity_id}
                            </div>
                            {item.request.requester_name ? (
                              <div className="mt-0.5 text-[11px] text-muted-foreground">
                                Pemohon: {item.request.requester_name}
                              </div>
                            ) : null}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 align-top">
                            <div className="text-sm">
                              Tahap ke-{item.task.step_order}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {item.request.current_step_order
                                ? `Posisi sekarang: tahap ${item.request.current_step_order}`
                                : "-"}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 align-top">
                            <div className="text-sm">
                              {item.task.assignee_role_code ?? "Peran terbuka"}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {item.task.assignee_user_id
                                ? "Ditugaskan ke pengguna tertentu"
                                : "Dapat diambil pemegang peran"}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 align-top">
                            <div className="text-xs">{formatDateTime(item.task.due_at)}</div>
                            <div
                              className={`text-[11px] ${
                                overdue ? "font-medium text-rose-600" : "text-muted-foreground"
                              }`}
                            >
                              {slaRemaining(item.task.due_at)}
                            </div>
                          </td>
                          <td
                            className="whitespace-nowrap px-4 py-3.5 text-right align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex justify-end gap-1.5">
                              <Button
                                size="sm"
                                disabled={!canDecide || decide.isPending}
                                onClick={() => decideDirect(item.task.id, "approve")}
                              >
                                Setujui
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!canDecide || decide.isPending}
                                onClick={() => openNoteDialog(item.task.id, "reject")}
                              >
                                Tolak
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={!canDecide || decide.isPending}
                                onClick={() => openNoteDialog(item.task.id, "return")}
                              >
                                <Undo2 className="h-4 w-4" />
                                Kembalikan
                              </Button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {canListRequests && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Permintaan Sedang Berjalan</CardTitle>
            <CardDescription>
              Semua permintaan persetujuan yang masih berstatus menunggu.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {requestsQ.isLoading && (
              <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memuat permintaan...
              </p>
            )}

            {!requestsQ.isLoading && running.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Tidak ada permintaan yang sedang berjalan.
              </p>
            )}

            {running.length > 0 && (
              <ul className="divide-y">
                {running.map((request: ApprovalRequest) => (
                  <li
                    key={request.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {approvalContextTitle(request.context) ?? request.entity_id}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {request.flow_name ?? "Tanpa alur"} · {request.entity_type} ·{" "}
                        {request.entity_id}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right text-xs text-muted-foreground">
                        <div className="flex items-center justify-end gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {request.current_step_order
                            ? `Tahap ${request.current_step_order}`
                            : "-"}
                        </div>
                        <div>{slaRemaining(request.due_at)}</div>
                      </div>
                      <Badge variant={requestStatusVariant(request.status)}>
                        {APPROVAL_REQUEST_STATUS_LABEL[request.status]}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDetailId(request.id)}
                      >
                        Detail
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog
        open={Boolean(detailId)}
        onOpenChange={(open) => {
          if (!open) setDetailId(null)
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Detail Permintaan Persetujuan</DialogTitle>
            <DialogDescription>
              Langkah-langkah alur, status tugas approver, dan riwayat perubahan.
            </DialogDescription>
          </DialogHeader>
          <ApprovalRequestDetail requestId={detailId} />
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(noteDialog)}
        onOpenChange={(open) => {
          if (!open) setNoteDialog(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {noteDialog ? APPROVAL_DECISION_LABEL[noteDialog.decision] : ""}
            </DialogTitle>
            <DialogDescription>
              Catatan wajib diisi agar pemohon mengetahui alasan keputusan.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="approval-note">Catatan</Label>
            <Textarea
              id="approval-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              placeholder="Tuliskan alasan keputusan..."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNoteDialog(null)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={note.trim().length === 0 || decide.isPending}
              onClick={submitNote}
            >
              {decide.isPending ? "Menyimpan..." : "Kirim Keputusan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// -------------------------------------------------------------- flows page

interface StepDraft {
  key: string
  name: string
  approver_type: ApproverType
  approver_ref: string
  approver_role_code: string
  min_approvals: string
  sla_hours: string
  allow_return: boolean
}

function emptyStepDraft(index: number): StepDraft {
  return {
    key: `step-${index}-${Math.random().toString(36).slice(2, 8)}`,
    name: "",
    approver_type: "role_holder",
    approver_ref: "",
    approver_role_code: "",
    min_approvals: "1",
    sla_hours: "",
    allow_return: true,
  }
}

/** Dialog buat / ubah template alur beserta daftar langkah. */
function FlowFormDialog({
  open,
  onOpenChange,
  flow,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** `null` = mode buat alur baru. */
  flow: ApprovalFlow | null
}) {
  const create = useCreateApprovalFlow()
  const update = useUpdateApprovalFlow()
  const isEdit = flow !== null

  // Form di-reset dari nilai awal tiap kali dialog dibuka (parent memberi
  // `key` baru untuk target yang berbeda).
  const [name, setName] = useState(flow?.name ?? "")
  const [description, setDescription] = useState(flow?.description ?? "")
  const [entityType, setEntityType] = useState(flow?.entity_type ?? "")
  const [isActive, setIsActive] = useState(flow?.is_active ?? true)
  const [steps, setSteps] = useState<StepDraft[]>(flow ? [] : [emptyStepDraft(1)])

  const patchStep = (key: string, patch: Partial<StepDraft>) => {
    setSteps((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)))
  }

  const submit = () => {
    const payloadSteps = steps
      .filter((s) => s.name.trim().length > 0)
      .map((s) => ({
        name: s.name.trim(),
        approver_type: s.approver_type,
        approver_ref: s.approver_ref.trim() || null,
        approver_role_code: s.approver_role_code.trim() || null,
        min_approvals: Math.max(1, Number(s.min_approvals) || 1),
        sla_hours: s.sla_hours.trim() ? Number(s.sla_hours) : null,
        allow_return: s.allow_return,
      }))

    if (isEdit && flow) {
      update.mutate(
        {
          flowId: flow.id,
          input: {
            name: name.trim(),
            description: description.trim() || null,
            entity_type: entityType.trim(),
            is_active: isActive,
          },
        },
        { onSuccess: () => onOpenChange(false) },
      )
      return
    }

    create.mutate(
      {
        name: name.trim(),
        description: description.trim() || null,
        entity_type: entityType.trim(),
        is_active: isActive,
        steps: payloadSteps,
      },
      { onSuccess: () => onOpenChange(false) },
    )
  }

  const busy = create.isPending || update.isPending
  const valid = name.trim().length > 0 && entityType.trim().length > 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Ubah Alur Persetujuan" : "Buat Alur Persetujuan"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Perbarui nama, deskripsi, dan status aktif template alur."
              : "Tentukan template alur beserta tahap-tahap persetujuan yang dipakai."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="flow-name">Nama Alur</Label>
            <Input
              id="flow-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="mis. Persetujuan Surat Keluar"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="flow-entity-type">Jenis Entitas</Label>
            <Input
              id="flow-entity-type"
              value={entityType}
              onChange={(e) => setEntityType(e.target.value)}
              placeholder="mis. letter, booking, service_request"
            />
            <p className="text-[11px] text-muted-foreground">
              Kode jenis entitas yang memakai alur ini (huruf kecil, tanpa spasi).
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="flow-description">Deskripsi</Label>
            <Textarea
              id="flow-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Penjelasan singkat alur persetujuan."
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <Label htmlFor="flow-active">Alur Aktif</Label>
              <p className="text-[11px] text-muted-foreground">
                Alur nonaktif tidak bisa dipakai untuk memulai persetujuan baru.
              </p>
            </div>
            <Switch
              id="flow-active"
              checked={isActive}
              onCheckedChange={setIsActive}
            />
          </div>

          {!isEdit && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Tahap Persetujuan</Label>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSteps((prev) => [...prev, emptyStepDraft(prev.length + 1)])}
                >
                  <Plus className="h-4 w-4" />
                  Tambah Tahap
                </Button>
              </div>

              {steps.length === 0 && (
                <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                  Belum ada tahap. Alur tanpa tahap tidak dapat dipakai.
                </p>
              )}

              {steps.map((step, index) => (
                <div key={step.key} className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Tahap {index + 1}
                    </span>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Hapus tahap ${index + 1}`}
                      onClick={() =>
                        setSteps((prev) => prev.filter((s) => s.key !== step.key))
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={`${step.key}-name`}>Nama Tahap</Label>
                    <Input
                      id={`${step.key}-name`}
                      value={step.name}
                      onChange={(e) => patchStep(step.key, { name: e.target.value })}
                      placeholder="mis. Verifikasi Kepala Lab"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor={`${step.key}-approver-type`}>Jenis Approver</Label>
                      <OptionSelect
                        id={`${step.key}-approver-type`}
                        value={step.approver_type}
                        onChange={(v) =>
                          patchStep(step.key, { approver_type: v as ApproverType })
                        }
                        options={APPROVER_TYPE_OPTIONS}
                        aria-label="Jenis approver"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${step.key}-role`}>Kode Peran</Label>
                      <Input
                        id={`${step.key}-role`}
                        value={step.approver_role_code}
                        onChange={(e) =>
                          patchStep(step.key, { approver_role_code: e.target.value })
                        }
                        placeholder="mis. KEPALA_LAB"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${step.key}-ref`}>Referensi Approver</Label>
                      <Input
                        id={`${step.key}-ref`}
                        value={step.approver_ref}
                        onChange={(e) => patchStep(step.key, { approver_ref: e.target.value })}
                        placeholder="UUID pengguna atau unit"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${step.key}-min`}>Kuorum Minimal</Label>
                      <Input
                        id={`${step.key}-min`}
                        type="number"
                        min={1}
                        value={step.min_approvals}
                        onChange={(e) => patchStep(step.key, { min_approvals: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${step.key}-sla`}>SLA (jam)</Label>
                      <Input
                        id={`${step.key}-sla`}
                        type="number"
                        min={1}
                        value={step.sla_hours}
                        onChange={(e) => patchStep(step.key, { sla_hours: e.target.value })}
                        placeholder="mis. 24"
                      />
                    </div>
                    <div className="flex items-end justify-between rounded-lg border p-2.5">
                      <Label htmlFor={`${step.key}-return`}>Boleh Dikembalikan</Label>
                      <Switch
                        id={`${step.key}-return`}
                        checked={step.allow_return}
                        onCheckedChange={(checked) =>
                          patchStep(step.key, { allow_return: checked })
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button disabled={!valid || busy} onClick={submit}>
            {busy ? "Menyimpan..." : isEdit ? "Simpan Perubahan" : "Buat Alur"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Daftar read-only langkah-langkah sebuah alur. */
function FlowStepsPanel({ flowId }: { flowId: string }) {
  const flowQ = useApprovalFlow(flowId)
  const steps: ApprovalFlowStep[] = flowQ.data?.steps ?? []

  if (flowQ.isLoading) {
    return (
      <p className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Memuat langkah...
      </p>
    )
  }

  if (steps.length === 0) {
    return (
      <p className="py-3 text-xs text-muted-foreground">
        Belum ada tahap pada alur ini.
      </p>
    )
  }

  return (
    <ol className="space-y-1.5">
      {steps.map((step) => (
        <li key={step.id} className="rounded-lg border p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex size-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold">
              {step.step_order}
            </span>
            <span className="text-sm font-medium">{step.name}</span>
            {step.allow_return ? null : (
              <Badge variant="outline" className="text-[10px]">
                Tidak bisa dikembalikan
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {approverText(step)} · Kuorum {step.min_approvals}
            {step.sla_hours ? ` · SLA ${step.sla_hours} jam` : " · Tanpa SLA"}
          </p>
        </li>
      ))}
    </ol>
  )
}

export function ApprovalFlowsPage() {
  useDocumentTitle("Alur Persetujuan")

  const permissions = useEffectivePermissions()
  const canManage = hasPermission(permissions, ["approval:flow:manage"])

  const flowsQ = useApprovalFlows({ includeInactive: true })
  const deleteFlow = useDeleteApprovalFlow()

  const [formOpen, setFormOpen] = useState(false)
  const [editingFlow, setEditingFlow] = useState<ApprovalFlow | null>(null)
  const [deletingFlow, setDeletingFlow] = useState<ApprovalFlow | null>(null)
  const [expandedFlowId, setExpandedFlowId] = useState<string | null>(null)

  const flows = flowsQ.data ?? []

  const openCreate = () => {
    setEditingFlow(null)
    setFormOpen(true)
  }

  const openEdit = (flow: ApprovalFlow) => {
    setEditingFlow(flow)
    setFormOpen(true)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Konfigurasi Alur Persetujuan"
        subtitle="Susun template langkah persetujuan berjenjang, aturan approver, dan tenggat SLA."
        // icon={GitBranch}
        actions={
          canManage ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Alur Baru
            </Button>
          ) : null
        }
      />

      {flowsQ.isLoading && (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Memuat template alur...
          </CardContent>
        </Card>
      )}

      {!flowsQ.isLoading && flows.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-sm font-medium">Belum ada template alur</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Buat alur pertama agar pengajuan bisa berjalan berjenjang.
            </p>
            {canManage ? (
              <Button className="mt-4" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Alur Baru
              </Button>
            ) : null}
          </CardContent>
        </Card>
      )}

      {flows.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {flows.map((flow) => (
            <Card key={flow.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                      {flow.name}
                      {flow.is_active ? (
                        <Badge variant="default" className="text-[10px]">
                          Aktif
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px]">
                          Nonaktif
                        </Badge>
                      )}
                    </CardTitle>
                    <CardDescription className="mt-1">
                      {flow.description || "Tanpa deskripsi."}
                    </CardDescription>
                  </div>
                  {canManage ? (
                    <div className="flex shrink-0 gap-1">
                      <Button
                        size="icon-sm"
                        variant="outline"
                        aria-label={`Ubah alur ${flow.name}`}
                        onClick={() => openEdit(flow)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="destructive"
                        aria-label={`Hapus alur ${flow.name}`}
                        onClick={() => setDeletingFlow(flow)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="secondary" className="uppercase">
                    {flow.entity_type}
                  </Badge>
                  <span>
                    {flow.steps.length} tahap · kuorum total{" "}
                    {flow.steps.reduce((sum, s) => sum + s.min_approvals, 0)}
                  </span>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setExpandedFlowId((prev) => (prev === flow.id ? null : flow.id))
                  }
                >
                  {expandedFlowId === flow.id ? "Sembunyikan Tahap" : "Lihat Tahap"}
                </Button>

                {expandedFlowId === flow.id && <FlowStepsPanel flowId={flow.id} />}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <FlowFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) setEditingFlow(null)
        }}
        flow={editingFlow}
      />

      <Dialog
        open={Boolean(deletingFlow)}
        onOpenChange={(open) => {
          if (!open) setDeletingFlow(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hapus Alur Persetujuan</DialogTitle>
            <DialogDescription>
              Alur "{deletingFlow?.name}" akan dinonaktifkan. Permintaan yang sedang
              berjalan tetap memakai snapshot alur, jadi tidak rusak.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingFlow(null)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={deleteFlow.isPending}
              onClick={() => {
                if (!deletingFlow) return
                deleteFlow.mutate(deletingFlow.id, {
                  onSuccess: () => setDeletingFlow(null),
                })
              }}
            >
              {deleteFlow.isPending ? "Menghapus..." : "Hapus Alur"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
