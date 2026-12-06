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
  CONDITION_LABEL,
  LIFECYCLE_LABEL,
  useAssetUnits,
  useDeleteAssetUnit,
  type AssetItem,
  type AssetUnit,
  type ConditionStatus,
  type LifecycleStatus,
  type StorageLocation,
} from "@/features/inventory/api/useAssets"
import { AssetUnitFormDialog } from "@/features/inventory/components/AssetUnitFormDialog"

interface UnitsPanelProps {
  items: AssetItem[]
  locations: StorageLocation[]
  canManage: boolean
}

const LIFECYCLE_STATUSES = Object.keys(LIFECYCLE_LABEL) as LifecycleStatus[]
const CONDITION_STATUSES = Object.keys(CONDITION_LABEL) as ConditionStatus[]

export function UnitsPanel({ items, locations, canManage }: UnitsPanelProps) {
  const [search, setSearch] = useState("")
  const [itemId, setItemId] = useState("")
  const [locationId, setLocationId] = useState("")
  const [lifecycleStatus, setLifecycleStatus] = useState<LifecycleStatus | "">("")
  const [conditionStatus, setConditionStatus] = useState<ConditionStatus | "">("")

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AssetUnit | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<AssetUnit | null>(null)
  const [formSession, setFormSession] = useState(0)

  const unitsQ = useAssetUnits({
    search: search.trim() || undefined,
    itemId: itemId || null,
    locationId: locationId || null,
    lifecycleStatus: lifecycleStatus || null,
    conditionStatus: conditionStatus || null,
    perPage: 100,
  })
  const deleteUnit = useDeleteAssetUnit()

  const units = useMemo(() => unitsQ.data?.items ?? [], [unitsQ.data])
  const total = unitsQ.data?.meta?.total ?? 0

  const openCreate = () => {
    setEditing(null)
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  const openEdit = (unit: AssetUnit) => {
    setEditing(unit)
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    await deleteUnit.mutateAsync(confirmDelete.id)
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
            placeholder="Cari kode aset, nomor seri, atau supplier..."
            className="h-8 max-w-xs pl-7"
          />
        </div>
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
        <select
          value={lifecycleStatus}
          onChange={(e) => setLifecycleStatus(e.target.value as LifecycleStatus | "")}
          className="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="">Semua status</option>
          {LIFECYCLE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {LIFECYCLE_LABEL[s]}
            </option>
          ))}
        </select>
        <select
          value={conditionStatus}
          onChange={(e) => setConditionStatus(e.target.value as ConditionStatus | "")}
          className="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="">Semua kondisi</option>
          {CONDITION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {CONDITION_LABEL[s]}
            </option>
          ))}
        </select>
        {canManage && (
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Tambah Unit
          </Button>
        )}
      </div>

      <p className="text-xs text-muted-foreground">{total} unit fisik terdaftar.</p>

      {unitsQ.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat unit...
        </div>
      ) : units.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Belum ada unit fisik yang cocok dengan filter.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[58rem] text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left">
                <th className="px-3 py-2 font-medium">Kode Aset</th>
                <th className="px-3 py-2 font-medium">Item</th>
                <th className="px-3 py-2 font-medium">Lokasi</th>
                <th className="px-3 py-2 font-medium">Nomor Seri</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Kondisi</th>
                <th className="px-3 py-2 text-right font-medium">Harga Beli</th>
                <th className="px-3 py-2 font-medium">Garansi</th>
                {canManage && <th className="px-3 py-2 text-right font-medium">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {units.map((unit) => (
                <tr key={unit.id} className="border-t">
                  <td className="px-3 py-2 font-mono text-xs">
                    {unit.asset_code ?? "—"}
                  </td>
                  <td className="px-3 py-2">{unit.item_name ?? "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {unit.location_name ?? "—"}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-muted-foreground">
                    {unit.serial_number ?? "—"}
                  </td>
                  <td className="px-3 py-2">
                    <Badge
                      variant={
                        unit.lifecycle_status === "available" ? "default" : "secondary"
                      }
                    >
                      {LIFECYCLE_LABEL[unit.lifecycle_status] ?? unit.lifecycle_status}
                    </Badge>
                  </td>
                  <td className="px-3 py-2">
                    <Badge
                      variant={
                        unit.condition_status === "good" ? "outline" : "destructive"
                      }
                    >
                      {CONDITION_LABEL[unit.condition_status] ?? unit.condition_status}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-muted-foreground">
                    {unit.purchase_price != null
                      ? unit.purchase_price.toLocaleString("id-ID")
                      : "—"}
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {unit.warranty_expires_at ?? "—"}
                  </td>
                  {canManage && (
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(unit)}
                          title="Ubah unit"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDelete(unit)}
                          title="Hapus unit"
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

      <AssetUnitFormDialog
        key={formSession}
        open={formOpen}
        onOpenChange={setFormOpen}
        unit={editing}
        items={items}
        locations={locations}
      />

      <Dialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Unit Fisik</DialogTitle>
            <DialogDescription>
              Unit <strong>{unitLabel(confirmDelete)}</strong> akan dihapus dari
              inventaris.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDelete(null)}
              disabled={deleteUnit.isPending}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleteUnit.isPending}
            >
              {deleteUnit.isPending ? "Menghapus..." : "Hapus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function unitLabel(unit: AssetUnit | null): string {
  if (!unit) return "—"
  return unit.asset_code ?? unit.item_name ?? unit.id
}
