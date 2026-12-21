/**
 * @features/notifications/api/useNotifications
 *
 * Hook React Query untuk notifikasi in-app (tabel `notifications` backend).
 *
 * Notifikasi ini yang muncul di browser pengguna yang sedang login: lonceng
 * notifikasi di header dan toast popup saat notifikasi baru tiba.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"
import { usePintasAuthStore } from "@/core/auth/authStore"

/** Satu notifikasi in-app. */
export interface InAppNotification {
  id: string
  title: string
  body: string
  category: string
  link: string | null
  is_read: boolean
  created_at: string | null
  read_at: string | null
}

/** Daftar notifikasi milik pengguna yang sedang login. */
export function useNotifications(options: { enabled?: boolean } = {}) {
  const { isAuthenticated } = usePintasAuthStore()
  return useQuery({
    queryKey: queryKeys.notifications.list(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: InAppNotification[] }>("/notifications")
      return resp.data.data
    },
    enabled: (options.enabled ?? true) && isAuthenticated,
    staleTime: 30 * 1000,
    refetchInterval: 30 * 1000,
  })
}

/**
 * Jumlah notifikasi yang belum dibaca.
 *
 * Dipol secara berkala supaya lonceng notifikasi dan popup di browser ikut
 * bergerak tanpa perlu reload halaman.
 */
export function useUnreadNotificationCount(options: { enabled?: boolean } = {}) {
  const { isAuthenticated } = usePintasAuthStore()
  return useQuery({
    queryKey: queryKeys.notifications.unreadCount(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: { unread: number } }>(
        "/notifications/unread-count",
      )
      return resp.data.data.unread
    },
    enabled: (options.enabled ?? true) && isAuthenticated,
    refetchInterval: 30 * 1000,
    staleTime: 15 * 1000,
  })
}

/** Tandai satu notifikasi sudah dibaca. */
export function useMarkNotificationRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (notificationId: string) => {
      await apiClient.post(`/notifications/${notificationId}/read`)
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notifications.all() })
    },
  })
}

/** Tandai seluruh notifikasi sudah dibaca. */
export function useMarkAllNotificationsRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      await apiClient.post("/notifications/read-all")
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notifications.all() })
    },
  })
}
