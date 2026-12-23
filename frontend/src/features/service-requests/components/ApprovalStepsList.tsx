import { CheckCircle2, CircleDashed, CircleSlash, Clock, Undo2, XCircle } from "lucide-react"
import type { ApprovalStep } from "@/features/service-requests/api/useServiceRequests"
import { formatDateTime } from "@/features/service-requests/lib/format"

/** Warna badge tiap status tahap alur persetujuan. */
const STEP_TONE: Record<string, string> = {
  approved: "bg-emerald-50 text-emerald-800 border border-emerald-200",
  rejected: "bg-rose-50 text-rose-800 border border-rose-200",
  returned: "bg-amber-50 text-amber-800 border border-amber-200",
  pending: "bg-amber-50 text-amber-800 border border-amber-200",
  skipped: "bg-zinc-100 text-zinc-600 border border-zinc-200",
  cancelled: "bg-zinc-100 text-zinc-600 border border-zinc-200",
  waiting: "bg-muted text-muted-foreground border border-border",
}

/** Ikon tiap status tahap alur persetujuan. */
const STEP_ICON = {
  approved: CheckCircle2,
  rejected: XCircle,
  returned: Undo2,
  pending: Clock,
  skipped: CircleSlash,
  cancelled: CircleSlash,
  waiting: CircleDashed,
}

/**
 * Daftar tahap alur persetujuan beserta approver dan statusnya.
 *
 * Tahap diambil dari alur yang benar-benar berjalan pada tiket, jadi
 * urutannya sama dengan konfigurasi admin di "Konfigurasi Alur Persetujuan".
 */
export function ApprovalStepsList({ steps }: { steps: ApprovalStep[] }) {
  if (!steps.length) return null
  return (
    <ol className="space-y-2">
      {steps.map((step) => {
        const Icon = STEP_ICON[step.status] ?? CircleDashed
        const tone = STEP_TONE[step.status] ?? STEP_TONE.waiting
        return (
          <li
            key={step.step_order}
            className="flex items-start gap-3 rounded-xl border bg-background p-3"
          >
            <Icon
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                step.status === "approved"
                  ? "text-emerald-600"
                  : step.status === "rejected"
                    ? "text-rose-600"
                    : step.status === "pending"
                      ? "text-amber-600"
                      : "text-muted-foreground"
              }`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold">
                  {step.step_order}. {step.name}
                </span>
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${tone}`}>
                  {step.status_label}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                {step.approver_label}
                {step.decided_at ? ` • ${formatDateTime(step.decided_at)}` : ""}
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
