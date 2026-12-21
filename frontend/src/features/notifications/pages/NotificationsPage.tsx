/**
 * @features/notifications/pages/NotificationsPage
 *
 * Halaman arsip notifikasi. Menyimpan seluruh riwayat notifikasi yang pernah
 * diterima pengguna — tidak ada pembersihan otomatis — dengan filter
 * "semua / belum dibaca / hari ini", penandaan dibaca, dan hapus (terpilih
 * atau seluruh arsip).
 *
 * Badge pada lonceng di header menghitung notifikasi yang belum dibaca saja;
 * daftar di dropdown lonceng menampilkan belum dibaca + hari ini. Halaman ini
 * adalah tempat albumin arsip berada.
 */

import { useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  CheckCheck,
  ExternalLink,
  Inbox,
  Trash2,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { PageHeader } from "@/components/PageHeader"
import { Spinner } from "@/components/Spinner"
import {
  type NotificationScope,
  useDeleteNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from "@/features/notifications/api/useNotifications"
import { fullTime, relativeTime } from "@/features/notifications/lib/notificationTime"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

const PER_PAGE = 20

const SCOPE_TABS: { value: NotificationScope; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "unread", label: "Belum dibaca" },
  { value: "today", label: "Hari ini" },
]

export default function NotificationsPage() {
  useDocumentTitle("Notifikasi")
  const navigate = useNavigate()

  const [scope, setScope] = useState<NotificationScope>("all")
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string[]>([])
  const [confirmAll, setConfirmAll] = useState(false)

  const listQ = useNotifications({ scope, page, perPage: PER_PAGE })
  const markRead = useMarkNotificationRead()
  const markAllRead = useMarkAllNotificationsRead()
  const remove = useDeleteNotifications()

  const items = useMemo(() => listQ.data?.items ?? [], [listQ.data])
  const meta = listQ.data?.meta
  const totalPages = meta?.total_pages ?? 0

  const selectedIds = useMemo(() => new Set(selected), [selected])
  const allOnPageSelected =
    items.length > 0 && items.every((item) => selectedIds.has(item.id))

  const toggleAllOnPage = () => {
    setSelected((prev) =>
      allOnPageSelected
        ? prev.filter((id) => !items.some((item) => item.id === id))
        : [...new Set([...prev, ...items.map((item) => item.id)])],
    )
  }

  const toggleOne = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const changeScope = (next: NotificationScope) => {
    setScope(next)
    setPage(1)
    setSelected([])
  }

  const handleDeleteSelected = async () => {
    if (selected.length === 0) return
    await remove.mutateAsync(selected)
    setSelected([])
  }

  const handleDeleteAll = async () => {
    await remove.mutateAsync([])
    setSelected([])
    setConfirmAll(false)
    setPage(1)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifikasi"
        subtitle="Arsip seluruh notifikasi yang pernah Anda terima. Notifikasi disimpan permanen dan dapat dihapus manual."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {SCOPE_TABS.map((tab) => (
              <Button
                key={tab.value}
                variant={scope === tab.value ? "default" : "outline"}
                size="sm"
                onClick={() => changeScope(tab.value)}
              >
                {tab.label}
              </Button>
            ))}
          </div>
        }
      />

      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm select-none">
              <input
                type="checkbox"
                className="h-4 w-4 cursor-pointer accent-primary"
                checked={allOnPageSelected}
                ref={(el) => {
                  if (el) el.indeterminate = !allOnPageSelected && selected.length > 0
                }}
                onChange={toggleAllOnPage}
              />
              {selected.length > 0
                ? `${selected.length} dipilih`
                : "Pilih semua di halaman ini"}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => markAllRead.mutate()}
                disabled={markAllRead.isPending || !meta?.total}
              >
                <CheckCheck className="h-4 w-4" />
                Tandai semua dibaca
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => void handleDeleteSelected()}
                disabled={selected.length === 0 || remove.isPending}
              >
                <Trash2 className="h-4 w-4" />
                Hapus terpilih
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setConfirmAll(true)}
                disabled={!meta?.total}
              >
                <Trash2 className="h-4 w-4" />
                Hapus semua
              </Button>
            </div>
          </div>

          {listQ.isLoading ? (
            <div className="flex justify-center py-10">
              <Spinner size="lg" />
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <Inbox className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {scope === "unread"
                  ? "Tidak ada notifikasi yang belum dibaca."
                  : scope === "today"
                    ? "Belum ada notifikasi hari ini."
                    : "Belum ada notifikasi."}
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={`flex items-start gap-3 rounded-md px-3 py-3 ${
                    item.is_read
                      ? "bg-transparent"
                      : "bg-primary/8 ring-1 ring-primary/20"
                  }`}
                >
                  <input
                    type="checkbox"
                    aria-label={`Pilih notifikasi ${item.title}`}
                    className="mt-1 h-4 w-4 cursor-pointer accent-primary"
                    checked={selectedIds.has(item.id)}
                    onChange={() => toggleOne(item.id)}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!item.is_read && (
                        <span
                          aria-hidden
                          className="h-2 w-2 shrink-0 rounded-full bg-primary"
                        />
                      )}
                      <span
                        className={
                          item.is_read
                            ? "text-sm font-medium text-muted-foreground"
                            : "text-sm font-semibold"
                        }
                      >
                        {item.title}
                      </span>
                      {!item.is_read && (
                        <Badge variant="default" className="h-4 px-1.5 text-[10px]">
                          Baru
                        </Badge>
                      )}
                      {item.category && item.category !== "general" && (
                        <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                          {item.category}
                        </Badge>
                      )}
                    </div>
                    {item.body && (
                      <p
                        className={`mt-0.5 text-xs ${
                          item.is_read ? "text-muted-foreground" : "text-foreground/80"
                        }`}
                      >
                        {item.body}
                      </p>
                    )}
                    <p
                      className="mt-0.5 text-[11px] text-muted-foreground"
                      title={fullTime(item.created_at)}
                    >
                      {relativeTime(item.created_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {!item.is_read && (
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => markRead.mutate(item.id)}
                        disabled={markRead.isPending}
                      >
                        Tandai dibaca
                      </Button>
                    )}
                    {item.link && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Buka tujuan notifikasi"
                        onClick={() => {
                          if (!item.is_read) markRead.mutate(item.id)
                          navigate(item.link as string)
                        }}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 pt-4 text-sm">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
              >
                Sebelumnya
              </Button>
              <span className="text-muted-foreground">
                Halaman {page} dari {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
              >
                Berikutnya
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={confirmAll} onOpenChange={setConfirmAll}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus semua notifikasi?</DialogTitle>
            <DialogDescription>
              Seluruh arsip notifikasi Anda akan dihapus permanen dan tidak bisa
              dikembalikan. Notifikasi baru yang masuk setelah ini tetap
              diterima.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmAll(false)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={() => void handleDeleteAll()}
              disabled={remove.isPending}
            >
              Hapus semua
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
