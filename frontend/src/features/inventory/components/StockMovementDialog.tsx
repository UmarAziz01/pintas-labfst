import { useState } from "react"
import { ArrowRightLeft, History, Loader2 } from "lucide-react"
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
import { Badge } from "@/components/ui/badge"
import {
  CHANGE_TYPE_LABEL,
  useAdjustAssetStock,
  useAssetStockLogs,
  type AssetStock,
  type ChangeType,
} from "@/features/inventory/api/useAssets"

interface StockMovementDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Baris stok yang dimutasi; `null` berarti dialog ditutup. */
  stock: AssetStock | null
  canAdjust: boolean
}

const CHANGE_TYPES = Object.keys(CHANGE_TYPE_LABEL) as ChangeType[]

export function StockMovementDialog({
  open,
  onOpenChange,
  stock,
  canAdjust,
}: StockMovementDialogProps) {
  const adjust = useAdjustAssetStock()
  const logsQ = useAssetStockLogs(open && stock ? stock.id : null)

  const [changeType, setChangeType] = useState<ChangeType>("stock_in")
  const [quantity, setQuantity] = useState("")
  const [notes, setNotes] = useState("")

  const isSetMode = changeType === "adjustment"

  const handleSubmit = async () => {
    if (!stock || !quantity.trim()) return

    await adjust.mutateAsync({
      id: stock.id,
      payload: {
        change_type: changeType,
        quantity: Number(quantity),
        notes: notes.trim() || null,
      },
    })
    setQuantity("")
    setNotes("")
  }

  const logs = logsQ.data ?? []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowRightLeft className="h-4 w-4" />
            Mutasi Stok
          </DialogTitle>
          <DialogDescription>
            {stock ? (
              <>
                {stock.item_name} di {stock.location_name}. Stok saat ini{" "}
                <strong>
                  {stock.quantity} {stock.unit_name ?? ""}
                </strong>
                .
              </>
            ) : (
              "Pilih baris stok untuk melakukan mutasi."
            )}
          </DialogDescription>
        </DialogHeader>

        {canAdjust && stock ? (
          <div className="space-y-3 rounded-lg border p-3">
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="stock-change-type">Jenis Mutasi</Label>
                <select
                  id="stock-change-type"
                  value={changeType}
                  onChange={(e) => setChangeType(e.target.value as ChangeType)}
                  className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
                >
                  {CHANGE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {CHANGE_TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stock-change-quantity">
                  {isSetMode ? "Jumlah Akhir" : "Jumlah"}
                </Label>
                <Input
                  id="stock-change-quantity"
                  type="number"
                  min={0}
                  step="0.001"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder={isSetMode ? String(stock.quantity) : "0"}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stock-change-notes">Catatan</Label>
                <Input
                  id="stock-change-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Opsional"
                  maxLength={200}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {isSetMode
                ? "Penyesuaian menetapkan stok ke jumlah akhir yang diketik."
                : "Jumlah ditambahkan untuk mutasi masuk dan dikurangi untuk mutasi keluar."}
            </p>
            <Button
              size="sm"
              onClick={handleSubmit}
              disabled={adjust.isPending || !quantity.trim()}
            >
              {adjust.isPending ? "Menyimpan..." : "Simpan Mutasi"}
            </Button>
          </div>
        ) : null}

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4" />
            <h3 className="text-sm font-semibold">Riwayat Mutasi</h3>
          </div>
          {logsQ.isLoading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat riwayat...
            </div>
          ) : logs.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Belum ada mutasi stok pada baris ini.
            </p>
          ) : (
            <div className="max-h-64 overflow-y-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr className="text-left">
                    <th className="px-3 py-2 font-medium">Waktu</th>
                    <th className="px-3 py-2 font-medium">Jenis</th>
                    <th className="px-3 py-2 text-right font-medium">Perubahan</th>
                    <th className="px-3 py-2 text-right font-medium">Stok Akhir</th>
                    <th className="px-3 py-2 font-medium">Catatan</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} className="border-t">
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {log.created_at
                          ? new Date(log.created_at).toLocaleString("id-ID")
                          : "—"}
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant="outline">
                          {CHANGE_TYPE_LABEL[log.change_type] ?? log.change_type}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <span
                          className={
                            log.quantity < 0
                              ? "font-mono text-destructive"
                              : "font-mono text-foreground"
                          }
                        >
                          {log.quantity > 0 ? `+${log.quantity}` : log.quantity}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {log.quantity_after}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {log.notes ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
