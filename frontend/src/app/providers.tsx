import { useEffect, type ReactNode } from "react"
import { QueryClientProvider } from "@tanstack/react-query"
import { queryClient } from "@/core/api/queryClient"
import { ThemeProvider } from "@/components/providers/theme-provider"
import { LanguageProvider } from "@/components/providers/language-provider"
import { NotificationProvider } from "@/components/providers/notification-provider"
import { UploadProvider } from "@/components/upload/UploadProvider"
import { GlobalDropZone } from "@/components/upload/GlobalDropZone"
import { UploadToaster } from "@/components/upload/UploadToaster"
import { FeedbackOverlay } from "@/components/feedback/FeedbackOverlay"
import { apiClient } from "@/core/api/client"
import { AppBranding } from "@/core/config/AppBranding"
import { type AuthUser, usePintasAuthStore } from "@/core/auth/authStore"
import { ensureActiveWorkspace } from "@/core/auth/workspaceSelection"
import {
  applyPreferencesToDom,
  subscribeToCrossTabPreferences,
} from "@/core/preferences/preferencesSync"

function SessionBootstrapEffect() {
  const sessionStatus = usePintasAuthStore((s) => s.sessionStatus)
  const restoreSession = usePintasAuthStore((s) => s.restoreSession)
  const clearSession = usePintasAuthStore((s) => s.clearSession)

  useEffect(() => {
    if (sessionStatus !== "loading") return
    let cancelled = false
    // Token tersimpan di HttpOnly cookie backend, jadi sesi dipulihkan lewat
    // /auth/me — bukan dari localStorage.
    apiClient
      .get<{ data: AuthUser }>("/auth/me")
      .then(async (res) => {
        if (cancelled) return
        const user = res.data?.data
        if (user) {
          restoreSession({ user })
          // Tenant tersimpan mungkin sudah tidak berlaku (mis. user baru
          // anggota tenant lain) — pilih ulang tenant yang memang dimiliki.
          try {
            await ensureActiveWorkspace()
          } catch {
            /* ignore */
          }
        } else {
          clearSession()
        }
      })
      .catch(() => {
        if (!cancelled) clearSession()
      })
    return () => {
      cancelled = true
    }
  }, [sessionStatus, restoreSession, clearSession])

  return null
}

function PreferencesSyncEffect() {
  const userId = usePintasAuthStore((s) => s.user?.id)
  const preferences = usePintasAuthStore((s) => s.user?.preferences)
  const isAuthenticated = usePintasAuthStore((s) => s.isAuthenticated)
  const setUser = usePintasAuthStore((s) => s.setUser)

  useEffect(() => {
    return subscribeToCrossTabPreferences()
  }, [])

  useEffect(() => {
    if (preferences) {
      applyPreferencesToDom(preferences)
    }
  }, [userId, preferences])

  useEffect(() => {
    if (!isAuthenticated || !userId) return
    let cancelled = false
    apiClient
      .get<{ data: AuthUser }>("/auth/me")
      .then((res) => {
        if (!cancelled && res.data?.data) {
          setUser(res.data.data)
        }
      })
      .catch(() => {
        /* ignore offline / expired token; interceptor handles refresh */
      })
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, userId, setUser])

  return null
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="light" storageKey="onegate-ui-theme">
        <LanguageProvider>
          <NotificationProvider>
            <UploadProvider>
              <SessionBootstrapEffect />
              <PreferencesSyncEffect />
              <AppBranding />
              <FeedbackOverlay />
              <GlobalDropZone />
              <UploadToaster />
              {children}
            </UploadProvider>
          </NotificationProvider>
        </LanguageProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
