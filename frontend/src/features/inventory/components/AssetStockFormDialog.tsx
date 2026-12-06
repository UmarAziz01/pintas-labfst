import { useState } from "react"
import { Boxes } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  useCreateAssetStock,
  type AssetItem,
  type StorageLocation,
} from "@/features/inventory/api/useAssets"

interface AssetStockFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: AssetItem[]
  locations: StorageLocation[]
  defaultItemId?: string | null
}

export function AssetStockFormDialog({
  open,
  onOpenChange,
  items,
  locations,
  defaultItemId,
}: AssetStockFormDialogProps) {
  const create = useCreateAssetStock()

  const [itemId, setItemId] = useState(defaultItemId ?? items[0]?.id ?? "")
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "")
  const [quantity, setQuantity] = useState("")
  const [notes, setNotes] = useState("")

  const handleSubmit = async () => {
    if (!itemId || !locationId || !quantity.trim()) return

    await create.mutateAsync({
      item_id: itemId,
      location_id: locationId,
      quantity: Number(quantity),
      notes: notes.trim() || null,
    })
    onOpenChange(false)
  }

  const busy = create.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Boxes className="h-4 w-4" />
            Tambah Stok
          </DialogTitle>
          <DialogDescription>
            Buka baris stok baru untuk satu item pada satu lokasi penyimpanan.
            Gunakan tombol Mutasi untuk menambah atau mengurangi stok yang sudah ada.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="asset-stock-item">Item Katalog</Label>
            <select
              id="asset-stock-item"
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
            >
              <option value="">— pilih item —</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="asset-stock-location">Lokasi</Label>
            <select
              id="asset-stock-location"
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
            >
              <option value="">— pilih lokasi —</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.code})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="asset-stock-quantity">Jumlah</Label>
            <Input
              id="asset-stock-quantity"
              type="number"
              min={0}
              step="0.001"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="0"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="asset-stock-notes">Catatan</Label>
            <Input
              id="asset-stock-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Sumber: pembelian korlab 2025"
              maxLength={150}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Batal
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={busy || !itemId || !locationId || !quantity.trim()}
          >
            {busy ? "Menyimpan..." : "Simpan Stok"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
