import { useEffect, useMemo, useState, type ComponentType } from "react"
import { useNavigate } from "react-router-dom"
import {
  CornerDownLeft,
  Laptop,
  Moon,
  Search,
  Sun,
  Globe,
} from "lucide-react"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  NAV_GROUPS,
  PERSONAL_ITEMS,
  buildNavGroups,
} from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useTheme } from "@/components/providers/theme-provider"
import { useLanguage } from "@/components/providers/language-provider"

interface CommandItem {
  id: string
  label: string
  category: string
  keywords?: string
  icon: ComponentType<{ className?: string }>
  shortcut?: string
  action: () => void
}

export const COMMAND_PALETTE_OPEN_EVENT = "pintas-open-command-palette"

export function openCommandPalette() {
  window.dispatchEvent(new CustomEvent(COMMAND_PALETTE_OPEN_EVENT))
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const navigate = useNavigate()

  const { setTheme } = useTheme()
  const { language, setLanguage } = useLanguage()
  /** Permission efektif user — sumber yang sama dengan Sidebar. */
  const permissions = useEffectivePermissions()
  const { user } = usePintasAuthStore()

  const isEn = language === "en"

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((prev) => !prev)
      }
    }
    const onOpenEvent = () => setOpen(true)
    window.addEventListener("keydown", onKeyDown)
    window.addEventListener(COMMAND_PALETTE_OPEN_EVENT, onOpenEvent)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener(COMMAND_PALETTE_OPEN_EVENT, onOpenEvent)
    }
  }, [])

  const items = useMemo<CommandItem[]>(() => {
    const navGroup = isEn ? "Navigation" : "Navigasi"
    const actionGroup = isEn ? "Preferences & Quick Actions" : "Preferensi & Aksi Cepat"

    const list: CommandItem[] = []

    // Menu persis seperti yang tampil di Sidebar (permission-driven).
    for (const item of PERSONAL_ITEMS) {
      list.push({
        id: `nav-${item.path}`,
        label: item.label,
        category: navGroup,
        keywords: `${item.path} ${item.label}`,
        icon: item.icon,
        action: () => navigate(item.path),
      })
    }

    for (const group of buildNavGroups(NAV_GROUPS, permissions, {
      isPlatformAdmin: Boolean(user?.is_platform_admin),
    })) {
      for (const item of group.items) {
        list.push({
          id: `nav-${item.path}`,
          label: item.label,
          category: isEn ? `${navGroup} · ${group.label}` : `${navGroup} · ${group.label}`,
          keywords: `${item.path} ${item.label} ${group.label}`,
          icon: item.icon,
          action: () => navigate(item.path),
        })
      }
    }

    list.push(
      {
        id: "act-theme-system",
        label: isEn ? "Theme: System Default" : "Tema: Ikuti Sistem",
        category: actionGroup,
        keywords: "theme system os",
        icon: Laptop,
        action: () => setTheme("system"),
      },
      {
        id: "act-theme-light",
        label: isEn ? "Theme: Light Mode" : "Tema: Mode Terang",
        category: actionGroup,
        keywords: "theme light terang",
        icon: Sun,
        action: () => setTheme("light"),
      },
      {
        id: "act-theme-dark",
        label: isEn ? "Theme: Dark Mode" : "Tema: Mode Gelap",
        category: actionGroup,
        keywords: "theme dark gelap",
        icon: Moon,
        action: () => setTheme("dark"),
      },
      {
        id: "act-lang-id",
        label: "Bahasa: Indonesia (ID)",
        category: actionGroup,
        keywords: "language bahasa indonesia id",
        icon: Globe,
        action: () => setLanguage("id"),
      },
      {
        id: "act-lang-en",
        label: "Language: English (EN)",
        category: actionGroup,
        keywords: "language bahasa english en",
        icon: Globe,
        action: () => setLanguage("en"),
      },
    )

    return list
  }, [isEn, permissions, user?.is_platform_admin, navigate, setTheme, setLanguage])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.keywords?.toLowerCase().includes(q) ?? false),
    )
  }, [items, query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query, open])

  const executeItem = (item?: CommandItem) => {
    if (!item) return
    item.action()
    setOpen(false)
    setQuery("")
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="p-0 gap-0 max-w-lg overflow-hidden">
        <div className="flex items-center border-b px-3">
          <Search className="h-4 w-4 text-muted-foreground shrink-0 mr-2" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault()
                setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0))
              } else if (e.key === "ArrowUp") {
                e.preventDefault()
                setActiveIndex((prev) =>
                  filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0,
                )
              } else if (e.key === "Enter") {
                e.preventDefault()
                executeItem(filtered[activeIndex])
              }
            }}
            placeholder={
              isEn ? "Search pages, settings, or actions..." : "Cari halaman, pengaturan, atau aksi..."
            }
            className="border-0 focus-visible:ring-0 h-11 px-0 text-sm shadow-none"
          />
          <kbd className="hidden sm:inline-flex items-center rounded border bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-6">
              {isEn ? "No matching commands found." : "Tidak ada perintah atau halaman yang cocok."}
            </p>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon
              const isActive = idx === activeIndex
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => executeItem(item)}
                  className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    isActive
                      ? "bg-primary/10 text-primary font-medium"
                      : "hover:bg-accent text-foreground"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-muted-foreground">{item.category}</span>
                    {isActive && <CornerDownLeft className="h-3.5 w-3.5 opacity-70" />}
                  </div>
                </button>
              )
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
