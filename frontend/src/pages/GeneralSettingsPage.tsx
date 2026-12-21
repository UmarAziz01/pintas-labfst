import { useEffect, useState } from "react"
import { Sun, Moon, Laptop, RotateCcw, Check, Palette, Globe, BellRing } from "lucide-react"
import { useTheme } from "@/components/providers/theme-provider"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/components/providers/language-provider"
import { PageHeader } from "@/components/PageHeader"
import { useCustomTheme, PRESETS } from "@/hooks/use-custom-theme"
import { DEFAULT_USER_PREFERENCES, usePintasAuthStore } from "@/core/auth/authStore"
import {
  PREFERENCES_SYNC_EVENT,
  persistUserPreferences,
} from "@/core/preferences/preferencesSync"
import type { UserPreferences } from "@/core/auth/authStore"
import { useLocalSoundMuted } from "@/features/notifications/hooks/useLocalSoundMuted"

export default function GeneralSettingsPage() {
  const { language, setLanguage } = useLanguage()
  const { theme, setTheme } = useTheme()
  const { activePreset, selectPreset, customHex, setCustomColor } = useCustomTheme()

  const [isCollapsed, setIsCollapsed] = useState(
    () => localStorage.getItem("sidebar-collapsed") === "true",
  )

  const [notificationSound, setNotificationSound] = useState(
    () =>
      usePintasAuthStore.getState().user?.preferences?.notification_sound ?? true,
  )

  const { muted: localSoundMuted, setMuted: setLocalSoundMuted } =
    useLocalSoundMuted()

  useEffect(() => {
    const onSync = (e: Event) => {
      const detail = (e as CustomEvent<UserPreferences>).detail
      if (typeof detail?.sidebar_collapsed === "boolean") {
        setIsCollapsed(detail.sidebar_collapsed)
      }
      if (typeof detail?.notification_sound === "boolean") {
        setNotificationSound(detail.notification_sound)
      }
    }
    window.addEventListener(PREFERENCES_SYNC_EVENT, onSync)
    return () => window.removeEventListener(PREFERENCES_SYNC_EVENT, onSync)
  }, [])

  const handleSidebarCollapseToggle = (checked: boolean) => {
    setIsCollapsed(checked)
    localStorage.setItem("sidebar-collapsed", String(checked))
    window.dispatchEvent(
      new CustomEvent("sidebar-toggle", { detail: { collapsed: checked } }),
    )
    void persistUserPreferences({ sidebar_collapsed: checked })
  }

  const handleResetLayout = () => {
    void persistUserPreferences(DEFAULT_USER_PREFERENCES)
    setTheme(DEFAULT_USER_PREFERENCES.theme)
    setLanguage(DEFAULT_USER_PREFERENCES.language)
    setIsCollapsed(DEFAULT_USER_PREFERENCES.sidebar_collapsed)
  }

  const isEn = language === "en"

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={isEn ? "Appearance Preferences" : "Pengaturan Tampilan"}
        description={
          isEn
            ? "Customize your personal theme, accent color palette, language, and layout across all devices."
            : "Sesuaikan tema, palet warna aksen, bahasa, dan tata letak pribadi Anda yang tersinkron di semua perangkat."
        }
      />

      <section className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Globe className="h-4 w-4 text-primary" /> {isEn ? "Interface Language" : "Bahasa Sistem"}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {isEn ? "Choose your preferred interface language." : "Pilih bahasa antarmuka aplikasi."}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setLanguage("id")}
            className={`flex items-center justify-between p-3.5 rounded-lg border text-left transition-all ${
              language === "id"
                ? "border-primary bg-primary/10 text-primary font-medium"
                : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <span className="font-bold text-xs bg-zinc-100 dark:bg-zinc-800 px-2 py-1 rounded">
                ID
              </span>
              <span className="text-sm">Bahasa Indonesia</span>
            </div>
            {language === "id" && <Check className="h-4 w-4 text-primary" />}
          </button>

          <button
            type="button"
            onClick={() => setLanguage("en")}
            className={`flex items-center justify-between p-3.5 rounded-lg border text-left transition-all ${
              language === "en"
                ? "border-primary bg-primary/10 text-primary font-medium"
                : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <span className="font-bold text-xs bg-zinc-100 dark:bg-zinc-800 px-2 py-1 rounded">
                EN
              </span>
              <span className="text-sm">English (US)</span>
            </div>
            {language === "en" && <Check className="h-4 w-4 text-primary" />}
          </button>
        </div>
      </section>

      {/* Mode Terang / Gelap / Sistem */}
      <section className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Sun className="h-4 w-4 text-primary" /> {isEn ? "Portal Theme" : "Tema Portal"}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {isEn ? "Choose screen contrast preference (System by default)." : "Pilih preferensi kontras layar (default mengikuti Sistem)."}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { mode: "system", label: isEn ? "System" : "Sistem", Icon: Laptop },
            { mode: "light", label: isEn ? "Light" : "Terang", Icon: Sun },
            { mode: "dark", label: isEn ? "Dark" : "Gelap", Icon: Moon },
          ].map(({ mode, label, Icon }) => (
            <button
              key={mode}
              type="button"
              onClick={() => setTheme(mode as "system" | "light" | "dark")}
              className={`flex items-center justify-between p-3.5 rounded-lg border text-left transition-all ${
                theme === mode
                  ? "border-primary bg-primary/10 text-primary font-medium"
                  : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Icon className="h-4 w-4" />
                <span className="text-sm">{label}</span>
              </div>
              {theme === mode && <Check className="h-4 w-4 text-primary" />}
            </button>
          ))}
        </div>
      </section>

      {/* Pengaturan Warna Aksen (Preset & Custom) */}
      <section className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Palette className="h-4 w-4 text-primary" /> Warna Aksen & Tombol
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Tentukan warna fokus komponen, indikator menu, dan tombol portal.
          </p>
        </div>

        {/* Pilihan 1: Preset Warna */}
        <div className="space-y-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Preset Palet
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => selectPreset(preset)}
                className={`flex items-center gap-2.5 p-2 rounded-lg border text-xs font-medium transition-all ${
                  activePreset === preset.id
                    ? "border-primary ring-2 ring-primary/20 bg-zinc-50 dark:bg-zinc-800"
                    : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
                }`}
              >
                <span
                  className="h-4 w-4 rounded-full flex items-center justify-center shrink-0"
                  style={{ backgroundColor: preset.color}}
                >
                  {activePreset === preset.id && (
                    <Check className="h-2.5 w-2.5 text-white" />
                  )}
                </span>
                <span className="truncate">{preset.name.split(" ")[0]}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Pilihan 2: Custom Color Picker */}
        <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-200">
              Custom Hex Color
            </span>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Gunakan palet warna bebas sesuai identitas instansi.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="color"
              value={customHex}
              onChange={(e) => setCustomColor(e.target.value)}
              className="h-9 w-12 rounded cursor-pointer border border-zinc-200 dark:border-zinc-800 bg-transparent p-1"
            />
            <span className="text-xs font-mono px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
              {customHex.toUpperCase()}
            </span>
          </div>
        </div>
      </section>

      {/* Notifikasi */}
      <section className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <BellRing className="h-4 w-4 text-primary" /> {isEn ? "Notifications" : "Notifikasi"}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {isEn
              ? "Choose whether a sound plays when a new notification arrives."
              : "Atur apakah nada dering berbunyi saat notifikasi baru masuk."}
          </p>
        </div>

        <div className="flex items-center justify-between">
          <div>
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-200">
              {isEn ? "Notification Sound" : "Suara Dering Notifikasi"}
            </span>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {isEn ? "Applies to all of your devices." : "Berlaku di semua perangkat Anda."}
            </p>
          </div>
          <Switch
            checked={notificationSound}
            onCheckedChange={(checked) =>
              persistUserPreferences({ notification_sound: checked })
            }
          />
        </div>

        <div className="flex items-center justify-between">
          <div>
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-200">
              {isEn ? "Sound on this browser only" : "Suara Dering di Browser Ini"}
            </span>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {isEn
                ? "Turn the sound off only for the browser you are using now."
                : "Matikan nada dering hanya di peramban yang sedang Anda gunakan."}
            </p>
          </div>
          <Switch
            checked={!localSoundMuted}
            disabled={!notificationSound}
            onCheckedChange={(checked) => setLocalSoundMuted(!checked)}
          />
        </div>
      </section>

      {/* Navigasi & Reset */}
      <section className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Navigasi & Sidebar
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Atur tata letak bar samping dan status default.
          </p>
        </div>

        <div className="flex items-center justify-between py-2 border-b border-zinc-100 dark:border-zinc-800/60">
          <div>
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-200">
              Mode Sidebar Mini
            </span>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Tampilkan icon saja secara default.
            </p>
          </div>
          <Switch
            checked={isCollapsed}
            onCheckedChange={handleSidebarCollapseToggle}
          />
        </div>

        <div className="flex items-center justify-between pt-2">
          <div>
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-200">
              Reset Pengaturan Tampilan
            </span>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Kembalikan semua warna dan status layout ke konfigurasi awal.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleResetLayout}
            className="text-xs"
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset
          </Button>
        </div>
      </section>
    </div>
  )
}