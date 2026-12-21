/**
 * @features/notifications/lib/notificationSound
 *
 * Nada dering notifikasi. Dipakai saat notifikasi baru masuk ke tab yang
 * sedang terbuka.
 *
 * Catatan autoplay: browser hanya mengizinkan pemutaran audio setelah ada
 * interaksi pengguna. Karena nada ini hanya berbunyi setelah pengguna
 * menekan tombol "Aktifkan notifikasi browser", interaksi tersebut sudah
 * membuka izin pemutaran untuk halaman ini.
 *
 * Suara punya dua lapis kendali:
 *
 * - **Global** — preferensi ``notification_sound`` di backend; berlaku di
 *   semua perangkat yang memakai akun ini.
 * - **Lokal** — ``notification-sound-muted`` di localStorage; hanya berlaku
 *   di browser ini.
 *
 * Suara berbunyi hanya bila keduanya mengizinkan.
 */

import { usePintasAuthStore } from "@/core/auth/authStore"

/** Lokasi file nada dering. */
export const NOTIFICATION_SOUND_URL = "/sounds/notification-chime.wav"

/** Kunci localStorage untuk mute lokal (per browser). */
export const LOCAL_SOUND_MUTE_KEY = "notification-sound-muted"

/** Event yang disiarkan saat mute lokal berubah (tab yang sama). */
export const LOCAL_SOUND_MUTE_EVENT = "pintas-local-sound-mute"

/** ID notifikasi terakhir yang sudah berbunyi — mencegah bunyi dobel. */
let lastPlayedId: string | null = null

/** Elemen audio yang dipakai ulang supaya file hanya diunduh sekali. */
let audio: HTMLAudioElement | null = null

/** Volume pemutaran (0-1). */
const VOLUME = 0.65

/** Apakah suara dibisukan khusus di browser ini? */
export function isLocalSoundMuted(): boolean {
  if (typeof window === "undefined") return false
  try {
    return window.localStorage.getItem(LOCAL_SOUND_MUTE_KEY) === "true"
  } catch {
    return false
  }
}

/**
 * Bisukan (atau aktifkan kembali) suara di browser ini saja.
 *
 * Tidak menyentuh backend — preferensi global di akun tetap apa adanya.
 */
export function setLocalSoundMuted(muted: boolean): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(LOCAL_SOUND_MUTE_KEY, String(muted))
  } catch {
    /* ignore storage errors */
  }
  window.dispatchEvent(
    new CustomEvent(LOCAL_SOUND_MUTE_EVENT, { detail: muted }),
  )
}

/**
 * Apakah pengguna mengizinkan nada dering.
 *
 * Dibaca langsung dari store supaya perubahan sakelar langsung berlaku tanpa
 * perlu memuat ulang halaman.
 */
export function isNotificationSoundEnabled(): boolean {
  const prefs = usePintasAuthStore.getState().user?.preferences
  const globalEnabled = prefs?.notification_sound ?? true
  return globalEnabled && !isLocalSoundMuted()
}

/**
 * Bunyi nada dering.
 *
 * `notificationId` dipakai sebagai penanda: notifikasi yang sama tidak akan
 * berbunyi dua kali walau masuk lewat SSE dan Web Push sekaligus.
 */
export function playNotificationSound(notificationId?: string | null): void {
  if (!isNotificationSoundEnabled()) return
  if (notificationId && notificationId === lastPlayedId) return
  if (notificationId) lastPlayedId = notificationId

  try {
    if (!audio) {
      audio = new Audio(NOTIFICATION_SOUND_URL)
      audio.preload = "auto"
    }
    audio.currentTime = 0
    audio.volume = VOLUME
    void audio.play().catch(() => {
      // Browser menolak pemutaran otomatis — abaikan saja.
    })
  } catch {
    // Audio tidak tersedia (mis. server ohnein) — abaikan.
  }
}

/**
 * Buka izin pemutaran audio.
 *
 * Dipanggil dari tombol yang memang dipicu klik pengguna.
 */
export function unlockNotificationAudio(): void {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
    if (!Ctor) return
    const context = new Ctor()
    if (context.state === "suspended") void context.resume()
    // Buffer tanpa suara — menandai bahwa halaman sudah mendapat izin.
    const source = context.createBufferSource()
    source.buffer = context.createBuffer(1, 1, 22050)
    source.connect(context.destination)
    source.start(0)
    void context.close()
  } catch {
    // Abaikan — browser lama atau lingkungan tanpa Web Audio.
  }
}
