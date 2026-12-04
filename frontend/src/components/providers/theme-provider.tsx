import { createContext, useContext, useEffect, useState } from "react"
import {
  PREFERENCES_SYNC_EVENT,
  persistUserPreferences,
} from "@/core/preferences/preferencesSync"
import type { UserPreferences } from "@/core/auth/authStore"

type Theme = "dark" | "light" | "system"

type ThemeProviderProps = {
  children: React.ReactNode
  defaultTheme?: Theme
  storageKey?: string
}

type ThemeProviderState = {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const initialState: ThemeProviderState = {
  theme: "system",
  setTheme: () => null,
}

const ThemeProviderContext = createContext<ThemeProviderState>(initialState)

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "onegate-ui-theme",
  ...props
}: ThemeProviderProps) {
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem(storageKey) as Theme) || defaultTheme
  )

  useEffect(() => {
    const root = window.document.documentElement
    const media = window.matchMedia("(prefers-color-scheme: dark)")

    const applyTheme = () => {
      root.classList.remove("light", "dark")
      const resolved = theme === "system" ? (media.matches ? "dark" : "light") : theme
      root.classList.add(resolved)
      root.style.colorScheme = resolved
      root.setAttribute("data-theme", resolved)
    }

    applyTheme()
    if (theme === "system") {
      media.addEventListener("change", applyTheme)
      return () => media.removeEventListener("change", applyTheme)
    }
  }, [theme])

  useEffect(() => {
    const onSync = (e: Event) => {
      const detail = (e as CustomEvent<UserPreferences>).detail
      if (detail?.theme && detail.theme !== theme) {
        setTheme(detail.theme)
      }
    }
    window.addEventListener(PREFERENCES_SYNC_EVENT, onSync)
    return () => window.removeEventListener(PREFERENCES_SYNC_EVENT, onSync)
  }, [theme])

  const value = {
    theme,
    setTheme: (nextTheme: Theme) => {
      localStorage.setItem(storageKey, nextTheme)
      setTheme(nextTheme)
      void persistUserPreferences({ theme: nextTheme })
    },
  }

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  )
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext)
  if (context === undefined)
    throw new Error("useTheme must be used within a ThemeProvider")
  return context
}