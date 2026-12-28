import { Quote } from "lucide-react"
import { useReveal } from "@/hooks/useReveal"
import { useLandingContent } from "@/features/landing/api/useLandingContent"

export function KalabGreeting() {
  const ref = useReveal<HTMLDivElement>()
  const { content } = useLandingContent()
  const { kalab } = content

  return (
    <section id="sambutan" className="scroll-mt-24">
      <div
        ref={ref}
        className="reveal relative overflow-hidden rounded-3xl border bg-white p-5 sm:p-8 md:p-10 shadow-sm dark:bg-zinc-900/60"
      >
        {/* Aksen latar */}
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blue-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-indigo-500/10 blur-3xl" />

        <div className="relative grid gap-8 lg:grid-cols-12 lg:gap-12 items-center">
          {/* Foto Kepala Laboratorium */}
          <div className="lg:col-span-4">
            <div className="relative mx-auto w-full max-w-[280px]">
              <div className="absolute -inset-3 rounded-3xl " />
              <div className="relative overflow-hidden rounded-2xl border border-blue-500/20 bg-slate-100 shadow-xl">
                <img
                  src={kalab.photo}
                  alt={`${kalab.name} — ${kalab.role}`}
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = "none"
                  }}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 to-transparent p-4">
                  <div className="text-sm font-bold text-white">{kalab.name}</div>
                  <div className="text-[11px] text-blue-200">{kalab.role}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Isi sambutan */}
          <div className="lg:col-span-8">
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              <Quote className="h-3.5 w-3.5" /> Sambutan Kepala Laboratorium
            </div>

            <h2 className="mt-4 text-xl sm:text-2xl md:text-3xl font-bold leading-tight">
              Bersama kami hadirkan layanan laboratorium yang professional{" "}
              {/* <span className="text-brand-gradient">profesional</span> */}
            </h2>

            <div className="mt-4 space-y-3 text-sm leading-relaxed text-muted-foreground">
              {kalab.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-4 border-t pt-5">
              <div>
                <div className="text-sm font-bold">{kalab.name}</div>
                <div className="text-xs text-muted-foreground">
                  {kalab.role} — {kalab.faculty}
                </div>
              </div>
              <div className="h-8 w-px bg-border" />
              <div className="text-xs text-muted-foreground">
                UIN Sunan Ampel Surabaya
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
