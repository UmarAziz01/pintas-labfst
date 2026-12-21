/**
 * @features/notifications/components/NotificationSoundToggle
 *
 * Sakelar untuk menyalakan/mematikan nada dering notifikasi. Ada dua tingkat:
 *
 * - `local` — hanya berlaku di peramban/device yang sedang dibuka. Disimpan di
 *   `localStorage`, jadi tidak memengaruhi perangkat lain.
 * - `global` — berlaku di semua perangkat, disimpan di profil pengguna
 *   (`PATCH /auth/preferences`).
 *
 * Nada hanya berbunyi bila keduanya mengizinkan
 * (lihat `isNotificationSoundEnabled`).
 */

import { Switch } from "@/components/ui/switch"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { persistUserPreferences } from "@/core/preferences/preferencesSync"
import { useLocalSoundMuted } from "@/features/notifications/hooks/useLocalSoundMuted"

export function NotificationSoundToggle({
  scope = "local",
}: {
  scope?: "local" | "global"
}) {
  const globalEnabled = usePintasAuthStore(
    (state) => state.user?.preferences?.notification_sound ?? true,
  )
  const { muted, setMuted } = useLocalSoundMuted()

  if (scope === "global") {
    return (
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <span className="text-[11px] text-muted-foreground">
          Suara dering (semua perangkat)
        </span>
        <Switch
          checked={globalEnabled}
          onCheckedChange={(checked) =>
            persistUserPreferences({ notification_sound: checked })
          }
          aria-label="Suara dering di semua perangkat"
        />
      </div>
    )
  }

  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2">
      <span className="text-[11px] text-muted-foreground">
        Suara dering (browser ini)
      </span>
      <Switch
        checked={globalEnabled && !muted}
        disabled={!globalEnabled}
        onCheckedChange={(checked) => setMuted(!checked)}
        aria-label="Suara dering di browser ini"
      />
    </div>
  )
}
