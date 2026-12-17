import { useMemo, useState } from "react"
import { Loader2, Pencil, Plus, Search, Trash2, Users } from "lucide-react"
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
  POOL_LABEL,
  STOCK_STATUS_LABEL,
  TRACKING_MODE_LABEL,
  useAssetItems,
  useDeleteAssetItem,
  type AssetCategory,
  type AssetItem,
  type StockPool,
  type StockStatus,
  type TrackingMode,
} from "@/features/inventory/api/useAssets"
import { AssetItemFormDialog } from "@/features/inventory/components/AssetItemFormDialog"
import { ItemBorrowersDialog } from "@/features/inventory/components/ItemBorrowersDialog"

interface ItemsPanelProps {
  categories: AssetCategory[]
  canManage: boolean
}

const TRACKING_MODES = Object.keys(TRACKING_MODE_LABEL) as TrackingMode[]
const POOLS = Object.keys(POOL_LABEL) as StockPool[]
const STOCK_STATUSES = Object.keys(STOCK_STATUS_LABEL) as StockStatus[]

/** Warna badge status stok. */
const STATUS_VARIANT: Record<
  StockStatus,
  "default" | "secondary" | "outline" | "destructive"
> = {
  available: "default",
  partially_borrowed: "outline",
  low_stock: "secondary",
  out_of_stock: "destructive",
  has_damaged: "destructive",
}

export function ItemsPanel({ categories, canManage }: ItemsPanelProps) {
  const [search, setSearch] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [trackingMode, setTrackingMode] = useState<TrackingMode | "">("")
  const [pool, setPool] = useState<StockPool | "">("")
  const [stockStatus, setStockStatus] = useState<StockStatus | "">("")
  const [isActive, setIsActive] = useState<"active" | "all" | "inactive">("all")

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AssetItem | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<AssetItem | null>(null)
  const [formSession, setFormSession] = useState(0)
  const [borrowersItem, setBorrowersItem] = useState<AssetItem | null>(null)

  const itemsQ = useAssetItems({
    search: search.trim() || undefined,
    categoryId: categoryId || null,
    trackingMode: trackingMode || null,
    pool: pool || null,
    isActive: isActive === "all" ? null : isActive === "active",
    perPage: 100,
  })
  const deleteItem = useDeleteAssetItem()

  const allItems = useMemo(() => itemsQ.data?.items ?? [], [itemsQ.data])
  const items = useMemo(
    () =>
      stockStatus
        ? allItems.filter((item) => item.stock_status === stockStatus)
        : allItems,
    [allItems, stockStatus],
  )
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
            placeholder="Cari nama, kode, merek, atau model..."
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
          value={pool}
          onChange={(e) => setPool(e.target.value as StockPool | "")}
          className="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="">Semua alokasi stok</option>
          {POOLS.map((p) => (
            <option key={p} value={p}>
              {POOL_LABEL[p]}
            </option>
          ))}
        </select>
        <select
          value={stockStatus}
          onChange={(e) => setStockStatus(e.target.value as StockStatus | "")}
          className="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="">Semua status barang</option>
          {STOCK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STOCK_STATUS_LABEL[s]}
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

      <p className="text-xs text-muted-foreground">
        {total} item dalam katalog
        {stockStatus ? ` · difilter status: ${STOCK_STATUS_LABEL[stockStatus]}` : ""}.
      </p>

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
          <table className="w-full min-w-[68rem] text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left">
                <th className="px-3 py-2 font-medium">Kode Barang</th>
                <th className="px-3 py-2 font-medium">Nama Item</th>
                <th className="px-3 py-2 font-medium">Kategori</th>
                <th className="px-3 py-2 font-medium">Alokasi Stok</th>
                <th className="px-3 py-2 font-medium">Mode</th>
                <th className="px-3 py-2 text-right font-medium">Tersedia</th>
                <th className="px-3 py-2 text-right font-medium">Dipinjam</th>
                <th className="px-3 py-2 text-right font-medium">Rusak</th>
                <th className="px-3 py-2 font-medium">Status Barang</th>
                {canManage && <th className="px-3 py-2 text-right font-medium">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t">
                  <td className="px-3 py-2 font-mono text-xs">{item.code ?? "—"}</td>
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
                  <td className="px-3 py-2">
                    <Badge variant="outline">{POOL_LABEL[item.pool] ?? item.pool}</Badge>
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant="outline">
                      {TRACKING_MODE_LABEL[item.tracking_mode] ?? item.tracking_mode}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    {item.available_qty}
                    {item.unit_name ? ` ${item.unit_name}` : ""}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{item.borrowed_qty}</td>
                  <td className="px-3 py-2 text-right font-mono">{item.damaged_qty}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      <Badge variant={STATUS_VARIANT[item.stock_status] ?? "outline"}>
                        {STOCK_STATUS_LABEL[item.stock_status] ?? item.stock_status}
                      </Badge>
                      {item.is_active ? null : <Badge variant="secondary">Nonaktif</Badge>}
                    </div>
                  </td>
                  {canManage && (
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setBorrowersItem(item)}
                          title="Peminjam aktif"
                        >
                          <Users className="h-4 w-4" />
                        </Button>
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

      <ItemBorrowersDialog
        open={Boolean(borrowersItem)}
        onOpenChange={(open) => !open && setBorrowersItem(null)}
        item={borrowersItem}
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
