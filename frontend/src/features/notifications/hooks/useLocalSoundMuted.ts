/**
 * @features/notifications/hooks/useLocalSoundMuted
 *
 * State mute suara notifikasi khusus browser ini.
 *
 * Berbeda dengan preferensi `notification_sound` di backend yang berlaku di
 * semua perangkat, mute ini hanya disimpan di localStorage browser aktif —
 * jadi mematikan suara di satu browser tidak memengaruhi browser lain.
 */

import { useCallback, useEffect, useState } from "react"
import {
  LOCAL_SOUND_MUTE_EVENT,
  LOCAL_SOUND_MUTE_KEY,
  isLocalSoundMuted,
  setLocalSoundMuted,
} from "@/features/notifications/lib/notificationSound"

export function useLocalSoundMuted() {
  const [muted, setMutedState] = useState(() => isLocalSoundMuted())

  useEffect(() => {
    const onLocalChange = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail
      setMutedState(typeof detail === "boolean" ? detail : isLocalSoundMuted())
    }
    // Tab lain di browser yang sama ikut menyesuaikan.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LOCAL_SOUND_MUTE_KEY) return
      setMutedState(isLocalSoundMuted())
    }
    window.addEventListener(LOCAL_SOUND_MUTE_EVENT, onLocalChange)
    window.addEventListener("storage", onStorage)
    return () => {
      window.removeEventListener(LOCAL_SOUND_MUTE_EVENT, onLocalChange)
      window.removeEventListener("storage", onStorage)
    }
  }, [])

  const setMuted = useCallback((next: boolean) => {
    setLocalSoundMuted(next)
    setMutedState(next)
  }, [])

  const toggle = useCallback(() => {
    setMuted(!isLocalSoundMuted())
  }, [setMuted])

  return { muted, setMuted, toggle }
}
