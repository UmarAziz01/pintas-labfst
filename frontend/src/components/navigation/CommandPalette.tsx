import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  Building2,
  Calendar,
  CalendarClock,
  CheckSquare,
  CornerDownLeft,
  DoorOpen,
  FileText,
  Globe,
  KeyRound,
  Laptop,
  LayoutDashboard,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  UserCircle,
  Users,
  Boxes,
  AppWindow,
} from "lucide-react"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useTheme } from "@/components/providers/theme-provider"
import { useLanguage } from "@/components/providers/language-provider"
import { usePermission } from "@/hooks/usePermission"

interface CommandItem {
  id: string
  label: string
  category: string
  keywords?: string
  icon: typeof Search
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

  const { user, tenant } = usePintasAuthStore()
  const { setTheme } = useTheme()
  const { language, setLanguage } = useLanguage()
    const canManageTenant = usePermission("tenant:manage")
  const canManageOrg = usePermission("org_unit:manage")
  const canManageMembers = usePermission("member:manage")
  const canManageRoles = usePermission("role:manage")
  const canApprove = usePermission("approval_task:act")
  const canReadAudit = usePermission("audit:read")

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

    const list: CommandItem[] = [
      {
        id: "nav-dashboard",
        label: isEn ? "Dashboard" : "Beranda",
        category: navGroup,
        keywords: "home beranda dashboard",
        icon: LayoutDashboard,
        action: () => navigate("/beranda"),
      },
      {
        id: "nav-public-cal",
        label: isEn ? "Public Lab Calendar" : "Kalender Lab Publik",
        category: navGroup,
        keywords: "kalender calendar jadwal publik",
        icon: Calendar,
        action: () => navigate("/public/calendar"),
      },
      {
        id: "nav-profile",
        label: isEn ? "User Profile" : "Profil Pengguna",
        category: navGroup,
        keywords: "profile akun user",
        icon: UserCircle,
        action: () => navigate("/profil"),
      },
      {
        id: "nav-settings-general",
        label: isEn ? "Appearance & Language Preferences" : "Pengaturan Tampilan & Bahasa",
        category: navGroup,
        keywords: "theme warna bahasa settings general preferences",
        icon: Settings,
        action: () => navigate("/settings/general"),
      },
    ]

    if (user?.is_platform_admin) {
      list.push(
        {
          id: "nav-platform-tenants",
          label: isEn ? "Manage Tenants & All Labs" : "Kelola Tenant & Seluruh Lab",
          category: navGroup,
          keywords: "platform tenant lab department org",
          icon: Globe,
          action: () => navigate("/platform/tenants"),
        },
        {
          id: "nav-platform-users",
          label: isEn ? "Manage Users & Accounts" : "Akun & Pengguna",
          category: navGroup,
          keywords: "user akun password email username",
          icon: Users,
          action: () => navigate("/users"),
        },
      )
    }

    if (tenant) {
      list.push(
        {
          id: "nav-letters",
          label: isEn ? "Letters & Samples" : "Persuratan & Sampel",
          category: navGroup,
          keywords: "surat letter f-06 bebas lab",
          icon: FileText,
          action: () => navigate("/letters"),
        },
        {
          id: "nav-bookings",
          label: isEn ? "Room & Equipment Bookings" : "Peminjaman Ruang & Alat",
          category: navGroup,
          keywords: "booking pinjam ruang alat",
          icon: CalendarClock,
          action: () => navigate("/bookings"),
        },
        {
          id: "nav-rooms",
          label: isEn ? "Lab Rooms & Schedule" : "Ruang & Jadwal Lab",
          category: navGroup,
          keywords: "rooms ruang jadwal",
          icon: DoorOpen,
          action: () => navigate("/rooms"),
        },
        {
          id: "nav-inventory",
          label: isEn ? "Inventory & Assets" : "Inventaris & Stok Alat",
          category: navGroup,
          keywords: "inventory aset barang stok",
          icon: Boxes,
          action: () => navigate("/inventory"),
        },
        {
          id: "nav-portal",
          label: isEn ? "Campus App Portal" : "Portal Aplikasi Kampus",
          category: navGroup,
          keywords: "portal launcher",
          icon: AppWindow,
          action: () => navigate("/portal"),
        },
      )

      if (canApprove) {
        list.push({
          id: "nav-approvals",
          label: isEn ? "Approval Inbox" : "Kotak Masuk Persetujuan",
          category: navGroup,
          keywords: "approval persetujuan inbox",
          icon: CheckSquare,
          action: () => navigate("/approvals"),
        })
      }
      if (canManageOrg) {
        list.push({
          id: "nav-org-units",
          label: isEn ? "Organization Structure" : "Organisasi & Departemen",
          category: navGroup,
          keywords: "org unit fakultas prodi lab",
          icon: Building2,
          action: () => navigate("/org-units"),
        })
      }
      if (canManageMembers && !user?.is_platform_admin) {
        list.push({
          id: "nav-tenant-users",
          label: isEn ? "Manage Accounts & Members" : "Akun & Pengguna",
          category: navGroup,
          keywords: "user member akun password email username",
          icon: Users,
          action: () => navigate("/users"),
        })
      }
      if (canManageRoles) {
        list.push({
          id: "nav-iam-roles",
          label: isEn ? "Roles & Permissions" : "Role & Hak Akses",
          category: navGroup,
          keywords: "iam role permission rbac",
          icon: ShieldCheck,
          action: () => navigate("/iam/roles"),
        })
      }
      if (canManageTenant || user?.is_platform_admin) {
        list.push({
          id: "nav-sso",
          label: isEn ? "Tenant SSO Settings" : "Pengaturan SSO Tenant",
          category: navGroup,
          keywords: "sso oidc keycloak",
          icon: KeyRound,
          action: () => navigate("/settings/sso"),
        })
      }
      if (canReadAudit || user?.is_platform_admin) {
        list.push({
          id: "nav-audit",
          label: isEn ? "Audit Logs" : "Log Aktivitas",
          category: navGroup,
          keywords: "audit log",
          icon: ShieldCheck,
          action: () => navigate("/settings/audit-logs"),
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
  }, [
    isEn,
    user?.is_platform_admin,
    tenant,
    canApprove,
    canManageOrg,
    canManageRoles,
    canManageTenant,
    canReadAudit,
    navigate,
    setTheme,
    setLanguage,
  ])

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
