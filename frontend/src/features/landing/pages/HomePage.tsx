import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowRight,
  ArrowUp,
  Building2,
  Calendar,
  FileCheck2,
  FlaskConical,
  LogIn,
  Mail,
  MapPin,
  Menu,
  Phone,
  Search,
  Send,
  UserPlus,
  X,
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
import { Spinner } from "@/components/Spinner"

type Audience = "all" | "internal" | "external"

const APPLY_TARGET = "/forms"

const PAGE_LINKS = [
  { to: "/public/calendar", label: "Kalender Publik" },
  { to: "/public/track", label: "Cek Status Tiket" },
  { to: "/verify", label: "Verifikasi Surat QR" },
]

// Tiap kartu layanan di landing memakai slug katalog pengajuan, sehingga
// tombol "Ajukan Layanan" langsung ke halaman layanan yang sesuai.
const getApplyLink = (slug: string) =>
  slug ? `/forms/${slug}` : APPLY_TARGET

export default function HomePage() {
  useDocumentTitle("Beranda Layanan — Pintas Lab FST")
  const [isInitialLoading, setIsInitialLoading] = useState(() => {
    const lastVisit = localStorage.getItem("pintas-home-last-visit")
    const twoHours = 2 * 60 * 60 * 1000

    return !lastVisit || Date.now() - Number(lastVisit) >= twoHours
  })
  const { isAuthenticated } = usePintasAuthStore()
  const [audience, setAudience] = useState<Audience>("all")
  const [query, setQuery] = useState("")
  const [menuOpen, setMenuOpen] = useState(false)
  const [showTop, setShowTop] = useState(false)

  const totalCount = INTERNAL_SERVICES.length + EXTERNAL_SERVICES.length

  // Tampilkan tombol kembali ke atas setelah scroll lebih dari 300px
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 300)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  // Loading overlay saat pertama kali masuk halaman Home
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

  const audienceTabs: { key: Audience; label: string }[] = [
    { key: "all", label: `Semua (${totalCount})` },
    { key: "internal", label: `Internal (${INTERNAL_SERVICES.length})` },
    { key: "external", label: `Eksternal (${EXTERNAL_SERVICES.length})` },
  ]

  const closeMenu = () => setMenuOpen(false)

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
      {/* ================= HEADER (selalu di atas) ================= */}
      <header className="sticky top-0 z-50 border-b bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 min-w-0" onClick={closeMenu}>
            <div className="h-9 w-9 shrink-0 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold">
              P
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm leading-tight">Pintas Lab FST</div>
              <div className="text-[11px] leading-snug text-muted-foreground">
                Portal Perizinan dan Administrasi
              </div>
            </div>
          </Link>

          {/* Navigasi desktop */}
          <nav className="hidden lg:flex flex-1 items-center justify-center gap-5 text-xs font-medium text-muted-foreground">
            <HeaderMenuDropdown label="Daftar Layanan">
              <div className="grid grid-cols-2 gap-2 w-[480px] p-1">
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
                    Layanan Internal ({INTERNAL_SERVICES.length})
                  </div>
                  {INTERNAL_SERVICES.map((s) => (
                    <Link
                      key={s.title}
                      to={getApplyLink(s.slug)}
                      className="block rounded-lg px-2 py-1.5 text-xs text-foreground hover:bg-accent transition-colors"
                    >
                      {s.title}
                    </Link>
                  ))}
                </div>
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
                    Layanan Eksternal ({EXTERNAL_SERVICES.length})
                  </div>
                  {EXTERNAL_SERVICES.map((s) => (
                    <Link
                      key={s.title}
                      to={getApplyLink(s.slug)}
                      className="block rounded-lg px-2 py-1.5 text-xs text-foreground hover:bg-accent transition-colors"
                    >
                      {s.title}
                    </Link>
                  ))}
                </div>
              </div>
            </HeaderMenuDropdown>

            <HeaderMenuDropdown label="Fasilitas Lab">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {LAB_FACILITIES.length} Unit Laboratorium FST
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

            {PAGE_LINKS.map((p) => (
              <Link key={p.to} to={p.to} className="py-2 whitespace-nowrap hover:text-foreground transition-colors">
                {p.label}
              </Link>
            ))}
          </nav>

          {/* Aksi kanan */}
          <div className="flex items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <Button
                variant="outline"
                size="sm"
                className="hidden md:inline-flex h-9 text-xs"
                render={<Link to="/beranda" />}
              >
                Buka Dashboard
              </Button>
            ) : (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden md:inline-flex h-9 text-xs"
                  render={<Link to="/login" />}
                >
                  <LogIn className="h-3.5 w-3.5 mr-1.5" /> Login
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="hidden md:inline-flex h-9 text-xs"
                  render={<Link to="/register" />}
                >
                  <UserPlus className="h-3.5 w-3.5 mr-1.5" /> Register
                </Button>
              </>
            )}

            <Button size="sm" className="h-9 text-xs" render={<Link to={APPLY_TARGET} />}>
              <Send className="h-3.5 w-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">Ajukan Layanan</span>
              <span className="sm:hidden">Ajukan</span>
            </Button>

            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label={menuOpen ? "Tutup menu" : "Buka menu"}
              aria-expanded={menuOpen}
              className="lg:hidden inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border hover:bg-accent transition-colors"
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Menu mobile */}
        {menuOpen && (
          <div className="lg:hidden border-t bg-white dark:bg-zinc-950">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 space-y-5 max-h-[75vh] overflow-y-auto">
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-primary">Akun</div>
                {isAuthenticated ? (
                  <Link
                    to="/beranda"
                    onClick={closeMenu}
                    className="block rounded-lg border px-3 py-2.5 text-sm font-medium hover:bg-accent"
                  >
                    Buka Dashboard
                  </Link>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to="/login"
                      onClick={closeMenu}
                      className="flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-sm font-medium hover:bg-accent"
                    >
                      <LogIn className="h-4 w-4" /> Login
                    </Link>
                    <Link
                      to="/register"
                      onClick={closeMenu}
                      className="flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-sm font-medium hover:bg-accent"
                    >
                      <UserPlus className="h-4 w-4" /> Register
                    </Link>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                  Layanan Internal ({INTERNAL_SERVICES.length})
                </div>
                {INTERNAL_SERVICES.map((s) => (
                  <Link
                    key={s.title}
                    to={getApplyLink(s.slug)}
                    onClick={closeMenu}
                    className="block rounded-lg px-3 py-2.5 text-sm leading-snug hover:bg-accent break-words"
                  >
                    {s.title}
                  </Link>
                ))}
              </div>

              <div className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                  Layanan Eksternal ({EXTERNAL_SERVICES.length})
                </div>
                {EXTERNAL_SERVICES.map((s) => (
                  <Link
                    key={s.title}
                    to={getApplyLink(s.slug)}
                    onClick={closeMenu}
                    className="block rounded-lg px-3 py-2.5 text-sm leading-snug hover:bg-accent break-words"
                  >
                    {s.title}
                  </Link>
                ))}
              </div>

              <div className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-primary">Jelajahi</div>
                <a href="#fasilitas" onClick={closeMenu} className="block rounded-lg px-3 py-2.5 text-sm hover:bg-accent">
                  Fasilitas Lab
                </a>
                <a href="#informasi" onClick={closeMenu} className="block rounded-lg px-3 py-2.5 text-sm hover:bg-accent">
                  Informasi & Kontak
                </a>
                {PAGE_LINKS.map((p) => (
                  <Link
                    key={p.to}
                    to={p.to}
                    onClick={closeMenu}
                    className="block rounded-lg px-3 py-2.5 text-sm hover:bg-accent"
                  >
                    {p.label}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* ================= HERO ================= */}
      <section className="border-b bg-white dark:bg-zinc-900/50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-10 md:py-16 space-y-6">
          <div className="max-w-3xl space-y-3">
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight leading-tight break-words">
              Layanan Laboratorium Fakultas Sains dan Teknologi
            </h1>
            <p className="text-sm md:text-base text-muted-foreground leading-relaxed">
              Temukan layanan praktikum, penelitian, peminjaman ruang dan peralatan, pengujian sampel,
              serta jadwal laboratorium yang tersedia untuk civitas akademika dan mitra eksternal.
            </p>
          </div>

          <div className="max-w-3xl space-y-3">
            <div className="relative w-full">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari layanan, mis. Praktikum, Pengujian..."
                className="w-full pl-9 h-11 sm:h-10 bg-background"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <Button
                className="h-auto min-h-10 py-2 text-xs whitespace-normal w-full sm:w-auto"
                render={<Link to={APPLY_TARGET} />}
              >
                <Send className="h-4 w-4 mr-1.5 shrink-0" /> Ajukan Pengajuan
              </Button>
              <Button
                variant="outline"
                className="h-auto min-h-10 py-2 text-xs whitespace-normal w-full sm:w-auto"
                render={<Link to="/public/track" />}
              >
                <Search className="h-4 w-4 mr-1.5 shrink-0" /> Cek Status Tiket
              </Button>
              <Button
                variant="outline"
                className="h-auto min-h-10 py-2 text-xs whitespace-normal w-full sm:w-auto"
                render={<Link to="/public/calendar" />}
              >
                <Calendar className="h-4 w-4 mr-1.5 shrink-0" /> Kalender Ruang
              </Button>
              <Button
                variant="outline"
                className="h-auto min-h-10 py-2 text-xs whitespace-normal w-full sm:w-auto"
                render={<Link to="/verify" />}
              >
                <FileCheck2 className="h-4 w-4 mr-1.5 shrink-0" /> Cek Surat QR
              </Button>
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-10 md:py-12 space-y-12 md:space-y-14">
        {/* ================= KATALOG LAYANAN ================= */}
        <section id="layanan" className="scroll-mt-24 space-y-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl md:text-2xl font-bold flex items-start gap-2 break-words">
                <FlaskConical className="h-5 w-5 mt-0.5 shrink-0 text-primary" />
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
                    audience === tab.key ? "bg-primary text-primary-foreground" : "hover:bg-accent"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {services.length === 0 ? (
            <Card>
              <CardContent className="py-10 px-4 text-center text-sm text-muted-foreground break-words">
                Tidak ada layanan yang cocok dengan kata kunci &ldquo;{query}&rdquo;.
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {services.map((srv) => (
                <Card key={srv.title} className="flex flex-col h-full bg-card">
                  <CardHeader className="pb-2">
                    <span
                      className={`w-fit rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        srv.category === "Internal"
                          ? "bg-primary/10 text-primary"
                          : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      Layanan {srv.category}
                    </span>
                    <CardTitle className="text-sm leading-snug pt-2 break-words">{srv.title}</CardTitle>
                    <CardDescription className="text-xs leading-relaxed break-words">
                      {srv.desc}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col gap-3 pt-1">
                    <div className="rounded-md bg-muted/50 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground break-words">
                      <strong className="text-foreground">Ketentuan / SOP:</strong> {srv.sop}
                    </div>
                    <Link
                      to={getApplyLink(srv.slug)}
                      className="mt-auto inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      Ajukan Layanan <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>

        {/* ================= UNIT LABORATORIUM ================= */}
        <section id="fasilitas" className="scroll-mt-24 space-y-5">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl md:text-2xl font-bold flex items-start gap-2">
              <Building2 className="h-5 w-5 mt-0.5 shrink-0 text-primary" />
              <span>Unit Laboratorium FST</span>
            </h2>
            <p className="mt-1 text-xs md:text-sm text-muted-foreground leading-relaxed">
              {LAB_FACILITIES.length} unit laboratorium yang melayani kegiatan praktikum, riset, dan pengujian.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {LAB_FACILITIES.map((lab) => (
              <Card key={lab.code} className="h-full">
                <CardHeader className="pb-1.5">
                  <span className="text-[11px] font-mono font-semibold text-primary">{lab.code}</span>
                  <CardTitle className="text-sm leading-snug break-words">{lab.name}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs leading-relaxed text-muted-foreground break-words">
                  {lab.desc}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* ================= INFORMASI & KONTAK ================= */}
        <section id="informasi" className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-3 min-w-0">
            <h2 className="text-lg font-bold">Informasi & Pengumuman</h2>
            {INFO_ITEMS.map((info) => (
              <Card key={info.title}>
                <CardContent className="pt-4 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-primary break-words">
                    {info.category} • {info.date}
                  </div>
                  <p className="text-sm font-semibold leading-snug break-words">{info.title}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground break-words">{info.summary}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="lg:col-span-5 min-w-0">
            <Card className="h-full">
              <CardHeader>
                <CardTitle className="text-base">Kontak Layanan Lab</CardTitle>
                <CardDescription className="text-xs leading-relaxed">
                  Bantuan administrasi, jadwal praktikum, dan verifikasi layanan.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs leading-relaxed">
                <div className="flex items-start gap-2.5">
                  <MapPin className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <span className="break-words min-w-0">
                    Gedung Fakultas Sains dan Teknologi, UIN Sunan Ampel Surabaya
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Mail className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <div className="flex flex-col break-all min-w-0">
                    <span>sinflab@gmail.com</span>
                    <span>labsifst@gmail.com</span>
                  </div>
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

      {/* ================= FOOTER ================= */}
      <footer className="border-t bg-white dark:bg-zinc-950 py-6">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 flex flex-col items-center gap-3 text-center text-xs text-muted-foreground sm:flex-row sm:justify-between sm:text-left">
          <span className="break-words">&copy; 2026 Pintas Lab FST — Portal Perizinan dan Administrasi.</span>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-2">
            <Link to="/tentang-platform" className="hover:text-primary hover:underline">
              Tentang Platform One Gate
            </Link>
            <Link to="/old" className="hover:text-primary hover:underline">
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
        className={`fixed bottom-5 right-5 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-all duration-300 hover:scale-105 ${
          showTop ? "opacity-100 translate-y-0" : "pointer-events-none opacity-0 translate-y-4"
        }`}
      >
        <ArrowUp className="h-5 w-5" />
      </button>
    </div>
  )
}