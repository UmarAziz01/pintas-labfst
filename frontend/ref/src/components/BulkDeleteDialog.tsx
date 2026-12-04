import { useState } from "react"
import { Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

interface BulkDeleteDialogProps {
  open: boolean
  onOpenChange: (v: boolean) => void
  count: number
  /** Subtitle baris pertama, mis. "PC PC-A-01, PC-A-02" — dipotong oleh maxItemsPreview. */
  previewItems?: string[]
  /** Entitas yang dihapus, mis. "aset", "PC". Ditampilkan di judul & deskripsi. */
  entityLabel?: string
  loading?: boolean
  onConfirm: () => void | Promise<void>
}

const DEFAULT_PREVIEW_LIMIT = 5

/**
 * Modal konfirmasi hapus banyak item sekaligus. Karena backend belum
 * menyediakan endpoint bulk delete, caller menjalankan beberapa
 * `mutateAsync` paralel — lihat usage di LongTermAssetsPage /
 * InventoryAssetsPage.
 */
export function BulkDeleteDialog({
  open,
  onOpenChange,
  count,
  previewItems = [],
  entityLabel = "item",
  loading = false,
  onConfirm,
}: BulkDeleteDialogProps) {
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async () => {
    setError(null)
    try {
      await onConfirm()
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menghapus sebagian item.")
    }
  }

  const handleCancel = () => {
    if (loading) return
    setError(null)
    onOpenChange(false)
  }

  const limit = DEFAULT_PREVIEW_LIMIT
  const visible = previewItems.slice(0, limit)
  const hidden = Math.max(0, previewItems.length - limit)

  const title = `Hapus ${count} ${entityLabel}?`
  const description =
    count <= 1
      ? `Tindakan ini tidak dapat dibatalkan.`
      : `Tindakan ini tidak dapat dibatalkan. ${count} ${entityLabel} akan dihapus dari inventaris.`

  return (
    <Dialog open={open} onOpenChange={handleCancel}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trash2 className="h-4 w-4 text-red-600" />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {visible.length > 0 && (
          <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-3 max-h-40 overflow-y-auto">
            <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
              Item yang akan dihapus:
            </p>
            <ul className="space-y-0.5 text-xs font-mono text-zinc-700 dark:text-zinc-300">
              {visible.map((name, i) => (
                <li key={`${name}-${i}`} className="truncate">
                  • {name}
                </li>
              ))}
              {hidden > 0 && (
                <li className="text-zinc-500 dark:text-zinc-400">
                  … dan {hidden} lainnya
                </li>
              )}
            </ul>
          </div>
        )}

        {error && (
          <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-md p-2">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={handleCancel} disabled={loading}>
            Batal
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirm}
            disabled={loading || count === 0}
          >
            {loading ? "Menghapus…" : `Hapus ${count} ${entityLabel}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
