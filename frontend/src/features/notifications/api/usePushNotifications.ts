/**
 * @features/notifications/api/usePushNotifications
 *
 * Notifikasi native browser (Web Push).
 *
 * Alurnya:
 * 1. Browser meminta izin notifikasi ke pengguna (`Notification.requestPermission`).
 * 2. Service worker didaftarkan dan mendaftarkan *push subscription* ke push
 *    service browser memakai kunci publik VAPID milik server.
 * 3. Subscription dikirim ke backend supaya notifikasi bisa diteruskan.
 *
 * Backend-lah yang menentukan kapan notifikasi dikirim; browser hanya menampilkan.
 */

import { useCallback, useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"
import { usePintasAuthStore } from "@/core/auth/authStore"

/** Status izin notifikasi browser. */
export type PushPermission = "default" | "granted" | "denied" | "unsupported"

/** Kunci publik VAPID dari server. */
export interface PushPublicKey {
  enabled: boolean
  public_key: string
}

/** Satu subscription push milik pengguna. */
export interface PushSubscriptionInfo {
  id: string
  endpoint: string
  is_active: boolean
  user_agent: string | null
  created_at: string | null
  updated_at: string | null
}

/** Keadaan notifikasi browser saat ini. */
export interface PushState {
  permission: PushPermission
  supported: boolean
  subscribed: boolean
  registering: boolean
}

/** Ubah kunci VAPID base64url menjadi byte array yang diminta browser. */
function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/")
  const raw = window.atob(base64)
  const output = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i)
  }
  return output
}

/** Apakah browser mendukung Web Push sama sekali. */
export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  )
}

/** Daftarkan service worker notifikasi (idempoten). */
async function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/sw.js")
  if (existing) return existing
  return navigator.serviceWorker.register("/sw.js", { scope: "/" })
}

/** Ambil subscription yang sudah ada di browser ini, bila ada. */
export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null
  const registration = await registerServiceWorker()
  return registration.pushManager.getSubscription()
}

/** Kunci publik VAPID milik server. */
export function usePushPublicKey(options: { enabled?: boolean } = {}) {
  const { isAuthenticated } = usePintasAuthStore()
  return useQuery({
    queryKey: queryKeys.notifications.pushPublicKey(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PushPublicKey }>(
        "/notifications/push/public-key",
      )
      return resp.data.data
    },
    enabled: (options.enabled ?? true) && isAuthenticated,
    staleTime: 10 * 60 * 1000,
  })
}

/** Subscription push milik pengguna yang sedang login. */
export function usePushSubscriptions(options: { enabled?: boolean } = {}) {
  const { isAuthenticated } = usePintasAuthStore()
  return useQuery({
    queryKey: queryKeys.notifications.pushSubscriptions(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: PushSubscriptionInfo[] }>(
        "/notifications/push/subscriptions",
      )
      return resp.data.data
    },
    enabled: (options.enabled ?? true) && isAuthenticated,
    staleTime: 60 * 1000,
  })
}

/**
 * Keadaan notifikasi browser: izin, subscription, danstatus aktif.
 *
 * Nilai ini dibaca ulang lewat `refresh()` setelah pengguna mengaktifkan atau
 * mematikan notifikasi.
 */
export function usePushState(options: { enabled?: boolean } = {}) {
  const enabled = options.enabled ?? true
  const { isAuthenticated } = usePintasAuthStore()
  const [state, setState] = useState<PushState>({
    permission: "default",
    supported: false,
    subscribed: false,
    registering: false,
  })

  const readState = useCallback(async (): Promise<PushState> => {
    const supported = isPushSupported()
    const subscription = supported
      ? await getCurrentPushSubscription().catch(() => null)
      : null
    return {
      permission: supported ? (Notification.permission as PushPermission) : "unsupported",
      supported,
      subscribed: Boolean(subscription),
      registering: false,
    }
  }, [])

  const refresh = useCallback(async () => {
    if (!enabled || !isAuthenticated) return
    setState(await readState())
  }, [enabled, isAuthenticated, readState])

  useEffect(() => {
    if (!enabled || !isAuthenticated) return
    let cancelled = false
    void readState().then((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
    }
  }, [enabled, isAuthenticated, readState])

  return { ...state, refresh }
}

/** Daftarkan subscription push milik pengguna yang sedang login. */
export function useRegisterPushSubscription() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (publicKey: string) => {
      const registration = await registerServiceWorker()
      let subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        })
      }
      const payload = subscription.toJSON()
      if (!payload.endpoint || !payload.keys?.p256dh || !payload.keys?.auth) {
        throw new Error("Subscription push tidak lengkap.")
      }
      await apiClient.post("/notifications/push/subscribe", {
        endpoint: payload.endpoint,
        keys: { p256dh: payload.keys.p256dh, auth: payload.keys.auth },
      })
      return payload.endpoint
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notifications.pushSubscriptions() })
    },
  })
}

/** Cabut subscription push milik pengguna yang sedang login. */
export function useUnregisterPushSubscription() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const subscription = await getCurrentPushSubscription()
      if (!subscription) return
      // Subscription lokal harus selalu dilepas, walau permintaan ke server
      // gagal — kalau tidak, push (dan bunyinya) tetap masuk ke peramban.
      try {
        await apiClient.post("/notifications/push/unsubscribe", {
          endpoint: subscription.endpoint,
        })
      } finally {
        await subscription.unsubscribe()
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notifications.pushSubscriptions() })
    },
  })
}
