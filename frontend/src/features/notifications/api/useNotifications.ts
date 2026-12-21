/**
 * @features/notifications/api/useNotifications
 *
 * Hook React Query untuk notifikasi in-app (tabel `notifications` backend).
 *
 * Notifikasi ini yang muncul di browser pengguna yang sedang login: lonceng
 * notifikasi di header dan toast popup saat notifikasi baru tiba.
 *
 * Tiga scope yang dipakai:
 *
 * - `bell` — belum dibaca ATAU diterima hari ini; isi dropdown lonceng.
 * - `all` — seluruh arsip; isi halaman notifikasi.
 * - `unread` / `today` — filter di halaman notifikasi.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"
import { usePintasAuthStore } from "@/core/auth/authStore"

/** Potongan notifikasi yang bisa diminta dari backend. */
export type NotificationScope = "all" | "unread" | "today" | "bell"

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

/** Metadata paginasi dari backend. */
export interface NotificationListMeta {
  page: number
  per_page: number
  total: number
  total_pages: number
}

/** Filter untuk halaman notifikasi. */
export interface NotificationArchiveFilters {
  scope?: NotificationScope
  page?: number
  perPage?: number
}

/**
 * Daftar notifikasi milik pengguna yang sedang login.
 *
 * Tanpa filter, yang dikembalikan adalah potongan "bell" — cukup untuk isi
 * dropdown lonceng.
 */
export function useNotifications(
  options: {
    enabled?: boolean
    scope?: NotificationScope
    page?: number
    perPage?: number
  } = {},
) {
  const { isAuthenticated } = usePintasAuthStore()
  const scope = options.scope ?? "bell"
  const page = options.page ?? 1
  const perPage = options.perPage ?? 20

  return useQuery({
    queryKey:
      scope === "bell"
        ? queryKeys.notifications.list()
        : queryKeys.notifications.archive({ scope, page, perPage }),
    queryFn: async () => {
      const resp = await apiClient.get<{
        data: InAppNotification[]
        meta: NotificationListMeta
      }>("/notifications", { params: { scope, page, per_page: perPage } })
      return { items: resp.data.data, meta: resp.data.meta }
    },
    enabled: (options.enabled ?? true) && isAuthenticated,
    staleTime: 30 * 1000,
    refetchInterval: 30 * 1000,
  })
}

/**
 * Jumlah notifikasi yang belum dibaca.
 *
 * Angka ini yang dipakai sebagai badge pada lonceng notifikasi.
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

/**
 * Hapus notifikasi milik pengguna.
 *
 * `ids` kosongkan seluruh arsip notifikasi; isi untuk menghapus hanya
 * notifikasi terpilih.
 */
export function useDeleteNotifications() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[] = []) => {
      const resp = await apiClient.delete<{ data: { removed: number } }>(
        "/notifications",
        { data: { ids } },
      )
      return resp.data.data.removed
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notifications.all() })
    },
  })
}
