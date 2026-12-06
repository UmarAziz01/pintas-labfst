import { useState } from "react"
import { MapPin } from "lucide-react"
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
  useCreateStorageLocation,
  useUpdateStorageLocation,
  type StorageLocation,
} from "@/features/inventory/api/useAssets"
import type { WorkspaceDepartment } from "@/core/auth/authStore"
import { buildDepartmentLabels } from "@/features/rooms/utils/departmentLabels"
import type { Room } from "@/features/rooms/api/useRooms"

interface AssetLocationFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Lokasi yang sedang diedit; `null` berarti mode tambah baru. */
  location: StorageLocation | null
  departments: WorkspaceDepartment[]
  rooms: Room[]
}

export function AssetLocationFormDialog({
  open,
  onOpenChange,
  location,
  departments,
  rooms,
}: AssetLocationFormDialogProps) {
  const create = useCreateStorageLocation()
  const update = useUpdateStorageLocation()

  const [code, setCode] = useState(location?.code ?? "")
  const [name, setName] = useState(location?.name ?? "")
  const [orgUnitId, setOrgUnitId] = useState(location?.org_unit_id ?? "")
  const [roomId, setRoomId] = useState(location?.room_id ?? "")

  const departmentLabels = buildDepartmentLabels(departments)

  const handleSubmit = async () => {
    if (!code.trim() || !name.trim()) return

    const payload = {
      code: code.trim(),
      name: name.trim(),
      org_unit_id: orgUnitId || null,
      room_id: roomId || null,
    }

    if (location) {
      await update.mutateAsync({ id: location.id, payload })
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
            <MapPin className="h-4 w-4" />
            {location ? "Ubah Lokasi Penyimpanan" : "Tambah Lokasi Penyimpanan"}
          </DialogTitle>
          <DialogDescription>
            Lokasi fisik seperti lemari, rak, atau gudang. Stok bahan dan unit alat
            dicatat pada lokasi ini.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-location-code">Kode</Label>
              <Input
                id="asset-location-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="RAK-A1"
                maxLength={30}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-location-name">Nama Lokasi</Label>
              <Input
                id="asset-location-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Rak Alat Kaca"
                maxLength={150}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-location-org">Unit Organisasi</Label>
              <select
                id="asset-location-org"
                value={orgUnitId}
                onChange={(e) => setOrgUnitId(e.target.value)}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
              >
                <option value="">— tanpa unit —</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {departmentLabels.get(d.id) ?? d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-location-room">Ruang</Label>
              <select
                id="asset-location-room"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
              >
                <option value="">— tanpa ruang —</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Batal
          </Button>
          <Button onClick={handleSubmit} disabled={busy || !code.trim() || !name.trim()}>
            {busy
              ? "Menyimpan..."
              : location
                ? "Simpan Perubahan"
                : "Simpan Lokasi"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
