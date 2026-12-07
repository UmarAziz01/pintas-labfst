import { useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowRight,
  Building2,
  Calendar,
  ClipboardCheck,
  FlaskConical,
  LogIn,
  Mail,
  MapPin,
  Newspaper,
  Phone,
  Send,
  Sparkles,
  UserPlus,
} from "lucide-react"
import { HeaderMenuDropdown } from "@/features/landing/components/HeaderMenuDropdown"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import {
  EXTERNAL_SERVICES,
  INFO_ITEMS,
  INTERNAL_SERVICES,
  LAB_FACILITIES,
} from "@/features/landing/data/pintasLandingData"

export default function OldLandingPage() {
  useDocumentTitle("Pintas Lab FST (Versi Lama)")
  const { isAuthenticated } = usePintasAuthStore()
  const [serviceTab, setServiceTab] = useState<"internal" | "external">("internal")
  const [sopTab, setSopTab] = useState<"internal" | "external">("internal")

  const applyServiceTarget = isAuthenticated ? "/bookings" : "/login"

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-foreground">
      {/* Top Bar Akses Cepat */}
      <div className="bg-primary text-primary-foreground text-xs py-1.5 px-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 flex-wrap">
          <span>Portal Layanan Terpadu Laboratorium FST — UIN Sunan Ampel Surabaya</span>
          <div className="flex items-center gap-3">
            <Link to="/public/calendar" className="hover:underline inline-flex items-center gap-1">
              <Calendar className="h-3 w-3" /> Kalender Publik
            </Link>
            <span>•</span>
            <Link to="/" className="hover:underline inline-flex items-center gap-1 font-medium">
              <Sparkles className="h-3 w-3" /> Beralih ke Versi Baru
            </Link>
          </div>
        </div>
      </div>

      {/* Header Klasik 6 Menu + Login / Register / Ajukan Layanan */}
      <header className="sticky top-0 z-30 border-b bg-white/95 dark:bg-zinc-950/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4 flex-wrap">
          <Link to="/old" className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold">
              P
            </div>
            <div>
              <div className="font-bold text-sm leading-tight">PINTAS FST</div>
              <div className="text-[11px] text-muted-foreground">Portal Perizinan dan Administrasi</div>
            </div>
          </Link>

          {/* 6 Menu Utama sesuai home-pintas-old.mhtml */}
          <nav className="hidden lg:flex items-center gap-5 text-xs font-medium">
            <a href="#tentang" className="py-2 hover:text-primary transition-colors">
              Tentang Kami
            </a>

            <HeaderMenuDropdown label="Fasilitas">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                8 Laboratorium FST
              </div>
              {LAB_FACILITIES.map((lab) => (
                <a
                  key={lab.code}
                  href="#fasilitas"
                  className="block rounded-lg px-2.5 py-1.5 text-xs hover:bg-accent transition-colors"
                >
                  {lab.name}
                </a>
              ))}
            </HeaderMenuDropdown>

            <HeaderMenuDropdown label="Layanan">
              <div className="grid grid-cols-2 gap-2 w-[480px] p-1">
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
                    Layanan Internal (6)
                  </div>
                  {INTERNAL_SERVICES.map((s) => (
                    <a
                      key={s.title}
                      href="#layanan"
                      onClick={() => setServiceTab("internal")}
                      className="block rounded-lg px-2 py-1.5 text-xs hover:bg-accent transition-colors"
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
                      onClick={() => setServiceTab("external")}
                      className="block rounded-lg px-2 py-1.5 text-xs hover:bg-accent transition-colors"
                    >
                      {s.title}
                    </a>
                  ))}
                </div>
              </div>
            </HeaderMenuDropdown>

            <HeaderMenuDropdown label="SOP">
              <div className="grid grid-cols-2 gap-2 w-[480px] p-1">
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
                    SOP Layanan Internal (6)
                  </div>
                  {INTERNAL_SERVICES.map((s) => (
                    <a
                      key={s.title}
                      href="#sop"
                      onClick={() => setSopTab("internal")}
                      className="block rounded-lg px-2 py-1.5 text-xs hover:bg-accent transition-colors"
                    >
                      {s.title}
                    </a>
                  ))}
                </div>
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
                    SOP Layanan Eksternal (4)
                  </div>
                  {EXTERNAL_SERVICES.map((s) => (
                    <a
                      key={s.title}
                      href="#sop"
                      onClick={() => setSopTab("external")}
                      className="block rounded-lg px-2 py-1.5 text-xs hover:bg-accent transition-colors"
                    >
                      {s.title}
                    </a>
                  ))}
                </div>
              </div>
            </HeaderMenuDropdown>

            <HeaderMenuDropdown label="Informasi">
              {INFO_ITEMS.map((info) => (
                <a
                  key={info.category}
                  href="#informasi"
                  className="block rounded-lg px-2.5 py-1.5 text-xs hover:bg-accent transition-colors"
                >
                  {info.category}
                </a>
              ))}
            </HeaderMenuDropdown>

            <a href="#kontak" className="py-2 hover:text-primary transition-colors">
              Kontak Kami
            </a>
          </nav>

          {/* Login, Register, Ajukan Layanan */}
          <div className="flex items-center gap-2">
            {isAuthenticated ? (
              <Button variant="outline" size="sm" className="h-8 text-xs" render={<Link to="/beranda" />}>
                Buka Beranda
              </Button>
            ) : (
              <>
                <Button variant="ghost" size="sm" className="h-8 text-xs" render={<Link to="/login" />}>
                  <LogIn className="h-3.5 w-3.5 mr-1" /> Login
                </Button>
                <Button variant="outline" size="sm" className="h-8 text-xs" render={<Link to="/register" />}>
                  <UserPlus className="h-3.5 w-3.5 mr-1" /> Register
                </Button>
              </>
            )}
            <Button size="sm" className="h-8 text-xs" render={<Link to={applyServiceTarget} />}>
              <Send className="h-3.5 w-3.5 mr-1" /> Ajukan Layanan
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Banner Klasik */}
      <section className="border-b bg-white dark:bg-zinc-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 md:py-18 grid md:grid-cols-2 gap-8 items-center">
          <div className="space-y-4">
            <span className="inline-block rounded-full bg-primary/10 text-primary px-3 py-1 text-xs font-semibold">
              PINTAS — Pelayanan Informasi Terpadu Laboratorium
            </span>
            <h1 className="text-3xl md:text-4xl font-bold tracking-tight">
              Portal Perizinan dan Administrasi Fakultas Sains dan Teknologi
            </h1>
            <p className="text-sm md:text-base text-muted-foreground leading-relaxed">
              Pusat layanan praktikum, penelitian mahasiswa & dosen, peminjaman ruang serta peralatan,
              pengujian sampel eksternal, dan informasi SOP seluruh laboratorium FST.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button render={<Link to={applyServiceTarget} />}>
                Ajukan Layanan Sekarang <ArrowRight className="h-4 w-4 ml-1.5" />
              </Button>
              <Button variant="outline" render={<Link to="/public/calendar" />}>
                <Calendar className="h-4 w-4 mr-1.5" /> Jadwal Lab Publik
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-2xl font-bold text-primary">8</CardTitle>
                <CardDescription>Unit Laboratorium FST</CardDescription>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-2xl font-bold text-primary">6</CardTitle>
                <CardDescription>Layanan Civitas Internal</CardDescription>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-2xl font-bold text-primary">4</CardTitle>
                <CardDescription>Layanan Mitra Eksternal</CardDescription>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-2xl font-bold text-primary">100%</CardTitle>
                <CardDescription>SOP & Persuratan Digital</CardDescription>
              </CardHeader>
            </Card>
          </div>
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-16">
        {/* 1. Tentang Kami */}
        <section id="tentang" className="scroll-mt-20">
          <Card>
            <CardHeader>
              <CardTitle className="text-xl">1. Tentang Kami</CardTitle>
              <CardDescription>
                Profil portal Pintas sebagai pintu utama administrasi dan operasional laboratorium.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground leading-relaxed space-y-2">
              <p>
                Pintas (Pelayanan Informasi Terpadu Laboratorium) dikembangkan untuk memudahkan mahasiswa,
                dosen, asisten lab, maupun mitra eksternal dalam mengakses layanan praktikum, penelitian,
                pengujian sampel, dan peminjaman fasilitas secara transparan dan terdokumentasi.
              </p>
            </CardContent>
          </Card>
        </section>

        {/* 2. Fasilitas (8 Lab) */}
        <section id="fasilitas" className="scroll-mt-20 space-y-5">
          <div>
            <h2 className="text-2xl font-bold flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" /> Fasilitas Laboratorium
            </h2>
            <p className="text-sm text-muted-foreground">
              8 unit laboratorium terpadu di bawah Fakultas Sains dan Teknologi.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {LAB_FACILITIES.map((lab) => (
              <Card key={lab.code}>
                <CardHeader className="pb-2">
                  <div className="text-[11px] font-mono text-primary font-semibold">{lab.code}</div>
                  <CardTitle className="text-sm">{lab.name}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">{lab.desc}</CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* 3. Layanan (Internal 6 + Eksternal 4) */}
        <section id="layanan" className="scroll-mt-20 space-y-5">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-2xl font-bold flex items-center gap-2">
                <FlaskConical className="h-5 w-5 text-primary" /> Layanan Laboratorium
              </h2>
              <p className="text-sm text-muted-foreground">
                Pilih kategori layanan internal civitas atau layanan pihak eksternal.
              </p>
            </div>
            <div className="inline-flex rounded-lg border bg-card p-1 gap-1">
              <button
                type="button"
                onClick={() => setServiceTab("internal")}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  serviceTab === "internal" ? "bg-primary text-primary-foreground" : "hover:bg-accent"
                }`}
              >
                Layanan Internal (6)
              </button>
              <button
                type="button"
                onClick={() => setServiceTab("external")}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  serviceTab === "external" ? "bg-primary text-primary-foreground" : "hover:bg-accent"
                }`}
              >
                Layanan Eksternal (4)
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {(serviceTab === "internal" ? INTERNAL_SERVICES : EXTERNAL_SERVICES).map((item) => (
              <Card key={item.title}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">{item.title}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-muted-foreground">
                  <p>{item.desc}</p>
                  <Link
                    to={applyServiceTarget}
                    className="inline-flex items-center gap-1 text-primary font-medium hover:underline"
                  >
                    Ajukan Layanan <ArrowRight className="h-3 w-3" />
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* 4. Standar Operasional Prosedur (SOP) */}
        <section id="sop" className="scroll-mt-20 space-y-5">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-2xl font-bold flex items-center gap-2">
                <ClipboardCheck className="h-5 w-5 text-primary" /> Standar Operasional Prosedur (SOP)
              </h2>
              <p className="text-sm text-muted-foreground">
                Ketentuan baku pelaksanaan layanan internal dan eksternal.
              </p>
            </div>
            <div className="inline-flex rounded-lg border bg-card p-1 gap-1">
              <button
                type="button"
                onClick={() => setSopTab("internal")}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  sopTab === "internal" ? "bg-primary text-primary-foreground" : "hover:bg-accent"
                }`}
              >
                SOP Internal (6)
              </button>
              <button
                type="button"
                onClick={() => setSopTab("external")}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  sopTab === "external" ? "bg-primary text-primary-foreground" : "hover:bg-accent"
                }`}
              >
                SOP Eksternal (4)
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            {(sopTab === "internal" ? INTERNAL_SERVICES : EXTERNAL_SERVICES).map((item, idx) => (
              <Card key={item.title}>
                <CardContent className="pt-4 flex items-start gap-3">
                  <span className="h-6 w-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div>
                    <p className="text-sm font-semibold">SOP {item.title}</p>
                    <p className="text-xs text-muted-foreground mt-1">{item.sop}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* 5. Informasi (Berita, Pengumuman, Agenda Kegiatan) */}
        <section id="informasi" className="scroll-mt-20 space-y-5">
          <div>
            <h2 className="text-2xl font-bold flex items-center gap-2">
              <Newspaper className="h-5 w-5 text-primary" /> Informasi Terkini
            </h2>
            <p className="text-sm text-muted-foreground">Berita, pengumuman resmi, dan agenda kegiatan.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            {INFO_ITEMS.map((info) => (
              <Card key={info.title}>
                <CardHeader className="pb-2">
                  <div className="text-[11px] font-semibold uppercase text-primary">
                    {info.category} • {info.date}
                  </div>
                  <CardTitle className="text-sm">{info.title}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">{info.summary}</CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* 6. Kontak Kami */}
        <section id="kontak" className="scroll-mt-20">
          <Card>
            <CardHeader>
              <CardTitle className="text-xl">6. Kontak Kami</CardTitle>
              <CardDescription>Layanan bantuan dan informasi operasional laboratorium FST.</CardDescription>
            </CardHeader>
            <CardContent className="grid sm:grid-cols-3 gap-4 text-xs">
              <div className="flex items-start gap-2.5">
                <MapPin className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-sm">Alamat</p>
                  <p className="text-muted-foreground">
                    Gedung Fakultas Sains dan Teknologi, UIN Sunan Ampel Surabaya
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Mail className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-sm">Email Resmi</p>
                  <p className="text-muted-foreground">sinflab@gmail.com / labsifst@gmail.com</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Phone className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-sm">Telepon</p>
                  <p className="text-muted-foreground">(031) 8410298</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>
      </main>

      <footer className="border-t bg-white dark:bg-zinc-950 py-6 text-center text-xs text-muted-foreground">
        &copy; 2026 Pintas FST — Portal Lama (`/old`).{" "}
        <Link to="/" className="text-primary hover:underline font-medium">
          Beranda Layanan (/)
        </Link>{" "}
        •{" "}
        <Link to="/tentang-platform" className="text-primary hover:underline font-medium">
          Tentang Platform (/tentang-platform)
        </Link>
      </footer>
    </div>
  )
}
