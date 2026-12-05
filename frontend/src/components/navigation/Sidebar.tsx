import { useEffect, useRef, useState, type ComponentType } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import {
  LayoutDashboard,
  FileText,
  CheckSquare,
  CalendarClock,
  FlaskConical,
  Boxes,
  DoorOpen,
  Building2,
  ShieldCheck,
  AppWindow,
  Settings,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  UserCircle,
  Activity,
  ChevronsUpDown,
  Check,
  Plus,
  UserPlus,
  Globe,
  KeyRound,
  Users,
} from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"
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
// import { ModeToggle } from "@/components/mode-toggle"
// import { LanguageToggle } from "@/components/language-toggle"
import { Spinner } from "@/components/Spinner"
import { usePintasAuthStore } from "@/core/auth/authStore"
import {
  useJoinTenant,
  useLogout,
  useWorkspaces,
} from "@/features/auth/api/useAuthMutations"
import { normalizeApiError } from "@/core/api/errorHandler"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

const SIDEBAR_WIDTH_KEY = "sidebar-width"
const SIDEBAR_COLLAPSED_KEY = "sidebar-collapsed"

const MIN_WIDTH = 240
const MAX_WIDTH = 420
const DEFAULT_WIDTH = 260

function initialsFromName(name: string): string {
  return (
    name
      ?.split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  )
}

const PLATFORM_NAV_ITEMS = [
  { type: "link" as const, label: "Beranda", path: "/beranda", icon: LayoutDashboard },
  { type: "link" as const, label: "Kelola Tenant & Lab", path: "/platform/tenants", icon: Globe },
  { type: "link" as const, label: "Organisasi & Dept", path: "/org-units", icon: Building2 },
  { type: "link" as const, label: "Akun & Pengguna", path: "/users", icon: Users },
  { type: "link" as const, label: "Pengaturan SSO", path: "/settings/sso", icon: KeyRound },
  { type: "link" as const, label: "Role & Hak Akses", path: "/iam/roles", icon: ShieldCheck },
  { type: "link" as const, label: "Audit Logs", path: "/settings/audit-logs", icon: Activity },
  { type: "link" as const, label: "Profil", path: "/profil", icon: UserCircle },
]

const TENANT_OPERATIONAL_ITEMS = [
  { type: "link" as const, label: "Beranda", path: "/beranda", icon: LayoutDashboard },
  { type: "link" as const, label: "Persetujuan", path: "/approvals", icon: CheckSquare },
  { type: "link" as const, label: "Persuratan", path: "/letters", icon: FileText },
  { type: "link" as const, label: "Peminjaman", path: "/bookings", icon: CalendarClock },
  { type: "link" as const, label: "Ruang Lab", path: "/rooms", icon: DoorOpen },
  { type: "link" as const, label: "Praktikum", path: "/practicums", icon: FlaskConical },
  { type: "link" as const, label: "Inventaris", path: "/inventory", icon: Boxes },
  { type: "link" as const, label: "Portal Kampus", path: "/portal", icon: AppWindow },
  { type: "link" as const, label: "Profil", path: "/profil", icon: UserCircle },
]

const EXTERNAL_MEMBER_ITEMS = [
  { type: "link" as const, label: "Beranda", path: "/beranda", icon: LayoutDashboard },
  { type: "link" as const, label: "Persuratan", path: "/letters", icon: FileText },
  { type: "link" as const, label: "Peminjaman", path: "/bookings", icon: CalendarClock },
  { type: "link" as const, label: "Ruang Lab", path: "/rooms", icon: DoorOpen },
  { type: "link" as const, label: "Portal Kampus", path: "/portal", icon: AppWindow },
  { type: "link" as const, label: "Akun & Keanggotaan", path: "/users", icon: Users },
  { type: "link" as const, label: "Profil", path: "/profil", icon: UserCircle },
]

const GUEST_NAV_ITEMS = [
  { type: "link" as const, label: "Beranda", path: "/beranda", icon: LayoutDashboard },
  { type: "link" as const, label: "Profil", path: "/profil", icon: UserCircle },
]

const ADMIN_NAV_ITEMS = [
  { type: "link" as const, label: "Organisasi & Dept", path: "/org-units", icon: Building2 },
  { type: "link" as const, label: "Akun & Pengguna", path: "/users", icon: Users },
  { type: "link" as const, label: "Role & Hak Akses", path: "/iam/roles", icon: ShieldCheck },
  { type: "link" as const, label: "Pengaturan Tenant", path: "/settings/general", icon: Settings },
  { type: "link" as const, label: "Pengaturan SSO", path: "/settings/sso", icon: KeyRound },
  { type: "link" as const, label: "Audit Logs", path: "/settings/audit-logs", icon: Activity },
]

type AdminNavLink = (typeof ADMIN_NAV_ITEMS)[number]

export default function Sidebar() {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const {
    user,
    tenant,
    activeDepartment,
    savedAccounts,
    setActiveWorkspace,
    switchAccount,
  } = usePintasAuthStore()
  const logoutMutation = useLogout()
  const workspacesQ = useWorkspaces()
  const joinTenantMutation = useJoinTenant()
  const [showJoinTenantDialog, setShowJoinTenantDialog] = useState(false)
  const [joinCode, setJoinCode] = useState("")
  const [joinError, setJoinError] = useState<string | null>(null)

  const [isCollapsed, setIsCollapsed] = useState(
    () => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true",
  )
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY)
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH
  })
  const [isResizing, setIsResizing] = useState(false)
  const [searchQuery] = useState("")
  const [showLogoutDialog, setShowLogoutDialog] = useState(false)
  const sidebarRef = useRef<HTMLElement>(null)


  const isActive = (path: string) =>
    path === "/beranda" ? location.pathname === "/" || location.pathname === path : location.pathname === path || location.pathname.startsWith(path + "/")

  useEffect(() => {
    if (user) {
      // nothing — placeholder for cross-tab sync
    }
  }, [user?.id])

  const handleLogout = async () => {
    setShowLogoutDialog(false)
    await logoutMutation.mutateAsync(false)
    navigate("/login", { replace: true })
  }

  const activeMembership = (workspacesQ.data?.tenants ?? []).find((t) => t.id === tenant?.id)
  const isPlatformAdmin = Boolean(user?.is_platform_admin)
  const roleCodes = activeMembership?.role_codes ?? []
  const isTenantAdmin = roleCodes.includes("TENANT_ADMIN")
  const isSubOrgOrDept = roleCodes.some((r) =>
    ["DEKAN_KAPRODI", "KALAB", "ASLAB"].includes(r),
  )
  const isExternalMember =
    activeMembership?.member_type === "external" || roleCodes.includes("EXTERNAL_GUEST")

  const resolvedNavItems = isPlatformAdmin
    ? PLATFORM_NAV_ITEMS
    : !tenant
      ? GUEST_NAV_ITEMS
      : isExternalMember
        ? EXTERNAL_MEMBER_ITEMS
        : isTenantAdmin || isSubOrgOrDept
          ? TENANT_OPERATIONAL_ITEMS
          : [
              { type: "link" as const, label: "Beranda", path: "/beranda", icon: LayoutDashboard },
              ...(roleCodes.includes("DOSEN")
                ? [{ type: "link" as const, label: "Persetujuan", path: "/approvals", icon: CheckSquare }]
                : []),
              { type: "link" as const, label: "Persuratan", path: "/letters", icon: FileText },
              { type: "link" as const, label: "Peminjaman", path: "/bookings", icon: CalendarClock },
              { type: "link" as const, label: "Ruang Lab", path: "/rooms", icon: DoorOpen },
              { type: "link" as const, label: "Portal Kampus", path: "/portal", icon: AppWindow },
              { type: "link" as const, label: "Akun & Keanggotaan", path: "/users", icon: Users },
              { type: "link" as const, label: "Profil", path: "/profil", icon: UserCircle },
            ]

  const filteredNavItems = searchQuery.trim()
    ? resolvedNavItems.filter((n) => n.label.toLowerCase().includes(searchQuery.toLowerCase()))
    : resolvedNavItems

  const filteredAdminItems = searchQuery.trim()
    ? ADMIN_NAV_ITEMS.filter((n) => n.label.toLowerCase().includes(searchQuery.toLowerCase()))
    : ADMIN_NAV_ITEMS

  const activePermissions = activeMembership?.permissions ?? []
  const showAdminMenu = Boolean(
    user &&
      tenant &&
      !isExternalMember &&
      (isPlatformAdmin ||
        isTenantAdmin ||
        activePermissions.includes("member:manage") ||
        activePermissions.includes("org_unit:manage")),
  )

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

  useEffect(() => {
    const handleSidebarEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ collapsed?: boolean }>).detail
      if (detail && typeof detail.collapsed === "boolean") {
        setIsCollapsed(detail.collapsed)
      } else {
        const savedState = localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true"
        setIsCollapsed(savedState)
      }
    }
    window.addEventListener("sidebar-toggle", handleSidebarEvent as EventListener)
    return () => window.removeEventListener("sidebar-toggle", handleSidebarEvent as EventListener)
  }, [])

  return (
    <>
      <aside
        ref={sidebarRef}
        className={`border-r bg-white dark:bg-zinc-950 flex flex-col justify-between h-screen sticky top-0 transition-[width] duration-200 ease-out z-20 select-none ${
          isCollapsed ? "w-16" : ""
        }`}
        style={{ width: isCollapsed ? "68px" : `${sidebarWidth}px` }}
      >
        <div className="h-14 border-b flex items-center justify-between px-3 gap-2 shrink-0">
          {!isCollapsed ? (
            <>
              <Link
                to="/beranda"
                className="flex items-center gap-2.5 min-w-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title="Pintas — One Gate SIM Lab"
              >
                <img
                  src="/favicon.svg"
                  alt="Pintas"
                  width={28}
                  height={28}
                  className="h-7 w-7 shrink-0"
                />
                <span className="font-bold text-sm tracking-tight truncate">
                  {tenant?.name ?? "Pintas Lab"}
                </span>
              </Link>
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
                  src="/favicon.svg"
                  alt="Pintas"
                  width={24}
                  height={24}
                  className="h-6 w-6 shrink-0"
                />
                <PanelLeftOpen className="h-4 w-4 absolute text-primary opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
              </button>
            </div>
          )}
        </div>

        {/* Workspace (Tenant & Department) Switcher */}
        <div className="p-2 border-b border-zinc-100 dark:border-zinc-800/60 shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger
              className={`w-full h-10 flex items-center rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors ${
                isCollapsed ? "justify-center px-0" : "justify-between px-2.5 gap-2"
              }`}
              title={
                isCollapsed
                  ? `${tenant?.name ?? "Semua Tenant / Guest"}${activeDepartment ? ` • ${activeDepartment.name}` : ""}`
                  : undefined
              }
            >
              <div className="flex items-center gap-2 min-w-0">
                <Building2 className="h-4 w-4 shrink-0 text-primary" />
                {!isCollapsed && (
                  <div className="flex flex-col text-left min-w-0 leading-tight">
                    <span className="text-xs font-semibold truncate">
                      {tenant?.name ?? (user?.is_platform_admin ? "Platform (Semua)" : "Guest / Pilih Tenant")}
                    </span>
                    <span className="text-[10px] text-muted-foreground truncate">
                      {activeDepartment
                        ? `${activeDepartment.code} — ${activeDepartment.name}`
                        : tenant
                          ? "Semua Departemen"
                          : "Belum terhubung tenant"}
                    </span>
                  </div>
                )}
              </div>
              {!isCollapsed && <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="start" className="w-72 max-h-96 overflow-y-auto">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs flex items-center justify-between">
                  <span>Organisasi, Tenant & Departemen</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />

                {user?.is_platform_admin && (
                  <DropdownMenuItem
                    onClick={() => {
                      setActiveWorkspace(null, null)
                      queryClient.invalidateQueries()
                    }}
                    className="cursor-pointer text-xs justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Globe className="h-3.5 w-3.5 text-primary" />
                      Semua Tenant (Platform)
                    </span>
                    {!tenant && <Check className="h-3.5 w-3.5 text-primary" />}
                  </DropdownMenuItem>
                )}

                {(workspacesQ.data?.tenants ?? []).map((t) => (
                  <div key={t.id} className="py-0.5">
                    <DropdownMenuItem
                      onClick={() => {
                        setActiveWorkspace(
                          { id: t.id, code: t.code, slug: t.slug, name: t.name },
                          null,
                        )
                        queryClient.invalidateQueries()
                      }}
                      className="cursor-pointer text-xs font-semibold justify-between"
                    >
                      <span className="truncate">{t.name}</span>
                      {tenant?.id === t.id && !activeDepartment && (
                        <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                      )}
                    </DropdownMenuItem>
                    {t.departments.map((dept) => (
                      <DropdownMenuItem
                        key={dept.id}
                        onClick={() => {
                          setActiveWorkspace(
                            { id: t.id, code: t.code, slug: t.slug, name: t.name },
                            dept,
                          )
                          queryClient.invalidateQueries()
                        }}
                        className="cursor-pointer text-xs pl-6 justify-between text-muted-foreground"
                      >
                        <span className="truncate">
                          {dept.code} — {dept.name}
                        </span>
                        {tenant?.id === t.id && activeDepartment?.id === dept.id && (
                          <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                        )}
                      </DropdownMenuItem>
                    ))}
                  </div>
                ))}

                {(workspacesQ.data?.tenants ?? []).length === 0 && !workspacesQ.isLoading && (
                  <p className="px-2 py-2 text-xs text-muted-foreground">
                    Belum terdaftar di tenant mana pun.
                  </p>
                )}

                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    setJoinCode("")
                    setJoinError(null)
                    setShowJoinTenantDialog(true)
                  }}
                  className="cursor-pointer text-xs text-primary font-medium"
                >
                  <Plus className="mr-2 h-3.5 w-3.5" /> Gabung Tenant dengan Kode...
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {!isCollapsed && (
            <p className="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
              Menu
            </p>
          )}
          {filteredNavItems.map((entry) => (
            <SidebarLink key={entry.path} entry={entry} isActive={isActive} isCollapsed={isCollapsed} />
          ))}
          {searchQuery && filteredNavItems.length === 0 && (
            <p className="px-2.5 py-1 text-xs text-muted-foreground">Tidak ada menu.</p>
          )}

          {showAdminMenu && (
            <>
              <div className="h-px bg-zinc-200 dark:bg-zinc-800 my-2 mx-2" />
              {!isCollapsed && (
                <p className="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="h-3 w-3" />
                  Admin
                </p>
              )}
              {filteredAdminItems.map((entry) => (
                <SidebarLink
                  key={entry.path}
                  entry={entry as AdminNavLink}
                  isActive={isActive}
                  isCollapsed={isCollapsed}
                />
              ))}
            </>
          )}
        </div>

        <div className="p-2 border-t bg-zinc-50/75 dark:bg-zinc-900/50 space-y-1.5 shrink-0 flex flex-col">
          {!isCollapsed ? (
            <div className="flex flex-col gap-1 justify-center">
              {/* <LanguageToggle isCollapsed={isCollapsed} /> */}
              {/* <ModeToggle isCollapsed={isCollapsed} /> */}
              {/* <Link
                to="/settings"
                className="h-9 w-full flex items-center gap-2.5 px-2.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-transparent hover:border-zinc-200 dark:hover:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors"
                title="Pengaturan Tampilan"
                aria-label="Pengaturan Tampilan"
              >
                <Settings className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
                <span className="truncate flex-1 text-left">Pengaturan</span>
              </Link> */}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {/* <LanguageToggle isCollapsed={isCollapsed} />
              <ModeToggle isCollapsed={isCollapsed} />
              <Link
                to="/settings"
                className="h-9 w-full flex items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-300 border border-transparent hover:border-zinc-200 dark:hover:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors"
                title="Pengaturan"
                aria-label="Pengaturan"
              > */}
                {/* <Settings className="h-4 w-4 text-zinc-500 dark:text-zinc-400" /> */}
              {/* </Link> */}
            </div>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger
              className={`w-full h-12 flex items-center rounded-lg ${
                isCollapsed ? "justify-center px-0" : "justify-between px-2"
              } hover:bg-white dark:hover:bg-zinc-800 border border-transparent hover:border-zinc-200 dark:hover:border-zinc-700 transition-colors`}
              title={isCollapsed ? user?.full_name : undefined}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Avatar className="h-7 w-7 shrink-0">
                  <AvatarFallback className="bg-primary text-primary-foreground text-xs font-semibold">
                    {initialsFromName(user?.full_name ?? "?")}
                  </AvatarFallback>
                </Avatar>
                {!isCollapsed && (
                  <div className="flex flex-col text-left truncate leading-tight">
                    <span className="text-xs font-semibold truncate">{user?.full_name ?? "Pengguna"}</span>
                    <span className="text-[10px] text-muted-foreground truncate">{user?.email}</span>
                  </div>
                )}
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="end" className="w-64">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-xs">
                  <div className="font-semibold truncate">{user?.full_name}</div>
                  <div className="font-normal text-muted-foreground truncate">{user?.email}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => navigate("/profil")}
                  className="cursor-pointer text-xs"
                >
                  <UserCircle className="mr-2 h-4 w-4" /> Profil
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => navigate("/settings/general")}
                  className="cursor-pointer text-xs"
                >
                  <Settings className="mr-2 h-4 w-4" /> Pengaturan
                </DropdownMenuItem>

                {savedAccounts.length > 1 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      Ganti Akun ({savedAccounts.length})
                    </DropdownMenuLabel>
                    {savedAccounts.map((acc) => (
                      <DropdownMenuItem
                        key={acc.user.id}
                        onClick={() => {
                          if (acc.user.id === user?.id) return
                          const target = savedAccounts.find((a) => a.user.id === acc.user.id)
                          // Token hanya ada di memori untuk akun yang login pada
                          // sesi browser ini. Akun dari sesi sebelumnya perlu
                          // login ulang karena token tidak disimpan di storage.
                          if (!target?.accessToken) {
                            navigate(
                              `/login?addAccount=1&identifier=${encodeURIComponent(acc.user.email)}`,
                            )
                            return
                          }
                          switchAccount(acc.user.id)
                          queryClient.invalidateQueries()
                        }}
                        className="cursor-pointer text-xs justify-between"
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">{acc.user.full_name}</div>
                          <div className="text-[10px] text-muted-foreground truncate">
                            {acc.user.email}
                          </div>
                        </div>
                        {acc.user.id === user?.id && (
                          <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                        )}
                      </DropdownMenuItem>
                    ))}
                  </>
                )}

                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => navigate("/login?addAccount=1")}
                  className="cursor-pointer text-xs text-primary font-medium"
                >
                  <UserPlus className="mr-2 h-4 w-4" /> Tambah Akun Lain
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            type="button"
            onClick={() => setShowLogoutDialog(true)}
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
            {!isCollapsed && (
              <span>{logoutMutation.isPending ? "Memproses..." : "Logout"}</span>
            )}
          </button>
        </div>
      </aside>

      <div
        className="w-1 bg-transparent hover:bg-primary/20 cursor-col-resize active:bg-primary/40 transition-colors z-20"
        onMouseDown={() => setIsResizing(true)}
      />

      <Dialog open={showJoinTenantDialog} onOpenChange={setShowJoinTenantDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Gabung ke Tenant / Organisasi</DialogTitle>
            <DialogDescription>
              Masukkan kode atau slug tenant (misal: <code>sinflab</code> atau <code>labsifst</code>).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="join_tenant_code">Kode / Slug Tenant</Label>
            <Input
              id="join_tenant_code"
              placeholder="sinflab"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
            />
            {joinError && <p className="text-xs text-red-500">{joinError}</p>}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowJoinTenantDialog(false)}>
              Batal
            </Button>
            <Button
              disabled={!joinCode.trim() || joinTenantMutation.isPending}
              onClick={async () => {
                setJoinError(null)
                try {
                  await joinTenantMutation.mutateAsync(joinCode.trim())
                  setShowJoinTenantDialog(false)
                } catch (err) {
                  setJoinError(normalizeApiError(err).message)
                }
              }}
            >
              {joinTenantMutation.isPending ? "Memproses..." : "Gabung"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showLogoutDialog} onOpenChange={setShowLogoutDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Logout</DialogTitle>
            <DialogDescription>
              Anda akan keluar dari sesi aktif. Token JWT akan dihapus dari browser.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowLogoutDialog(false)}>
              Batal
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={handleLogout}
            >
              Ya, Logout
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
  entry: { label: string; path: string; icon: ComponentType<{ className?: string }> }
  isActive: (path: string) => boolean
  isCollapsed: boolean
}) {
  const Icon = entry.icon
  const active = isActive(entry.path)
  return (
    <Link
      to={entry.path}
      className={`w-full h-9 flex items-center rounded-md text-sm font-medium transition-all ${
        active
          ? "bg-primary/10 text-primary font-semibold border-l-2 border-primary"
          : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
      } ${isCollapsed ? "justify-center px-0" : "justify-start px-2.5 gap-2.5"}`}
      title={isCollapsed ? entry.label : undefined}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!isCollapsed && <span className="truncate">{entry.label}</span>}
    </Link>
  )
}
