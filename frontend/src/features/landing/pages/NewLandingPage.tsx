import { useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FlaskConical,
  History,
  LogIn,
  Mail,
  MapPin,
  Phone,
  Send,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import {
  ARCHITECTURE_BADGES,
  EXTERNAL_SERVICES,
  INFO_ITEMS,
  INTERNAL_SERVICES,
  LAB_FACILITIES,
  PLATFORM_CAPABILITIES,
} from "@/features/landing/data/pintasLandingData"

export default function NewLandingPage() {
  useDocumentTitle("Pintas — One Gate Lab Management SaaS")
  const { isAuthenticated } = usePintasAuthStore()
  const [serviceTab, setServiceTab] = useState<"internal" | "external">("internal")

  const applyServiceTarget = isAuthenticated ? "/bookings" : "/login"

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 text-foreground">
      {/* Sticky Modern Public Header */}
      <header className="sticky top-0 z-30 border-b bg-white/85 dark:bg-zinc-950/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="h-9 w-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold shadow-sm">
              P
            </div>
            <div>
              <div className="font-bold text-sm tracking-tight leading-none">Pintas — One Gate</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">Multi-Tenant Lab SaaS</div>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-6 text-xs font-medium text-muted-foreground">
            <Link to="/" className="hover:text-foreground transition-colors">
              Beranda Layanan
            </Link>
            <a href="#kapabilitas" className="hover:text-foreground transition-colors">
              Kapabilitas One Gate
            </a>
            <a href="#layanan" className="hover:text-foreground transition-colors">
              Layanan
            </a>
            <a href="#fasilitas" className="hover:text-foreground transition-colors">
              Fasilitas (8)
            </a>
            <Link to="/public/calendar" className="hover:text-foreground transition-colors">
              Kalender Publik
            </Link>
            <Link to="/old" className="inline-flex items-center gap-1 hover:text-primary transition-colors">
              <History className="h-3.5 w-3.5" /> Versi Lama
            </Link>
          </nav>

          {/* Login, Register, Ajukan Layanan */}
          <div className="flex items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <Button variant="outline" size="sm" className="h-9 text-xs" render={<Link to="/beranda" />}>
                Buka Beranda
              </Button>
            ) : (
              <>
                <Button variant="ghost" size="sm" className="h-9 text-xs" render={<Link to="/login" />}>
                  <LogIn className="h-3.5 w-3.5 mr-1.5" /> Login
                </Button>
                <Button variant="outline" size="sm" className="h-9 text-xs hidden sm:inline-flex" render={<Link to="/register" />}>
                  <UserPlus className="h-3.5 w-3.5 mr-1.5" /> Register
                </Button>
              </>
            )}
            <Button size="sm" className="h-9 text-xs shadow-sm" render={<Link to={applyServiceTarget} />}>
              <Send className="h-3.5 w-3.5 mr-1.5" /> Ajukan Layanan
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/8 via-transparent to-primary/5 pointer-events-none" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 md:py-24 relative grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1 text-xs font-medium shadow-xs">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span>Arsitektur One Gate v1 — Fase 1 & Fase 2 Siap Pakai</span>
            </div>

            <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight leading-[1.12]">
              Satu Gerbang Terpadu untuk{" "}
              <span className="text-primary">Manajemen Laboratorium</span> Modern
            </h1>

            <p className="text-base md:text-lg text-muted-foreground max-w-2xl leading-relaxed">
              Kelola praktikum, penelitian, persuratan dinamis ber-QR, peminjaman ruang & alat
              anti-bentrok, persetujuan berjenjang, hingga kendali PC lab dalam satu platform
              Multi-Tenant SaaS.
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <Button size="lg" className="h-11 px-6 text-sm" render={<Link to={applyServiceTarget} />}>
                Ajukan Layanan <ArrowRight className="h-4 w-4 ml-2" />
              </Button>
              <Button size="lg" variant="outline" className="h-11 px-5 text-sm" render={<Link to="/public/calendar" />}>
                <Calendar className="h-4 w-4 mr-2" /> Kalender Lab Publik
              </Button>
              <Button size="lg" variant="ghost" className="h-11 px-4 text-sm" render={<Link to="/public/verify/demo" />}>
                <FileCheck2 className="h-4 w-4 mr-2" /> Verifikasi Dokumen QR
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {ARCHITECTURE_BADGES.map(({ icon: Icon, label }) => (
                <div
                  key={label}
                  className="inline-flex items-center gap-1.5 rounded-lg border bg-card/80 px-3 py-1.5 text-xs font-medium"
                >
                  <Icon className="h-3.5 w-3.5 text-primary" />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Highlight Card */}
          <div className="lg:col-span-5">
            <Card className="shadow-xl border-primary/15 bg-card/95 backdrop-blur">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-primary" /> Hierarki & Akses Terintegrasi
                </CardTitle>
                <CardDescription>
                  Dari Platform SaaS hingga pengguna publik tanpa login dalam satu ekosistem.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {[
                  { tier: "Platform Admin", desc: "Kelola multi-tenant, paket kuota, & SSO lintas kampus" },
                  { tier: "Org / Tenant Admin", desc: "Struktur fakultas/prodi/lab, RBAC matriks, & kop surat" },
                  { tier: "Dekan / Kaprodi / Kalab / Aslab", desc: "Approval berjenjang, serah terima QR, & kendali lab" },
                  { tier: "Dosen, Mahasiswa & Eksternal", desc: "Ajukan surat, booking ruang/alat, & cek kalender" },
                ].map((row) => (
                  <div key={row.tier} className="flex items-start gap-2.5 rounded-lg border p-2.5 bg-muted/30">
                    <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-foreground">{row.tier}</div>
                      <div className="text-muted-foreground">{row.desc}</div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-20">
        {/* Kapabilitas Sistem One Gate (feature_system_v1.md) */}
        <section id="kapabilitas" className="scroll-mt-20 space-y-6">
          <div className="max-w-2xl space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              Arsitektur One Gate
            </span>
            <h2 className="text-2xl md:text-3xl font-bold">
              9 Pilar Kapabilitas Sistem (Fase 1 & Fase 2)
            </h2>
            <p className="text-sm text-muted-foreground">
              Dirancang langsung di atas isolasi PostgreSQL RLS, OIDC/PKCE, Scoped RBAC, dan
              Generic Approval Engine.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {PLATFORM_CAPABILITIES.map((cap) => {
              const Icon = cap.icon
              return (
                <Card key={cap.title} className="hover:border-primary/40 transition-colors">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                        <Icon className="h-4 w-4" />
                      </div>
                      <span className="rounded-full border px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        {cap.phase}
                      </span>
                    </div>
                    <CardTitle className="text-sm pt-2">{cap.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground leading-relaxed">
                    {cap.desc}
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </section>

        {/* Layanan Internal (6) & Eksternal (4) */}
        <section id="layanan" className="scroll-mt-20 space-y-6">
          <div className="flex items-end justify-between gap-4 flex-wrap">
            <div className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                Layanan Terpadu
              </span>
              <h2 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
                <FlaskConical className="h-6 w-6 text-primary" /> Layanan Internal & Eksternal
              </h2>
            </div>

            <div className="inline-flex rounded-xl border bg-muted/40 p-1 gap-1">
              <button
                type="button"
                onClick={() => setServiceTab("internal")}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  serviceTab === "internal" ? "bg-primary text-primary-foreground shadow-xs" : "hover:bg-accent"
                }`}
              >
                Layanan Internal (6)
              </button>
              <button
                type="button"
                onClick={() => setServiceTab("external")}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  serviceTab === "external" ? "bg-primary text-primary-foreground shadow-xs" : "hover:bg-accent"
                }`}
              >
                Layanan Eksternal (4)
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {(serviceTab === "internal" ? INTERNAL_SERVICES : EXTERNAL_SERVICES).map((srv) => (
              <Card key={srv.title} className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">{srv.title}</CardTitle>
                  <CardDescription className="text-xs">{srv.desc}</CardDescription>
                </CardHeader>
                <CardContent className="pt-2 space-y-3">
                  <div className="rounded-lg bg-muted/50 p-2.5 text-[11px] text-muted-foreground">
                    <strong className="text-foreground">SOP:</strong> {srv.sop}
                  </div>
                  <Link
                    to={applyServiceTarget}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    Ajukan Layanan ini <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* 8 Fasilitas Laboratorium */}
        <section id="fasilitas" className="scroll-mt-20 space-y-6">
          <div className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              Unit Organisasi
            </span>
            <h2 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
              <Building2 className="h-6 w-6 text-primary" /> 8 Fasilitas Laboratorium FST
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {LAB_FACILITIES.map((lab) => (
              <Card key={lab.code} className="hover:border-primary/40 transition-colors">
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
        <section id="sop" className="scroll-mt-20 grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-primary" /> Berita, Pengumuman & Agenda
            </h2>
            <div className="space-y-3">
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
          </div>

          <div className="lg:col-span-5">
            <Card className="h-full">
              <CardHeader>
                <CardTitle className="text-lg">Kontak & Bantuan</CardTitle>
                <CardDescription>
                  Hubungi pengelola laboratorium atau masuk untuk mengajukan layanan.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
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
                <div className="pt-2 flex flex-wrap gap-2">
                  <Button size="sm" render={<Link to={applyServiceTarget} />}>
                    Ajukan Layanan
                  </Button>
                  <Button size="sm" variant="outline" render={<Link to="/old" />}>
                    Buka Versi Klasik (/old)
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>
      </main>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        &copy; 2026 Pintas — One Gate Multi-Tenant Lab Management SaaS.{" "}
        <Link to="/old" className="text-primary hover:underline font-medium">
          Versi Klasik (/old)
        </Link>
      </footer>
    </div>
  )
}
