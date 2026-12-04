import { useEffect, type ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ThemeProvider } from "@/components/providers/theme-provider"
import { LanguageProvider } from "@/components/providers/language-provider"
import { NotificationProvider } from "@/components/providers/notification-provider"
import { UploadProvider } from "@/components/upload/UploadProvider"
import { GlobalDropZone } from "@/components/upload/GlobalDropZone"
import { UploadToaster } from "@/components/upload/UploadToaster"
import { FeedbackOverlay } from "@/components/feedback/FeedbackOverlay"
import { apiClient } from "@/core/api/client"
import { type AuthUser, usePintasAuthStore } from "@/core/auth/authStore"
import {
  applyPreferencesToDom,
  subscribeToCrossTabPreferences,
} from "@/core/preferences/preferencesSync"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

function PreferencesSyncEffect() {
  const userId = usePintasAuthStore((s) => s.user?.id)
  const preferences = usePintasAuthStore((s) => s.user?.preferences)
  const accessToken = usePintasAuthStore((s) => s.accessToken)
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
    if (!accessToken || !userId) return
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
  }, [accessToken, userId, setUser])

  return null
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="system" storageKey="onegate-ui-theme">
        <LanguageProvider>
          <NotificationProvider>
            <UploadProvider>
              <PreferencesSyncEffect />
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
