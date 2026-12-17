import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowRight,
  Building2,
  Calendar,
  FileCheck2,
  FlaskConical,
  LogIn,
  Mail,
  MapPin,
  Phone,
  Search,
  Send,
  UserPlus,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import { HeaderMenuDropdown } from "@/features/landing/components/HeaderMenuDropdown"
import {
  EXTERNAL_SERVICES,
  INFO_ITEMS,
  INTERNAL_SERVICES,
  LAB_FACILITIES,
} from "@/features/landing/data/pintasLandingData"

export default function HomePage() {
  useDocumentTitle("Beranda Layanan — Pintas Lab FST")
  const { isAuthenticated } = usePintasAuthStore()
  const [audience, setAudience] = useState<"all" | "internal" | "external">("all")
  const [query, setQuery] = useState("")

  const applyServiceTarget = "/public/requests"

  const services = useMemo(() => {
    const internal = INTERNAL_SERVICES.map((s) => ({ ...s, category: "Internal" as const }))
    const external = EXTERNAL_SERVICES.map((s) => ({ ...s, category: "Eksternal" as const }))
    const combined =
      audience === "internal"
        ? internal
        : audience === "external"
          ? external
          : [...internal, ...external]

    const q = query.trim().toLowerCase()
    if (!q) return combined
    return combined.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.desc.toLowerCase().includes(q) ||
        s.sop.toLowerCase().includes(q),
    )
  }, [audience, query])

  return (
    <div className="min-h-screen bg-slate-50/60 dark:bg-zinc-950 text-foreground">
      {/* Header Publik */}
      <header className="sticky top-0 z-30 border-b bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="h-9 w-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold">
              P
            </div>
            <div>
              <div className="font-bold text-sm leading-none">Pintas Lab FST</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                Portal Perizinan dan Administrasi
              </div>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-5 text-xs font-medium text-muted-foreground">
            <HeaderMenuDropdown label="Daftar Layanan">
              <div className="grid grid-cols-2 gap-2 w-[480px] p-1">
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
                    Layanan Internal (6)
                  </div>
                  {INTERNAL_SERVICES.map((s) => (
                    <a
                      key={s.title}
                      href="#layanan"
                      onClick={() => {
                        setAudience("internal")
                        setQuery(s.title)
                      }}
                      className="block rounded-lg px-2 py-1.5 text-xs text-foreground hover:bg-accent transition-colors"
                    >
                      {s.title}
                    </a>
                  ))}
                </div>
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
                    Layanan Eksternal (4)
                  </div>
                  {EXTERNAL_SERVICES.map((s) => (
                    <a
                      key={s.title}
                      href="#layanan"
                      onClick={() => {
                        setAudience("external")
                        setQuery(s.title)
                      }}
                      className="block rounded-lg px-2 py-1.5 text-xs text-foreground hover:bg-accent transition-colors"
                    >
                      {s.title}
                    </a>
                  ))}
                </div>
              </div>
            </HeaderMenuDropdown>

            <HeaderMenuDropdown label="Fasilitas Lab">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                8 Unit Laboratorium FST
              </div>
              {LAB_FACILITIES.map((lab) => (
                <a
                  key={lab.code}
                  href="#fasilitas"
                  className="block rounded-lg px-2.5 py-1.5 text-xs text-foreground hover:bg-accent transition-colors"
                >
                  {lab.name}
                </a>
              ))}
            </HeaderMenuDropdown>

            <HeaderMenuDropdown label="Informasi & Kontak">
              {INFO_ITEMS.map((info) => (
                <a
                  key={info.category}
                  href="#informasi"
                  className="block rounded-lg px-2.5 py-1.5 text-xs text-foreground hover:bg-accent transition-colors"
                >
                  {info.category}
                </a>
              ))}
              <a
                href="#informasi"
                className="block rounded-lg px-2.5 py-1.5 text-xs text-foreground hover:bg-accent transition-colors border-t mt-1 pt-2"
              >
                Kontak Layanan Lab
              </a>
            </HeaderMenuDropdown>

            <Link to="/public/calendar" className="py-2 hover:text-foreground transition-colors">
              Kalender Publik
            </Link>
            <Link to="/public/track" className="py-2 hover:text-foreground transition-colors">
              Cek Status Tiket
            </Link>
            <Link to="/verify" className="py-2 hover:text-foreground transition-colors">
              Verifikasi Surat QR
            </Link>
          </nav>

          {/* Login, Register, Ajukan Layanan */}
          <div className="flex items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <Button variant="outline" size="sm" className="h-9 text-xs" render={<Link to="/beranda" />}>
                Buka Dashboard
              </Button>
            ) : (
              <>
                <Button variant="ghost" size="sm" className="h-9 text-xs" render={<Link to="/login" />}>
                  <LogIn className="h-3.5 w-3.5 mr-1.5" /> Login
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 text-xs hidden sm:inline-flex"
                  render={<Link to="/register" />}
                >
                  <UserPlus className="h-3.5 w-3.5 mr-1.5" /> Register
                </Button>
              </>
            )}
            <Button size="sm" className="h-9 text-xs" render={<Link to={applyServiceTarget} />}>
              <Send className="h-3.5 w-3.5 mr-1.5" /> Ajukan Layanan
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Pencarian Layanan */}
      <section className="border-b bg-white dark:bg-zinc-900/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 md:py-16 space-y-6">
          <div className="max-w-3xl space-y-3">
            <h1 className="text-3xl md:text-4xl font-bold tracking-tight">
              Layanan Laboratorium Fakultas Sains dan Teknologi
            </h1>
            <p className="text-sm md:text-base text-muted-foreground leading-relaxed">
              Temukan layanan praktikum, penelitian, peminjaman ruang dan peralatan, pengujian sampel,
              serta jadwal laboratorium yang tersedia untuk civitas akademika dan mitra eksternal.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 max-w-3xl">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari layanan (mis. Praktikum, Izin Lembur, Pengujian, Peminjaman Alat)..."
                className="pl-9 h-10 bg-background"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button className="h-10 text-xs" render={<Link to="/public/requests" />}>
                <Send className="h-4 w-4 mr-1.5" /> Ajukan Pengajuan
              </Button>
              <Button variant="outline" className="h-10 text-xs" render={<Link to="/public/track" />}>
                <Search className="h-4 w-4 mr-1.5" /> Cek Status Tiket
              </Button>
              <Button variant="outline" className="h-10 text-xs" render={<Link to="/public/calendar" />}>
                <Calendar className="h-4 w-4 mr-1.5" /> Kalender Ruang
              </Button>
              <Button variant="outline" className="h-10 text-xs" render={<Link to="/verify" />}>
                <FileCheck2 className="h-4 w-4 mr-1.5" /> Cek Surat QR
              </Button>
            </div>
          </div>
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-14">
        {/* Katalog Layanan Tersedia */}
        <section id="layanan" className="scroll-mt-20 space-y-5">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-xl md:text-2xl font-bold flex items-center gap-2">
                <FlaskConical className="h-5 w-5 text-primary" /> Daftar Layanan Tersedia ({services.length})
              </h2>
              <p className="text-xs md:text-sm text-muted-foreground">
                Pilih layanan yang sesuai dengan kebutuhan Anda dan periksa ketentuan SOP ringkasnya.
              </p>
            </div>

            <div className="inline-flex rounded-lg border bg-card p-1 gap-1">
              {[
                { key: "all", label: "Semua (10)" },
                { key: "internal", label: "Internal (6)" },
                { key: "external", label: "Eksternal (4)" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setAudience(tab.key as "all" | "internal" | "external")}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    audience === tab.key
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-accent"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {services.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                Tidak ada layanan yang cocok dengan kata kunci &ldquo;{query}&rdquo;.
              </CardContent>
            </Card>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {services.map((srv) => (
                <Card key={srv.title} className="flex flex-col justify-between bg-card">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          srv.category === "Internal"
                            ? "bg-primary/10 text-primary"
                            : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        Layanan {srv.category}
                      </span>
                    </div>
                    <CardTitle className="text-sm pt-1">{srv.title}</CardTitle>
                    <CardDescription className="text-xs">{srv.desc}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 pt-1">
                    <div className="rounded-md bg-muted/50 px-3 py-2 text-[11px] text-muted-foreground">
                      <strong className="text-foreground">Ketentuan / SOP:</strong> {srv.sop}
                    </div>
                    <Link
                      to={applyServiceTarget}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      Ajukan Layanan <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>

        {/* Unit Laboratorium */}
        <section id="fasilitas" className="scroll-mt-20 space-y-5">
          <div>
            <h2 className="text-xl md:text-2xl font-bold flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" /> Unit Laboratorium FST
            </h2>
            <p className="text-xs md:text-sm text-muted-foreground">
              Delapan unit laboratorium yang melayani kegiatan praktikum, riset, dan pengujian.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {LAB_FACILITIES.map((lab) => (
              <Card key={lab.code}>
                <CardHeader className="pb-1.5">
                  <span className="text-[11px] font-mono font-semibold text-primary">{lab.code}</span>
                  <CardTitle className="text-sm">{lab.name}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">{lab.desc}</CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Informasi & Kontak */}
        <section id="informasi" className="scroll-mt-20 grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-lg font-bold">Informasi & Pengumuman</h2>
            {INFO_ITEMS.map((info) => (
              <Card key={info.title}>
                <CardContent className="pt-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase text-primary">
                    {info.category} • {info.date}
                  </div>
                  <p className="text-sm font-semibold">{info.title}</p>
                  <p className="text-xs text-muted-foreground">{info.summary}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="lg:col-span-5">
            <Card className="h-full">
              <CardHeader>
                <CardTitle className="text-base">Kontak Layanan Lab</CardTitle>
                <CardDescription className="text-xs">
                  Bantuan administrasi, jadwal praktikum, dan verifikasi layanan.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <MapPin className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <span>Gedung Fakultas Sains dan Teknologi, UIN Sunan Ampel Surabaya</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Mail className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <span>sinflab@gmail.com / labsifst@gmail.com</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Phone className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <span>(031) 8410298</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>
      </main>

      <footer className="border-t bg-white dark:bg-zinc-950 py-6 text-center text-xs text-muted-foreground">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>&copy; 2026 Pintas Lab FST — Portal Perizinan dan Administrasi.</span>
          <div className="flex items-center gap-4">
            <Link to="/tentang-platform" className="hover:text-primary hover:underline">
              Tentang Platform One Gate
            </Link>
            <Link to="/old" className="hover:text-primary hover:underline">
              Portal Lama (/old)
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
