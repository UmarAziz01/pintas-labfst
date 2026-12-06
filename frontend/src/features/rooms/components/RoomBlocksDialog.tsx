import { useState } from "react"
import { CalendarOff, Trash2 } from "lucide-react"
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
  useCreateRoomBlock,
  useDeleteRoomBlock,
  useRoomBlocks,
  type Room,
} from "@/features/rooms/api/useRooms"
import { formatDateTime } from "@/lib/format"

interface RoomBlocksDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  room: Room | null
  canManage: boolean
}

function formatRange(startsAt: string, endsAt: string) {
  return `${formatDateTime(startsAt)} — ${formatDateTime(endsAt)}`
}

export function RoomBlocksDialog({ open, onOpenChange, room, canManage }: RoomBlocksDialogProps) {
  const blocksQ = useRoomBlocks(open && room ? room.id : null)
  const createBlock = useCreateRoomBlock(room?.id ?? "")
  const deleteBlock = useDeleteRoomBlock(room?.id ?? "")

  const [startsAt, setStartsAt] = useState("")
  const [endsAt, setEndsAt] = useState("")
  const [reason, setReason] = useState("")
  const [notes, setNotes] = useState("")

  const handleCreate = async () => {
    if (!room || !startsAt || !endsAt) return
    await createBlock.mutateAsync({
      starts_at: new Date(startsAt).toISOString(),
      ends_at: new Date(endsAt).toISOString(),
      reason: reason.trim() || null,
      notes: notes.trim() || null,
    })
    setStartsAt("")
    setEndsAt("")
    setReason("")
    setNotes("")
  }

  const blocks = blocksQ.data ?? []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarOff className="h-4 w-4" />
            Jadwal Blokir — {room?.name ?? ""}
          </DialogTitle>
          <DialogDescription>
            Selama rentang ini ruang tidak bisa dipinjam (libur, perawatan, atau ujian).
          </DialogDescription>
        </DialogHeader>

        {canManage && (
          <div className="grid grid-cols-2 gap-3 rounded-lg border p-3">
            <div className="space-y-1.5">
              <Label htmlFor="block-start">Mulai</Label>
              <Input
                id="block-start"
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="block-end">Selesai</Label>
              <Input
                id="block-end"
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
              />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="block-reason">Alasan</Label>
              <Input
                id="block-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Perawatan rutin"
                maxLength={255}
              />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="block-notes">Catatan</Label>
              <Input
                id="block-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Opsional"
              />
            </div>
            <div className="col-span-2 flex justify-end">
              <Button
                onClick={handleCreate}
                disabled={createBlock.isPending || !startsAt || !endsAt}
              >
                {createBlock.isPending ? "Menyimpan..." : "Tambah Blokir"}
              </Button>
            </div>
          </div>
        )}

        <div className="max-h-[45vh] overflow-y-auto">
          {blocksQ.isLoading ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Memuat jadwal...</p>
          ) : blocks.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Belum ada jadwal blokir untuk ruang ini.
            </p>
          ) : (
            <ul className="space-y-2">
              {blocks.map((b) => (
                <li
                  key={b.id}
                  className="flex items-start justify-between gap-3 rounded-lg border px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{formatRange(b.starts_at, b.ends_at)}</p>
                    <p className="text-xs text-muted-foreground">
                      {b.reason || "Tanpa alasan"}
                      {b.notes ? ` — ${b.notes}` : ""}
                    </p>
                  </div>
                  {canManage && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteBlock.mutate(b.id)}
                      disabled={deleteBlock.isPending}
                      aria-label="Hapus blokir"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <DialogFooter>
          <Badge variant="outline" className="mr-auto">
            {blocks.length} blokir
          </Badge>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
