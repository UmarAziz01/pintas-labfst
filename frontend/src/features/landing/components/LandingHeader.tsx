import { useState } from "react"
import { Link } from "react-router-dom"
import { LogIn, Menu, Send, UserPlus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { HeaderMenuDropdown } from "@/features/landing/components/HeaderMenuDropdown"
import {
  EXTERNAL_SERVICES,
  INTERNAL_SERVICES,
  getApplyLink,
} from "@/features/landing/data/pintasLandingData"
import { useLabStructure } from "@/features/landing/api/useLabStructure"
import { useLandingContent } from "@/features/landing/api/useLandingContent"

const APPLY_TARGET = "/forms"

const PAGE_LINKS = [
  { to: "/struktur", label: "Struktur Lab" },
  { to: "/public/calendar", label: "Kalender Publik" },
  { to: "/public/track", label: "Cek Status Tiket" },
  { to: "/verify", label: "Verifikasi Surat QR" },
]

export function LandingHeader() {
  const { isAuthenticated } = usePintasAuthStore()
  const [menuOpen, setMenuOpen] = useState(false)
  const { content } = useLandingContent()
  const { brand } = content
  const labData = useLabStructure()

  const closeMenu = () => setMenuOpen(false)

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200/70 bg-white/85 dark:border-white/10 dark:bg-zinc-950/80 backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2.5 min-w-0" onClick={closeMenu}>
          <img
            src={brand.logo}
            alt={brand.name}
            className="h-10 w-auto max-w-[140px] shrink-0 object-contain"
            onError={(e) => {
              e.currentTarget.style.display = "none"
            }}
          />
          <div className="min-w-0">
            <div className="font-bold text-sm leading-tight">{brand.name}</div>
            <div className="text-[11px] leading-snug text-muted-foreground">
              {brand.subtitle}
            </div>
          </div>
        </Link>

        {/* Navigasi desktop */}
        <nav className="hidden lg:flex flex-1 items-center justify-center gap-5 text-xs font-medium text-muted-foreground">
          <HeaderMenuDropdown label="Daftar Layanan">
            <div className="grid grid-cols-2 gap-2 w-[480px] p-1">
              <div>
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-blue-600">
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
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-blue-600">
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
              {labData.meta.totalLabUnits} Unit Laboratorium FST
            </div>
            {labData.labUnits.map((lab) => (
              <Link
                key={lab.code}
                to={`/laboratorium/${lab.code}`}
                className="block rounded-lg px-2.5 py-1.5 text-xs text-foreground hover:bg-accent transition-colors"
              >
                {lab.prodi}
              </Link>
            ))}
          </HeaderMenuDropdown>

          <HeaderMenuDropdown label="Informasi & Kontak">
            {["Profil Mitra", "Sambutan Kepala Lab", "Visi & Misi", "Kontak Layanan Lab"].map(
              (label, i) => (
                <a
                  key={label}
                  href={["#mitra", "#sambutan", "#visi-misi", "#informasi"][i]}
                  className="block rounded-lg px-2.5 py-1.5 text-xs text-foreground hover:bg-accent transition-colors"
                >
                  {label}
                </a>
              ),
            )}
          </HeaderMenuDropdown>

          {PAGE_LINKS.map((p) => (
            <Link
              key={p.to}
              to={p.to}
              className="py-2 whitespace-nowrap hover:text-blue-600 transition-colors"
            >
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

          <Button
            size="sm"
            className="h-9 text-xs bg-blue-600 text-white hover:bg-blue-700 shadow-sm shadow-blue-600/30"
            render={<Link to={APPLY_TARGET} />}
          >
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
              <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">Akun</div>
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
              <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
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
              <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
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
              <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">Jelajahi</div>
              <a href="#fasilitas" onClick={closeMenu} className="block rounded-lg px-3 py-2.5 text-sm hover:bg-accent">
                Fasilitas Lab
              </a>
              <a href="#sambutan" onClick={closeMenu} className="block rounded-lg px-3 py-2.5 text-sm hover:bg-accent">
                Sambutan Kepala Lab
              </a>
              <a href="#visi-misi" onClick={closeMenu} className="block rounded-lg px-3 py-2.5 text-sm hover:bg-accent">
                Visi &amp; Misi
              </a>
              <a href="#mitra" onClick={closeMenu} className="block rounded-lg px-3 py-2.5 text-sm hover:bg-accent">
                Profil Mitra
              </a>
              <a href="#informasi" onClick={closeMenu} className="block rounded-lg px-3 py-2.5 text-sm hover:bg-accent">
                Informasi &amp; Kontak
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
  )
}
