import { useState } from "react"
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react"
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
  useDeleteStorageLocation,
  useStorageLocations,
  type StorageLocation,
} from "@/features/inventory/api/useAssets"
import { AssetLocationFormDialog } from "@/features/inventory/components/AssetLocationFormDialog"
import type { WorkspaceDepartment } from "@/core/auth/authStore"
import { buildDepartmentLabels } from "@/features/rooms/utils/departmentLabels"
import type { Room } from "@/features/rooms/api/useRooms"

interface LocationsPanelProps {
  departments: WorkspaceDepartment[]
  rooms: Room[]
  canManage: boolean
}

export function LocationsPanel({ departments, rooms, canManage }: LocationsPanelProps) {
  const locationsQ = useStorageLocations()
  const deleteLocation = useDeleteStorageLocation()

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<StorageLocation | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<StorageLocation | null>(null)
  const [formSession, setFormSession] = useState(0)

  const locations = locationsQ.data ?? []
  const departmentLabels = buildDepartmentLabels(departments)

  const openCreate = () => {
    setEditing(null)
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  const openEdit = (location: StorageLocation) => {
    setEditing(location)
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    await deleteLocation.mutateAsync(confirmDelete.id)
    setConfirmDelete(null)
  }

  return (
    <div className="space-y-4">
      {canManage && (
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Tambah Lokasi
        </Button>
      )}

      {locationsQ.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat lokasi...
        </div>
      ) : locations.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Belum ada lokasi penyimpanan. Tambahkan lokasi seperti rak atau lemari
          sebelum mencatat stok.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[42rem] text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left">
                <th className="px-3 py-2 font-medium">Kode</th>
                <th className="px-3 py-2 font-medium">Nama</th>
                <th className="px-3 py-2 font-medium">Unit Organisasi</th>
                <th className="px-3 py-2 font-medium">Ruang</th>
                <th className="px-3 py-2 text-right font-medium">Unit Alat</th>
                {canManage && (
                  <th className="px-3 py-2 text-right font-medium">Aksi</th>
                )}
              </tr>
            </thead>
            <tbody>
              {locations.map((location) => (
                <tr key={location.id} className="border-t">
                  <td className="px-3 py-2 font-mono text-xs">{location.code}</td>
                  <td className="px-3 py-2">{location.name}</td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {location.org_unit_id
                      ? (departmentLabels.get(location.org_unit_id) ??
                        location.org_unit_name ??
                        "—")
                      : "—"}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {location.room_name ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Badge variant="outline">{location.unit_count}</Badge>
                  </td>
                  {canManage && (
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(location)}
                          title="Ubah lokasi"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDelete(location)}
                          title="Hapus lokasi"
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

      <AssetLocationFormDialog
        key={formSession}
        open={formOpen}
        onOpenChange={setFormOpen}
        location={editing}
        departments={departments}
        rooms={rooms}
      />

      <Dialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Lokasi Penyimpanan</DialogTitle>
            <DialogDescription>
              Lokasi <strong>{confirmDelete?.name}</strong> akan dihapus. Lokasi yang
              masih dipakai unit alat atau baris stok tidak bisa dihapus.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDelete(null)}
              disabled={deleteLocation.isPending}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleteLocation.isPending}
            >
              {deleteLocation.isPending ? "Menghapus..." : "Hapus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
