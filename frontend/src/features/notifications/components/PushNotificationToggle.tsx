/**
 * @features/notifications/components/PushNotificationToggle
 *
 * Tombol untuk menyalakan/mematikan notifikasi native browser (Web Push).
 *
 * Izin notifikasi hanya diminta saat pengguna menekan tombol — browser akan
 * menampilkan dialog konfirmasi, jadi tidak ada permintaan izin otomatis
 * yang mengganggu saat aplikasi dibuka.
 */

import { BellRing, BellOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import {
  usePushPublicKey,
  usePushState,
  useRegisterPushSubscription,
  useUnregisterPushSubscription,
} from "@/features/notifications/api/usePushNotifications"
import {
  setLocalSoundMuted,
  unlockNotificationAudio,
} from "@/features/notifications/lib/notificationSound"

export function PushNotificationToggle() {
  const pushToast = useFeedbackStore((state) => state.pushToast)
  const publicKeyQ = usePushPublicKey()
  const register = useRegisterPushSubscription()
  const unregister = useUnregisterPushSubscription()
  const { permission, supported, subscribed, refresh } = usePushState()

  const busy = register.isPending || unregister.isPending

  async function handleEnable() {
    if (!publicKeyQ.data?.public_key) {
      pushToast({
        title: "Notifikasi browser belum tersedia",
        message: "Server belum dikonfigurasi untuk Web Push.",
        severity: "error",
      })
      return
    }
    try {
      const result = await Notification.requestPermission()
      if (result !== "granted") {
        pushToast({
          title: "Izin notifikasi tidak diberikan",
          message: "Notifikasi browser tetap dimatikan.",
          severity: "warning",
        })
        await refresh()
        return
      }
      // Klik pengguna membuka izin pemutaran audio untuk halaman ini.
      unlockNotificationAudio()
      await register.mutateAsync(publicKeyQ.data.public_key)
      await refresh()
      // Menyalakan notifikasi browser di peramban ini ikut menyalakan kembali
      // nada dering di peramban ini saja.
      setLocalSoundMuted(false)
      pushToast({
        title: "Notifikasi browser aktif",
        message: "Anda akan menerima notifikasi meskipun tab ini tidak terbuka.",
        severity: "success",
      })
    } catch (error) {
      pushToast({
        title: "Gagal mengaktifkan notifikasi browser",
        message: error instanceof Error ? error.message : "Terjadi kesalahan.",
        severity: "error",
      })
    }
  }

  async function handleDisable() {
    try {
      await unregister.mutateAsync()
      await refresh()
      // Mematikan notifikasi browser di peramban ini ikut mematikan nada dering
      // di peramban ini saja (preferensi global tidak terpengaruh).
      setLocalSoundMuted(true)
      pushToast({
        title: "Notifikasi browser dimatikan",
        message: "Notifikasi hanya tampil di dalam aplikasi.",
        severity: "info",
      })
    } catch (error) {
      pushToast({
        title: "Gagal mematikan notifikasi browser",
        message: error instanceof Error ? error.message : "Terjadi kesalahan.",
        severity: "error",
      })
    }
  }

  if (!supported) {
    return (
      <p className="px-3 py-2 text-[11px] text-muted-foreground">
        Browser ini tidak mendukung notifikasi push.
      </p>
    )
  }

  if (permission === "denied") {
    return (
      <p className="px-3 py-2 text-[11px] text-muted-foreground">
        Notifikasi browser diblokir. Ubah di pengaturan situs browser ini.
      </p>
    )
  }

  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2">
      <span className="text-[11px] text-muted-foreground">
        {subscribed ? "Notifikasi browser aktif" : "Notifikasi browser mati"}
      </span>
      <Button
        size="xs"
        variant={subscribed ? "outline" : "secondary"}
        disabled={busy}
        onClick={() => (subscribed ? void handleDisable() : void handleEnable())}
      >
        {subscribed ? (
          <>
            <BellOff className="h-3.5 w-3.5" />
            Matikan
          </>
        ) : (
          <>
            <BellRing className="h-3.5 w-3.5" />
            Aktifkan notifikasi browser
          </>
        )}
      </Button>
    </div>
  )
}
