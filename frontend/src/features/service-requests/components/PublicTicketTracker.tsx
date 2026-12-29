import { useState } from "react"
import { Link } from "react-router-dom"
import { AlertCircle, Loader2, RotateCcw, Search } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ApprovalStepsList } from "@/features/service-requests/components/ApprovalStepsList"
import { PublicAdditionalItemsForm } from "@/features/service-requests/components/PublicAdditionalItemsForm"
import { useTrackPublicServiceRequest } from "@/features/service-requests/api/useServiceRequests"
import { formatDate, formatDateTime } from "@/features/service-requests/lib/format"

/**
 * Portal pelacakan tiket pemohon.
 *
 * Backend mewajibkan kombinasi nomor tiket + (nomor surat atau NIM/ID
 * pemohon) supaya status tiket tidak bisa ditelusuri orang lain.
 */
export function PublicTicketTracker({
  initialTicketCode = "",
  trackingToken = "",
  onResubmit,
}: {
  initialTicketCode?: string
  /** Token pelacakan — pembuka form tambahan alat/bahan. */
  trackingToken?: string
  /** Dipanggil saat pemohon menekan "Ajukan Ulang" (isi ulang form). */
  onResubmit?: (ticketCode: string, applicantId: string) => void
}) {
  const [ticketCode, setTicketCode] = useState(initialTicketCode)
  const [letterNo, setLetterNo] = useState("")
  const [applicantId, setApplicantId] = useState("")
  const track = useTrackPublicServiceRequest()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ticketCode.trim()) return
    await track.mutateAsync({
      ticket_code: ticketCode.trim(),
      letter_no: letterNo.trim() || null,
      applicant_id: applicantId.trim() || null,
    })
  }

  const result = track.data
  const isRejected = result?.approval_status === "rejected"
  /** Tambahan alat/bahan hanya bisa diminta sebelum alat diserahkan. */
  const canAddItems =
    result?.approval_status === "approved" && result?.pickup_status !== "taken"

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={ticketCode}
            onChange={(e) => setTicketCode(e.target.value)}
            placeholder="Masukkan Nomor Tiket (misal: REQ-2026-084) atau Nomor Surat..."
            className="font-mono"
            aria-label="Nomor tiket"
          />
          <Button type="submit" disabled={track.isPending || !ticketCode.trim()}>
            {track.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            Lacak Tiket
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="tracker-letter-no" className="text-xs">
              Nomor Surat
            </Label>
            <Input
              id="tracker-letter-no"
              value={letterNo}
              onChange={(e) => setLetterNo(e.target.value)}
              placeholder="Contoh: 081/Lab-FST/P/2026"
              className="font-mono text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="tracker-applicant-id" className="text-xs">
              NIM / NIP / ID Pemohon
            </Label>
            <Input
              id="tracker-applicant-id"
              value={applicantId}
              onChange={(e) => setApplicantId(e.target.value)}
              placeholder="Contoh: 23051204011"
              className="text-xs"
            />
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Isi nomor surat <strong>atau</strong> NIM/NIP pemohon sebagai verifikasi. Keduanya
          wajib agar status tiket tidak dapat dilihat orang lain.
        </p>
      </form>

      {track.isError && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          Tiket tidak ditemukan. Periksa kembali nomor tiket dan nomor surat/NIM pemohon.
        </p>
      )}

      {result && (
        <div className="space-y-4">
          {isRejected && (
            <div className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-rose-900">
                  <AlertCircle className="h-4 w-4 text-rose-600" />
                  Alasan Penolakan
                </span>
              </div>
              <p className="text-xs leading-relaxed text-rose-800">
                {result.rejection_reason || "Tidak ada catatan spesifik."}
              </p>
              {onResubmit && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onResubmit(result.ticket_code, result.applicant_id)
                  }
                >
                  <RotateCcw className="h-4 w-4" />
                  Ajukan Ulang (Salin Data ke Form)
                </Button>
              )}
            </div>
          )}

          <div className="rounded-xl border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold">{result.ticket_code}</span>
              <span className="rounded border border-teal-200 bg-teal-50 px-2 py-0.5 font-mono text-xs font-semibold text-teal-800">
                {result.letter_no}
              </span>
              <Badge variant="outline">{result.service_label}</Badge>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-lg border bg-background p-3">
                <div className="text-[11px] text-muted-foreground">Status Pengajuan</div>
                <div className="mt-0.5 text-xs font-semibold">
                  {result.approval_stage_label || result.approval_status_label}
                </div>
              </div>
              <div className="rounded-lg border bg-background p-3">
                <div className="text-[11px] text-muted-foreground">Status Alat</div>
                <div className="mt-0.5 text-xs font-semibold">
                  {result.pickup_status_label}
                </div>
              </div>
              <div className="rounded-lg border bg-background p-3">
                <div className="text-[11px] text-muted-foreground">Tanggungan</div>
                <div className="mt-0.5 text-xs font-semibold">
                  {result.liability_status_label}
                </div>
              </div>
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
              <div>
                <span className="block text-muted-foreground">Jadwal</span>
                <span className="font-medium">{formatDate(result.scheduled_date)}</span>
              </div>
              <div>
                <span className="block text-muted-foreground">Ruang</span>
                <span className="font-medium">{result.room_name ?? "-"}</span>
              </div>
            </div>
          </div>

          {result.approval_steps.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Alur Persetujuan
              </h4>
              <ApprovalStepsList steps={result.approval_steps} />
            </div>
          )}

          <div className="space-y-3">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Riwayat Status Tiket
            </h4>
            {result.timeline.length === 0 ? (
              <p className="text-xs italic text-muted-foreground">Belum ada riwayat.</p>
            ) : (
              <div className="ml-2 space-y-3.5 border-l-2 pl-4">
                {result.timeline.map((event) => (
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
                  </div>
                ))}
              </div>
            )}
          </div>

          {canAddItems && trackingToken && (
            <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/40 p-4">
              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-teal-900">
                  Tambah Alat/Bahan
                </h4>
                <p className="mt-0.5 text-[11px] text-teal-900/80">
                  Pengajuan sudah disetujui. Barang yang tersedia langsung dipesan dan
                  surat diperbarui sebagai revisi; barang yang stoknya habis ditolak
                  otomatis dan dicek fisik oleh petugas.
                </p>
              </div>
              <PublicAdditionalItemsForm
                ticketCode={result.ticket_code}
                applicantId={result.applicant_id}
                trackingToken={trackingToken}
                onDone={() => void track.mutateAsync({
                  ticket_code: result.ticket_code,
                  letter_no: letterNo.trim() || null,
                  applicant_id: applicantId.trim() || null,
                })}
              />
            </div>
          )}

          <p className="text-[11px] text-muted-foreground">
            Belum punya pengajuan?{" "}
            <Link
              to="/forms"
              className="font-medium text-primary underline underline-offset-4"
            >
              Ajukan layanan sekarang
            </Link>
            .
          </p>
        </div>
      )}
    </div>
  )
}
