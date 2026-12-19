import { useMemo, useState } from "react"
import {
  CalendarOff,
  DoorOpen,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/PageHeader"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import { hasPermission } from "@/core/auth/navigation"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useTenantOverview } from "@/features/auth/api/useAuthMutations"
import {
  ROOM_TYPE_LABEL,
  useDeleteRoom,
  useRooms,
  type Room,
  type RoomType,
} from "@/features/rooms/api/useRooms"
import { RoomFormDialog } from "@/features/rooms/components/RoomFormDialog"
import { RoomBlocksDialog } from "@/features/rooms/components/RoomBlocksDialog"
import { buildDepartmentLabels } from "@/features/rooms/utils/departmentLabels"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

const ROOM_TYPES = Object.keys(ROOM_TYPE_LABEL) as RoomType[]

export default function RoomsCatalogPage() {
  useDocumentTitle("Ruang Laboratorium")
  const { tenant } = usePintasAuthStore()
  const permissions = useEffectivePermissions()
  const canRead = hasPermission(permissions, ["room:read"])
  const canManage = hasPermission(permissions, ["room:manage"])

  const overviewQ = useTenantOverview(tenant?.slug)
  const departments = useMemo(() => overviewQ.data?.departments ?? [], [overviewQ.data])
  const departmentLabels = useMemo(
    () => buildDepartmentLabels(departments),
    [departments],
  )

  const [search, setSearch] = useState("")
  const [orgUnitId, setOrgUnitId] = useState("")
  const [roomType, setRoomType] = useState<RoomType | "">("")
  const [isActive, setIsActive] = useState<"active" | "all" | "inactive">("active")

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Room | null>(null)
  const [blocksRoom, setBlocksRoom] = useState<Room | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<Room | null>(null)
  // Dialog dirender ulang tiap kali dibuka agar form selalu mulai kosong.
  const [formSession, setFormSession] = useState(0)
  const [blocksSession, setBlocksSession] = useState(0)

  const roomsQ = useRooms({
    search: search.trim() || undefined,
    orgUnitId: orgUnitId || null,
    roomType: roomType || null,
    isActive: isActive === "all" ? null : isActive === "active",
    perPage: 100,
  })
  const deleteRoom = useDeleteRoom()

  const rooms = useMemo(() => roomsQ.data?.items ?? [], [roomsQ.data])
  const total = roomsQ.data?.meta?.total ?? 0

  const grouped = useMemo(() => {
    const map = new Map<string, { name: string; rooms: Room[] }>()
    for (const room of rooms) {
      const key = room.org_unit_id
      const name =
        departmentLabels.get(room.org_unit_id) ?? room.org_unit_name ?? "Tanpa unit"
      const entry = map.get(key) ?? { name, rooms: [] }
      entry.rooms.push(room)
      map.set(key, entry)
    }
    return [...map.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name))
  }, [rooms, departmentLabels])

  const openCreate = () => {
    setEditing(null)
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  const openEdit = (room: Room) => {
    setEditing(room)
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  const openBlocks = (room: Room) => {
    setBlocksRoom(room)
    setBlocksSession((n) => n + 1)
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    await deleteRoom.mutateAsync(confirmDelete.id)
    setConfirmDelete(null)
  }

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Katalog Ruang Laboratorium"
          subtitle="Informasi kapasitas ruang, fasilitas, aturan peminjaman, dan jadwal blokir."
          // icon={DoorOpen}
        />
        <Card>
          <CardContent className="py-6 text-center text-sm text-muted-foreground">
            Anda tidak memiliki izin untuk melihat katalog ruang.
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Katalog Ruang Laboratorium"
        subtitle="Informasi kapasitas ruang, fasilitas, aturan peminjaman, dan jadwal blokir."
        // icon={DoorOpen}
        actions={
          canManage ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Tambah Ruang
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Ruang</CardTitle>
          <CardDescription>
            {total} ruang terdaftar. Ruangan dikelompokkan menurut unit organisasi pemilik.
          </CardDescription>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama atau kode ruang..."
                className="h-8 max-w-xs pl-7"
              />
            </div>
            <select
              value={orgUnitId}
              onChange={(e) => setOrgUnitId(e.target.value)}
              className="h-8 max-w-[16rem] rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="">Semua unit organisasi</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {departmentLabels.get(d.id) ?? d.name}
                </option>
              ))}
            </select>
            <select
              value={roomType}
              onChange={(e) => setRoomType(e.target.value as RoomType | "")}
              className="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="">Semua jenis</option>
              {ROOM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {ROOM_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
            <select
              value={isActive}
              onChange={(e) => setIsActive(e.target.value as "active" | "all" | "inactive")}
              className="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="active">Aktif saja</option>
              <option value="inactive">Nonaktif saja</option>
              <option value="all">Semua status</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {roomsQ.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat ruang...
            </div>
          ) : rooms.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Belum ada ruang yang cocok dengan filter.
            </p>
          ) : (
            <div className="space-y-6">
              {grouped.map(([key, group]) => (
                <section key={key} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">{group.name}</h3>
                    <Badge variant="outline">{group.rooms.length}</Badge>
                  </div>
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full min-w-[46rem] text-sm">
                      <thead className="bg-muted/50">
                        <tr className="text-left">
                          <th className="px-3 py-2 font-medium">Kode</th>
                          <th className="px-3 py-2 font-medium">Nama</th>
                          <th className="px-3 py-2 font-medium">Jenis</th>
                          <th className="px-3 py-2 font-medium">Lokasi</th>
                          <th className="px-3 py-2 font-medium">Kapasitas</th>
                          <th className="px-3 py-2 font-medium">Fasilitas</th>
                          <th className="px-3 py-2 font-medium">Status</th>
                          {canManage && <th className="px-3 py-2 text-right font-medium">Aksi</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {group.rooms.map((room) => (
                          <tr key={room.id} className="border-t">
                            <td className="px-3 py-2 font-mono text-xs">{room.code}</td>
                            <td className="px-3 py-2">{room.name}</td>
                            <td className="px-3 py-2 text-muted-foreground">
                              {ROOM_TYPE_LABEL[room.room_type] ?? room.room_type}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">
                              {room.location ?? "—"}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">
                              {room.capacity != null ? (
                                <span className="inline-flex items-center gap-1">
                                  <Users className="h-3.5 w-3.5" />
                                  {room.capacity}
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">
                              {Object.keys(room.facilities ?? {}).length > 0
                                ? Object.entries(room.facilities ?? {})
                                    .map(([k, v]) => `${k}: ${String(v)}`)
                                    .join(", ")
                                : "—"}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex flex-wrap gap-1">
                                <Badge variant={room.is_active ? "default" : "secondary"}>
                                  {room.is_active ? "Aktif" : "Nonaktif"}
                                </Badge>
                                {room.is_bookable ? (
                                  <Badge variant="outline">Bisa dipinjam</Badge>
                                ) : (
                                  <Badge variant="outline">Internal</Badge>
                                )}
                              </div>
                            </td>
                            {canManage && (
                              <td className="px-3 py-2">
                                <div className="flex items-center justify-end gap-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => openBlocks(room)}
                                    title="Jadwal blokir"
                                  >
                                    <CalendarOff className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => openEdit(room)}
                                    title="Ubah ruang"
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setConfirmDelete(room)}
                                    title="Hapus ruang"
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
                </section>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <RoomFormDialog
        key={formSession}
        open={formOpen}
        onOpenChange={setFormOpen}
        room={editing}
        departments={departments}
        defaultOrgUnitId={orgUnitId || null}
      />

      <RoomBlocksDialog
        key={blocksSession}
        open={Boolean(blocksRoom)}
        onOpenChange={(open) => !open && setBlocksRoom(null)}
        room={blocksRoom}
        canManage={canManage}
      />

      <Dialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Ruang</DialogTitle>
            <DialogDescription>
              Ruang <strong>{confirmDelete?.name}</strong> ({confirmDelete?.code}) akan
              dihapus. Ruangan yang masih punya jadwal blokir harus blokirnya dihapus
              lebih dulu.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDelete(null)}
              disabled={deleteRoom.isPending}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleteRoom.isPending}
            >
              {deleteRoom.isPending ? "Menghapus..." : "Hapus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
