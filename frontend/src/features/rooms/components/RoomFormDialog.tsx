import { useMemo, useState } from "react"
import { DoorOpen } from "lucide-react"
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
import { Switch } from "@/components/ui/switch"
import {
  ROOM_TYPE_LABEL,
  useCreateRoom,
  useUpdateRoom,
  type Room,
  type RoomType,
} from "@/features/rooms/api/useRooms"
import type { WorkspaceDepartment } from "@/core/auth/authStore"
import { buildDepartmentLabels } from "@/features/rooms/utils/departmentLabels"

interface RoomFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Room yang sedang diedit; `null` berarti mode tambah baru. */
  room: Room | null
  departments: WorkspaceDepartment[]
  defaultOrgUnitId?: string | null
}

const ROOM_TYPES = Object.keys(ROOM_TYPE_LABEL) as RoomType[]

export function RoomFormDialog({
  open,
  onOpenChange,
  room,
  departments,
  defaultOrgUnitId,
}: RoomFormDialogProps) {
  const create = useCreateRoom()
  const update = useUpdateRoom()
  const departmentLabels = useMemo(() => buildDepartmentLabels(departments), [departments])

  const [orgUnitId, setOrgUnitId] = useState(
    room?.org_unit_id ?? defaultOrgUnitId ?? departments[0]?.id ?? "",
  )
  const [code, setCode] = useState(room?.code ?? "")
  const [name, setName] = useState(room?.name ?? "")
  const [roomType, setRoomType] = useState<RoomType>(room?.room_type ?? "laboratory")
  const [location, setLocation] = useState(room?.location ?? "")
  const [capacity, setCapacity] = useState(
    room?.capacity != null ? String(room.capacity) : "",
  )
  const [facilities, setFacilities] = useState(
    room ? JSON.stringify(room.facilities ?? {}, null, 2) : "{}",
  )
  const [isBookable, setIsBookable] = useState(room?.is_bookable ?? true)
  const [isActive, setIsActive] = useState(room?.is_active ?? true)

  const facilitiesError = useMemo(() => {
    if (!facilities.trim()) return null
    try {
      const parsed = JSON.parse(facilities)
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return "Fasilitas harus berupa objek JSON."
      }
      return null
    } catch {
      return "Fasilitas harus berupa JSON yang valid."
    }
  }, [facilities])

  const handleSubmit = async () => {
    if (!orgUnitId || !code.trim() || !name.trim()) return
    if (facilitiesError) return

    let parsedFacilities: Record<string, unknown> = {}
    if (facilities.trim()) {
      parsedFacilities = JSON.parse(facilities) as Record<string, unknown>
    }

    const payload = {
      org_unit_id: orgUnitId,
      code: code.trim(),
      name: name.trim(),
      room_type: roomType,
      location: location.trim() || null,
      capacity: capacity.trim() ? Number(capacity) : null,
      facilities: parsedFacilities,
      is_bookable: isBookable,
      is_active: isActive,
    }

    if (room) {
      await update.mutateAsync({ id: room.id, payload })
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
            <DoorOpen className="h-4 w-4" />
            {room ? "Ubah Ruang" : "Tambah Ruang"}
          </DialogTitle>
          <DialogDescription>
            Ruang menempel pada satu unit organisasi. Unit tersebut yang menentukan
            siapa menyetujui peminjaman dan di mana ruang ini tampil.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          <div className="space-y-1.5">
            <Label htmlFor="room-org-unit">Unit Organisasi</Label>
            <select
              id="room-org-unit"
              value={orgUnitId}
              onChange={(e) => setOrgUnitId(e.target.value)}
              className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
            >
              <option value="">— pilih unit —</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {departmentLabels.get(d.id) ?? d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="room-code">Kode</Label>
              <Input
                id="room-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="LAB-KIMIA-01"
                maxLength={30}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="room-type">Jenis Ruang</Label>
              <select
                id="room-type"
                value={roomType}
                onChange={(e) => setRoomType(e.target.value as RoomType)}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
              >
                {ROOM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ROOM_TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="room-name">Nama Ruang</Label>
            <Input
              id="room-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Lab Kimia Terpadu"
              maxLength={150}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="room-location">Lokasi</Label>
              <Input
                id="room-location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Gedung B Lt. 2"
                maxLength={150}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="room-capacity">Kapasitas</Label>
              <Input
                id="room-capacity"
                type="number"
                min={1}
                max={1000}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                placeholder="40"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="room-facilities">Fasilitas (JSON)</Label>
            <textarea
              id="room-facilities"
              value={facilities}
              onChange={(e) => setFacilities(e.target.value)}
              rows={4}
              spellCheck={false}
              placeholder='{"ac": true, "projector": 2}'
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 font-mono text-xs focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 outline-none"
            />
            {facilitiesError ? (
              <p className="text-xs text-destructive">{facilitiesError}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Contoh: {`{"ac": true, "lcd": 1, "komputer": 40}`}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between rounded-lg border px-3 py-2">
            <div>
              <Label htmlFor="room-bookable">Dapat dipinjam</Label>
              <p className="text-xs text-muted-foreground">
                Nonaktifkan bila ruang hanya dipakai internal.
              </p>
            </div>
            <Switch
              id="room-bookable"
              checked={isBookable}
              onCheckedChange={setIsBookable}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border px-3 py-2">
            <div>
              <Label htmlFor="room-active">Aktif</Label>
              <p className="text-xs text-muted-foreground">
                Ruang nonaktif disembunyikan dari katalog.
              </p>
            </div>
            <Switch id="room-active" checked={isActive} onCheckedChange={setIsActive} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Batal
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={busy || !orgUnitId || !code.trim() || !name.trim() || Boolean(facilitiesError)}
          >
            {busy ? "Menyimpan..." : room ? "Simpan Perubahan" : "Simpan Ruang"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
