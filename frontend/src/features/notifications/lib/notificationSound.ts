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
 * Pengguna bisa mematikan nada lewat preferensi ``notification_sound``;
 * pemutar di sini menghormati preferensi itu sehingga bunyi benar-benar
 * berhenti begitu sakelarnya dimatikan.
 */

import { usePintasAuthStore } from "@/core/auth/authStore"

/** Lokasi file nada dering. */
export const NOTIFICATION_SOUND_URL = "/sounds/notification-chime.wav"

/** ID notifikasi terakhir yang sudah berbunyi — mencegah bunyi dobel. */
let lastPlayedId: string | null = null

/** Elemen audio yang dipakai ulang supaya file hanya diunduh sekali. */
let audio: HTMLAudioElement | null = null

/** Volume pemutaran (0-1). */
const VOLUME = 0.65

/**
 * Apakah pengguna mengizinkan nada dering.
 *
 * Dibaca langsung dari store supaya perubahan sakelar langsung berlaku tanpa
 * perlu memuat ulang halaman.
 */
export function isNotificationSoundEnabled(): boolean {
  const prefs = usePintasAuthStore.getState().user?.preferences
  return prefs?.notification_sound ?? true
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
