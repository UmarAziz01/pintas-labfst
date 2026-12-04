import { create } from "zustand"
import { setActiveTenantSlug } from "@/core/tenant/tenantResolver"

export interface UserPreferences {
  language: "id" | "en"
  theme: "system" | "light" | "dark"
  theme_preset: string
  theme_color: string
  sidebar_collapsed: boolean
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  language: "id",
  theme: "system",
  theme_preset: "zinc",
  theme_color: "#66667A",
  sidebar_collapsed: false,
}

export interface AuthUser {
  id: string
  email: string
  username?: string | null
  full_name: string
  phone?: string | null
  avatar_url?: string | null
  status: string
  is_platform_admin: boolean
  tenant_id?: string | null
  member_type?: string | null
  preferences?: UserPreferences
}

export interface AuthTenant {
  id: string
  code: string
  slug: string
  name: string
}

export interface WorkspaceDepartment {
  id: string
  tenant_id: string
  parent_id?: string | null
  type: string
  code: string
  name: string
  color_hex?: string | null
  path: string
}

export interface SavedAccount {
  user: AuthUser
  tenant: AuthTenant | null
  accessToken: string
  refreshToken: string
  effectivePermissions: string[]
}

interface AuthState {
  user: AuthUser | null
  tenant: AuthTenant | null
  activeDepartment: WorkspaceDepartment | null
  accessToken: string | null
  refreshToken: string | null
  effectivePermissions: string[]
  savedAccounts: SavedAccount[]
  setSession: (payload: {
    user: AuthUser
    tenant?: AuthTenant | null
    accessToken: string
    refreshToken: string
    permissions?: string[]
  }) => void
  setTokens: (accessToken: string, refreshToken: string) => void
  setUser: (user: AuthUser) => void
  updateUserPreferences: (partial: Partial<UserPreferences>) => void
  setActiveWorkspace: (tenant: AuthTenant | null, department?: WorkspaceDepartment | null) => void
  switchAccount: (userId: string) => void
  removeSavedAccount: (userId: string) => void
  clearSession: () => void
}

const STORAGE_KEY = "pintas_auth_session"

interface PersistedSession {
  user: AuthUser | null
  tenant: AuthTenant | null
  activeDepartment: WorkspaceDepartment | null
  accessToken: string | null
  refreshToken: string | null
  effectivePermissions: string[]
  savedAccounts: SavedAccount[]
}

const EMPTY_SESSION: PersistedSession = {
  user: null,
  tenant: null,
  activeDepartment: null,
  accessToken: null,
  refreshToken: null,
  effectivePermissions: [],
  savedAccounts: [],
}

function loadSession(): PersistedSession {
  if (typeof window === "undefined") return EMPTY_SESSION
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return EMPTY_SESSION
    const parsed = JSON.parse(raw) as Partial<PersistedSession>
    return {
      user: parsed.user ?? null,
      tenant: parsed.tenant ?? null,
      activeDepartment: parsed.activeDepartment ?? null,
      accessToken: parsed.accessToken ?? null,
      refreshToken: parsed.refreshToken ?? null,
      effectivePermissions: parsed.effectivePermissions ?? [],
      savedAccounts: Array.isArray(parsed.savedAccounts) ? parsed.savedAccounts : [],
    }
  } catch {
    return EMPTY_SESSION
  }
}

function saveSession(data: PersistedSession): void {
  if (typeof window === "undefined") return
  if (!data.accessToken && !data.user && data.savedAccounts.length === 0) {
    localStorage.removeItem(STORAGE_KEY)
    return
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

const initial = loadSession()

export const usePintasAuthStore = create<AuthState>((set, get) => ({
  user: initial.user,
  tenant: initial.tenant,
  activeDepartment: initial.activeDepartment,
  accessToken: initial.accessToken,
  refreshToken: initial.refreshToken,
  effectivePermissions: initial.effectivePermissions,
  savedAccounts: initial.savedAccounts,

  setSession: ({ user, tenant = null, accessToken, refreshToken, permissions }) => {
    const state = get()
    const nextPermissions = permissions ?? state.effectivePermissions
    const accountEntry: SavedAccount = {
      user,
      tenant,
      accessToken,
      refreshToken,
      effectivePermissions: nextPermissions,
    }
    const nextSaved = [
      accountEntry,
      ...state.savedAccounts.filter((a) => a.user.id !== user.id),
    ]
    const next: PersistedSession = {
      user,
      tenant,
      activeDepartment: tenant?.id === state.tenant?.id ? state.activeDepartment : null,
      accessToken,
      refreshToken,
      effectivePermissions: nextPermissions,
      savedAccounts: nextSaved,
    }
    setActiveTenantSlug(tenant?.slug ?? null)
    saveSession(next)
    set(next)
  },

  setTokens: (accessToken, refreshToken) => {
    const state = get()
    const nextSaved = state.user
      ? state.savedAccounts.map((a) =>
          a.user.id === state.user?.id ? { ...a, accessToken, refreshToken } : a,
        )
      : state.savedAccounts
    const next: PersistedSession = {
      user: state.user,
      tenant: state.tenant,
      activeDepartment: state.activeDepartment,
      accessToken,
      refreshToken,
      effectivePermissions: state.effectivePermissions,
      savedAccounts: nextSaved,
    }
    saveSession(next)
    set({ accessToken, refreshToken, savedAccounts: nextSaved })
  },

  setUser: (user) => {
    const state = get()
    const nextSaved = state.savedAccounts.map((a) =>
      a.user.id === user.id ? { ...a, user } : a,
    )
    const next: PersistedSession = {
      user,
      tenant: state.tenant,
      activeDepartment: state.activeDepartment,
      accessToken: state.accessToken,
      refreshToken: state.refreshToken,
      effectivePermissions: state.effectivePermissions,
      savedAccounts: nextSaved,
    }
    saveSession(next)
    set({ user, savedAccounts: nextSaved })
  },

  updateUserPreferences: (partial) => {
    const state = get()
    if (!state.user) return
    const mergedPrefs: UserPreferences = {
      ...DEFAULT_USER_PREFERENCES,
      ...(state.user.preferences ?? {}),
      ...partial,
    }
    const updatedUser: AuthUser = { ...state.user, preferences: mergedPrefs }
    const nextSaved = state.savedAccounts.map((a) =>
      a.user.id === updatedUser.id ? { ...a, user: updatedUser } : a,
    )
    const next: PersistedSession = {
      user: updatedUser,
      tenant: state.tenant,
      activeDepartment: state.activeDepartment,
      accessToken: state.accessToken,
      refreshToken: state.refreshToken,
      effectivePermissions: state.effectivePermissions,
      savedAccounts: nextSaved,
    }
    saveSession(next)
    set({ user: updatedUser, savedAccounts: nextSaved })
  },

  setActiveWorkspace: (tenant, department = null) => {
    const state = get()
    const nextSaved = state.user
      ? state.savedAccounts.map((a) =>
          a.user.id === state.user?.id ? { ...a, tenant } : a,
        )
      : state.savedAccounts
    setActiveTenantSlug(tenant?.slug ?? null)
    const next: PersistedSession = {
      user: state.user,
      tenant,
      activeDepartment: department,
      accessToken: state.accessToken,
      refreshToken: state.refreshToken,
      effectivePermissions: state.effectivePermissions,
      savedAccounts: nextSaved,
    }
    saveSession(next)
    set({ tenant, activeDepartment: department, savedAccounts: nextSaved })
  },

  switchAccount: (userId) => {
    const state = get()
    const target = state.savedAccounts.find((a) => a.user.id === userId)
    if (!target) return
    setActiveTenantSlug(target.tenant?.slug ?? null)
    const next: PersistedSession = {
      user: target.user,
      tenant: target.tenant,
      activeDepartment: null,
      accessToken: target.accessToken,
      refreshToken: target.refreshToken,
      effectivePermissions: target.effectivePermissions,
      savedAccounts: [
        target,
        ...state.savedAccounts.filter((a) => a.user.id !== userId),
      ],
    }
    saveSession(next)
    set(next)
  },

  removeSavedAccount: (userId) => {
    const state = get()
    const remaining = state.savedAccounts.filter((a) => a.user.id !== userId)
    if (state.user?.id === userId) {
      const fallback = remaining[0] ?? null
      setActiveTenantSlug(fallback?.tenant?.slug ?? null)
      const next: PersistedSession = fallback
        ? {
            user: fallback.user,
            tenant: fallback.tenant,
            activeDepartment: null,
            accessToken: fallback.accessToken,
            refreshToken: fallback.refreshToken,
            effectivePermissions: fallback.effectivePermissions,
            savedAccounts: remaining,
          }
        : { ...EMPTY_SESSION, savedAccounts: [] }
      saveSession(next)
      set(next)
    } else {
      const next: PersistedSession = {
        user: state.user,
        tenant: state.tenant,
        activeDepartment: state.activeDepartment,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        effectivePermissions: state.effectivePermissions,
        savedAccounts: remaining,
      }
      saveSession(next)
      set({ savedAccounts: remaining })
    }
  },

  clearSession: () => {
    const state = get()
    const currentId = state.user?.id
    const remaining = currentId
      ? state.savedAccounts.filter((a) => a.user.id !== currentId)
      : []
    const next: PersistedSession = {
      ...EMPTY_SESSION,
      savedAccounts: remaining,
    }
    setActiveTenantSlug(null)
    saveSession(next)
    set(next)
  },
}))
