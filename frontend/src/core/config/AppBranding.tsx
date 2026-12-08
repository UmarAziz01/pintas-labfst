import { useEffect } from "react"
import { usePublicAppConfig } from "@/core/config/usePublicAppConfig"

/**
 * @core/config/AppBranding
 *
 * Menerapkan konfigurasi aplikasi (backend) ke DOM: favicon, meta
 * description, Open Graph tags, dan warna brand.
 *
 * Warna brand hanya dipasang bila user belum memilih preset tema sendiri
 * (`onegate-theme-preset` di localStorage) — pilihan user tidak boleh
 * ditimpa oleh konfigurasi tenant.
 */

const THEME_PRESET_KEY = "onegate-theme-preset"

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!el) {
    el = document.createElement("meta")
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute("content", content)
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)
  if (!el) {
    el = document.createElement("link")
    el.setAttribute("rel", rel)
    document.head.appendChild(el)
  }
  el.setAttribute("href", href)
}

export function AppBranding() {
  const { data } = usePublicAppConfig()

  useEffect(() => {
    if (!data) return
    const { app } = data

    if (app.favicon_url) {
      upsertLink("icon", app.favicon_url)
    }
    if (app.description) {
      upsertMeta("name", "description", app.description)
    }
    if (app.name) {
      upsertMeta("property", "og:title", app.name)
    }
    if (app.description) {
      upsertMeta("property", "og:description", app.description)
    }
    if (app.og_image) {
      upsertMeta("property", "og:image", app.og_image)
    }
    if (app.url) {
      upsertMeta("property", "og:url", app.url)
    }

    if (app.primary_color) {
      let hasUserPreset: boolean
      try {
        hasUserPreset = Boolean(window.localStorage.getItem(THEME_PRESET_KEY))
      } catch {
        hasUserPreset = false
      }
      if (!hasUserPreset) {
        const root = document.documentElement
        root.style.setProperty("--primary", app.primary_color)
        root.style.setProperty("--ring", app.primary_color)
        root.style.setProperty("--theme-primary", app.primary_color)
      }
    }
  }, [data])

  return null
}
