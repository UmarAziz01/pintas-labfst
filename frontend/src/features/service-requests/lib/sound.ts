/**
 * Efek suara ringan untuk halaman publik Lab-FST.
 *
 * Berkas audio dilayani dari folder `public/sounds`, sehingga path relatif
 * tetap bekerja baik di dev server maupun produksi.
 */

export const SOUND_WELCOME = "/sounds/welcome-back.mp3"
export const SOUND_NOTIFICATION = "/sounds/notification-chime.wav"

const cache = new Map<string, HTMLAudioElement>()

/**
 * Memutar efek suara. Diabaikan seluruhnya bila browser memblokir autoplay
 * (mis. sebelum ada interaksi pengguna).
 */
export function playSound(src: string, volume = 0.6): void {
  if (typeof window === "undefined") return

  try {
    let audio = cache.get(src)
    if (!audio) {
      audio = new Audio(src)
      audio.preload = "auto"
      cache.set(src, audio)
    }
    audio.volume = volume
    audio.currentTime = 0
    void audio.play().catch(() => {
      /* diblokir autoplay — diabaikan */
    })
  } catch {
    /* format audio tidak didukung — diabaikan */
  }
}
