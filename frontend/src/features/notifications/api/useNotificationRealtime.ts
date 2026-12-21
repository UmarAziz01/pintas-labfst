/**
 * @features/notifications/api/useNotificationRealtime
 *
 * Otak notifikasi realtime untuk seluruh aplikasi. Dipasang satu kali di
 * layout utama — bukan di komponen lonceng — supaya tidak ada dua koneksi SSE
 * dan bunyi dobel saat lonceng muncul di dua tempat (mobile dan desktop).
 *
 * Tiga jalur delivery yang saling melengkapi:
 *
 * 1. **SSE** — notifikasi in-app baru langsung sampai ke tab yang terbuka.
 * 2. **Web Push** — notifikasi native browser, tetap sampai walau tab ditutup.
 * 3. **Polling** — jaring pengaman bila SSE sempat terputus.
 *
 * Yang berubah seketika hanya **toast + nada dering**. Angka badge dan isi
 * daftar sengaja tidak dioptimasi lebih dulu — keduanya menyusul lewat
 * polling, supaya hitungan tidak meloncat-loncat saat notifikasi berdatangan
 * dari beberapa kanal sekaligus.
 */

import { useCallback, useEffect, useMemo, useRef } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { API_BASE_URL } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { getActiveTenantSlug } from "@/core/tenant/tenantResolver"
import { useNotifications } from "@/features/notifications/api/useNotifications"
import type { InAppNotification } from "@/features/notifications/api/useNotifications"
import { playNotificationSound } from "@/features/notifications/lib/notificationSound"
/** Nama event SSE yang dipakai backend. */
const NOTIFICATION_EVENT = "notification"

/** Batas jumlah ID notifikasi yang diingat, agar tidak tumbuh tanpa batas. */
const ANNOUNCED_MEMORY = 100

/**
 * Aktifkan notifikasi realtime untuk aplikasi yang sedang berjalan.
 *
 * Memasang efek berikut:
 *
 * - koneksi SSE ke `/notifications/stream`;
 * - jembatan pesan service worker (agar nada dering berbunyi dari push);
 * - pemantau daftar notifikasi yang memunculkan toast + nada dering.
 */
export function useNotificationRealtime(options: { enabled?: boolean } = {}) {
  const enabled = options.enabled ?? true
  const qc = useQueryClient()
  const pushToast = useFeedbackStore((state) => state.pushToast)
  const { isAuthenticated, tenant } = usePintasAuthStore()
  const listQ = useNotifications({ enabled: enabled && isAuthenticated })

  /** ID notifikasi yang sudah diumumkan (toast + nada) — cegah dobel. */
  const announcedIds = useRef<string[]>([])

  /**
   * Umumkan notifikasi: toast + nada dering.
   *
   * Notifikasi yang sama hanya diumumkan sekali walau masuk lewat SSE dan
   * polling di waktu yang berdekatan.
   */
  const announce = useCallback(
    (item: InAppNotification) => {
      if (announcedIds.current.includes(item.id)) return
      announcedIds.current = [...announcedIds.current, item.id].slice(
        -ANNOUNCED_MEMORY,
      )
      pushToast({
        title: item.title,
        message: item.body,
        severity: "info",
      })
      playNotificationSound(item.id)
    },
    [pushToast],
  )

  // ---------------------------------------------------------------- SSE
  useEffect(() => {
    if (!enabled || !isAuthenticated) return

    const slug = tenant?.slug || getActiveTenantSlug()
    const url = `${API_BASE_URL}/notifications/stream${
      slug ? `?tenant=${encodeURIComponent(slug)}` : ""
    }`

    const source = new EventSource(url, { withCredentials: true })

    const handleNotification = (event: MessageEvent<string>) => {
      let payload: Partial<InAppNotification>
      try {
        payload = JSON.parse(event.data) as Partial<InAppNotification>
      } catch {
        return
      }
      if (!payload?.id) return

      const incoming: InAppNotification = {
        id: payload.id,
        title: payload.title ?? "Notifikasi",
        body: payload.body ?? "",
        category: payload.category ?? "general",
        link: payload.link ?? null,
        is_read: payload.is_read ?? false,
        created_at: payload.created_at ?? null,
        read_at: null,
      }

      // Toast + nada langsung. Angka badge dan daftar menunggu polling supaya
      // hitungan tidak berdesakan saat beberapa notifikasi masuk bersamaan.
      announce(incoming)
    }

    source.addEventListener(NOTIFICATION_EVENT, handleNotification as EventListener)

    return () => {
      source.removeEventListener(NOTIFICATION_EVENT, handleNotification as EventListener)
      source.close()
    }
  }, [enabled, isAuthenticated, tenant?.slug, announce])

  // ------------------------------------------- push dari service worker
  useEffect(() => {
    if (!enabled || !isAuthenticated) return
    if (!("serviceWorker" in navigator)) return

    const handleMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; notification_id?: string } | null
      if (data?.type !== "pintas-notification") return
      // Toast ditangani jalur SSE/polling; di sini hanya nadanya.
      playNotificationSound(data.notification_id ?? null)
    }

    navigator.serviceWorker.addEventListener("message", handleMessage)
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleMessage)
    }
  }, [enabled, isAuthenticated])

  // ------------------------------------------- toast + nada dering
  const items = useMemo(() => listQ.data?.items ?? [], [listQ.data])
  const lastSeenId = useRef<string | null>(null)
  useEffect(() => {
    const latest = items[0]
    if (!latest) return
    if (lastSeenId.current === null) {
      // Notifikasi yang sudah ada sebelum halaman dibuka tidak diumumkan.
      lastSeenId.current = latest.id
      return
    }
    if (lastSeenId.current === latest.id) return
    lastSeenId.current = latest.id
    if (latest.is_read) return
    announce(latest)
  }, [items, announce])

  // Jaga agar query cache tetap sinkron setelah notifikasi dihapus/dibaca
  // dari tab lain.
  useEffect(() => {
    if (!enabled || !isAuthenticated) return
    const interval = setInterval(() => {
      void qc.invalidateQueries({ queryKey: queryKeys.notifications.all() })
    }, 60_000)
    return () => clearInterval(interval)
  }, [enabled, isAuthenticated, qc])
}
