import { useMemo, useState } from "react"
import { PackageCheck, PackageX, Undo2 } from "lucide-react"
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
import { normalizeApiError } from "@/core/api/errorHandler"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { formatDateTime } from "@/lib/format"
import {
  BOOKING_STATUS_LABEL,
  HANDOVER_STATUS_LABEL,
  LIABILITY_STATUS_LABEL,
  RETURN_STATUS_LABEL,
  useBookingCancel,
  useBookingDetail,
  useBookingHandover,
  useBookingReturn,
  type ConditionStatus,
  type LiabilityStatus,
} from "@/features/bookings/api/useBookings"

interface BookingDetailDialogProps {
  bookingId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  canLogistics: boolean
  canCancel: boolean
}

const CONDITIONS: { value: ConditionStatus; label: string }[] = [
  { value: "good", label: "Baik" },
  { value: "light_damage", label: "Rusak ringan" },
  { value: "heavy_damage", label: "Rusak berat" },
  { value: "lost", label: "Hilang" },
]

export function BookingDetailDialog({
  bookingId,
  open,
  onOpenChange,
  canLogistics,
  canCancel,
}: BookingDetailDialogProps) {
  const detailQ = useBookingDetail(open ? bookingId : null)
  const handover = useBookingHandover()
  const returnBooking = useBookingReturn()
  const cancel = useBookingCancel()

  const [handoverNote, setHandoverNote] = useState("")
  const [returnNote, setReturnNote] = useState("")
  const [conditionOverrides, setConditionOverrides] = useState<Record<string, ConditionStatus>>({})
  const [liabilityOverride, setLiabilityOverride] = useState<{
    bookingId: string
    value: LiabilityStatus
  } | null>(null)
  const [cancelReason, setCancelReason] = useState("")
  const [mode, setMode] = useState<"none" | "handover" | "return" | "cancel">("none")

  const booking = detailQ.data
  const resources = useMemo(() => booking?.resources ?? [], [booking])
  const liability =
    liabilityOverride && liabilityOverride.bookingId === booking?.id
      ? liabilityOverride.value
      : (booking?.liability_status ?? "none")

  const conditionOf = (resourceId: string, fallback: ConditionStatus) =>
    conditionOverrides[resourceId] ?? fallback

  const notifyError = (err: unknown, title: string) => {
    const { message } = normalizeApiError(err)
    useFeedbackStore.getState().pushToast({ severity: "error", title, message })
  }

  const handleHandover = async () => {
    if (!booking) return
    try {
      await handover.mutateAsync({
        id: booking.id,
        payload: {
          note: handoverNote.trim() || null,
          items: resources.map((resource) => ({
            resource_id: resource.id,
            condition: resource.condition_required ?? null,
          })),
        },
      })
      useFeedbackStore.getState().pushToast({
        severity: "success",
        title: "Serah terima dicatat",
        message: `Tiket ${booking.code} sudah diserahkan ke peminjam.`,
      })
      setHandoverNote("")
      setMode("none")
    } catch (err) {
      notifyError(err, "Gagal mencatat serah terima")
    }
  }

  const handleReturn = async () => {
    if (!booking) return
    try {
      await returnBooking.mutateAsync({
        id: booking.id,
        payload: {
          note: returnNote.trim() || null,
          liability_status: liability,
          items: resources.map((resource) => ({
            resource_id: resource.id,
            condition: conditionOf(resource.id, resource.condition_on_return ?? "good"),
            returned_qty: resource.quantity,
          })),
        },
      })
      useFeedbackStore.getState().pushToast({
        severity: "success",
        title: "Pengembalian dicatat",
        message: `Tiket ${booking.code} ditutup.`,
      })
      setReturnNote("")
      setMode("none")
    } catch (err) {
      notifyError(err, "Gagal mencatat pengembalian")
    }
  }

  const handleCancel = async () => {
    if (!booking) return
    try {
      await cancel.mutateAsync({ id: booking.id, reason: cancelReason.trim() || null })
      useFeedbackStore.getState().pushToast({
        severity: "success",
        title: "Tiket dibatalkan",
        message: `Jadwal ${booking.code} sudah dilepas.`,
      })
      setCancelReason("")
      setMode("none")
    } catch (err) {
      notifyError(err, "Gagal membatalkan tiket")
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Detail Peminjaman — {booking?.code ?? "—"}</DialogTitle>
          <DialogDescription>
            {booking
              ? `${booking.title} — ${booking.applicant_name}, ${formatDateTime(
                  booking.scheduled_start,
                )} s.d. ${formatDateTime(booking.scheduled_end)}`
              : "Memuat detail tiket..."}
          </DialogDescription>
        </DialogHeader>

        {detailQ.isLoading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Memuat detail...</p>
        ) : !booking ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Tiket tidak ditemukan.
          </p>
        ) : (
          <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
            <div className="flex flex-wrap gap-2">
              <Badge>{BOOKING_STATUS_LABEL[booking.status]}</Badge>
              <Badge variant="outline">
                Serah terima: {HANDOVER_STATUS_LABEL[booking.handover_status]}
              </Badge>
              <Badge variant="outline">
                Pengembalian: {RETURN_STATUS_LABEL[booking.return_status]}
              </Badge>
              <Badge variant="outline">
                Tanggungan: {LIABILITY_STATUS_LABEL[booking.liability_status]}
              </Badge>
            </div>

            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <p>
                <span className="text-muted-foreground">Ruang: </span>
                {booking.room_name ?? "—"}
              </p>
              <p>
                <span className="text-muted-foreground">Unit organisasi: </span>
                {booking.org_unit_name ?? "—"}
              </p>
              <p>
                <span className="text-muted-foreground">Pemohon: </span>
                {booking.applicant_name}
                {booking.applicant_id ? ` (${booking.applicant_id})` : ""}
              </p>
              <p>
                <span className="text-muted-foreground">Tujuan: </span>
                {booking.purpose ?? "—"}
              </p>
            </div>

            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[32rem] text-sm">
                <thead className="bg-muted/50">
                  <tr className="text-left">
                    <th className="px-3 py-2 font-medium">Sumber daya</th>
                    <th className="px-3 py-2 font-medium">Kode</th>
                    <th className="px-3 py-2 font-medium">Qty</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Kondisi</th>
                  </tr>
                </thead>
                <tbody>
                  {resources.map((resource) => (
                    <tr key={resource.id} className="border-t">
                      <td className="px-3 py-2">{resource.item_name}</td>
                      <td className="px-3 py-2 font-mono text-xs">
                        {resource.item_code ?? "—"}
                      </td>
                      <td className="px-3 py-2">{resource.quantity ?? 1}</td>
                      <td className="px-3 py-2">
                        {resource.status === "held"
                          ? "Dipegang"
                          : resource.status === "returned"
                            ? "Dikembalikan"
                            : "Dilepas"}
                      </td>
                      <td className="px-3 py-2">
                        {resource.condition_on_return ??
                          resource.condition_required ??
                          "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {booking.revisions.length > 0 && (
              <div className="space-y-1">
                <p className="text-sm font-medium">Riwayat revisi sumber daya</p>
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {booking.revisions.map((rev) => (
                    <li key={rev.id}>
                      {rev.action} — {rev.item_name}
                      {rev.quantity ? ` (${rev.quantity})` : ""}
                      {rev.created_by_name ? ` oleh ${rev.created_by_name}` : ""}
                      {rev.note ? ` — ${rev.note}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {mode === "handover" && (
              <div className="space-y-2 rounded-lg border p-3">
                <Label htmlFor="handover-note">Catatan serah terima</Label>
                <Input
                  id="handover-note"
                  value={handoverNote}
                  onChange={(e) => setHandoverNote(e.target.value)}
                  placeholder="Alat diserahkan dalam kondisi baik"
                />
              </div>
            )}

            {mode === "return" && (
              <div className="space-y-3 rounded-lg border p-3">
                <div className="space-y-1.5">
                  <Label htmlFor="return-note">Catatan pengembalian</Label>
                  <Input
                    id="return-note"
                    value={returnNote}
                    onChange={(e) => setReturnNote(e.target.value)}
                    placeholder="Seluruh alat kembali"
                  />
                </div>
                {resources.map((resource) => (
                  <div key={resource.id} className="space-y-1.5">
                    <Label htmlFor={`condition-${resource.id}`}>
                      Kondisi {resource.item_name}
                    </Label>
                    <select
                      id={`condition-${resource.id}`}
                      value={conditionOf(resource.id, resource.condition_on_return ?? "good")}
                      onChange={(e) =>
                        setConditionOverrides((prev) => ({
                          ...prev,
                          [resource.id]: e.target.value as ConditionStatus,
                        }))
                      }
                      className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                    >
                      {CONDITIONS.map((condition) => (
                        <option key={condition.value} value={condition.value}>
                          {condition.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                <div className="space-y-1.5">
                  <Label htmlFor="liability">Status tanggungan</Label>
                  <select
                    id="liability"
                    value={liability}
                    onChange={(e) =>
                      setLiabilityOverride({
                        bookingId: booking?.id ?? "",
                        value: e.target.value as LiabilityStatus,
                      })
                    }
                    className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
                  >
                    <option value="none">Tidak ada</option>
                    <option value="pending">Belum selesai</option>
                    <option value="complete">Selesai</option>
                  </select>
                </div>
              </div>
            )}

            {mode === "cancel" && (
              <div className="space-y-2 rounded-lg border p-3">
                <Label htmlFor="cancel-reason">Alasan pembatalan</Label>
                <Input
                  id="cancel-reason"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Ruang dipakai untuk kegiatan lain"
                />
              </div>
            )}
          </div>
        )}

        <DialogFooter className="flex-wrap">
          {canLogistics && booking && booking.status === "reserved" && (
            <Button
              variant="outline"
              onClick={() => setMode(mode === "handover" ? "none" : "handover")}
              disabled={handover.isPending}
            >
              <PackageCheck className="h-4 w-4" />
              Serah Terima
            </Button>
          )}
          {canLogistics && booking && booking.status !== "completed" && (
            <Button
              variant="outline"
              onClick={() => setMode(mode === "return" ? "none" : "return")}
              disabled={returnBooking.isPending}
            >
              <Undo2 className="h-4 w-4" />
              Pengembalian
            </Button>
          )}
          {canCancel && booking && booking.status !== "completed" && (
            <Button
              variant="outline"
              onClick={() => setMode(mode === "cancel" ? "none" : "cancel")}
              disabled={cancel.isPending}
            >
              <PackageX className="h-4 w-4" />
              Batalkan
            </Button>
          )}
          {mode === "handover" && (
            <Button onClick={handleHandover} disabled={handover.isPending}>
              {handover.isPending ? "Menyimpan..." : "Simpan Serah Terima"}
            </Button>
          )}
          {mode === "return" && (
            <Button onClick={handleReturn} disabled={returnBooking.isPending}>
              {returnBooking.isPending ? "Menyimpan..." : "Simpan Pengembalian"}
            </Button>
          )}
          {mode === "cancel" && (
            <Button variant="destructive" onClick={handleCancel} disabled={cancel.isPending}>
              {cancel.isPending ? "Membatalkan..." : "Batalkan Tiket"}
            </Button>
          )}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
