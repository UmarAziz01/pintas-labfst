import { ExternalLink, Loader2, X } from "lucide-react"

export interface LaunchTarget {
  title: string
  subtitle?: string
  href: string
}

interface LaunchOverlayProps {
  target: LaunchTarget | null
  onCancel: () => void
}

/**
 * Animasi transisi saat pengguna membuka / diarahkan ke halaman tujuan.
 * Overlay gelap + panel kaca dengan progress bar, lalu aksi navigasi dijalankan.
 */
export default function LaunchOverlay({ target, onCancel }: LaunchOverlayProps) {
  if (!target) return null

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center px-6">
      <button
        type="button"
        aria-label="Batalkan"
        onClick={onCancel}
        className="absolute inset-0 cursor-default bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200"
      />

      <div className="relative w-full max-w-sm animate-in zoom-in-95 fade-in duration-300">
        <div className="relative overflow-hidden rounded-[26px] border border-white/25 bg-gradient-to-b from-white/20 via-white/10 to-white/5 p-7 text-center shadow-2xl shadow-black/60 backdrop-blur-2xl">
          <div className="pointer-events-none absolute -top-16 left-1/2 h-40 w-64 -translate-x-1/2 rounded-full bg-cyan-400/25 blur-3xl" />

          <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
            <span className="absolute inset-0 animate-lab-pulse-ring rounded-full border border-cyan-300/60" />
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md">
              <Loader2 className="h-6 w-6 animate-spin" />
            </span>
          </div>

          <h2 className="relative mt-4 text-sm font-semibold tracking-wide text-white sm:text-base">
            {target.title}
          </h2>
          <p className="relative mt-1 text-xs text-blue-100/80">
            {target.subtitle ?? "Membuka halaman tujuan..."}
          </p>

          <div className="relative mt-5 h-1 w-full overflow-hidden rounded-full bg-white/15">
            <span className="animate-lab-launch-bar block h-full w-full origin-left rounded-full bg-gradient-to-r from-cyan-300 via-sky-300 to-blue-400" />
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="relative mt-5 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-[11px] font-medium text-white/90 transition-colors hover:bg-white/20"
          >
            <X className="h-3 w-3" />
            Batalkan
          </button>
        </div>

        <span className="pointer-events-none absolute -right-1 -top-1 flex h-7 w-7 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white/80 backdrop-blur-md">
          <ExternalLink className="h-3.5 w-3.5" />
        </span>
      </div>
    </div>
  )
}
