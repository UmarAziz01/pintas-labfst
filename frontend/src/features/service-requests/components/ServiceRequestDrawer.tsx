import { useState } from "react"
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Loader2,
  PackageCheck,
  PackagePlus,
  RotateCcw,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import { Textarea } from "@/components/ui/textarea"
import { ApprovalStepsList } from "@/features/service-requests/components/ApprovalStepsList"
import {
  useAddServiceRequestItem,
  useAddTimelineNote,
  useApproveServiceRequest,
  useCancelServiceRequest,
  useCompletePracticum,
  usePickupServiceRequest,
  useRejectServiceRequest,
  useReturnServiceRequest,
  useServiceRequestDetail,
} from "@/features/service-requests/api/useServiceRequests"
import { formatDate, formatDateTime, formatTimeRange } from "@/features/service-requests/lib/format"
import {
  approvalTone,
  liabilityTone,
  pickupTone,
} from "@/features/service-requests/lib/status"
import { hasPermission } from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"

/** Alasan penolakan cepat sesuai rancangan di ref.html. */
const REJECTION_QUICK_CHIPS = [
  "Jadwal / Ruang Bentrok",
  "Alat / Bahan Tidak Tersedia",
  "Nomor / Format Surat Tidak Valid",
  "Judul / Proposal Perlu Revisi",
]

const RETURN_COMPLETENESS_OPTIONS = [
  { value: "returned_complete", label: "Dikembalikan Lengkap" },
  { value: "returned_incomplete", label: "Dikembalikan Belum Lengkap" },
]

const RETURN_CONDITION_OPTIONS = [
  { value: "good", label: "Baik" },
  { value: "light_damage", label: "Rusak Ringan" },
  { value: "heavy_damage", label: "Rusak Berat" },
  { value: "lost", label: "Hilang" },
]

interface ServiceRequestDrawerProps {
  requestId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ServiceRequestDrawer({
  requestId,
  open,
  onOpenChange,
}: ServiceRequestDrawerProps) {
  const detailQ = useServiceRequestDetail(open ? requestId : null)
  const request = detailQ.data

  // Tombol aksi mengikuti izin yang diminta backend per endpoint — pemohon
  // biasa (tanpa `request:review`) tetap bisa melihat tiketnya sendiri.
  const permissions = useEffectivePermissions()
  const canReview = hasPermission(permissions, ["request:review"])
  const canHandover = hasPermission(permissions, ["request:handover"])
  const canRevise = hasPermission(permissions, ["request:revise"])

  const approve = useApproveServiceRequest()
  const reject = useRejectServiceRequest()
  const cancel = useCancelServiceRequest()
  const pickup = usePickupServiceRequest()
  const doReturn = useReturnServiceRequest()
  const addItem = useAddServiceRequestItem()
  const completePracticum = useCompletePracticum()
  const addNote = useAddTimelineNote()

  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState("")
  const [cancelNote, setCancelNote] = useState("")
  const [extraMaterial, setExtraMaterial] = useState("")
  const [returnCompleteness, setReturnCompleteness] = useState("returned_complete")
  const [returnCondition, setReturnCondition] = useState("good")
  const [returnNote, setReturnNote] = useState("")
  const [noteText, setNoteText] = useState("")

  // Reset form setiap kali drawer dibuka atau tiket yang ditampilkan
  // berganti. Penyesuaian state dilakukan saat render (bukan di dalam efek)
  // supaya tidak memicu render berantai.
  const [prevOpen, setPrevOpen] = useState(false)
  const [prevRequestId, setPrevRequestId] = useState<string | null>(null)
  if (open !== prevOpen || (open && requestId !== prevRequestId)) {
    const shouldReset = open && (!prevOpen || requestId !== prevRequestId)
    setPrevOpen(open)
    setPrevRequestId(requestId)
    if (shouldReset) {
      setRejectOpen(false)
      setRejectReason("")
      setCancelNote("")
      setExtraMaterial("")
      setReturnCompleteness("returned_complete")
      setReturnCondition("good")
      setReturnNote("")
      setNoteText("")
    }
  }

  if (!request) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Detail Layanan</DrawerTitle>
            <DrawerDescription>
              {detailQ.isLoading ? "Memuat detail tiket..." : "Detail tiket tidak tersedia."}
            </DrawerDescription>
          </DrawerHeader>
        </DrawerContent>
      </Drawer>
    )
  }

  const approval = approvalTone(request.approval_status)
  const pickupBadge = pickupTone(request.pickup_status)
  const liability = liabilityTone(request.liability_status)
  const hasTools = request.items.length > 0
  const isPending = request.approval_status === "pending"
  const isApproved = request.approval_status === "approved"

  const busy =
    approve.isPending ||
    reject.isPending ||
    cancel.isPending ||
    pickup.isPending ||
    doReturn.isPending ||
    addItem.isPending ||
    completePracticum.isPending ||
    addNote.isPending

  const handleReject = async () => {
    if (rejectReason.trim().length < 3) return
    await reject.mutateAsync({ id: request.id, reason: rejectReason.trim() })
    setRejectOpen(false)
    setRejectReason("")
  }

  const handleAddMaterial = async () => {
    const name = extraMaterial.trim()
    if (!name) return
    await addItem.mutateAsync({ id: request.id, item: { item_name: name, quantity: 1 } })
    setExtraMaterial("")
  }

  const handleReturn = async () => {
    await doReturn.mutateAsync({
      id: request.id,
      completeness: returnCompleteness as "returned_complete" | "returned_incomplete",
      condition: returnCondition as "good" | "light_damage" | "heavy_damage" | "lost",
      note: returnNote.trim() || null,
    })
    setReturnNote("")
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-w-2xl">
        <DrawerHeader>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold">{request.ticket_code}</span>
            <span className="font-mono text-xs font-semibold rounded bg-teal-50 px-2 py-0.5 text-teal-800 border border-teal-200">
              {request.letter_no}
            </span>
            <Badge variant="outline" className="uppercase text-[10px]">
              {request.category}
            </Badge>
          </div>
          <DrawerTitle>
            {request.service_label} — {request.title}
          </DrawerTitle>
          <DrawerDescription>
            {request.scheduled_date ? (
              <>
                Jadwal {formatDate(request.scheduled_date)} •{" "}
                {formatTimeRange(request.scheduled_start, request.scheduled_end)}
              </>
            ) : (
              "Layanan tanpa jadwal"
            )}
          </DrawerDescription>
        </DrawerHeader>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {request.approval_status === "rejected" && (
            <div className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-rose-900">
                  <AlertCircle className="h-4 w-4 text-rose-600" />
                  Alasan Penolakan (Wajib Tercatat)
                </span>
                <span className="font-mono text-[11px] text-rose-700">
                  {formatDateTime(request.approved_at)}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-rose-800">
                {request.rejection_reason || "Tidak ada catatan spesifik."}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl border bg-muted/30 p-3">
              <div className="text-[11px] text-muted-foreground">Status Pengajuan</div>
              <div className="mt-0.5 text-xs font-semibold">
                {request.approval_stage_label || approval.label}
              </div>
            </div>
            <div className="rounded-xl border bg-muted/30 p-3">
              <div className="text-[11px] text-muted-foreground">Status Alat</div>
              <div className="mt-0.5 text-xs font-semibold">
                {hasTools ? pickupBadge.label : "Tanpa Alat"}
              </div>
            </div>
            <div className="rounded-xl border bg-muted/30 p-3">
              <div className="text-[11px] text-muted-foreground">Tanggungan</div>
              <div
                className={`mt-0.5 text-xs font-semibold ${
                  request.liability_status === "pending"
                    ? "text-rose-600"
                    : "text-emerald-700"
                }`}
              >
                {liability.label}
              </div>
            </div>
          </div>

          {(request.approval_steps ?? []).length > 0 && (
            <section className="space-y-2.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Alur Persetujuan
              </h4>
              <ApprovalStepsList steps={request.approval_steps ?? []} />
            </section>
          )}

          <section className="space-y-2.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Detail Pengajuan &amp; Surat
            </h4>
            <div className="grid grid-cols-1 gap-y-2.5 gap-x-4 rounded-xl border bg-background p-3.5 text-xs sm:grid-cols-2">
              <div>
                <span className="block text-muted-foreground">Nomor Surat</span>
                <span className="font-mono font-semibold text-teal-800">
                  {request.letter_no}
                </span>
              </div>
              <div>
                <span className="block text-muted-foreground">Pemohon</span>
                <span className="font-medium">
                  {request.applicant_name} ({request.applicant_id})
                </span>
              </div>
              <div>
                <span className="block text-muted-foreground">Ruang Lab</span>
                <span className="font-medium">{request.room_name ?? "-"}</span>
              </div>
              {request.scheduled_date && (
                <div>
                  <span className="block text-muted-foreground">Jadwal</span>
                  <span className="font-medium">
                    {formatDate(request.scheduled_date)} •{" "}
                    {formatTimeRange(request.scheduled_start, request.scheduled_end)}
                  </span>
                </div>
              )}
              {Object.keys(request.form_data ?? {}).length > 0 && (
                <div className="sm:col-span-2">
                  <span className="block text-muted-foreground">Isian Tambahan</span>
                  <span className="font-medium">
                    {Object.entries(request.form_data ?? {})
                      .map(([key, value]) => `${key}: ${String(value)}`)
                      .join(" • ")}
                  </span>
                </div>
              )}
              <div className="sm:col-span-2">
                <span className="block text-muted-foreground">Dosen / Verifikator</span>
                <span className="font-medium">{request.verifier_name || "-"}</span>
                {request.verifier_nip ? (
                  <span className="block text-[11px] text-muted-foreground">
                    NIP {request.verifier_nip}
                  </span>
                ) : null}
              </div>
              {request.assignees.length > 0 && (
                <div className="sm:col-span-2">
                  <span className="block text-muted-foreground">Asprak Bertugas</span>
                  <span className="font-medium">
                    {request.assignees.map((a) => a.name).join(", ")}
                  </span>
                </div>
              )}
            </div>
          </section>

          {request.members.length > 0 && (
            <section className="space-y-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Anggota Tim Kolektif ({request.members.length + 1} Orang)
              </h4>
              <div className="space-y-1.5 rounded-xl border bg-muted/30 p-3 text-xs">
                <div className="font-medium">
                  1. {request.applicant_name} ({request.applicant_id}) — Ketua
                </div>
                {request.members.map((m, idx) => (
                  <div key={m.id} className="text-muted-foreground">
                    {idx + 2}. {m.name} {m.member_id ? `(${m.member_id})` : ""}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-2.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Alat &amp; Bahan Dipinjam
            </h4>
            {!hasTools ? (
              <p className="text-xs italic text-muted-foreground">
                Tidak ada peminjaman alat/bahan pada layanan ini.
              </p>
            ) : (
              <div className="space-y-2">
                {request.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 p-2.5 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        {item.item_code && (
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                            {item.item_code}
                          </span>
                        )}
                        <span className="font-medium">{item.item_name}</span>
                        <span className="text-muted-foreground">({item.quantity} unit)</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        Alokasi: {item.pool ?? "-"} • Kondisi:{" "}
                        <strong
                          className={
                            item.unit_condition && item.unit_condition !== "good"
                              ? "text-rose-600"
                              : "text-emerald-700"
                          }
                        >
                          {item.unit_condition ?? "Belum dicek"}
                        </strong>
                      </div>
                    </div>
                    <Badge variant="outline" className="shrink-0">
                      {item.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </section>

          {(canReview || canHandover || canRevise) && (
            <section className="space-y-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Aksi Operasional
              </h4>

            {isPending && canReview && (
              <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                <div className="text-xs font-semibold text-amber-950">
                  Verifikasi Pengajuan
                </div>
                <p className="text-[11px] text-amber-800">
                  Verifikator ({request.verifier_name ?? "-"}) dapat menyetujui atau menolak
                  pengajuan. Penolakan wajib disertai alasan.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => void approve.mutateAsync(request.id)}
                    disabled={busy}
                  >
                    {approve.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Setujui Pengajuan
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => setRejectOpen((v) => !v)}
                    disabled={busy}
                  >
                    <Ban className="h-4 w-4" />
                    Tolak Pengajuan
                  </Button>
                </div>

                {rejectOpen && (
                  <div className="space-y-2.5 rounded-xl border border-rose-200 bg-background p-3.5">
                    <div className="flex items-center justify-between">
                      <Label
                        htmlFor="reject-reason"
                        className="text-xs font-semibold text-rose-900"
                      >
                        Alasan Penolakan (Wajib Diisi) *
                      </Label>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setRejectOpen(false)}
                      >
                        Batal
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {REJECTION_QUICK_CHIPS.map((chip) => (
                        <Button
                          key={chip}
                          size="sm"
                          variant="outline"
                          type="button"
                          className="h-7 rounded-md border-rose-200 bg-rose-50 px-2 text-[11px] text-rose-800 hover:bg-rose-100"
                          onClick={() =>
                            setRejectReason((prev) =>
                              prev.trim().length === 0
                                ? `${chip} — `
                                : prev.includes(chip)
                                  ? prev
                                  : `${chip} — ${prev}`,
                            )
                          }
                        >
                          + {chip}
                        </Button>
                      ))}
                    </div>
                    <Textarea
                      id="reject-reason"
                      rows={3}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Tuliskan alasan penolakan secara jelas agar pemohon dapat merevisi pengajuan..."
                      className="text-xs"
                    />
                    <Button
                      size="sm"
                      variant="destructive"
                      className="w-full"
                      onClick={() => void handleReject()}
                      disabled={busy || rejectReason.trim().length < 3}
                    >
                      Konfirmasi Tolak &amp; Kirim Alasan ke Pemohon
                    </Button>
                  </div>
                )}
              </div>
            )}

            {isApproved && hasTools && request.pickup_status === "not_taken" && canHandover && (
              <div className="space-y-2 rounded-xl border bg-muted/30 p-4">
                <div className="text-xs font-semibold">Serah Terima Alat / Bahan (Aslab)</div>
                <p className="text-[11px] text-muted-foreground">
                  Ubah status menjadi <strong>Sudah Diambil</strong> saat pemohon menerima
                  alat di lab (otomatis memperbarui kolom Sedang Dipinjam di Inventaris).
                </p>
                <Button
                  size="sm"
                  onClick={() => void pickup.mutateAsync({ id: request.id })}
                  disabled={busy}
                >
                  <PackageCheck className="h-4 w-4" />
                  Serahkan Alat → Sudah Diambil
                </Button>
              </div>
            )}

            {isApproved &&
              request.pickup_status === "taken" &&
              request.return_status !== "returned_complete" &&
              canRevise && (
                <div className="space-y-2.5 rounded-xl border bg-muted/30 p-4">
                  <div className="text-xs font-semibold">Tambah Bahan Susulan</div>
                  <div className="flex gap-2">
                    <Input
                      value={extraMaterial}
                      onChange={(e) => setExtraMaterial(e.target.value)}
                      placeholder="Nama bahan tambahan & jumlah..."
                      className="h-8 text-xs"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleAddMaterial()}
                      disabled={busy || !extraMaterial.trim()}
                    >
                      <PackagePlus className="h-4 w-4" />
                      Tambah
                    </Button>
                  </div>
                </div>
              )}

            {isApproved &&
              hasTools &&
              request.pickup_status === "taken" &&
              request.return_status !== "returned_complete" &&
              canHandover && (
                <div className="space-y-3 rounded-xl border bg-background p-4">
                  <div className="text-xs font-semibold">
                    Pengecekan Pengembalian Alat &amp; Tanggungan
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Kelengkapan Pengembalian</Label>
                      <OptionSelect
                        value={returnCompleteness}
                        onChange={setReturnCompleteness}
                        options={RETURN_COMPLETENESS_OPTIONS}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Kondisi Fisik Alat</Label>
                      <OptionSelect
                        value={returnCondition}
                        onChange={setReturnCondition}
                        options={RETURN_CONDITION_OPTIONS}
                      />
                    </div>
                  </div>
                  <Textarea
                    rows={2}
                    value={returnNote}
                    onChange={(e) => setReturnNote(e.target.value)}
                    placeholder="Catatan pengembalian (opsional)"
                    className="text-xs"
                  />
                  <Button
                    size="sm"
                    className="w-full"
                    onClick={() => void handleReturn()}
                    disabled={busy}
                  >
                    <RotateCcw className="h-4 w-4" />
                    Simpan Pengembalian &amp; Update Tanggungan
                  </Button>
                </div>
              )}

            {isApproved &&
              !hasTools &&
              request.service_code === "P" &&
              !request.practicum_completed &&
              canHandover && (
              <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                <div className="text-xs font-semibold text-emerald-950">
                  Konfirmasi Praktikum Selesai (Tanpa Alat)
                </div>
                <p className="text-[11px] text-emerald-800">
                  Tutup tiket layanan dan tetapkan status tanggungan menjadi{" "}
                  <strong>Komplit</strong>.
                </p>
                <Button
                  size="sm"
                  onClick={() => void completePracticum.mutateAsync(request.id)}
                  disabled={busy}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Konfirmasi Praktikum Selesai
                </Button>
              </div>
            )}

            {request.approval_status !== "rejected" &&
              request.approval_status !== "cancelled" &&
              request.return_status !== "returned_complete" &&
              !request.practicum_completed &&
              canReview && (
                <div className="space-y-2 rounded-xl border border-dashed p-4">
                  <div className="text-xs font-semibold">
                    Batalkan Tiket (Ganti Jadwal / Ruang)
                  </div>
                  <Textarea
                    rows={2}
                    value={cancelNote}
                    onChange={(e) => setCancelNote(e.target.value)}
                    placeholder="Alasan pembatalan (opsional)"
                    className="text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void cancel.mutateAsync({
                        id: request.id,
                        note: cancelNote.trim() || "Tiket dibatalkan oleh petugas lab.",
                      })
                    }
                    disabled={busy}
                  >
                    <Ban className="h-4 w-4" />
                    Batalkan Tiket
                  </Button>
                </div>
              )}
            </section>
          )}

          <section className="space-y-3">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Timeline Tracing Status
            </h4>
            {request.timeline.length === 0 ? (
              <p className="text-xs italic text-muted-foreground">Belum ada riwayat.</p>
            ) : (
              <div className="ml-2 space-y-3.5 border-l-2 pl-4">
                {request.timeline.map((event) => (
                  <div key={event.id} className="relative">
                    <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-emerald-600 ring-4 ring-background" />
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {formatDateTime(event.created_at)}
                    </div>
                    <div className="mt-0.5 text-xs">{event.title}</div>
                    {event.description && (
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {event.description}
                      </div>
                    )}
                    {event.actor_name && (
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        oleh {event.actor_name}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <Input
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Tambah catatan pada timeline..."
                className="h-8 text-xs"
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const title = noteText.trim()
                  if (!title) return
                  void addNote.mutateAsync({ id: request.id, title })
                  setNoteText("")
                }}
                disabled={busy || !noteText.trim()}
              >
                Catat
              </Button>
            </div>
          </section>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
