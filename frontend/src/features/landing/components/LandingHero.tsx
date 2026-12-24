import { Link } from "react-router-dom"
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  FileCheck2,
  Search,
  Send,
  Sparkles,
} from "lucide-react"
import { labData } from "@/features/landing/data/labStructure"
import { EXTERNAL_SERVICES, INTERNAL_SERVICES } from "@/features/landing/data/pintasLandingData"
import { CountUpNumber } from "@/features/landing/components/CountUpNumber"

interface LandingHeroProps {
  query: string
  onQueryChange: (value: string) => void
  matchCount: number
}

export function LandingHero({ query, onQueryChange, matchCount }: LandingHeroProps) {
  const totalAslab = labData.labUnits.reduce(
    (sum, unit) => sum + unit.subLabs.reduce((s, sub) => s + sub.aslab.length, 0),
    0,
  )
  const totalServices = INTERNAL_SERVICES.length + EXTERNAL_SERVICES.length

  const stats = [
    { label: "Unit Laboratorium", value: labData.meta.totalLabUnits },
    { label: "Sub-Laboratorium", value: labData.meta.totalSubLabs },
    { label: "Asisten Laboratorium", value: totalAslab },
    { label: "Jenis Layanan", value: totalServices },
  ]

  return (
    <section className="relative overflow-hidden bg-slate-950 text-white">
      {/* Lapisan latar: gradien + pola grid + blob beranimasi */}
      <div className="absolute inset-0 bg-gradient-to-br from-blue-950 via-slate-950 to-indigo-950" />
      <div className="absolute inset-0 bg-lab-grid opacity-20" />
      <div className="absolute -top-32 -left-24 h-80 w-80 rounded-full bg-blue-500/30 blur-3xl animate-lab-drift" />
      <div
        className="absolute top-24 -right-20 h-96 w-96 rounded-full bg-indigo-500/25 blur-3xl animate-lab-drift"
        style={{ animationDelay: "-7s" }}
      />
      <div
        className="absolute -bottom-24 left-1/4 h-72 w-72 rounded-full bg-cyan-400/20 blur-3xl animate-lab-drift"
        style={{ animationDelay: "-13s" }}
      />
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-slate-950 to-transparent" />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 pt-12 pb-16 md:pt-20 md:pb-24">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-[11px] font-medium text-blue-100 backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
              Laboratorium Fakultas Sains dan Teknologi — UIN Sunan Ampel Surabaya
            </div>

            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight leading-[1.12]">
              Layanan Laboratorium <span className="text-brand-gradient">Terpadu</span> untuk
              Pendidikan, Penelitian, dan Pengabdian
            </h1>

            <p className="text-sm md:text-base text-blue-100/80 leading-relaxed max-w-2xl">
              Satu portal untuk pengajuan izin, peminjaman ruang dan peralatan, pengujian sampel,
              hingga jadwal laboratorium — memberikan layanan yang profesional, berkualitas, dan
              mudah diakses.
            </p>

            {/* Pencarian layanan */}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                document.getElementById("layanan")?.scrollIntoView({ behavior: "smooth", block: "start" })
              }}
              className="relative w-full max-w-xl"
            >
              <Search className="h-4 w-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Cari layanan, mis. Praktikum, Pengujian..."
                aria-label="Cari layanan laboratorium"
                className="w-full h-12 pl-11 pr-4 rounded-xl border border-white/15 bg-white/10 text-sm text-white placeholder:text-slate-400 backdrop-blur-sm outline-none transition focus:border-blue-400/60 focus:bg-white/15 focus:ring-4 focus:ring-blue-500/20"
              />
              {query.trim() && (
                <div className="mt-2 text-[11px] text-blue-200/80">
                  {matchCount} layanan cocok dengan &ldquo;{query.trim()}&rdquo; — tekan Enter untuk melihat.
                </div>
              )}
            </form>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <Link
                to="/forms"
                className="lab-sheen inline-flex h-auto min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-blue-900/40 transition hover:bg-blue-500"
              >
                <Send className="h-4 w-4" /> Ajukan Pengajuan
              </Link>
              <Link
                to="/public/track"
                className="inline-flex h-auto min-h-11 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <Search className="h-4 w-4" /> Cek Status Tiket
              </Link>
              <Link
                to="/public/calendar"
                className="inline-flex h-auto min-h-11 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <Calendar className="h-4 w-4" /> Kalender Ruang
              </Link>
              <Link
                to="/verify"
                className="inline-flex h-auto min-h-11 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <FileCheck2 className="h-4 w-4" /> Cek Surat QR
              </Link>
            </div>
          </div>

          {/* Kartu ringkasan */}
          <div className="lg:col-span-5">
            <div className="grid grid-cols-2 gap-3">
              {stats.map((s) => (
                <div
                  key={s.label}
                  className="rounded-2xl border border-white/15 bg-white/[0.07] p-4 backdrop-blur-md transition hover:border-blue-400/40 hover:bg-white/10"
                >
                  <div className="text-2xl md:text-3xl font-bold text-white tabular-nums">
                    <CountUpNumber value={s.value} />
                  </div>
                  <div className="mt-1 text-[11px] font-medium uppercase tracking-wide text-blue-200/80">
                    {s.label}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur-md">
              <div className="flex items-start gap-3">
                <span className="relative mt-1 inline-flex h-2.5 w-2.5 shrink-0">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 animate-lab-pulse-ring" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
                </span>
                <div className="text-xs leading-relaxed text-blue-100/85">
                  <strong className="text-white">Layanan aktif setiap hari kerja</strong> — pengajuan
                  online, notifikasi status real-time, dan verifikasi dokumen ber-QR.
                </div>
              </div>
              <Link
                to="/struktur"
                className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:underline"
              >
                Jelajahi struktur laboratorium <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>

        <a
          href="#layanan"
          className="mt-12 hidden items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] text-blue-200/70 transition hover:text-white md:inline-flex"
        >
          <ChevronDown className="h-4 w-4 animate-bounce" /> Gulir ke bawah
        </a>
      </div>
    </section>
  )
}
