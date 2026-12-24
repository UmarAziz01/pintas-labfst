import { Handshake } from "lucide-react"
import { useReveal } from "@/hooks/useReveal"
import { MITRA } from "@/features/landing/data/siteContent"
import { labData } from "@/features/landing/data/labStructure"

export function PartnersSection() {
  const ref = useReveal<HTMLDivElement>()
  const codes = labData.labUnits.map((u) => u.code)

  return (
    <section id="mitra" className="scroll-mt-24 space-y-5">
      <div className="text-center">
        <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
          <Handshake className="h-3.5 w-3.5" /> Profil Mitra Kami
        </div>
        <h2 className="mt-3 text-lg sm:text-xl md:text-2xl font-bold">
          Kolaborasi bersama mitra <span className="text-brand-gradient">terpercaya</span>
        </h2>
        <p className="mx-auto mt-2 max-w-2xl text-xs md:text-sm text-muted-foreground leading-relaxed">
          Kolaborasi dengan mitra dalam bidang pendidikan, penelitian, pengujian, dan pemberdayaan
          masyarakat.
        </p>
      </div>

      <div ref={ref} className="reveal grid grid-cols-2 gap-4 lg:grid-cols-4">
        {MITRA.map((m) => (
          <div
            key={m.name}
            className="group flex h-36 items-center justify-center overflow-hidden rounded-2xl border bg-white p-4 shadow-sm transition duration-300 hover:-translate-y-1 hover:border-blue-500/50 hover:shadow-lg dark:bg-zinc-900/60"
          >
            <img
              src={m.logo}
              alt={`Logo ${m.name}`}
              loading="lazy"
              onError={(e) => {
                e.currentTarget.style.display = "none"
              }}
              className="max-h-24 w-full object-contain opacity-70 grayscale transition duration-300 group-hover:opacity-100 group-hover:grayscale-0"
            />
          </div>
        ))}
      </div>

      {/* Marquee unit laboratorium */}
      {/* <div className="relative overflow-hidden rounded-2xl border bg-slate-900 py-3 text-white">
        <div className="absolute inset-0 bg-lab-grid opacity-10" />
        <div className="relative flex w-max animate-lab-marquee gap-8 whitespace-nowrap">
          {[...codes, ...codes].map((code, i) => (
            <span key={`${code}-${i}`} className="flex items-center gap-2 text-xs font-mono text-blue-200/80">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
              {code}
            </span>
          ))}
        </div>
      </div> */}
    </section>
  )
}
