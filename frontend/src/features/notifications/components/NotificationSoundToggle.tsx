/**
 * @features/notifications/components/NotificationSoundToggle
 *
 * Sakelar untuk menyalakan/mematikan nada dering notifikasi.
 *
 * Preferensi disimpan di profil pengguna (`PATCH /auth/preferences`) sehingga
 * berlaku di semua perangkat, bukan hanya peramban ini.
 */

import { Switch } from "@/components/ui/switch"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { persistUserPreferences } from "@/core/preferences/preferencesSync"

export function NotificationSoundToggle() {
  const enabled = usePintasAuthStore(
    (state) => state.user?.preferences?.notification_sound ?? true,
  )

  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2">
      <span className="text-[11px] text-muted-foreground">Suara dering</span>
      <Switch
        checked={enabled}
        onCheckedChange={(checked) =>
          persistUserPreferences({ notification_sound: checked })
        }
        aria-label="Suara dering notifikasi"
      />
    </div>
  )
}
