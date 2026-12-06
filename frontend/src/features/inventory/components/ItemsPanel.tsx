import { useMemo, useState } from "react"
import { Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  TRACKING_MODE_LABEL,
  useAssetItems,
  useDeleteAssetItem,
  type AssetCategory,
  type AssetItem,
  type TrackingMode,
} from "@/features/inventory/api/useAssets"
import { AssetItemFormDialog } from "@/features/inventory/components/AssetItemFormDialog"

interface ItemsPanelProps {
  categories: AssetCategory[]
  canManage: boolean
}

const TRACKING_MODES = Object.keys(TRACKING_MODE_LABEL) as TrackingMode[]

export function ItemsPanel({ categories, canManage }: ItemsPanelProps) {
  const [search, setSearch] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [trackingMode, setTrackingMode] = useState<TrackingMode | "">("")
  const [isActive, setIsActive] = useState<"active" | "all" | "inactive">("all")

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AssetItem | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<AssetItem | null>(null)
  const [formSession, setFormSession] = useState(0)

  const itemsQ = useAssetItems({
    search: search.trim() || undefined,
    categoryId: categoryId || null,
    trackingMode: trackingMode || null,
    isActive: isActive === "all" ? null : isActive === "active",
    perPage: 100,
  })
  const deleteItem = useDeleteAssetItem()

  const items = useMemo(() => itemsQ.data?.items ?? [], [itemsQ.data])
  const total = itemsQ.data?.meta?.total ?? 0

  const openCreate = () => {
    setEditing(null)
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  const openEdit = (item: AssetItem) => {
    setEditing(item)
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    await deleteItem.mutateAsync(confirmDelete.id)
    setConfirmDelete(null)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, merek, atau model..."
            className="h-8 max-w-xs pl-7"
          />
        </div>
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="h-8 max-w-[14rem] rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="">Semua kategori</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={trackingMode}
          onChange={(e) => setTrackingMode(e.target.value as TrackingMode | "")}
          className="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="">Semua mode</option>
          {TRACKING_MODES.map((m) => (
            <option key={m} value={m}>
              {TRACKING_MODE_LABEL[m]}
            </option>
          ))}
        </select>
        <select
          value={isActive}
          onChange={(e) => setIsActive(e.target.value as "active" | "all" | "inactive")}
          className="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="all">Semua status</option>
          <option value="active">Aktif saja</option>
          <option value="inactive">Nonaktif saja</option>
        </select>
        {canManage && (
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Tambah Item
          </Button>
        )}
      </div>

      <p className="text-xs text-muted-foreground">{total} item dalam katalog.</p>

      {itemsQ.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat katalog...
        </div>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Belum ada item yang cocok dengan filter.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[54rem] text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left">
                <th className="px-3 py-2 font-medium">Nama Item</th>
                <th className="px-3 py-2 font-medium">Kategori</th>
                <th className="px-3 py-2 font-medium">Merek / Model</th>
                <th className="px-3 py-2 font-medium">Mode</th>
                <th className="px-3 py-2 text-right font-medium">Unit</th>
                <th className="px-3 py-2 text-right font-medium">Stok</th>
                <th className="px-3 py-2 text-right font-medium">Min. Stok</th>
                <th className="px-3 py-2 font-medium">Status</th>
                {canManage && <th className="px-3 py-2 text-right font-medium">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t">
                  <td className="px-3 py-2">
                    <div className="font-medium">{item.name}</div>
                    {item.description ? (
                      <div className="text-xs text-muted-foreground">
                        {item.description}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {item.category_name ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {[item.brand, item.model].filter(Boolean).join(" — ") || "—"}
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant="outline">
                      {TRACKING_MODE_LABEL[item.tracking_mode] ?? item.tracking_mode}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{item.unit_count}</td>
                  <td className="px-3 py-2 text-right font-mono">
                    {item.stock_quantity}
                    {item.unit_name ? ` ${item.unit_name}` : ""}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-muted-foreground">
                    {item.min_stock_threshold != null
                      ? item.min_stock_threshold
                      : "—"}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      <Badge variant={item.is_active ? "default" : "secondary"}>
                        {item.is_active ? "Aktif" : "Nonaktif"}
                      </Badge>
                      {item.is_loanable ? (
                        <Badge variant="outline">Dapat dipinjam</Badge>
                      ) : null}
                    </div>
                  </td>
                  {canManage && (
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(item)}
                          title="Ubah item"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDelete(item)}
                          title="Hapus item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AssetItemFormDialog
        key={formSession}
        open={formOpen}
        onOpenChange={setFormOpen}
        item={editing}
        categories={categories}
      />

      <Dialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Item Katalog</DialogTitle>
            <DialogDescription>
              Item <strong>{confirmDelete?.name}</strong> akan dihapus. Item yang masih
              memiliki unit fisik harus unitnya dihapus lebih dulu.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDelete(null)}
              disabled={deleteItem.isPending}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleteItem.isPending}
            >
              {deleteItem.isPending ? "Menghapus..." : "Hapus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
