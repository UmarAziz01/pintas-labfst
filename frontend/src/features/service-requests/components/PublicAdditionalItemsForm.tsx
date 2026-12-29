import { useState } from "react"
import { Loader2, Plus, Send, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { normalizeApiError } from "@/core/api/errorHandler"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { useAddPublicServiceRequestItems } from "@/features/service-requests/api/useServiceRequests"

/**
 * Formulir tambahan alat/bahan untuk pemohon.
 *
 * Barang yang stoknya tersedia langsung disetujui dan surat diperbarui
 * sebagai revisi; barang yang stoknya habis ditolak otomatis, tetapi tiket
 * tetap terbuka supaya petugas bisa mengecek fisiknya.
 */
export function PublicAdditionalItemsForm({
  ticketCode,
  applicantId,
  trackingToken,
  onDone,
}: {
  ticketCode: string
  applicantId: string
  trackingToken: string
  /** Dipanggil setelah permintaan berhasil diproses. */
  onDone?: () => void
}) {
  const [rows, setRows] = useState([{ item_name: "", quantity: "1", unit: "unit" }])
  const [reason, setReason] = useState("")
  const add = useAddPublicServiceRequestItems()
  const pushToast = useFeedbackStore((state) => state.pushToast)

  const updateRow = (index: number, patch: Partial<(typeof rows)[number]>) => {
    setRows((current) =>
      current.map((row, position) => (position === index ? { ...row, ...patch } : row)),
    )
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const items = rows
      .filter((row) => row.item_name.trim())
      .map((row) => ({
        item_name: row.item_name.trim(),
        quantity: Number(row.quantity) > 0 ? Number(row.quantity) : 1,
        unit: row.unit.trim() || "unit",
      }))
    if (items.length === 0) {
      pushToast({
        severity: "warning",
        title: "Belum ada barang",
        message: "Isi nama barang minimal satu baris.",
      })
      return
    }
    if (reason.trim().length < 3) {
      pushToast({
        severity: "warning",
        title: "Alasan belum diisi",
        message: "Tuliskan alasan penambahan alat/bahan.",
      })
      return
    }
    try {
      const result = await add.mutateAsync({
        ticket_code: ticketCode,
        tracking_token: trackingToken,
        applicant_id: applicantId,
        reason: reason.trim(),
        items,
      })
      const accepted = result.approved
        .map((item) => `${item.item_name} x${item.quantity}`)
        .join(", ")
      const refused = result.rejected
        .map((item) => `${item.item_name} x${item.quantity}`)
        .join(", ")
      pushToast({
        severity: result.rejected.length > 0 ? "warning" : "success",
        title: "Tambahan alat/bahan diproses",
        message: [
          accepted ? `Disetujui: ${accepted}` : null,
          refused ? `Ditolak (stok tidak cukup): ${refused}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      })
      setRows([{ item_name: "", quantity: "1", unit: "unit" }])
      setReason("")
      onDone?.()
    } catch (error) {
      const normalized = normalizeApiError(error)
      pushToast({
        severity: "error",
        title: "Tambahan gagal dikirim",
        message: normalized.message,
      })
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="flex flex-wrap items-end gap-2">
            <div className="min-w-[180px] flex-1 space-y-1">
              <Label className="text-[11px]">Nama Barang</Label>
              <Input
                value={row.item_name}
                onChange={(event) => updateRow(index, { item_name: event.target.value })}
                placeholder="Contoh: Autoclave 30 L"
                className="text-xs"
              />
            </div>
            <div className="w-20 space-y-1">
              <Label className="text-[11px]">Jumlah</Label>
              <Input
                type="number"
                min="1"
                value={row.quantity}
                onChange={(event) => updateRow(index, { quantity: event.target.value })}
                className="text-xs"
              />
            </div>
            <div className="w-24 space-y-1">
              <Label className="text-[11px]">Satuan</Label>
              <Input
                value={row.unit}
                onChange={(event) => updateRow(index, { unit: event.target.value })}
                className="text-xs"
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Hapus barang"
              disabled={rows.length === 1}
              onClick={() =>
                setRows((current) => current.filter((_, position) => position !== index))
              }
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          setRows((current) => [...current, { item_name: "", quantity: "1", unit: "unit" }])
        }
      >
        <Plus className="h-4 w-4" />
        Tambah Baris Barang
      </Button>

      <div className="space-y-1">
        <Label className="text-[11px]">Alasan Penambahan</Label>
        <Textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Contoh: Pengujian tambahan memerlukan autoclave kedua."
          rows={3}
          className="text-xs"
        />
      </div>

      <Button type="submit" size="sm" disabled={add.isPending}>
        {add.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Send className="h-4 w-4" />
        )}
        Kirim Permintaan Tambahan
      </Button>
    </form>
  )
}
