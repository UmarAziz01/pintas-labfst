import { useState, useRef, useEffect, useMemo } from "react"
import { LanguageToggle } from "@/components/language-toggle"
import { Link, useLocation, useNavigate } from "react-router-dom"
import type { LucideIcon } from "lucide-react"
import {
  LayoutDashboard,
  BarChart3,
  User,
  ShieldCheck,
  Laptop,
  HardDrive,
  Building2,
  GraduationCap,
  Users,
  Briefcase,
  FlaskConical,
  GitBranch,
  Shield,
  FileText,
  ClipboardCheck,
  CalendarDays,
  UserPlus,
  Cpu,
  Package,
  AlertTriangle,
  ListChecks,
  Wrench,
  CalendarClock,
  CalendarPlus,
  Inbox,
  QrCode,
  LayoutGrid,
  BellRing,
  Brain,
  Bell,
  Send,
  AppWindow,
  ScrollText,
  SlidersHorizontal,
  LogOut,
  Tag,
  Shapes,
  Settings,
  ChevronDown,
  Server,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronsUpDown,
  Layers,
  Network,
  KeyRound,
  Check,
  CalendarCheck,
  X,
  Search,
  Power,
  Workflow,
  Files,
  Mail,
  ClipboardList,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { ModeToggle } from "@/components/mode-toggle"
import { Spinner } from "@/components/Spinner"
import { useAuthStore } from "@/stores/useAuthStore"
import { useLogout, useRefresh } from "@/api/hooks"
import { markExplicitLogout } from "@/api/client"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { useMe } from "@/api/hooks";
import { userRolesFromMe } from "@/lib/rbac";
import {
  ADMIN_ROLES,
  LAB_ADMIN_ROLES,
  INVENTORY_ROLES,
  LETTER_ROLES,
  RESERVATION_ROLES,
  ROLES,
} from "@/lib/routeGates";

const SIDEBAR_WIDTH_KEY = "sidebar-width"
const SIDEBAR_COLLAPSED_KEY = "sidebar-collapsed"
const SUBMENU_LAB_KEY = "sidebar-sub-lab"
const SUBMENU_AUTH_KEY = "sidebar-sub-auth"
const SUBMENU_CONFIG_KEY = "sidebar-sub-config"

const MIN_WIDTH = 240
const MAX_WIDTH = 420
const DEFAULT_WIDTH = 260

const ACCOUNTS: AccountItem[] = [
  { id: "1", name: "Umar Abdul Aziz", role: "Super Admin", initials: "UA" },
  { id: "2", name: "Laboran Sistem", role: "Operator Lab", initials: "LS" },
  { id: "3", name: "Dosen Penguji", role: "Reviewer", initials: "DP" },
]

type AccountItem = {
  id: string
  name: string
  role: string
  initials: string
}

export function useVisibleSections(sections: MenuSection[]): MenuSection[] {
  const { data: me } = useMe()
  const userRoles = userRolesFromMe(me)

  const hasAccess = (roles?: readonly string[] | string[]) => {
    if (!roles || roles.length === 0) return true
    return roles.some((r) => userRoles.includes(r))
  }

  return sections
    .map((section) => {
      const visibleEntries = section.entries
        .map((entry) => {
          if (entry.type === "link") {
            return hasAccess(entry.roles) ? entry : null
          }

          // Jika tipe "group", cek role grup dan filter child links di dalamnya
          if (!hasAccess(entry.roles)) return null

          const visibleChildren = entry.children.filter((child) =>
            hasAccess(child.roles)
          )

          if (visibleChildren.length === 0) return null

          return {
            ...entry,
            children: visibleChildren,
          }
        })
        .filter((entry): entry is MenuEntry => entry !== null)

      return {
        ...section,
        entries: visibleEntries,
      }
    })
    .filter((section) => section.entries.length > 0)
}
function initialsFromName(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  )
}

function authUserToItem(u: { id: string; full_name: string; username: string; user_type: string }): AccountItem {
  const name = u.full_name || u.username
  return {
    id: u.id,
    name,
    role: u.user_type,
    initials: initialsFromName(name),
  }
}

type MenuLink = {
  type: "link"
  label: string
  path: string
  icon: LucideIcon
  roles?: readonly string[] | string[]
}

type MenuGroup = {
  type: "group"
  key: string
  label: string
  icon: LucideIcon
  defaultOpen: boolean
  children: MenuLink[]
  roles?: readonly string[] | string[]
}

type MenuEntry = MenuLink | MenuGroup

type MenuSection = {
  label: string
  entries: MenuEntry[]
}

const NAV_SECTIONS: MenuSection[] = [
  {
    label: "Overview",
    entries: [
      { type: "link", label: "Dashboard", path: "/dashboard", icon: LayoutDashboard },
      { type: "link", label: "Stat Analytics", path: "/dashboard/analytics", icon: BarChart3 },
    ],
  },
  {
    label: "Autentikasi & Akun",
    entries: [
      { type: "link", label: "Profil Pengguna", path: "/profile", icon: User },
      { type: "link", label: "Keamanan & MFA", path: "/security/mfa", icon: ShieldCheck },
      { type: "link", label: "Active Sessions", path: "/security/sessions", icon: Laptop },
    ],
  },
  {
    label: "Master Data Core",
    entries: [
      { type: "link", label: "Data Instansi & Kampus", path: "/admin/institutions", icon: Building2, roles: ADMIN_ROLES },
      { type: "link", label: "Fakultas & Prodi", path: "/admin/faculties-prodi", icon: GraduationCap, roles: ADMIN_ROLES },
      { type: "link", label: "Pengguna System", path: "/admin/users", icon: Users, roles: ADMIN_ROLES  },
      { type: "link", label: "Data Mahasiswa", path: "/admin/mahasiswa", icon: GraduationCap, roles: ADMIN_ROLES  },
      { type: "link", label: "Data Dosen", path: "/admin/dosen", icon: Briefcase, roles: ADMIN_ROLES  },
      { type: "link", label: "Data Aslab & Staff", path: "/admin/aslab-staff", icon: FlaskConical, roles: ADMIN_ROLES  },
      { type: "link", label: "Organisasi Kampus", path: "/admin/organizations", icon: GitBranch, roles: ADMIN_ROLES  },
    ],
  },
  {
    label: "Hak Akses & T-RBAC",
    entries: [
      { type: "link", label: "Role & Permission Matrix", path: "/admin/roles-permissions", icon: Shield, roles: ADMIN_ROLES },
      { type: "link", label: "Pengajuan Peran", path: "/role-requests", icon: FileText },
      { type: "link", label: "Persetujuan Peran", path: "/admin/role-approvals", icon: ClipboardCheck,roles: [ROLES.SUPER_ADMIN] },
    ],
  },
  {
    label: "Form Builder (RJSF)",
    entries: [
      { type: "link", label: "Form Templates", path: "/admin/form-templates", icon: Files, roles: ADMIN_ROLES },
      { type: "link", label: "Approval Flows", path: "/admin/approval-flows", icon: Workflow, roles: ADMIN_ROLES },
    ],
  },
  {
    label: "Dynamic Forms",
    entries: [
      { type: "link", label: "Daftar Form", path: "/forms", icon: ClipboardList },
      { type: "link", label: "My Submissions", path: "/submissions", icon: FileText },
      { type: "link", label: "Approval Inbox", path: "/inbox", icon: Inbox },
      { type: "link", label: "My Letters", path: "/letters", icon: Mail },
    ],
  },
  {
    label: "Periode & Pengurus Lab",
    entries: [
      { type: "link", label: "Periode Akademik", path: "/admin/academic-periods", icon: CalendarDays, roles: ADMIN_ROLES },
      { type: "link", label: "Penugasan Aslab & Staff", path: "/admin/staff-assignments", icon: UserPlus, roles: ADMIN_ROLES },
    ],
  },
  {
    label: "Manajemen Lab",
    entries: [
      {
        type: "group",
        key: SUBMENU_LAB_KEY,
        label: "Fasilitas Lab",
        icon: Building2,
        defaultOpen: true,
        roles: LAB_ADMIN_ROLES,
        children: [
          { type: "link", label: "Simulasi Notifikasi", path: "/notification-simulator", icon: Bell },
          { type: "link", label: "Master Prodi & Lab", path: "/laboratorium/master", icon: Layers },
          { type: "link", label: "Hierarki Unit", path: "/laboratorium/hierarki", icon: Network },
          { type: "link", label: "Deployment Center", path: "/admin/laboratories/deployment", icon: Power },
          { type: "link", label: "Jadwal Reservasi", path: "/laboratorium/jadwal", icon: CalendarCheck },
          { type: "link", label: "Perangkat & Node", path: "/laboratorium/inventaris", icon: Server },
        ],
      },
      {
        type: "group",
        key: SUBMENU_AUTH_KEY,
        label: "Akses & Pengguna",
        icon: ShieldCheck,
        defaultOpen: false,
        children: [
          { type: "link", label: "Data Pengguna", path: "/users", icon: Users },
          { type: "link", label: "SSO Clients", path: "/sso-client", icon: KeyRound },
        ],
      },
      {
        type: "group",
        key: "surat",
        label: "Surat Peminjaman",
        icon: ScrollText,
        defaultOpen: false,
        children: [
          { type: "link", label: "Ajukan Surat", path: "/surat/new", icon: CalendarPlus },
          { type: "link", label: "Daftar Surat", path: "/surat", icon: FileText },
          { type: "link", label: "Template Surat", path: "/letter/templates", icon: Tag },
        ],
      },
    ],
  },
  {
    label: "Inventaris Lab (LIMS)",
    entries: [
      { type: "link", label: "Tipe Aset", path: "/inventory/asset-types", icon: Shapes, roles: INVENTORY_ROLES },
      { type: "link", label: "Kategori Aset", path: "/inventory/categories", icon: Tag, roles: INVENTORY_ROLES },
      { type: "link", label: "Aset PC Lab", path: "/inventory/assets", icon: HardDrive, roles: INVENTORY_ROLES },
      { type: "link", label: "Daftar Aset", path: "/inventory/asset-lists", icon: Cpu, roles: INVENTORY_ROLES },
      { type: "link", label: "Data Kerusakan Aset", path: "/inventory/damages", icon: AlertTriangle, roles: INVENTORY_ROLES },
      { type: "link", label: "Barang Habis Pakai", path: "/inventory/consumables", icon: Package, roles: INVENTORY_ROLES },
    ],
  },
  {
    label: "Damage & Maintenance",
    entries: [
      { type: "link", label: "Laporkan Kerusakan", path: "/maintenance/reports/new", icon: AlertTriangle, roles: INVENTORY_ROLES },
      { type: "link", label: "Daftar Kerusakan", path: "/maintenance/reports", icon: ListChecks, roles: INVENTORY_ROLES },
      { type: "link", label: "Histori Perbaikan", path: "/maintenance/logs", icon: Wrench, roles: INVENTORY_ROLES },
    ],
  },
  {
    label: "Reservasi & Surat FSM",
    entries: [
      { type: "link", label: "Kalender Jadwal Lab", path: "/reservations/schedule", icon: CalendarClock, roles: INVENTORY_ROLES },
      { type: "link", label: "Pengajuan Reservasi", path: "/reservations/new", icon: CalendarPlus, roles: INVENTORY_ROLES },
      { type: "link", label: "Antrean Persetujuan FSM", path: "/reservations/approval-queue", icon: Inbox, roles: INVENTORY_ROLES },
      { type: "link", label: "Validasi QR Surat", path: "/verify-surat", icon: QrCode },
    ],
  },
  {
    label: "Monitoring PC & AI Agent",
    entries: [
      { type: "link", label: "Live Grid Workstation 200 PC", path: "/monitoring/workstations", icon: LayoutGrid },
      { type: "link", label: "Security Alerts", path: "/monitoring/alerts", icon: BellRing },
      { type: "link", label: "AI Telemetry Logs", path: "/monitoring/ai-telemetry", icon: Brain },
    ],
  },
  {
    label: "Notifikasi & Outbox",
    entries: [
      { type: "link", label: "In-App Notifications", path: "/notifications", icon: Bell },
      { type: "link", label: "Outbox Delivery Monitor", path: "/admin/outbox-monitor", icon: Send },
    ],
  },
  {
    label: "Sistem",
    entries: [
      { type: "link", label: "Log Aktivitas", path: "/logs", icon: FileText },
      {
        type: "group",
        key: SUBMENU_CONFIG_KEY,
        label: "Pengaturan",
        icon: Settings,
        defaultOpen: false,
        children: [
          { type: "link", label: "Umum", path: "/settings/general", icon: SlidersHorizontal },
          { type: "link", label: "Keamanan", path: "/settings/security", icon: ShieldCheck },
        ],
      },
    ],
  },
  {
    label: "System Tools & Settings",
    entries: [
      { type: "link", label: "Portal App Eksternal", path: "/admin/external-apps", icon: AppWindow },
      { type: "link", label: "Audit Logs System", path: "/admin/audit-logs", icon: ScrollText },
      { type: "link", label: "Preferensi Sistem", path: "/settings/preferences", icon: SlidersHorizontal },
    ],
  },
]

const GROUPS: MenuGroup[] = NAV_SECTIONS.flatMap((s) => s.entries).filter(
  (e): e is MenuGroup => e.type === "group"
)

export default function Sidebar() {
  const location = useLocation()
  const navigate = useNavigate()
  const visibleSections = useVisibleSections(NAV_SECTIONS)
  const { user, savedAccounts, clear, removeSavedAccount, switchActiveAccount, updateUser } = useAuthStore()
  const logoutMutation = useLogout()
  const refreshMutation = useRefresh()

  const [searchQuery, setSearchQuery] = useState("")
  const searchInputRef = useRef<HTMLInputElement>(null)

  const displayUser: AccountItem = user
    ? authUserToItem(user)
    : ACCOUNTS[0]

  const knownAccounts: AccountItem[] =
    savedAccounts.length > 0
      ? savedAccounts.map(authUserToItem)
      : user
        ? [authUserToItem(user)]
        : ACCOUNTS

  const [activeAccountId, setActiveAccountId] = useState<string>(displayUser.id)
  const [showLogoutDialog, setShowLogoutDialog] = useState(false)
  const [showForgetDialog, setShowForgetDialog] = useState(false)
  const [accountToForget, setAccountToForget] = useState<AccountItem | null>(null)

  useEffect(() => {
    if (user) setActiveAccountId(user.id)
  }, [user?.id])

  async function handleLogout(logoutAll: boolean = false) {
    markExplicitLogout()
    clear()
    if (logoutAll) {
      localStorage.removeItem("savedAccounts")
    }
    navigate("/login", { replace: true })
    logoutMutation.mutate()
  }

  async function handleSwitchAccount(target: AccountItem) {
    if (target.id === activeAccountId) return

    switchActiveAccount(target.id)

    try {
      await refreshMutation.mutateAsync()
    } catch {
      navigate(`/login?switchTo=${encodeURIComponent(target.name)}`, { replace: true })
      return
    }

    const targetUser = savedAccounts.find((a) => a.id === target.id)
    if (targetUser) {
      updateUser(targetUser)
      setActiveAccountId(target.id)
    }
  }

  async function handleAddAnotherAccount() {
    navigate("/login?addAccount=1", { replace: true })
  }

  const [isCollapsed, setIsCollapsed] = useState(
    () => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true"
  )
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY)
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH
  })
  const [isResizing, setIsResizing] = useState(false)
  const sidebarRef = useRef<HTMLElement>(null)

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {}
    for (const g of GROUPS) {
      const saved = localStorage.getItem(g.key)
      map[g.key] = saved === null ? g.defaultOpen : saved === "true"
    }
    return map
  })

  const isActive = (path: string) => location.pathname === path

  const handleToggleGroup = (key: string, open: boolean) => {
    setOpenGroups((prev) => ({ ...prev, [key]: open }))
    localStorage.setItem(key, String(open))
  }

  // Filter sections & groups berdasarkan query pencarian
  const filteredSections = useMemo(() => {
    if (!searchQuery.trim()) return visibleSections

    const query = searchQuery.toLowerCase().trim()

    return visibleSections.map((section) => {
      const sectionMatches = section.label.toLowerCase().includes(query)

      const matchedEntries = section.entries
        .map((entry) => {
          if (entry.type === "link") {
            const matches = sectionMatches || entry.label.toLowerCase().includes(query)
            return matches ? entry : null
          }

          const groupLabelMatches = entry.label.toLowerCase().includes(query)
          const matchedChildren = entry.children.filter(
            (c) => sectionMatches || groupLabelMatches || c.label.toLowerCase().includes(query)
          )

          if (sectionMatches || groupLabelMatches || matchedChildren.length > 0) {
            return {
              ...entry,
              children: matchedChildren.length > 0 ? matchedChildren : entry.children,
            }
          }
          return null
        })
        .filter(Boolean) as MenuEntry[]

      return {
        ...section,
        entries: matchedEntries,
      }
    }).filter((section) => section.entries.length > 0)
  }, [searchQuery, visibleSections])

  useEffect(() => {
    const handleSidebarEvent = () => {
      const savedState = localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true"
      setIsCollapsed(savedState)
    }

    window.addEventListener("sidebar-toggle", handleSidebarEvent)
    return () => window.removeEventListener("sidebar-toggle", handleSidebarEvent)
  }, [])

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return
      const newWidth = e.clientX
      if (newWidth >= MIN_WIDTH && newWidth <= MAX_WIDTH) {
        setSidebarWidth(newWidth)
        localStorage.setItem(SIDEBAR_WIDTH_KEY, newWidth.toString())
      }
    }

    const handleMouseUp = () => setIsResizing(false)

    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove)
      document.addEventListener("mouseup", handleMouseUp)
      document.body.style.cursor = "col-resize"
      document.body.style.userSelect = "none"
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove)
      document.removeEventListener("mouseup", handleMouseUp)
      document.body.style.cursor = "default"
      document.body.style.userSelect = "auto"
    }
  }, [isResizing])

  useEffect(() => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, isCollapsed.toString())
  }, [isCollapsed])

  const handleLogoutClick = () => {
    if (knownAccounts.length > 1) {
      setShowLogoutDialog(true)
    } else {
      handleLogout(false)
    }
  }

  return (
    <>
      <aside
        ref={sidebarRef}
        className={`border-r bg-white dark:bg-zinc-950 flex flex-col justify-between h-screen sticky top-0 transition-[width] duration-200 ease-out z-20 select-none ${
          isCollapsed ? "w-16" : ""
        }`}
        style={{
          width: isCollapsed ? "68px" : `${sidebarWidth}px`,
        }}
      >
        {/* Header Logo & Expand/Collapse */}
        <div className="h-14 border-b flex items-center justify-between px-3 gap-2 shrink-0">
          {!isCollapsed ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="https://uinsa.ac.id/wp-content/uploads/2025/11/sinf-high-resolution-logo-color-on-transparent-background.png"
                  alt="Logo SI"
                  className="h-7 w-auto max-w-[32px] object-contain shrink-0"
                />
                <span className="font-bold text-sm tracking-tight truncate">
                  One Gate
                </span>
              </div>
              <button
                type="button"
                className="h-8 w-8 flex items-center justify-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-muted-foreground transition-colors shrink-0"
                onClick={() => setIsCollapsed(true)}
                title="Tutup sidebar"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="w-full flex justify-center items-center">
              <button
                type="button"
                className="group relative h-9 w-9 flex items-center justify-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                onClick={() => setIsCollapsed(false)}
                title="Buka sidebar"
              >
                <img
                  src="https://uinsa.ac.id/wp-content/uploads/2025/11/sinf-high-resolution-logo-color-on-transparent-background.png"
                  alt="Logo SI"
                  className="h-6 w-auto max-w-[26px] object-contain transition-opacity duration-150 group-hover:opacity-0"
                />
                <PanelLeftOpen className="h-4 w-4 absolute text-primary opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
              </button>
            </div>
          )}
        </div>

        {/* Search Bar Section */}
        <div className="p-2 border-b border-zinc-100 dark:border-zinc-800/60 shrink-0">
          {!isCollapsed ? (
            <div className="relative flex items-center">
              <Search className="absolute left-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Cari menu & grup..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-8 pl-8 pr-7 text-xs rounded-md bg-zinc-100/80 dark:bg-zinc-900 border border-transparent focus:border-primary/40 focus:bg-background focus:outline-none transition-all placeholder:text-muted-foreground/70"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ) : (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setIsCollapsed(false)
                  setTimeout(() => searchInputRef.current?.focus(), 150)
                }}
                className="h-8 w-8 flex items-center justify-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-muted-foreground transition-colors"
                title="Cari Menu"
              >
                <Search className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* List Menu */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-2 space-y-4">
          {filteredSections.length === 0 ? (
            <div className="text-center py-6 px-2 text-xs text-muted-foreground">
              Tidak ada menu yang sesuai dengan "{searchQuery}"
            </div>
          ) : (
            filteredSections.map((section) => (
              <div key={section.label} className="space-y-1">
                {!isCollapsed && (
                  <p className="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    {section.label}
                  </p>
                )}
                {section.entries.map((entry) =>
                  entry.type === "link" ? (
                    <SidebarLink
                      key={entry.path}
                      entry={entry}
                      isActive={isActive}
                      isCollapsed={isCollapsed}
                    />
                  ) : (
                    <SidebarGroup
                      key={entry.key}
                      group={entry}
                      isActive={isActive}
                      isCollapsed={isCollapsed}
                      open={Boolean(searchQuery) || (openGroups[entry.key] ?? entry.defaultOpen)}
                      onOpenChange={(open) => handleToggleGroup(entry.key, open)}
                    />
                  )
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer Profil, Switch Theme, Settings & Logout */}
        <div className="p-2 border-t bg-zinc-50/75 dark:bg-zinc-900/50 space-y-1.5 shrink-0 flex flex-col">
          {/* Language & Mode Toggle & Settings Row */}
          {isCollapsed ? (
            <div className="flex flex-col gap-1 justify-center">
              <LanguageToggle isCollapsed={isCollapsed} />
              <ModeToggle isCollapsed={isCollapsed} />
              <Link
                to="/settings/general"
                className="h-8 w-8 flex items-center justify-center rounded-md text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50 transition-colors mx-auto"
                title="Settings"
                aria-label="Settings"
              >
                <Settings className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              <LanguageToggle isCollapsed={false} />
              <ModeToggle isCollapsed={false} />
              <Link
                to="/settings/general"
                className="h-8 flex items-center justify-center gap-1.5 rounded-md text-xs font-medium text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50 transition-colors"
                title="Settings"
                aria-label="Settings"
              >
                <Settings className="h-4 w-4" />
                <span>Settings</span>
              </Link>
            </div>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger
              className={`w-full h-12 flex items-center rounded-lg ${
                isCollapsed ? "justify-center px-0" : "justify-between px-2"
              } hover:bg-white dark:hover:bg-zinc-800 border border-transparent hover:border-zinc-200 dark:hover:border-zinc-700 transition-colors`}
              title={isCollapsed ? displayUser.name : undefined}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Avatar className="h-7 w-7 shrink-0">
                  <AvatarFallback className="bg-primary text-primary-foreground text-xs font-semibold">
                    {displayUser.initials}
                  </AvatarFallback>
                </Avatar>
                {!isCollapsed && (
                  <div className="flex flex-col text-left truncate leading-tight">
                    <span className="text-xs font-semibold truncate">
                      {displayUser.name}
                    </span>
                    <span className="text-[10px] text-muted-foreground truncate">
                      {displayUser.role}
                    </span>
                  </div>
                )}
              </div>
              {!isCollapsed && (
                <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              )}
            </DropdownMenuTrigger>

            <DropdownMenuContent
              side={isCollapsed ? "right" : "top"}
              align="start"
              className="w-64 mb-2"
            >
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs">Profil Akun</DropdownMenuLabel>
                <DropdownMenuItem className="cursor-pointer" asChild>
                  <Link to="/profile" className="flex items-center w-full">
                    <User className="mr-2 h-4 w-4" /> Lihat Profil Lengkap
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuGroup>

              <DropdownMenuSeparator />

              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-[11px] text-muted-foreground font-normal">
                  Ganti Akun Terdaftar
                </DropdownMenuLabel>
                {knownAccounts.length === 0 && (
                  <p className="px-2 py-2 text-[11px] text-muted-foreground">
                    Belum ada akun tersimpan di browser ini.
                  </p>
                )}
                {knownAccounts.map((acc) => {
                  const isActiveAcc = activeAccountId === acc.id
                  const isSwitching = refreshMutation.isPending
                  return (
                    <DropdownMenuItem
                      key={acc.id}
                      onClick={() => handleSwitchAccount(acc)}
                      disabled={isActiveAcc || isSwitching}
                      className="flex items-center justify-between cursor-pointer group"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <Avatar className="h-5 w-5">
                          <AvatarFallback className="text-[9px]">
                            {acc.initials}
                          </AvatarFallback>
                        </Avatar>
                        <span className="text-xs truncate">{acc.name}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isSwitching && !isActiveAcc ? (
                          <Spinner size="sm" showDots={false} />
                        ) : isActiveAcc ? (
                          <Check className="h-3.5 w-3.5 text-primary" />
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              setAccountToForget(acc)
                              setShowForgetDialog(true)
                            }}
                            className="opacity-0 group-hover:opacity-100 h-5 w-5 inline-flex items-center justify-center rounded text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-all"
                            title={`Logout akun ${acc.name}`}
                            aria-label={`Logout akun ${acc.name}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </DropdownMenuItem>
                  )
                })}
              </DropdownMenuGroup>

              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="cursor-pointer text-xs"
                onClick={() => {
                  handleAddAnotherAccount()
                }}
              >
                <UserPlus className="mr-2 h-3.5 w-3.5" /> Tambah Akun Lain
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            type="button"
            onClick={handleLogoutClick}
            disabled={logoutMutation.isPending}
            className={`w-full h-8 flex items-center rounded-md text-xs font-medium text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 border border-red-200/60 dark:border-red-900/40 transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
              isCollapsed ? "justify-center px-0" : "justify-start px-2.5 gap-2"
            }`}
            title={isCollapsed ? "Logout" : undefined}
          >
            {logoutMutation.isPending ? (
              <Spinner size="sm" showDots={false} />
            ) : (
              <LogOut className="h-3.5 w-3.5 shrink-0" />
            )}
            {!isCollapsed && <span>{logoutMutation.isPending ? "Memproses..." : "Logout"}</span>}
          </button>
        </div>
      </aside>

      {/* Resize Handle Strip */}
      <div
        className="w-1 bg-transparent hover:bg-primary/20 cursor-col-resize active:bg-primary/40 transition-colors z-20"
        onMouseDown={() => setIsResizing(true)}
      />

      {/* Logout Confirmation Dialog */}
      <Dialog open={showLogoutDialog} onOpenChange={setShowLogoutDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Logout</DialogTitle>
            <DialogDescription>
              Anda memiliki beberapa akun yang terdaftar. Pilih bagaimana cara logout:
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Button
              onClick={() => {
                setShowLogoutDialog(false)
                handleLogout(false)
              }}
              className="w-full"
              variant="outline"
            >
              Logout Akun Aktif Saja
            </Button>
            <Button
              onClick={() => {
                setShowLogoutDialog(false)
                handleLogout(true)
              }}
              className="w-full bg-red-600 hover:bg-red-700 text-white"
            >
              Logout Semua Akun
            </Button>
          </div>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setShowLogoutDialog(false)}
            >
              Batal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi logout akun dari daftar "Ganti Akun Terdaftar" */}
      <Dialog
        open={showForgetDialog}
        onOpenChange={(open) => {
          setShowForgetDialog(open)
          if (!open) setAccountToForget(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Logout Akun?</DialogTitle>
            <DialogDescription>
              {accountToForget
                ? `Akun "${accountToForget.name}" akan dihapus dari daftar ganti akun di browser ini. Anda harus login kembali untuk mengaksesnya.`
                : "Akun ini akan dihapus dari daftar ganti akun di browser ini."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setShowForgetDialog(false)
                setAccountToForget(null)
              }}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              className="bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-700"
              onClick={() => {
                if (accountToForget) {
                  removeSavedAccount(accountToForget.id)
                }
                setShowForgetDialog(false)
                setAccountToForget(null)
              }}
            >
              Logout
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function SidebarLink({
  entry,
  isActive,
  isCollapsed,
}: {
  entry: MenuLink
  isActive: (path: string) => boolean
  isCollapsed: boolean
}) {
  const Icon = entry.icon
  const active = isActive(entry.path)

  return (
    <Link
      to={entry.path}
      style={
        active
          ? {
              backgroundColor: "var(--sidebar-active-bg)",
              color: "var(--sidebar-active-text)",
              boxShadow: "0 2px 8px var(--sidebar-active-shadow)",
            }
          : undefined
      }
      className={`w-full h-9 flex items-center rounded-md text-sm font-medium transition-all ${
        active
          ? "font-semibold border-l-2 border-[var(--sidebar-active-text)]"
          : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
      } ${isCollapsed ? "justify-center px-0" : "justify-start px-2.5 gap-2.5"}`}
      title={isCollapsed ? entry.label : undefined}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!isCollapsed && <span className="truncate">{entry.label}</span>}
    </Link>
  )
}

function ChildLink({
  child,
  isActive,
}: {
  child: MenuLink
  isActive: (path: string) => boolean
}) {
  const Icon = child.icon
  const active = isActive(child.path)

  return (
    <Link
      to={child.path}
      style={
        active
          ? {
              backgroundColor: "var(--sidebar-active-bg)",
              color: "var(--sidebar-active-text)",
              boxShadow: "0 2px 6px var(--sidebar-active-shadow)",
            }
          : undefined
      }
      className={`w-full h-8 flex items-center rounded-md px-2.5 gap-2 text-xs font-medium transition-all ${
        active
          ? "font-semibold border-l-2 border-[var(--sidebar-active-text)]"
          : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{child.label}</span>
    </Link>
  )
}

function SidebarGroup({
  group,
  isActive,
  isCollapsed,
  open,
  onOpenChange,
}: {
  group: MenuGroup
  isActive: (path: string) => boolean
  isCollapsed: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const Icon = group.icon
  const isAnyChildActive = group.children.some((child) => isActive(child.path))

  if (!isCollapsed) {
    return (
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <CollapsibleTrigger
          className={`w-full h-9 flex items-center justify-between px-2.5 rounded-md text-sm font-medium transition-all ${
            isAnyChildActive
              ? "text-primary dark:text-primary font-semibold"
              : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Icon className={`h-4 w-4 shrink-0 ${isAnyChildActive ? "text-primary" : ""}`} />
            <span className="truncate">{group.label}</span>
          </div>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-200 text-muted-foreground ${
              open ? "rotate-180" : ""
            }`}
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-1 pt-1 pl-4">
          {group.children.map((child) => (
            <ChildLink key={child.path} child={child} isActive={isActive} />
          ))}
        </CollapsibleContent>
      </Collapsible>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={`w-full h-9 flex items-center justify-center rounded-md transition-all ${
          isAnyChildActive
            ? "bg-primary/10 text-primary shadow-sm shadow-primary/5"
            : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
        }`}
        title={group.label}
      >
        <Icon className={`h-4 w-4 shrink-0 ${isAnyChildActive ? "text-primary" : ""}`} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start" className="w-52 ml-2">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-xs">{group.label}</DropdownMenuLabel>
          {group.children.map((child) => {
            const ChildIcon = child.icon
            const childActive = isActive(child.path)
            return (
              <DropdownMenuItem
                key={child.path}
                asChild
                className={childActive ? "bg-primary/10 text-primary font-medium" : ""}
              >
                <Link to={child.path} className="cursor-pointer flex items-center">
                  <ChildIcon className={`mr-2 h-3.5 w-3.5 ${childActive ? "text-primary" : ""}`} />
                  <span>{child.label}</span>
                </Link>
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}