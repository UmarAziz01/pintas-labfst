import { useEffect } from "react"
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react"
import {
  labelFromStatus,
  useFeedbackStore,
  type FeedbackSeverity,
  type StatusToast,
} from "@/core/feedback/feedbackStore"
import { Spinner } from "@/components/Spinner"

const SEVERITY_STYLES: Record<
  FeedbackSeverity,
  { border: string; bg: string; icon: string; badge: string }
> = {
  success: {
    border: "border-emerald-500/30",
    bg: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    icon: "text-emerald-600 dark:text-emerald-400",
    badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  info: {
    border: "border-blue-500/30",
    bg: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
    icon: "text-blue-600 dark:text-blue-400",
    badge: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  },
  warning: {
    border: "border-amber-500/30",
    bg: "bg-amber-500/10 text-amber-800 dark:text-amber-300",
    icon: "text-amber-600 dark:text-amber-400",
    badge: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  },
  error: {
    border: "border-red-500/30",
    bg: "bg-red-500/10 text-red-700 dark:text-red-300",
    icon: "text-red-600 dark:text-red-400",
    badge: "bg-red-500/15 text-red-700 dark:text-red-300",
  },
}

function SeverityIcon({ severity, className }: { severity: FeedbackSeverity; className?: string }) {
  switch (severity) {
    case "success":
      return <CheckCircle2 className={className} />
    case "warning":
      return <AlertTriangle className={className} />
    case "error":
      return <XCircle className={className} />
    default:
      return <Info className={className} />
  }
}

export function BannerStack() {
  const { banners, dismissBanner } = useFeedbackStore()
  if (banners.length === 0) return null

  return (
    <div className="space-y-2 mb-4" role="region" aria-label="Banner informasi">
      {banners.map((b) => {
        const s = SEVERITY_STYLES[b.severity]
        return (
          <div
            key={b.id}
            className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm ${s.border} ${s.bg}`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <SeverityIcon severity={b.severity} className={`h-4 w-4 shrink-0 mt-0.5 ${s.icon}`} />
              <div className="min-w-0">
                <p className="font-semibold leading-snug">{b.title}</p>
                {b.message && <p className="text-xs opacity-90 mt-0.5">{b.message}</p>}
              </div>
            </div>
            {b.dismissible !== false && (
              <button
                type="button"
                onClick={() => dismissBanner(b.id)}
                className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                aria-label="Tutup banner"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

function ToastItem({ toast, onDismiss }: { toast: StatusToast; onDismiss: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, toast.severity === "error" ? 6500 : 4200)
    return () => clearTimeout(timer)
  }, [toast.id, toast.severity, onDismiss])

  const s = SEVERITY_STYLES[toast.severity]

  return (
    <div
      className={`pointer-events-auto rounded-xl border bg-card/95 backdrop-blur shadow-lg px-3.5 py-3 text-sm transition-all animate-in slide-in-from-top-2 fade-in ${s.border}`}
    >
      <div className="flex items-start gap-2.5">
        <SeverityIcon severity={toast.severity} className={`h-4 w-4 shrink-0 mt-0.5 ${s.icon}`} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {toast.statusCode !== undefined && (
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${s.badge}`}>
                {labelFromStatus(toast.statusCode)}
              </span>
            )}
            <p className="font-semibold text-xs text-foreground truncate">{toast.title}</p>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 break-words">{toast.message}</p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent shrink-0"
          aria-label="Tutup notifikasi"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

export function FeedbackOverlay() {
  const { toasts, dismissToast, loadingCount, loadingLabel } = useFeedbackStore()

  return (
    <>
      {toasts.length > 0 && (
        <div
          className="fixed top-4 right-4 z-[95] w-[min(380px,calc(100vw-2rem))] flex flex-col gap-2 pointer-events-none"
          aria-live="polite"
          aria-label="Popup status respon"
        >
          {toasts.map((t) => (
            <ToastItem key={t.id} toast={t} onDismiss={() => dismissToast(t.id)} />
          ))}
        </div>
      )}

      {loadingCount > 0 && (
        <div
          className="fixed inset-0 z-[100] bg-background/60 backdrop-blur-[2px] flex items-center justify-center"
          role="status"
          aria-live="assertive"
        >
          <div className="rounded-xl border bg-card px-6 py-4 shadow-xl flex items-center gap-3">
            <Spinner size="md" label={loadingLabel ?? "Memproses..."} />
          </div>
        </div>
      )}
    </>
  )
}
