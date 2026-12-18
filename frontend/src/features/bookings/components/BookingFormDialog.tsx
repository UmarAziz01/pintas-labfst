import { useMemo, useState } from "react"
import { CalendarClock } from "lucide-react"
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
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { normalizeApiError } from "@/core/api/errorHandler"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { useAssetUnits } from "@/features/inventory/api/useAssets"
import { useCreateBooking } from "@/features/bookings/api/useBookings"
import { useRooms, type Room } from "@/features/rooms/api/useRooms"

interface BookingFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultRoomId?: string | null
  defaultApplicantName?: string
  onCreated?: (bookingId: string) => void
}

export function BookingFormDialog({
  open,
  onOpenChange,
  defaultRoomId,
  defaultApplicantName,
  onCreated,
}: BookingFormDialogProps) {
  const roomsQ = useRooms({ isBookable: true, perPage: 100, enabled: open })
  const unitsQ = useAssetUnits({ lifecycleStatus: "available", perPage: 50 })

  const createBooking = useCreateBooking()

  const [title, setTitle] = useState("")
  const [applicantName, setApplicantName] = useState(defaultApplicantName ?? "")
  const [applicantId, setApplicantId] = useState("")
  const [roomId, setRoomId] = useState(defaultRoomId ?? "")
  const [startsAt, setStartsAt] = useState("")
  const [endsAt, setEndsAt] = useState("")
  const [purpose, setPurpose] = useState("")
  const [notes, setNotes] = useState("")
  const [unitIds, setUnitIds] = useState<string[]>([])

  const rooms = useMemo(() => roomsQ.data?.items ?? [], [roomsQ.data])
  const units = useMemo(() => unitsQ.data?.items ?? [], [unitsQ.data])

  const bookableRooms = useMemo(() => rooms.filter((room) => room.is_bookable), [rooms])

  const toggleUnit = (unitId: string) => {
    setUnitIds((prev) =>
      prev.includes(unitId) ? prev.filter((id) => id !== unitId) : [...prev, unitId],
    )
  }

  const handleSubmit = async () => {
    if (!title.trim() || !applicantName.trim() || !startsAt || !endsAt) return
    try {
      const result = await createBooking.mutateAsync({
        title: title.trim(),
        applicant_name: applicantName.trim(),
        applicant_id: applicantId.trim() || null,
        room_id: roomId || null,
        purpose: purpose.trim() || null,
        notes: notes.trim() || null,
        scheduled_start: new Date(startsAt).toISOString(),
        scheduled_end: new Date(endsAt).toISOString(),
        resources: unitIds.map((unitId) => ({
          resource_type: "asset_unit" as const,
          asset_unit_id: unitId,
        })),
      })
      useFeedbackStore.getState().pushToast({
        severity: "success",
        title: "Peminjaman dibuat",
        message: `Tiket ${result.code} tercatat dan jadwal ruang sudah dikunci.`,
      })
      setTitle("")
      setApplicantName("")
      setApplicantId("")
      setRoomId("")
      setStartsAt("")
      setEndsAt("")
      setPurpose("")
      setNotes("")
      setUnitIds([])
      onOpenChange(false)
      onCreated?.(result.id)
    } catch (err) {
      const { message } = normalizeApiError(err)
      useFeedbackStore.getState().pushToast({
        severity: "error",
        title: "Gagal membuat peminjaman",
        message,
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4" />
            Pengajuan Peminjaman
          </DialogTitle>
          <DialogDescription>
            Satu tiket dapat memuat satu ruang dan beberapa unit alat. Jadwal yang
            bentrok otomatis ditolak oleh sistem.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
          <div className="space-y-1.5">
            <Label htmlFor="booking-title">Judul peminjaman</Label>
            <Input
              id="booking-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Praktikum Jaringan"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="booking-applicant">Nama peminjam</Label>
              <Input
                id="booking-applicant"
                value={applicantName}
                onChange={(e) => setApplicantName(e.target.value)}
                placeholder="Nama lengkap"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="booking-applicant-id">NIM / NIP</Label>
              <Input
                id="booking-applicant-id"
                value={applicantId}
                onChange={(e) => setApplicantId(e.target.value)}
                placeholder="Opsional"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="booking-room">Ruang</Label>
            <select
              id="booking-room"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
            >
              <option value="">Tanpa ruang</option>
              {bookableRooms.map((room: Room) => (
                <option key={room.id} value={room.id}>
                  {room.name} ({room.code})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="booking-start">Mulai</Label>
              <Input
                id="booking-start"
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="booking-end">Selesai</Label>
              <Input
                id="booking-end"
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="booking-purpose">Tujuan</Label>
            <Textarea
              id="booking-purpose"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="Keperluan peminjaman"
              rows={2}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Unit alat yang dipinjam</Label>
            {unitsQ.isLoading ? (
              <p className="text-xs text-muted-foreground">Memuat unit alat...</p>
            ) : units.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Tidak ada unit alat yang tersedia saat ini.
              </p>
            ) : (
              <div className="max-h-40 overflow-y-auto rounded-lg border p-2">
                {units.map((unit) => (
                  <label
                    key={unit.id}
                    className="flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted/50"
                  >
                    <input
                      type="checkbox"
                      checked={unitIds.includes(unit.id)}
                      onChange={() => toggleUnit(unit.id)}
                    />
                    <span className="flex-1 truncate">
                      {unit.item_name ?? "Unit alat"}
                      {unit.asset_code ? ` — ${unit.asset_code}` : ""}
                    </span>
                    <Badge variant="outline">{unit.condition_status}</Badge>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="booking-notes">Catatan</Label>
            <Input
              id="booking-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Opsional"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={createBooking.isPending || !title.trim() || !applicantName.trim()}
          >
            {createBooking.isPending ? "Menyimpan..." : "Buat Tiket"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
