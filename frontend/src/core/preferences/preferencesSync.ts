import { apiClient } from "@/core/api/client"
import {
  DEFAULT_USER_PREFERENCES,
  type UserPreferences,
  usePintasAuthStore,
} from "@/core/auth/authStore"

export const PREFERENCES_SYNC_EVENT = "pintas-preferences-sync"

const CHANNEL_NAME = "pintas-user-preferences"
const DEBOUNCE_MS = 250

const THEME_KEY = "onegate-ui-theme"
const LANGUAGE_KEY = "onegate-ui-lang"
const PRESET_KEY = "onegate-theme-preset"
const CUSTOM_KEY = "onegate-custom-primary"
const SIDEBAR_KEY = "sidebar-collapsed"
const NOTIFICATION_SOUND_KEY = "notification-sound"
const STORAGE_PREF_KEYS = new Set([
  THEME_KEY,
  LANGUAGE_KEY,
  PRESET_KEY,
  CUSTOM_KEY,
  SIDEBAR_KEY,
  NOTIFICATION_SOUND_KEY,
])

interface CrossTabMessage {
  type: "preferences-updated"
  userId: string | null
  preferences: UserPreferences
}

let pendingPatch: Partial<UserPreferences> = {}
let debounceTimer: ReturnType<typeof setTimeout> | null = null
let broadcastChannel: BroadcastChannel | null = null

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null
  }
  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel(CHANNEL_NAME)
  }
  return broadcastChannel
}

/**
 * Apply user preferences immediately to DOM, localStorage, and notify active React providers.
 */
export function applyPreferencesToDom(raw?: Partial<UserPreferences> | null): UserPreferences {
  const prefs: UserPreferences = {
    ...DEFAULT_USER_PREFERENCES,
    ...(raw ?? {}),
  }

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_KEY, prefs.theme)
      window.localStorage.setItem(LANGUAGE_KEY, prefs.language)
      window.localStorage.setItem(PRESET_KEY, prefs.theme_preset)
      window.localStorage.setItem(CUSTOM_KEY, prefs.theme_color)
      window.localStorage.setItem(SIDEBAR_KEY, String(prefs.sidebar_collapsed))
      window.localStorage.setItem(NOTIFICATION_SOUND_KEY, String(prefs.notification_sound))
    } catch {
      /* ignore storage errors */
    }

    const root = document.documentElement
    root.lang = prefs.language
    root.style.setProperty("--theme-primary", prefs.theme_color)
    root.style.setProperty("--primary", prefs.theme_color)
    root.style.setProperty("--ring", prefs.theme_color)

    window.dispatchEvent(new CustomEvent(PREFERENCES_SYNC_EVENT, { detail: prefs }))
    window.dispatchEvent(
      new CustomEvent("sidebar-toggle", { detail: { collapsed: prefs.sidebar_collapsed } }),
    )
  }

  return prefs
}

function readPreferencesFromStorage(): UserPreferences {
  if (typeof window === "undefined") return DEFAULT_USER_PREFERENCES
  try {
    const theme = window.localStorage.getItem(THEME_KEY) as UserPreferences["theme"] | null
    const language = window.localStorage.getItem(LANGUAGE_KEY) as UserPreferences["language"] | null
    const theme_preset = window.localStorage.getItem(PRESET_KEY)
    const theme_color = window.localStorage.getItem(CUSTOM_KEY)
    const sidebar_collapsed = window.localStorage.getItem(SIDEBAR_KEY) === "true"
    const notification_sound =
      window.localStorage.getItem(NOTIFICATION_SOUND_KEY) !== "false"
    return {
      theme: theme === "light" || theme === "dark" || theme === "system" ? theme : "system",
      language: language === "en" || language === "id" ? language : "id",
      theme_preset: theme_preset || DEFAULT_USER_PREFERENCES.theme_preset,
      theme_color: theme_color || DEFAULT_USER_PREFERENCES.theme_color,
      sidebar_collapsed,
      notification_sound,
    }
  } catch {
    return DEFAULT_USER_PREFERENCES
  }
}

/**
 * Update local store + DOM immediately, then debounce both cross-tab broadcast
 * and DB persistence (`PATCH /auth/preferences`) so rapid edits (e.g. color picker)
 * are batched cleanly.
 */
export function persistUserPreferences(partial: Partial<UserPreferences>): void {
  const store = usePintasAuthStore.getState()
  const current: UserPreferences = {
    ...DEFAULT_USER_PREFERENCES,
    ...(store.user?.preferences ?? {}),
    ...partial,
  }

  if (store.user) {
    store.updateUserPreferences(partial)
  }
  applyPreferencesToDom(current)

  pendingPatch = { ...pendingPatch, ...partial }
  if (debounceTimer) {
    clearTimeout(debounceTimer)
  }

  debounceTimer = setTimeout(() => {
    const patchToSend = pendingPatch
    pendingPatch = {}
    debounceTimer = null

    const latestStore = usePintasAuthStore.getState()
    const mergedPrefs: UserPreferences = {
      ...DEFAULT_USER_PREFERENCES,
      ...(latestStore.user?.preferences ?? {}),
      ...patchToSend,
    }

    const ch = getBroadcastChannel()
    if (ch) {
      const msg: CrossTabMessage = {
        type: "preferences-updated",
        userId: latestStore.user?.id ?? null,
        preferences: mergedPrefs,
      }
      ch.postMessage(msg)
    }

    if (latestStore.isAuthenticated) {
      apiClient.patch("/auth/preferences", patchToSend).catch(() => {
        /* Keep local preference active even if network fails temporarily */
      })
    }
  }, DEBOUNCE_MS)
}

/**
 * Subscribe to debounced preference updates from other open browser tabs.
 */
export function subscribeToCrossTabPreferences(): () => void {
  if (typeof window === "undefined") return () => {}

  const applyFromOtherTab = (incomingUserId: string | null, prefs: UserPreferences) => {
    const store = usePintasAuthStore.getState()
    const currentUserId = store.user?.id ?? null
    if (incomingUserId !== currentUserId) return
    if (store.user) {
      store.updateUserPreferences(prefs)
    }
    applyPreferencesToDom(prefs)
  }

  const ch = getBroadcastChannel()
  const onChannelMessage = (event: MessageEvent<CrossTabMessage>) => {
    if (event.data?.type !== "preferences-updated") return
    applyFromOtherTab(event.data.userId, event.data.preferences)
  }
  ch?.addEventListener("message", onChannelMessage)

  // Fallback for browsers or storage-only changes
  let storageDebounce: ReturnType<typeof setTimeout> | null = null
  const onStorage = (event: StorageEvent) => {
    if (!event.key || !STORAGE_PREF_KEYS.has(event.key)) return
    if (storageDebounce) clearTimeout(storageDebounce)
    storageDebounce = setTimeout(() => {
      const store = usePintasAuthStore.getState()
      applyFromOtherTab(store.user?.id ?? null, readPreferencesFromStorage())
    }, DEBOUNCE_MS)
  }
  window.addEventListener("storage", onStorage)

  return () => {
    ch?.removeEventListener("message", onChannelMessage)
    window.removeEventListener("storage", onStorage)
    if (storageDebounce) clearTimeout(storageDebounce)
  }
}
