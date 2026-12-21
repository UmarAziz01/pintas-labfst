import { useState } from "react"
import { Link, Outlet, useLocation } from "react-router-dom"
import Sidebar from "@/components/navigation/Sidebar"
import { CommandPalette } from "@/components/navigation/CommandPalette"
import { BannerStack } from "@/components/feedback/FeedbackOverlay"
import { Button } from "@/components/ui/button"
import { NotificationBell } from "@/features/notifications/components/NotificationBell"
import { useNotificationRealtime } from "@/features/notifications/api/useNotificationRealtime"
import { Code2, Menu } from "lucide-react"

export default function MainLayout() {
  const location = useLocation()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  // Satu-satunya sumber notifikasi realtime untuk seluruh aplikasi.
  useNotificationRealtime()

  // Tutup panel navigasi setiap kali rute berubah. Pola "state saat render"
  // dipakai agar tidak perlu effect yang menulis state.
  const navKey = `${location.pathname}${location.search}`
  const [lastNavKey, setLastNavKey] = useState(navKey)
  if (navKey !== lastNavKey) {
    setLastNavKey(navKey)
    setMobileNavOpen(false)
  }

  return (
    <div className="flex h-screen overflow-hidden bg-white dark:bg-zinc-950">
      {/* Sidebar Resizable — di mobile jadi panel geser */}
      <Sidebar mobileOpen={mobileNavOpen} onMobileOpenChange={setMobileNavOpen} />

      {/* Area Konten Utama + Top Utility Bar + Footer */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {/* Topbar khusus mobile: logo di kiri, tombol menu di kanan */}
        <header className="md:hidden sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bg-white/90 dark:bg-zinc-950/90 backdrop-blur px-4">
          <Link
            to="/beranda"
            className="flex items-center gap-2.5 min-w-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <img
              src="/favicon.svg"
              alt="Pintas"
              width={28}
              height={28}
              className="h-7 w-7 shrink-0"
            />
            <span className="font-bold text-base tracking-tight truncate">Pintas</span>
          </Link>

          <div className="flex items-center gap-1">
            <NotificationBell />
            <Button
              variant="ghost"
              size="icon-lg"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka menu navigasi"
              title="Buka menu navigasi"
            >
              <Menu className="h-6 w-6" />
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8">
          <BannerStack />
          <Outlet />
        </main>

        <footer className="py-4 text-center text-sm text-muted-foreground border-t bg-white dark:bg-zinc-950">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
            <span>&copy; 2026 Pintas — One Gate SIM Lab. All rights reserved.</span>
            <span className="hidden sm:inline">&bull;</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <Code2 className="h-4 w-4" />
              <span>sinflab.my.id</span>
            </span>
          </div>
        </footer>

        <CommandPalette />
      </div>
    </div>
  )
}
