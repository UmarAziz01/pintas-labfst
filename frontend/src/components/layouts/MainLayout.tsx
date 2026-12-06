import { Outlet } from "react-router-dom"
import Sidebar from "@/components/navigation/Sidebar"
import { CommandPalette, openCommandPalette } from "@/components/navigation/CommandPalette"
import { BannerStack } from "@/components/feedback/FeedbackOverlay"
import { useLanguage } from "@/components/providers/language-provider"
import { Code2, Search } from "lucide-react"

export default function MainLayout() {
  const { language } = useLanguage()

  return (
    <div className="flex h-screen overflow-hidden bg-white dark:bg-zinc-950">
      {/* Sidebar Resizable */}
      <Sidebar />

      {/* Area Konten Utama + Top Utility Bar + Footer */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {/* <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b bg-white/85 dark:bg-zinc-950/85 backdrop-blur px-6 md:px-8 py-2.5">
          <button
            type="button"
            onClick={openCommandPalette}
            className="flex items-center justify-between gap-4 w-full max-w-sm rounded-lg border bg-muted/40 hover:bg-muted/70 px-3 py-1.5 text-xs text-muted-foreground transition-colors"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span>{language === "en" ? "Quick search or jump to..." : "Cari cepat menu atau aksi..."}</span>
            </span>
            <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded border bg-background px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
              Ctrl+K
            </kbd>
          </button>
          <span className="hidden md:inline text-[11px] text-muted-foreground">
            {language === "en" ? "Drag files anywhere to upload" : "Seret file ke jendela untuk unggah cepat"}
          </span>
        </header> */}

        <main className="flex-1 p-6 md:p-8">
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