import { CheckCircle2, Compass, Target } from "lucide-react"
import { useReveal } from "@/hooks/useReveal"
import { useLandingContent } from "@/features/landing/api/useLandingContent"

export function VisionMissionSection() {
  const ref = useReveal<HTMLDivElement>()
  const { content } = useLandingContent()
  const { vision, mission } = content

  return (
    <section id="visi-misi" className="scroll-mt-24">
      <div ref={ref} className="reveal grid gap-5 lg:grid-cols-5">
        {/* Visi */}
        <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-blue-700 via-blue-800 to-indigo-900 p-6 text-white shadow-lg md:p-7">
          <div className="pointer-events-none absolute inset-0 bg-lab-grid opacity-15" />
          <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-cyan-400/20 blur-2xl animate-lab-float" />
          <div className="relative">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
              <Target className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-lg font-bold">{vision.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-blue-50/90">{vision.text}</p>
          </div>
        </div>

        {/* Misi */}
        <div className="relative overflow-hidden rounded-2xl border bg-card p-6 shadow-sm md:p-7 lg:col-span-3">
          <div className="pointer-events-none absolute -bottom-20 -right-10 h-48 w-48 rounded-full bg-blue-500/10 blur-2xl" />
          <div className="relative">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              <Compass className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-lg font-bold">{mission.title}</h3>
            <ul className="mt-3 space-y-3">
              {mission.items.map((m) => (
                <li key={m} className="flex gap-2.5 text-sm leading-relaxed text-muted-foreground">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>{m}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Ringkasan angka */}
        <div className="grid gap-3 sm:grid-cols-3 lg:col-span-1 lg:grid-cols-1">
          {[
            { label: "Praktikum", value: "Terpadu", desc: "Modul, jadwal, dan presensi" },
            { label: "Penelitian", value: "Dosen & Mahasiswa", desc: "Ruang, alat, dan pendampingan" },
            { label: "Pengujian", value: "Sampel & Alat", desc: "Analisis, kalibrasi, hasil ber-QR" },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-500/40 hover:shadow-md"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                {item.label}
              </div>
              <div className="mt-1 text-sm font-bold">{item.value}</div>
              <div className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{item.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
