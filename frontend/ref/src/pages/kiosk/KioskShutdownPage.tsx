import { useEffect, useRef, useState } from "react"
import { kioskIpc } from "@/api/kioskClient"

interface KioskShutdownPageProps {
  /** Reason shown on screen: "inactivity" | "admin" | "manual" */
  reason?: string
  /** Countdown in seconds before shutdown */
  countdown?: number
}

const DEFAULT_COUNTDOWN = 60

const REASON_LABELS: Record<string, string> = {
  inactivity: "Tidak ada aktivitas dalam 2 jam",
  admin: "Shutdown dipicu oleh administrator",
  manual: "Shutdown manual",
}

export default function KioskShutdownPage({
  reason = "manual",
  countdown = DEFAULT_COUNTDOWN,
}: KioskShutdownPageProps) {
  const [remaining, setRemaining] = useState(countdown)
  const [executing, setExecuting] = useState(false)
  const executedRef = useRef(false)
  const pcId = (import.meta.env.VITE_KIOSK_PC_ID as string | undefined) ?? ""

  useEffect(() => {
    if (remaining <= 0 || executedRef.current) return
    const id = setTimeout(() => setRemaining((r) => r - 1), 1_000)
    return () => clearTimeout(id)
  }, [remaining])

  // When countdown hits 0, execute shutdown
  useEffect(() => {
    if (remaining > 0 || executedRef.current || executing) return
    executedRef.current = true
    setExecuting(true)

    kioskIpc.execShutdown(pcId).catch((err) => {
      console.error("[KioskShutdown] execShutdown failed:", err)
    })
  }, [remaining, executing, pcId])

  const reasonLabel = REASON_LABELS[reason] ?? REASON_LABELS.manual
  const progressPct = (remaining / countdown) * 100

  return (
    <div className="w-full max-w-md px-4 text-center">
      {/* Icon */}
      <div className="mb-8 flex justify-center">
        <div className="rounded-full bg-red-950/60 border border-red-800 p-6">
          <svg className="w-16 h-16 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M9.75 9.75l4.5 4.5m0-4.5l-4.5 4.5M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707" />
          </svg>
        </div>
      </div>

      <h1 className="text-2xl font-bold text-slate-100 mb-2">
        PC akan Dimatikan
      </h1>
      <p className="text-slate-400 text-sm mb-1">{reasonLabel}</p>

      {/* Countdown */}
      <div className="mt-10 mb-8">
        <div className="text-7xl font-bold text-slate-100 tabular-nums leading-none">
          {remaining}
        </div>
        <div className="text-slate-500 text-sm mt-2">detik tersisa</div>
      </div>

      {/* Progress bar */}
      <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden">
        <div
          className="h-full bg-red-500 transition-all duration-1000 ease-linear"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Status */}
      {executing && (
        <div className="mt-8 rounded-lg border border-slate-800 bg-slate-900/80 px-6 py-4">
          <p className="text-slate-400 text-sm">
            Shut down sedang diproses oleh watchdog daemon...
          </p>
        </div>
      )}

      <p className="mt-8 text-xs text-slate-700">
        Watchdog daemon tetap aktif setelah PC dimatikan.
      </p>
    </div>
  )
}
