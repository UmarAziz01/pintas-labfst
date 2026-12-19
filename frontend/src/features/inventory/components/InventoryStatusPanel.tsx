import { useMemo, useState } from "react"
import { AlertTriangle, Boxes, Loader2, PackageCheck, Search, Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  POOL_LABEL,
  STOCK_STATUS_LABEL,
  useAssetItems,
  useInventorySummary,
  type AssetItem,
  type StockPool,
  type StockStatus,
} from "@/features/inventory/api/useAssets"
import { ItemBorrowersDialog } from "@/features/inventory/components/ItemBorrowersDialog"

const POOLS = Object.keys(POOL_LABEL) as StockPool[]
const STOCK_STATUSES = Object.keys(STOCK_STATUS_LABEL) as StockStatus[]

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

interface KpiProps {
  label: string
  value: number
  hint?: string
  icon: typeof Boxes
  tone?: "default" | "warning" | "danger"
}

/** Kartu KPI ringkasan kondisi inventaris. */
function KpiCard({ label, value, hint, icon: Icon, tone = "default" }: KpiProps) {
  const toneClass =
    tone === "danger"
      ? "text-destructive"
      : tone === "warning"
        ? "text-amber-600"
        : "text-primary"
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 py-4">
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        <Icon className={`h-5 w-5 ${toneClass}`} />
      </CardContent>
    </Card>
  )
}

/**
 * Tab "Status Barang": ringkasan KPI inventaris beserta daftar barang per
 * status (tersedia, dipinjam, stok menipis, habis, ada unit rusak).
 */
export function InventoryStatusPanel() {
  const [search, setSearch] = useState("")
  const [pool, setPool] = useState<StockPool | "">("")
  const [stockStatus, setStockStatus] = useState<StockStatus | "">("")
  const [borrowersItem, setBorrowersItem] = useState<AssetItem | null>(null)

  const summaryQ = useInventorySummary()
  const itemsQ = useAssetItems({
    search: search.trim() || undefined,
    pool: pool || null,
    perPage: 100,
  })

  const summary = summaryQ.data
  const items = useMemo(() => itemsQ.data?.items ?? [], [itemsQ.data])
  const visible = useMemo(
    () => (stockStatus ? items.filter((i) => i.stock_status === stockStatus) : items),
    [items, stockStatus],
  )

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Jenis Item"
          value={summary?.total_items ?? 0}
          hint="Item katalog terdaftar"
          // icon={Boxes}
        />
        <KpiCard
          label="Unit Tersedia"
          value={summary?.available_units ?? 0}
          hint="Siap dipinjam"
          // icon={PackageCheck}
        />
        <KpiCard
          label="Sedang Dipinjam"
          value={summary?.borrowed_units ?? 0}
          hint="Belum dikembalikan"
          // icon={Users}
          tone="warning"
        />
        <KpiCard
          label="Rusak / Terkunci"
          value={summary?.damaged_units ?? 0}
          hint="Perbaikan atau rusak berat"
          // icon={AlertTriangle}
          tone="danger"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama atau kode barang..."
            className="h-8 max-w-xs pl-7"
          />
        </div>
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
      </div>

      {itemsQ.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat data status barang...
        </div>
      ) : visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Belum ada barang yang cocok dengan filter.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[54rem] text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left">
                <th className="px-3 py-2 font-medium">Kode Barang</th>
                <th className="px-3 py-2 font-medium">Nama Item</th>
                <th className="px-3 py-2 font-medium">Alokasi</th>
                <th className="px-3 py-2 text-right font-medium">Tersedia</th>
                <th className="px-3 py-2 text-right font-medium">Dipinjam</th>
                <th className="px-3 py-2 text-right font-medium">Rusak</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => (
                <tr key={item.id} className="border-t">
                  <td className="px-3 py-2 font-mono text-xs">{item.code ?? "—"}</td>
                  <td className="px-3 py-2 font-medium">{item.name}</td>
                  <td className="px-3 py-2">
                    <Badge variant="outline">{POOL_LABEL[item.pool] ?? item.pool}</Badge>
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{item.available_qty}</td>
                  <td className="px-3 py-2 text-right font-mono">{item.borrowed_qty}</td>
                  <td className="px-3 py-2 text-right font-mono">{item.damaged_qty}</td>
                  <td className="px-3 py-2">
                    <Badge variant={STATUS_VARIANT[item.stock_status] ?? "outline"}>
                      {STOCK_STATUS_LABEL[item.stock_status] ?? item.stock_status}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setBorrowersItem(item)}
                      title="Peminjam aktif"
                    >
                      <Users className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ItemBorrowersDialog
        open={Boolean(borrowersItem)}
        onOpenChange={(open) => !open && setBorrowersItem(null)}
        item={borrowersItem}
      />
    </div>
  )
}
