import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { Spinner } from "@/components/Spinner"
import { kioskIpc } from "@/api/kioskClient"
import type { KioskPCInfo } from "@/api/types"

type Step = "login" | "checking_surat" | "unauthorized"

const KIOSK_PC_ID = (import.meta.env.VITE_KIOSK_PC_ID as string | undefined) ?? ""
const KIOSK_LAB_ID = (import.meta.env.VITE_KIOSK_LAB_ID as string | undefined) ?? ""

export default function KioskLoginPage() {
  const [step, setStep] = useState<Step>("login")
  const [nim, setNim] = useState("")
  const [password, setPassword] = useState("")
  const [loginError, setLoginError] = useState<string | null>(null)
  const [suratReason, setSuratReason] = useState<string>("")
  const [countdown, setCountdown] = useState(5)
  const [pcInfo] = useState<KioskPCInfo | null>(null)
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Cleanup countdown on unmount
  useEffect(() => {
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current)
    }
  }, [])

  // Countdown redirect
  useEffect(() => {
    if (step !== "unauthorized") return
    countdownRef.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          clearInterval(countdownRef.current!)
          setStep("login")
          setNim("")
          setPassword("")
          setLoginError(null)
          setSuratReason("")
          return 5
        }
        return c - 1
      })
    }, 1_000)
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current)
    }
  }, [step])

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoginError(null)

    // Step 1: authenticate via daemon IPC relay
    setStep("checking_surat")
    let ipcRes
    try {
      ipcRes = await kioskIpc.login(nim.trim(), password, KIOSK_PC_ID || undefined)
    } catch {
      setLoginError("Tidak dapat terhubung ke daemon. Pastikan layanan watchdog aktif.")
      setStep("login")
      return
    }

    if (!ipcRes.success) {
      setLoginError(ipcRes.message ?? "Login gagal. NIM atau password salah.")
      setStep("login")
      return
    }

    const { access_token, user } = ipcRes.data!
    // Store token in sessionStorage for kiosk use
    sessionStorage.setItem("kiosk_access_token", access_token)
    sessionStorage.setItem("kiosk_user", JSON.stringify(user))

    // Step 2: check active surat
    const labId = KIOSK_LAB_ID || (pcInfo?.laboratory_id ?? "")
    if (!labId) {
      setLoginError("Lab ID belum dikonfigurasi untuk kiosk ini.")
      setStep("login")
      return
    }

    let suratRes
    try {
      suratRes = await kioskIpc.checkSurat(
        access_token,
        KIOSK_PC_ID || (pcInfo?.pc_id ?? ""),
        labId,
      )
    } catch {
      setLoginError("Tidak dapat terhubung untuk verifikasi surat.")
      setStep("login")
      return
    }

    if (suratRes.success && suratRes.data?.valid) {
      // Authorized — redirect to dashboard
      window.location.href = "/dashboard"
      return
    }

    // Unauthorized — show banner + countdown
    setSuratReason(
      suratRes.data?.reason === "no_active_surat"
        ? "Anda belum memiliki surat peminjaman aktif untuk lab ini."
        : "Surat peminjaman Anda tidak valid atau sudah expired.",
    )
    setCountdown(5)
    setStep("unauthorized")
  }

  function handleOpenSuratApplication() {
    window.open("/letters/create", "_blank")
  }

  const now = new Date()
  const serverTimeStr = now.toLocaleTimeString("id-ID")

  return (
    <div className="w-full max-w-md px-4">
      {/* Kiosk header */}
      <div className="text-center mb-8">
        <div className="text-2xl font-bold text-slate-100 tracking-tight">
          One Gate Lab
        </div>
        <div className="text-slate-500 text-sm mt-1">
          Kiosk Akses Lab
        </div>
        {pcInfo && (
          <div className="mt-2 text-xs text-slate-600">
            {pcInfo.hostname} &bull; Server: {serverTimeStr}
          </div>
        )}
      </div>

      {/* Unauthorized banner */}
      {step === "unauthorized" && (
        <div className="mb-6 rounded-xl border border-red-800 bg-red-950/60 p-4 text-red-300">
          <div className="flex items-start gap-3">
            <svg className="mt-0.5 shrink-0 w-5 h-5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-red-200">Akses Ditolak</p>
              <p className="mt-1 text-sm text-red-300/80">{suratReason}</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3 border-red-700 text-red-300 hover:bg-red-900/40 hover:text-red-200"
                onClick={handleOpenSuratApplication}
              >
                Buat Pengajuan Surat
              </Button>
            </div>
            <div className="shrink-0 text-3xl font-bold text-red-400 tabular-nums">
              {countdown}
            </div>
          </div>
          {/* Progress bar */}
          <div className="mt-3 h-1 w-full rounded-full bg-red-950 overflow-hidden">
            <div
              className="h-full bg-red-500 transition-all duration-1000 ease-linear"
              style={{ width: `${(countdown / 5) * 100}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-red-400/60 text-right">
            Mengalihkan ke login dalam {countdown} detik...
          </p>
        </div>
      )}

      {/* Login card */}
      <Card className="bg-slate-900/80 border-slate-800 p-8">
        <form onSubmit={handleLogin} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="nim" className="text-slate-300">
              NIM / Username
            </Label>
            <Input
              id="nim"
              type="text"
              autoComplete="username"
              placeholder="Masukkan NIM Anda"
              value={nim}
              onChange={(e) => setNim(e.target.value)}
              disabled={step === "checking_surat"}
              className="bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-600 focus-visible:ring-slate-600"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password" className="text-slate-300">
              Password
            </Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="Masukkan password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={step === "checking_surat"}
              className="bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-600 focus-visible:ring-slate-600"
              required
            />
          </div>

          {loginError && (
            <div className="rounded-lg bg-red-950/60 border border-red-900 px-4 py-2.5 text-sm text-red-300">
              {loginError}
            </div>
          )}

          <Button
            type="submit"
            disabled={step === "checking_surat"}
            className="w-full bg-slate-100 text-slate-900 hover:bg-slate-200 font-semibold"
          >
            {step === "checking_surat" ? (
              <span className="flex items-center gap-2">
                <Spinner size="sm" /> Memverifikasi...
              </span>
            ) : (
              "Masuk"
            )}
          </Button>
        </form>
      </Card>

      <p className="mt-6 text-center text-xs text-slate-700">
        Hubungi administrator lab jika mengalami kesulitan.
      </p>
    </div>
  )
}
