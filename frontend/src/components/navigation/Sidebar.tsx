import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react"
import { createPortal } from "react-dom"
import { Link, useLocation, useNavigate } from "react-router-dom"
import {
  Building2,
  Settings,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  UserCircle,
  ChevronsUpDown,
  Check,
  Plus,
  UserPlus,
  Globe,
  ChevronRight,
  X,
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
// import { ModeToggle } from "@/components/mode-toggle"
// import { LanguageToggle } from "@/components/language-toggle"
import { Spinner } from "@/components/Spinner"
import {
  usePintasAuthStore,
  type WorkspaceDepartment,
} from "@/core/auth/authStore"
import {
  NAV_GROUPS,
  PERSONAL_ITEMS,
  buildNavGroups,
  filterItemsByPermission,
  type NavBadgeCounters,
  type NavGroup,
  type NavItem,
} from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import { useWorkspaces, type WorkspaceTenant } from "@/core/auth/useWorkspaces"
import { useNavBadgeCounters } from "@/features/service-requests/api/useNavBadgeCounters"
import { NotificationBell } from "@/features/notifications/components/NotificationBell"
import { useUnreadNotificationCount } from "@/features/notifications/api/useNotifications"
import { useJoinTenant, useLogout } from "@/features/auth/api/useAuthMutations"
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
import { useMediaQuery } from "@/hooks/useMediaQuery"

const SIDEBAR_WIDTH_KEY = "sidebar-width"
const SIDEBAR_COLLAPSED_KEY = "sidebar-collapsed"
/** Kunci localStorage untuk menyimpan grup mana yang sedang terbuka. */
const SIDEBAR_OPEN_GROUPS_KEY = "sidebar-open-groups"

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

function loadOpenGroups(): string[] {
  try {
    const raw = localStorage.getItem(SIDEBAR_OPEN_GROUPS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : []
  } catch {
    return []
  }
}

export default function Sidebar({
  mobileOpen = false,
  onMobileOpenChange,
}: {
  /** Panel navigasi terbuka di layar kecil. */
  mobileOpen?: boolean
  onMobileOpenChange?: (open: boolean) => void
}) {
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

  /** Di layar kecil sidebar jadi panel geser (drawer), bukan kolom tetap. */
  const isMobile = useMediaQuery("(max-width: 767.98px)")
  /** Mode mini hanya berlaku di layar lebar; di mobile panel selalu penuh. */
  const mini = isCollapsed && !isMobile

  /** Permission efektif user pada tenant aktif (sumber: /auth/workspaces). */
  const effectivePermissions = useEffectivePermissions()
  /** Sumber kebenaran apakah daftar permission sudah termuat. */
  const permissionsLoaded = effectivePermissions !== undefined
  /** Angka badge sidebar (jumlah pengajuan layanan per kategori). */
  const badgeCounters = useNavBadgeCounters()
  /** Badge notifikasi: jumlah notifikasi yang belum dibaca. */
  const unreadNotifications = useUnreadNotificationCount()

  const handleLogout = async () => {
    setShowLogoutDialog(false)
    await logoutMutation.mutateAsync(false)
    navigate("/login", { replace: true })
  }

  /**
   * Group menu yang sudah difilter berdasarkan permission. Group tanpa
   * item yang lolos dibuang, sehingga tidak ada header kosong.
   */
  const visibleGroups = useMemo(
    () =>
      buildNavGroups(NAV_GROUPS, effectivePermissions, {
        isPlatformAdmin: Boolean(user?.is_platform_admin),
      }),
    [effectivePermissions, user?.is_platform_admin],
  )

  const visiblePersonalItems = useMemo(
    () => filterItemsByPermission(PERSONAL_ITEMS, effectivePermissions),
    [effectivePermissions],
  )

  // Pencarian menu (saat ini tanpa input di sidebar; dipakai command palette).
  const matchesQuery = useCallback(
    (item: NavItem) =>
      !searchQuery.trim() ||
      item.label.toLowerCase().includes(searchQuery.trim().toLowerCase()),
    [searchQuery],
  )

  const filteredPersonal = visiblePersonalItems.filter(matchesQuery)
  const filteredGroups = useMemo(
    () =>
      visibleGroups
        .map((g) => ({ ...g, items: g.items.filter(matchesQuery) }))
        .filter((g) => g.items.length > 0),
    [visibleGroups, matchesQuery],
  )

  /**
   * Hanya satu menu yang boleh aktif. Path yang cocok dipilih yang paling
   * panjang, jadi sub-menu yang lebih spesifik tidak ikut aktif bersamaan
   * dengan induknya.
   *
   * Item boleh membawa query string (mis. `/services?category=internal`).
   * Item dengan query hanya aktif bila seluruh parameternya cocok dengan
   * URL saat ini; item tanpa query tetap aktif sebagai induknya.
   */
  const activePath = useMemo(() => {
    const paths = [
      ...filteredPersonal.map((item) => item.path),
      ...filteredGroups.flatMap((group) => group.items.map((item) => item.path)),
    ]
    const currentParams = new URLSearchParams(location.search)
    let best: string | null = null
    for (const path of paths) {
      const [base, query = ""] = path.split("?")
      const baseMatched =
        base === "/beranda"
          ? location.pathname === "/" || location.pathname === base
          : location.pathname === base || location.pathname.startsWith(base + "/")
      if (!baseMatched) continue

      if (query) {
        const wanted = new URLSearchParams(query)
        const paramsMatched = [...wanted.entries()].every(
          ([key, value]) => currentParams.get(key) === value,
        )
        if (!paramsMatched) continue
      }

      if (best === null || path.length > best.length) {
        best = path
      }
    }
    return best
  }, [filteredPersonal, filteredGroups, location.pathname, location.search])

  const isActive = useCallback((path: string) => path === activePath, [activePath])

  /** Tenant yang bisa diakses user — departemennya sudah dibatasi backend. */
  const tenantWorkspaces = useMemo(
    () => workspacesQ.data?.tenants ?? [],
    [workspacesQ.data],
  )

  /** Workspace milik tenant yang sedang aktif. */
  const activeWorkspace = useMemo(
    () => tenantWorkspaces.find((t) => t.id === tenant?.id) ?? null,
    [tenantWorkspaces, tenant?.id],
  )

  /**
   * Kalau user hanya punya satu departemen yang bisa diakses, langsung
   * masuk ke departemen itu — dan jangan biarkan user memilih departemen
   * lain di luar aksesnya.
   */
  useEffect(() => {
    if (!activeWorkspace) return
    const departments = activeWorkspace.departments
    const stillAccessible = departments.some((d) => d.id === activeDepartment?.id)
    if (stillAccessible) return

    const next = departments.length === 1 ? departments[0] : null
    if (!next && !activeDepartment) return
    setActiveWorkspace(tenant, next)
    queryClient.invalidateQueries()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspace, activeDepartment?.id, tenant?.id])

  const selectWorkspace = (
    workspace: WorkspaceTenant,
    department: WorkspaceDepartment | null,
  ) => {
    setActiveWorkspace(
      {
        id: workspace.id,
        code: workspace.code,
        slug: workspace.slug,
        name: workspace.name,
        logo_url: workspace.logo_url,
      },
      department,
    )
    queryClient.invalidateQueries()
  }

  /**
   * Group yang aktif (path saat ini ada di dalamnya) selalu dibuka
   * otomatis, walau user menutupnya manual.
   */
  const activeGroupIds = useMemo(
    () =>
      new Set(
        visibleGroups
          .filter((g) => g.items.some((item) => isActive(item.path)))
          .map((g) => g.id),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleGroups, location.pathname],
  )

  const [openGroups, setOpenGroups] = useState<string[]>(() => loadOpenGroups())

  useEffect(() => {
    localStorage.setItem(SIDEBAR_OPEN_GROUPS_KEY, JSON.stringify(openGroups))
  }, [openGroups])

  const toggleGroup = (groupId: string, open: boolean) => {
    setOpenGroups((prev) =>
      open ? [...new Set([...prev, groupId])] : prev.filter((g) => g !== groupId),
    )
  }

  // Pencarian menu (saat ini tanpa input di sidebar; dipakai command palette).
  const hasNoMenu = filteredPersonal.length === 0 && filteredGroups.length === 0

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

const updateCollapsed = useCallback(
    (value: boolean | ((prev: boolean) => boolean)) => {
      setIsCollapsed((prev) => {
        const next = typeof value === "function" ? value(prev) : value
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next.toString())
        return next
      })
    },
    [],
  )

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "/" || e.code === "Slash")) {
        const target = e.target as HTMLElement
        const isTyping =
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable

        if (isTyping) return

        e.preventDefault()
        updateCollapsed((prev) => !prev)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [updateCollapsed])

  useEffect(() => {
    const handleSidebarEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ collapsed?: boolean }>).detail
      if (detail && typeof detail.collapsed === "boolean") {
        updateCollapsed(detail.collapsed)
      } else {
        const savedState = localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true"
        setIsCollapsed(savedState)
      }
    }
    window.addEventListener("sidebar-toggle", handleSidebarEvent as EventListener)
    return () =>
      window.removeEventListener("sidebar-toggle", handleSidebarEvent as EventListener)
  }, [updateCollapsed])

  return (
    <>
      {isMobile && mobileOpen && (
        <button
          type="button"
          aria-label="Tutup menu navigasi"
          onClick={() => onMobileOpenChange?.(false)}
          className="fixed inset-0 z-40 bg-black/40"
        />
      )}

      <aside
        ref={sidebarRef}
        inert={isMobile && !mobileOpen ? true : undefined}
        aria-label="Navigasi utama"
        className={`border-r bg-white dark:bg-zinc-950 flex flex-col justify-between h-screen select-none ${
          isMobile
            ? `fixed inset-y-0 left-0 z-50 shadow-xl transition-transform duration-200 ease-out ${
                mobileOpen ? "translate-x-0" : "-translate-x-full"
              }`
            : `sticky top-0 z-20 transition-[width] duration-200 ease-out ${
                isCollapsed ? "w-16" : ""
              }`
        }`}
        style={{
          width: isMobile
            ? "min(280px, 85vw)"
            : isCollapsed
              ? "68px"
              : `${sidebarWidth}px`,
        }}
      >
        <div className="h-16 md:h-14 border-b flex items-center justify-between px-3 gap-2 shrink-0">
          {!mini ? (
            <>
              <Link
                to="/beranda"
                className="flex items-center gap-2.5 min-w-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title="Pintas — One Gate SIM Lab"
              >
                <img
                  src="https://s3.sinflab.my.id/pintas-media-public/web-assets/tenants/fst-uinsa/illustration/5eca6aa6-lab-fst-base.png"
                  alt="Pintas"
                  className="h-7 w-auto max-w-[36px] object-contain shrink-0"
                />
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-sm tracking-tight leading-none truncate">
                      Pintas
                    </span>
                    <span className="px-1.5 py-0.5 text-[10px] font-medium leading-none rounded-full bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400 shrink-0">
                      v0.1.1 (beta)
                    </span>
                  </div>
                  <span className="text-[11px] text-muted-foreground leading-tight truncate mt-0.5">
                    One Gate SIM Lab
                  </span>
                </div>
              </Link>
              <div className="flex items-center gap-1 shrink-0">
                {!isMobile && <NotificationBell />}
                <button
                  type="button"
                  className="h-8 w-8 flex items-center justify-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-muted-foreground transition-colors shrink-0"
                  onClick={() =>
                    isMobile
                      ? onMobileOpenChange?.(false)
                      : updateCollapsed(true)
                  }
                  title={isMobile ? "Tutup menu" : "Tutup sidebar (Ctrl + /)"}
                >
                  {isMobile ? (
                    <X className="h-4 w-4" />
                  ) : (
                    <PanelLeftClose className="h-4 w-4" />
                  )}
                </button>
              </div>
            </>
          ) : (
            <div className="w-full flex justify-center items-center">
              <button
                type="button"
                className="group relative h-9 w-9 flex items-center justify-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                onClick={() => updateCollapsed(false)}
                title="Buka sidebar (Ctrl + /)"
              >
                <img
                  src="https://s3.sinflab.my.id/pintas-media-public/web-assets/tenants/fst-uinsa/illustration/5eca6aa6-lab-fst-base.png"
                  alt="Pintas"
                  className="h-6 w-auto max-w-[28px] object-contain shrink-0 transition-opacity duration-150 group-hover:opacity-0"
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
                mini ? "justify-center px-0" : "justify-between px-2.5 gap-2"
              }`}
              title={
                mini
                  ? `${tenant?.name ?? "Semua Tenant / Guest"}${activeDepartment ? ` • ${activeDepartment.name}` : ""}`
                  : undefined
              }
            >
              <div className="flex items-center gap-2 min-w-0">
                {tenant?.logo_url ? (
                  <img
                    src={tenant.logo_url}
                    alt={tenant.name}
                    className="h-4 w-4 shrink-0 rounded-sm object-contain"
                  />
                ) : (
                  <Building2 className="h-4 w-4 shrink-0 text-primary" />
                )}
                {!mini && (
                  <div className="flex flex-col text-left min-w-0 leading-tight">
                    <span className="text-xs font-semibold truncate">
                      {tenant?.name ?? (user?.is_platform_admin ? "Platform (Semua)" : "Guest / Pilih Tenant")}
                    </span>
                    <span className="text-[10px] text-muted-foreground truncate">
                      {activeDepartment
                        ? `${activeDepartment.code} — ${activeDepartment.name}`
                        : tenant
                          ? activeWorkspace?.has_tenant_scope
                            ? "Semua Departemen"
                            : "Pilih Departemen"
                          : "Belum terhubung tenant"}
                    </span>
                  </div>
                )}
              </div>
              {!mini && <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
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

                {tenantWorkspaces.map((t) => (
                  <div key={t.id} className="py-0.5">
                    {t.has_tenant_scope ? (
                      <DropdownMenuItem
                        onClick={() => selectWorkspace(t, null)}
                        className="cursor-pointer text-xs font-semibold justify-between"
                      >
                        <span className="truncate">{t.name}</span>
                        {tenant?.id === t.id && !activeDepartment && (
                          <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                        )}
                      </DropdownMenuItem>
                    ) : (
                      // User hanya punya akses ke unit tertentu: nama tenant
                      // jadi label, bukan pilihan "semua departemen".
                      <p className="px-2 py-1 text-[11px] font-semibold text-muted-foreground truncate">
                        {t.name}
                      </p>
                    )}
                    {t.departments.map((dept) => (
                      <DropdownMenuItem
                        key={dept.id}
                        onClick={() => selectWorkspace(t, dept)}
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

                {tenantWorkspaces.length === 0 && !workspacesQ.isLoading && (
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
          {!mini && (
            <p className="px-2.5 py-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
              Menu
            </p>
          )}

          {/* Item personal (Beranda, Notifikasi, Profil) — selalu tersedia */}
          {filteredPersonal.map((entry) => (
            <SidebarLink
              key={entry.path}
              entry={entry}
              isActive={isActive}
              isCollapsed={mini}
              badgeCount={
                entry.badgeKey === "notifications.unread"
                  ? unreadNotifications.data
                  : entry.badgeKey
                    ? badgeCounters[entry.badgeKey]
                    : undefined
              }
            />
          ))}

          {/* Group fitur — bisa di-collapse & expand */}
          {filteredGroups.map((group) => (
            <NavGroupSection
              key={group.id}
              group={group}
              isActive={isActive}
              isCollapsed={mini}
              open={openGroups.includes(group.id) || activeGroupIds.has(group.id)}
              onOpenChange={(open) => toggleGroup(group.id, open)}
              badges={badgeCounters}
            />
          ))}

          {hasNoMenu && (
            <p className="px-2.5 py-1 text-xs text-muted-foreground">
              {permissionsLoaded
                ? "Tidak ada menu yang tersedia untuk akun ini."
                : "Memuat menu sesuai izin Anda..."}
            </p>
          )}
        </div>

        <div className="p-2 border-t bg-zinc-50/75 dark:bg-zinc-900/50 space-y-1.5 shrink-0 flex flex-col">
          {!mini ? (
            <div className="flex flex-col gap-1 justify-center">
              {/* <LanguageToggle isCollapsed={mini} /> */}
              {/* <ModeToggle isCollapsed={mini} /> */}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {/* <LanguageToggle isCollapsed={mini} /> */}
              {/* <ModeToggle isCollapsed={mini} /> */}
            </div>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger
              className={`w-full h-12 flex items-center rounded-lg ${
                mini ? "justify-center px-0" : "justify-between px-2"
              } hover:bg-white dark:hover:bg-zinc-800 border border-transparent hover:border-zinc-200 dark:hover:border-zinc-700 transition-colors`}
              title={mini ? user?.full_name : undefined}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Avatar className="h-7 w-7 shrink-0">
                  <AvatarFallback className="bg-primary text-primary-foreground text-xs font-semibold">
                    {initialsFromName(user?.full_name ?? "?")}
                  </AvatarFallback>
                </Avatar>
                {!mini && (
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
              mini ? "justify-center px-0" : "justify-start px-2.5 gap-2"
            }`}
            title={mini ? "Logout" : undefined}
          >
            {logoutMutation.isPending ? (
              <Spinner size="sm" />
            ) : (
              <LogOut className="h-3.5 w-3.5 shrink-0" />
            )}
            {!mini && (
              <span>{logoutMutation.isPending ? "Memproses..." : "Logout"}</span>
            )}
          </button>
        </div>
      </aside>

      <div
        className="hidden md:block w-1 bg-transparent hover:bg-primary/20 cursor-col-resize active:bg-primary/40 transition-colors z-20"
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

/**
 * Group menu dalam mode mini (sidebar tertutup). Sub-menu muncul saat
 * kursor diarahkan ke ikon grup — bukan saat diklik — dan dirender di
 * portal agar tidak terpotong area scroll sidebar.
 */
function CollapsedGroupMenu({
  group,
  isActive,
  badges,
}: {
  group: NavGroup
  isActive: (path: string) => boolean
  badges: NavBadgeCounters
}) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [anchor, setAnchor] = useState<{ top: number; left: number } | null>(null)
  const GroupIcon = group.icon
  const groupActive = group.items.some((item) => isActive(item.path))

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current)
    },
    [],
  )

  const openMenu = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    setAnchor({ top: rect.top, left: rect.right + 8 })
  }

  const scheduleClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => setAnchor(null), 150)
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onMouseEnter={openMenu}
        onMouseLeave={scheduleClose}
        onFocus={openMenu}
        onBlur={scheduleClose}
        className={`w-full h-9 flex items-center justify-center rounded-md transition-colors ${
          groupActive
            ? "bg-primary/10 text-primary"
            : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
        }`}
        title={group.label}
        aria-haspopup="true"
        aria-expanded={anchor !== null}
      >
        <GroupIcon className="h-4 w-4 shrink-0" />
      </button>

      {anchor
        ? createPortal(
            <div
              role="menu"
              onMouseEnter={openMenu}
              onMouseLeave={scheduleClose}
              style={{ top: anchor.top, left: anchor.left }}
              className="fixed z-50 w-56 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
            >
              <p className="px-2 py-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                {group.label}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon
                const active = isActive(item.path)
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    role="menuitem"
                    onClick={() => setAnchor(null)}
                    className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors ${
                      active
                        ? "bg-primary/10 font-semibold text-primary"
                        : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {item.badgeKey && typeof badges[item.badgeKey] === "number" && (
                      <span className="ml-auto shrink-0 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {badges[item.badgeKey]}
                      </span>
                    )}
                  </Link>
                )
              })}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

/**
 * Group menu yang dapat di-collapse. Saat sidebar dalam mode mini
 * (collapsed), group ditampilkan sebagai ikon saja dan sub-menu dibuka
 * lewat hover — agar tetap bisa diakses.
 */
function NavGroupSection({
  group,
  isActive,
  isCollapsed,
  open,
  onOpenChange,
  badges,
}: {
  group: NavGroup
  isActive: (path: string) => boolean
  isCollapsed: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  badges: NavBadgeCounters
}) {
  const GroupIcon = group.icon

  if (isCollapsed) {
    return <CollapsedGroupMenu group={group} isActive={isActive} badges={badges} />
  }

  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger
        className="group w-full h-8 flex items-center gap-2 rounded-md px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring data-[panel-open]:text-foreground"
      >
        <GroupIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="flex-1 text-left truncate">{group.label}</span>
        <ChevronRight
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
            open ? "rotate-90" : ""
          }`}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden">
        <div className="mt-0.5 space-y-0.5 pl-2 border-l border-zinc-200 dark:border-zinc-800 ml-3">
          {group.items.map((entry) => (
            <SidebarLink
              key={entry.path}
              entry={entry}
              isActive={isActive}
              isCollapsed={false}
              nested
              badgeCount={entry.badgeKey ? badges[entry.badgeKey] : undefined}
            />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

function SidebarLink({
  entry,
  isActive,
  isCollapsed,
  nested = false,
  badgeCount,
}: {
  entry: {
    label: string
    path: string
    icon: ComponentType<{ className?: string }>
    hint?: string
    badgeKey?: string
  }
  isActive: (path: string) => boolean
  isCollapsed: boolean
  nested?: boolean
  /** Angka badge untuk item ini (undefined = sembunyikan). */
  badgeCount?: number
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
      } ${isCollapsed ? "justify-center px-0" : nested ? "justify-start px-2.5 gap-2.5" : "justify-start px-2.5 gap-2.5"}`}
      title={isCollapsed ? entry.label : (entry.hint ?? undefined)}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!isCollapsed && <span className="truncate">{entry.label}</span>}
      {!isCollapsed && typeof badgeCount === "number" && (
        <span
          className={`ml-auto shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
            active
              ? "bg-primary/20 text-primary"
              : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
          }`}
        >
          {badgeCount}
        </span>
      )}
    </Link>
  )
}
