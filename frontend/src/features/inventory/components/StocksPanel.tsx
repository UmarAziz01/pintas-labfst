import { useMemo, useState } from "react"
import { ArrowRightLeft, Loader2, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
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
  useAssetStocks,
  useDeleteAssetStock,
  type AssetItem,
  type AssetStock,
  type StorageLocation,
} from "@/features/inventory/api/useAssets"
import { AssetStockFormDialog } from "@/features/inventory/components/AssetStockFormDialog"
import { StockMovementDialog } from "@/features/inventory/components/StockMovementDialog"

interface StocksPanelProps {
  items: AssetItem[]
  locations: StorageLocation[]
  canAdjust: boolean
  canManage: boolean
}

export function StocksPanel({ items, locations, canAdjust, canManage }: StocksPanelProps) {
  const [itemId, setItemId] = useState("")
  const [locationId, setLocationId] = useState("")
  const [belowThresholdOnly, setBelowThresholdOnly] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [createSession, setCreateSession] = useState(0)
  const [movementStock, setMovementStock] = useState<AssetStock | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<AssetStock | null>(null)

  const stocksQ = useAssetStocks({
    itemId: itemId || null,
    locationId: locationId || null,
    belowThresholdOnly: belowThresholdOnly || undefined,
    perPage: 100,
  })
  const deleteStock = useDeleteAssetStock()

  const stocks = useMemo(() => stocksQ.data?.items ?? [], [stocksQ.data])
  const total = stocksQ.data?.meta?.total ?? 0

  const openCreate = () => {
    setCreateSession((n) => n + 1)
    setCreateOpen(true)
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    await deleteStock.mutateAsync(confirmDelete.id)
    setConfirmDelete(null)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={itemId}
          onChange={(e) => setItemId(e.target.value)}
          className="h-8 max-w-[14rem] rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="">Semua item</option>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
        <select
          value={locationId}
          onChange={(e) => setLocationId(e.target.value)}
          className="h-8 max-w-[14rem] rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="">Semua lokasi</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <label className="flex h-8 items-center gap-1.5 rounded-md border border-input px-2.5 text-sm">
          <input
            type="checkbox"
            checked={belowThresholdOnly}
            onChange={(e) => setBelowThresholdOnly(e.target.checked)}
            className="h-3.5 w-3.5"
          />
          Di bawah minimum
        </label>
        {canAdjust && (
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Tambah Stok
          </Button>
        )}
      </div>

      <p className="text-xs text-muted-foreground">{total} baris stok.</p>

      {stocksQ.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat stok...
        </div>
      ) : stocks.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Belum ada baris stok yang cocok dengan filter.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[48rem] text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left">
                <th className="px-3 py-2 font-medium">Item</th>
                <th className="px-3 py-2 font-medium">Lokasi</th>
                <th className="px-3 py-2 text-right font-medium">Stok</th>
                <th className="px-3 py-2 text-right font-medium">Min. Stok</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Diperbarui</th>
                <th className="px-3 py-2 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {stocks.map((stock) => (
                <tr key={stock.id} className="border-t">
                  <td className="px-3 py-2">
                    <div className="font-medium">{stock.item_name ?? "—"}</div>
                    {stock.unit_name ? (
                      <div className="text-xs text-muted-foreground">
                        Satuan: {stock.unit_name}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {stock.location_name ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{stock.quantity}</td>
                  <td className="px-3 py-2 text-right font-mono text-muted-foreground">
                    {stock.min_stock_threshold != null
                      ? stock.min_stock_threshold
                      : "—"}
                  </td>
                  <td className="px-3 py-2">
                    {stock.is_below_threshold ? (
                      <Badge variant="destructive">Di bawah minimum</Badge>
                    ) : (
                      <Badge variant="outline">Normal</Badge>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {stock.updated_at
                      ? new Date(stock.updated_at).toLocaleString("id-ID")
                      : "—"}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center justify-end gap-1">
                      {canAdjust && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setMovementStock(stock)}
                          title="Mutasi stok"
                        >
                          <ArrowRightLeft className="h-4 w-4" />
                        </Button>
                      )}
                      {canManage && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDelete(stock)}
                          title="Hapus stok"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AssetStockFormDialog
        key={createSession}
        open={createOpen}
        onOpenChange={setCreateOpen}
        items={items}
        locations={locations}
        defaultItemId={itemId || null}
      />

      <StockMovementDialog
        open={Boolean(movementStock)}
        onOpenChange={(open) => !open && setMovementStock(null)}
        stock={movementStock}
        canAdjust={canAdjust}
      />

      <Dialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Baris Stok</DialogTitle>
            <DialogDescription>
              Stok <strong>{confirmDelete?.item_name}</strong> di{" "}
              {confirmDelete?.location_name} akan dihapus. Baris stok yang sudah punya
              riwayat mutasi tidak bisa dihapus.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDelete(null)}
              disabled={deleteStock.isPending}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleteStock.isPending}
            >
              {deleteStock.isPending ? "Menghapus..." : "Hapus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
