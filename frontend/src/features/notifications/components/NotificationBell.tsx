/**
 * @features/notifications/components/NotificationBell
 *
 * Lonceng notifikasi di header: menampilkan jumlah notifikasi yang belum
 * dibaca dan daftar notifikasi terbaru. Notifikasi baru juga dimunculkan
 * sebagai popup di browser memakai toast global.
 */

import { useEffect, useMemo, useRef } from "react"
import { useNavigate } from "react-router-dom"
import { Bell, CheckCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadNotificationCount,
} from "@/features/notifications/api/useNotifications"
import { PushNotificationToggle } from "@/features/notifications/components/PushNotificationToggle"

function relativeTime(iso: string | null): string {
  if (!iso) return ""
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ""
  const diff = Date.now() - then
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 1) return "Baru saja"
  if (minutes < 60) return `${minutes} menit lalu`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} jam lalu`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} hari lalu`
  return new Date(iso).toLocaleDateString("id-ID", { dateStyle: "medium" })
}

export function NotificationBell() {
  const navigate = useNavigate()
  const pushToast = useFeedbackStore((state) => state.pushToast)

  const countQ = useUnreadNotificationCount()
  const listQ = useNotifications()
  const markRead = useMarkNotificationRead()
  const markAllRead = useMarkAllNotificationsRead()

  const unread = countQ.data ?? 0
  const items = useMemo(() => listQ.data ?? [], [listQ.data])

  // Popup di browser saat notifikasi baru masuk. ID notifikasi terakhir yang
  // sudah diproses disimpan di ref supaya notifikasi lama tidak muncul lagi.
  const lastSeenId = useRef<string | null>(null)
  useEffect(() => {
    const latest = items[0]
    if (!latest) return
    if (lastSeenId.current === null) {
      lastSeenId.current = latest.id
      return
    }
    if (lastSeenId.current === latest.id) return
    lastSeenId.current = latest.id
    if (latest.is_read) return
    pushToast({
      title: latest.title,
      message: latest.body,
      severity: "info",
    })
  }, [items, pushToast])

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label="Notifikasi"
            className="relative"
          >
            <Bell className="h-5 w-5" />
            {unread > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Button>
        }
      />

      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <span className="text-sm font-semibold">Notifikasi</span>
          {unread > 0 && (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => markAllRead.mutate()}
              aria-label="Tandai semua sudah dibaca"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Tandai dibaca
            </Button>
          )}
        </div>
        <DropdownMenuSeparator className="my-0" />

        {items.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-muted-foreground">
            Belum ada notifikasi.
          </p>
        ) : (
          <div className="max-h-80 overflow-y-auto">
            {items.map((item) => (
              <DropdownMenuItem
                key={item.id}
                onClick={() => {
                  if (!item.is_read) markRead.mutate(item.id)
                  if (item.link) navigate(item.link)
                }}
                className="flex-col items-start gap-0.5 px-3 py-2"
              >
                <span
                  className={`text-xs font-medium ${item.is_read ? "text-muted-foreground" : "text-foreground"}`}
                >
                  {item.title}
                </span>
                {item.body && (
                  <span className="line-clamp-2 text-[11px] font-normal text-muted-foreground">
                    {item.body}
                  </span>
                )}
                <span className="text-[10px] font-normal text-muted-foreground">
                  {relativeTime(item.created_at)}
                </span>
              </DropdownMenuItem>
            ))}
          </div>
        )}

        <DropdownMenuSeparator className="my-0" />
        <PushNotificationToggle />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
