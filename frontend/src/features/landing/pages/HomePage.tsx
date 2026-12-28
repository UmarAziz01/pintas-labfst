import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowRight,
  ArrowUp,
  Beaker,
  CalendarCheck,
  ClipboardCheck,
  FileSearch,
  FlaskConical,
  Microscope,
  PackageOpen,
  Stamp,
  TestTubes,
  Users,
} from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import { useReveal } from "@/hooks/useReveal"
import { Spinner } from "@/components/Spinner"
import { LandingHeader } from "@/features/landing/components/LandingHeader"
import { LandingHero } from "@/features/landing/components/LandingHero"
import { KalabGreeting } from "@/features/landing/components/KalabGreeting"
import { VisionMissionSection } from "@/features/landing/components/VisionMissionSection"
import { PartnersSection } from "@/features/landing/components/PartnersSection"
import { ContactSection } from "@/features/landing/components/ContactSection"
import { LabStructureSection } from "@/features/landing/components/LabStructureSection"
import { useLandingServices } from "@/features/landing/api/useLandingServices"
import { getApplyLink } from "@/features/landing/data/pintasLandingData"

type Audience = "all" | "internal" | "external"

const SERVICE_ICONS: Record<string, typeof FlaskConical> = {
  praktikum: FlaskConical,
  "penelitian-mahasiswa": Microscope,
  "penelitian-mahasiswa-kolektif": Microscope,
  "penelitian-dosen": Users,
  "peminjaman-alat-lapangan": PackageOpen,
  "peminjaman-ruang": CalendarCheck,
  "izin-lembur-individu": ClipboardCheck,
  "izin-lembur-kolektif": ClipboardCheck,
  "surat-bebas-tanggungan": Stamp,
  "praktikum-eksternal": Beaker,
  "penelitian-eksternal": TestTubes,
  pengujian: FileSearch,
  "peminjaman-alat-eksternal": PackageOpen,
}

export default function HomePage() {
  useDocumentTitle("Beranda Layanan — Pintas Lab FST")

  const [isInitialLoading, setIsInitialLoading] = useState(() => {
    const lastVisit = localStorage.getItem("pintas-home-last-visit")
    const twoHours = 2 * 60 * 60 * 1000

    return !lastVisit || Date.now() - Number(lastVisit) >= twoHours
  })
  const [audience, setAudience] = useState<Audience>("all")
  const [query, setQuery] = useState("")
  const [showTop, setShowTop] = useState(false)

  const servicesRef = useReveal<HTMLDivElement>()
  const { services: allServices } = useLandingServices()

  const internalCount = allServices.filter((s) => s.category === "Internal").length
  const externalCount = allServices.length - internalCount
  const totalCount = allServices.length

  // Tampilkan tombol kembali ke atas setelah scroll lebih dari 300px
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 300)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  // Simpan waktu terakhir user membuka halaman Home
  useEffect(() => {
    localStorage.setItem("pintas-home-last-visit", String(Date.now()))
  }, [])

  // Tampilkan loading selama 3 detik jika memenuhi kondisi
  useEffect(() => {
    if (!isInitialLoading) return

    const timer = window.setTimeout(() => {
      setIsInitialLoading(false)
    }, 3000)

    return () => window.clearTimeout(timer)
  }, [isInitialLoading])

  const services = useMemo(() => {
    const combined =
      audience === "internal"
        ? allServices.filter((s) => s.category === "Internal")
        : audience === "external"
          ? allServices.filter((s) => s.category === "Eksternal")
          : allServices

    const q = query.trim().toLowerCase()
    if (!q) return combined
    return combined.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.desc.toLowerCase().includes(q) ||
        s.sop.toLowerCase().includes(q),
    )
  }, [allServices, audience, query])

  const audienceTabs: { key: Audience; label: string }[] = [
    { key: "all", label: `Semua (${totalCount})` },
    { key: "internal", label: `Internal (${internalCount})` },
    { key: "external", label: `Eksternal (${externalCount})` },
  ]

  return (
    <div className="min-h-screen bg-slate-50/60 dark:bg-zinc-950 text-foreground">
      {/* ================= INITIAL LOADING OVERLAY ================= */}
      {isInitialLoading && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-[2px]"
          role="status"
          aria-label="Memuat halaman Pintas Lab FST"
        >
          <Spinner size="xxxl" />
        </div>
      )}

      <LandingHeader />
      <LandingHero query={query} onQueryChange={setQuery} matchCount={services.length} />

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-10 md:py-14 space-y-14 md:space-y-16">
        {/* ================= KATALOG LAYANAN ================= */}
        <section id="layanan" className="scroll-mt-24 space-y-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl md:text-2xl font-bold flex items-start gap-2 break-words">
                <FlaskConical className="h-5 w-5 mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>Daftar Layanan Tersedia ({services.length})</span>
              </h2>
              <p className="mt-1 text-xs md:text-sm text-muted-foreground leading-relaxed">
                Pilih layanan yang sesuai dengan kebutuhan Anda dan periksa ketentuan SOP ringkasnya.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-lg border bg-card p-1 sm:inline-flex sm:w-auto sm:shrink-0">
              {audienceTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setAudience(tab.key)}
                  className={`px-2 sm:px-3 py-2 rounded-md text-[11px] sm:text-xs font-medium leading-tight transition-colors ${
                    audience === tab.key
                      ? "bg-blue-600 text-white"
                      : "hover:bg-accent"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div ref={servicesRef} className="reveal">
            {services.length === 0 ? (
              <Card>
                <CardContent className="py-10 px-4 text-center text-sm text-muted-foreground break-words">
                  Tidak ada layanan yang cocok dengan kata kunci &ldquo;{query}&rdquo;.
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {services.map((srv) => {
                  const Icon = SERVICE_ICONS[srv.slug] ?? FlaskConical
                  return (
                    <Card
                      key={srv.slug}
                      className="group flex flex-col h-full bg-card transition duration-300 hover:-translate-y-1 hover:border-blue-500/40 hover:shadow-lg"
                    >
                      <CardContent className="flex flex-1 flex-col gap-3 p-5">
                        <div className="flex items-start justify-between gap-3">
                          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 transition group-hover:bg-blue-600 group-hover:text-white dark:bg-blue-950/60 dark:text-blue-300">
                            <Icon className="h-5 w-5" />
                          </span>
                          <span
                            className={`w-fit rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                              srv.category === "Internal"
                                ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                                : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            Layanan {srv.category}
                          </span>
                        </div>

                        <div>
                          <h3 className="text-sm font-bold leading-snug break-words">{srv.title}</h3>
                          {srv.desc && (
                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground break-words">
                              {srv.desc}
                            </p>
                          )}
                        </div>

                        {srv.sop && (
                          <div className="rounded-md bg-muted/50 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground break-words">
                            <strong className="text-foreground">Ketentuan / SOP:</strong> {srv.sop}
                          </div>
                        )}

                        <Link
                          to={getApplyLink(srv.slug)}
                          className="mt-auto inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Ajukan Layanan <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                        </Link>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            )}
          </div>
        </section>

        <KalabGreeting />

        <VisionMissionSection />

        {/* ================= STRUKTUR LABORATORIUM ================= */}
        <LabStructureSection />

        <PartnersSection />

        <ContactSection />
      </main>

      {/* ================= FOOTER ================= */}
      <footer className="border-t bg-white dark:bg-zinc-950 py-6">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 flex flex-col items-center gap-3 text-center text-xs text-muted-foreground sm:flex-row sm:justify-between sm:text-left">
          <span className="break-words">&copy; 2026 Pintas Lab FST — Portal Perizinan dan Administrasi.</span>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-2">
            <Link to="/tentang-platform" className="hover:text-blue-600 hover:underline">
              Tentang Platform One Gate
            </Link>
            <Link to="/old" className="hover:text-blue-600 hover:underline">
              Portal Lama (/old)
            </Link>
          </div>
        </div>
      </footer>

      {/* ================= TOMBOL KEMBALI KE ATAS ================= */}
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        aria-label="Kembali ke atas"
        className={`fixed bottom-5 right-5 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg shadow-blue-600/30 transition-all duration-300 hover:scale-105 ${
          showTop ? "opacity-100 translate-y-0" : "pointer-events-none opacity-0 translate-y-4"
        }`}
      >
        <ArrowUp className="h-5 w-5" />
      </button>
    </div>
  )
}
