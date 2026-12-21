/**
 * @features/notifications/components/NotificationBell
 *
 * Lonceng notifikasi di header: menampilkan jumlah notifikasi yang belum
 * dibaca dan daftar notifikasi terbaru. Notifikasi baru juga dimunculkan
 * sebagai popup di browser memakai toast global.
 */

import { useMemo } from "react"
import { useNavigate } from "react-router-dom"
import { Bell, CheckCheck, List } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadNotificationCount,
} from "@/features/notifications/api/useNotifications"
import { NotificationSoundToggle } from "@/features/notifications/components/NotificationSoundToggle"
import { PushNotificationToggle } from "@/features/notifications/components/PushNotificationToggle"
import { relativeTime } from "@/features/notifications/lib/notificationTime"

export function NotificationBell() {
  const navigate = useNavigate()

  const countQ = useUnreadNotificationCount()
  const listQ = useNotifications()
  const markRead = useMarkNotificationRead()
  const markAllRead = useMarkAllNotificationsRead()

  const unread = countQ.data ?? 0
  const items = useMemo(() => listQ.data?.items ?? [], [listQ.data])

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
                className={`flex-col items-start gap-0.5 px-3 py-2 ${
                  item.is_read ? "" : "bg-primary/8"
                }`}
              >
                <span
                  className={`flex items-center gap-1.5 text-xs font-medium ${item.is_read ? "text-muted-foreground" : "font-semibold text-foreground"}`}
                >
                  {!item.is_read && (
                    <span
                      aria-hidden
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                    />
                  )}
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
        <DropdownMenuSeparator className="my-0" />
        <NotificationSoundToggle />
        <DropdownMenuSeparator className="my-0" />
        <DropdownMenuItem
          onClick={() => navigate("/notifikasi")}
          className="justify-center text-xs font-medium"
        >
          <List className="h-3.5 w-3.5" />
          Lihat semua notifikasi
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
