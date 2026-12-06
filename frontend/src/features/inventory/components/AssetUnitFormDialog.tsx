import { useState } from "react"
import { ScanLine } from "lucide-react"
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
  CONDITION_LABEL,
  LIFECYCLE_LABEL,
  useCreateAssetUnit,
  useUpdateAssetUnit,
  type AssetItem,
  type AssetUnit,
  type ConditionStatus,
  type LifecycleStatus,
  type StorageLocation,
} from "@/features/inventory/api/useAssets"

interface AssetUnitFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Unit yang sedang diedit; `null` berarti mode tambah baru. */
  unit: AssetUnit | null
  items: AssetItem[]
  locations: StorageLocation[]
}

const LIFECYCLE_STATUSES = Object.keys(LIFECYCLE_LABEL) as LifecycleStatus[]
const CONDITION_STATUSES = Object.keys(CONDITION_LABEL) as ConditionStatus[]

export function AssetUnitFormDialog({
  open,
  onOpenChange,
  unit,
  items,
  locations,
}: AssetUnitFormDialogProps) {
  const create = useCreateAssetUnit()
  const update = useUpdateAssetUnit()

  const [itemId, setItemId] = useState(unit?.item_id ?? items[0]?.id ?? "")
  const [locationId, setLocationId] = useState(
    unit?.location_id ?? locations[0]?.id ?? "",
  )
  const [assetCode, setAssetCode] = useState(unit?.asset_code ?? "")
  const [serialNumber, setSerialNumber] = useState(unit?.serial_number ?? "")
  const [lifecycleStatus, setLifecycleStatus] = useState<LifecycleStatus>(
    unit?.lifecycle_status ?? "available",
  )
  const [conditionStatus, setConditionStatus] = useState<ConditionStatus>(
    unit?.condition_status ?? "good",
  )
  const [purchaseDate, setPurchaseDate] = useState(unit?.purchase_date ?? "")
  const [purchasePrice, setPurchasePrice] = useState(
    unit?.purchase_price != null ? String(unit.purchase_price) : "",
  )
  const [supplier, setSupplier] = useState(unit?.supplier ?? "")
  const [fundingSource, setFundingSource] = useState(unit?.funding_source ?? "")
  const [warrantyExpiresAt, setWarrantyExpiresAt] = useState(
    unit?.warranty_expires_at ?? "",
  )
  const [usefulLifeYears, setUsefulLifeYears] = useState(
    unit?.useful_life_years != null ? String(unit.useful_life_years) : "",
  )
  const [notes, setNotes] = useState(unit?.notes ?? "")

  const handleSubmit = async () => {
    if (!itemId || !locationId) return

    const payload = {
      item_id: itemId,
      location_id: locationId,
      asset_code: assetCode.trim() || null,
      serial_number: serialNumber.trim() || null,
      lifecycle_status: lifecycleStatus,
      condition_status: conditionStatus,
      purchase_date: purchaseDate || null,
      purchase_price: purchasePrice.trim() ? Number(purchasePrice) : null,
      supplier: supplier.trim() || null,
      funding_source: fundingSource.trim() || null,
      warranty_expires_at: warrantyExpiresAt || null,
      useful_life_years: usefulLifeYears.trim() ? Number(usefulLifeYears) : null,
      notes: notes.trim() || null,
    }

    if (unit) {
      await update.mutateAsync({ id: unit.id, payload })
    } else {
      await create.mutateAsync(payload)
    }
    onOpenChange(false)
  }

  const busy = create.isPending || update.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="h-4 w-4" />
            {unit ? "Ubah Unit Fisik" : "Tambah Unit Fisik"}
          </DialogTitle>
          <DialogDescription>
            Unit fisik adalah satu alat konkret dengan kode aset dan nomor seri yang
            dapat dipindai QR.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-unit-item">Item Katalog</Label>
              <select
                id="asset-unit-item"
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
              <Label htmlFor="asset-unit-location">Lokasi</Label>
              <select
                id="asset-unit-location"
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
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-unit-code">Kode Aset</Label>
              <Input
                id="asset-unit-code"
                value={assetCode}
                onChange={(e) => setAssetCode(e.target.value)}
                placeholder="AST-KIM-0001"
                maxLength={100}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-unit-serial">Nomor Seri</Label>
              <Input
                id="asset-unit-serial"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="SN-2024-8871"
                maxLength={100}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-unit-lifecycle">Status Siklus Hidup</Label>
              <select
                id="asset-unit-lifecycle"
                value={lifecycleStatus}
                onChange={(e) => setLifecycleStatus(e.target.value as LifecycleStatus)}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
              >
                {LIFECYCLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {LIFECYCLE_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-unit-condition">Kondisi</Label>
              <select
                id="asset-unit-condition"
                value={conditionStatus}
                onChange={(e) => setConditionStatus(e.target.value as ConditionStatus)}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
              >
                {CONDITION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {CONDITION_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-unit-purchase-date">Tanggal Beli</Label>
              <Input
                id="asset-unit-purchase-date"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-unit-purchase-price">Harga Beli (Rp)</Label>
              <Input
                id="asset-unit-purchase-price"
                type="number"
                min={0}
                step="0.01"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                placeholder="0"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-unit-supplier">Pemasok</Label>
              <Input
                id="asset-unit-supplier"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="PT Alfa Scientific"
                maxLength={150}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-unit-funding">Sumber Dana</Label>
              <Input
                id="asset-unit-funding"
                value={fundingSource}
                onChange={(e) => setFundingSource(e.target.value)}
                placeholder="DIPA 2025"
                maxLength={100}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-unit-warranty">Garansi Berakhir</Label>
              <Input
                id="asset-unit-warranty"
                type="date"
                value={warrantyExpiresAt}
                onChange={(e) => setWarrantyExpiresAt(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-unit-life">Masa Pakai (tahun)</Label>
              <Input
                id="asset-unit-life"
                type="number"
                min={0}
                max={100}
                value={usefulLifeYears}
                onChange={(e) => setUsefulLifeYears(e.target.value)}
                placeholder="5"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="asset-unit-notes">Catatan</Label>
            <textarea
              id="asset-unit-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Kondisi saat diterima, kelengkapan aksesori, dan lainnya."
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 outline-none"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Batal
          </Button>
          <Button onClick={handleSubmit} disabled={busy || !itemId || !locationId}>
            {busy ? "Menyimpan..." : unit ? "Simpan Perubahan" : "Simpan Unit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
