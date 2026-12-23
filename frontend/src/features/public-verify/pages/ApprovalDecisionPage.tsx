/**
 * @features/public-verify/pages/ApprovalDecisionPage
 *
 * Halaman persetujuan dari tautan email modul approvals.
 *
 * Tautan yang dikirim ke approver mengarah ke `/public/approvals/decision`
 * dengan token sekali-pakai. Halaman ini menampilkan ringkasan pengajuan,
 * lalu meneruskan keputusan ke endpoint publik modul approvals.
 */
import { useState, type ReactNode } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { CheckCircle2, Loader2, ShieldCheck, XCircle } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { normalizeApiError } from "@/core/api/errorHandler"
import {
  useApprovalDecision,
  useApprovalTokenInfo,
} from "@/features/public-verify/api/usePublicVerify"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

/** Label nicer untuk isi konteks pengajuan. */
const CONTEXT_LABELS: Record<string, string> = {
  ticket_code: "Nomor tiket",
  letter_no: "Nomor surat",
  service_label: "Layanan",
  title: "Judul",
  applicant_name: "Nama pemohon",
  applicant_id: "NIM / NID pemohon",
  applicant_org: "Program studi / unit",
  subject_unit_name: "Unit subjek",
  requester_unit_name: "Unit pemohon",
  scheduled_date: "Tanggal kegiatan",
  scheduled_time: "Jam kegiatan",
  items_summary: "Alat / bahan",
  verifier_name: "Verifikator",
  room_name: "Ruang laboratorium",
}

function labelFor(key: string): string {
  return CONTEXT_LABELS[key] ?? key.replace(/_/g, " ")
}

export default function ApprovalDecisionPage() {
  useDocumentTitle("Konfirmasi Persetujuan")
  const [params] = useSearchParams()
  const token = params.get("token") ?? ""
  const actionParam = params.get("action") === "reject" ? "reject" : "approve"

  const infoQ = useApprovalTokenInfo(token)
  const decision = useApprovalDecision()
  const [note, setNote] = useState("")
  const [doneMsg, setDoneMsg] = useState<string | null>(null)
  const [errMsg, setErrMsg] = useState<string | null>(null)

  // Token menentukan aksi yang sah; parameter URL hanya cadangan.
  const action = infoQ.data?.action === "reject" ? "reject" : actionParam
  const context = infoQ.data?.request.context ?? {}
  const contextEntries = Object.entries(context).filter(
    ([key, value]) =>
      value !== null &&
      value !== "" &&
      !key.endsWith("_id") &&
      key !== "service_request_id",
  )

  const handleConfirm = async () => {
    setErrMsg(null)
    try {
      await decision.mutateAsync({
        token,
        decision: action,
        note: note.trim() || undefined,
      })
      setDoneMsg(
        action === "approve"
          ? "Persetujuan berhasil diproses."
          : "Penolakan berhasil diproses.",
      )
    } catch (err) {
      setErrMsg(normalizeApiError(err).message)
    }
  }

  if (!token) {
    return (
      <Shell>
        <p className="text-sm text-red-600">Token persetujuan tidak ditemukan pada URL.</p>
      </Shell>
    )
  }

  if (doneMsg) {
    return (
      <Shell>
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300">
          {doneMsg}
        </div>
        <DashboardLink />
      </Shell>
    )
  }

  return (
    <Shell>
      {infoQ.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat pengajuan...
        </div>
      ) : infoQ.isError ? (
        <p className="text-sm text-red-600">
          {normalizeApiError(infoQ.error).message}
        </p>
      ) : (
        <>
          <div className="space-y-2">
            {contextEntries.map(([key, value]) => (
              <div key={key} className="flex gap-2 text-sm">
                <span className="w-40 shrink-0 text-muted-foreground">
                  {labelFor(key)}
                </span>
                <span className="min-w-0 flex-1">{String(value)}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1">
            <label
              htmlFor="approval-note"
              className="text-xs font-medium text-muted-foreground"
            >
              Catatan (opsional)
            </label>
            <Textarea
              id="approval-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Alasan keputusan, bila perlu."
              className="min-h-[80px] resize-y"
            />
          </div>

          <Button
            className="w-full gap-1.5"
            disabled={decision.isPending}
            variant={action === "reject" ? "destructive" : "default"}
            onClick={handleConfirm}
          >
            {decision.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : action === "reject" ? (
              <XCircle className="h-4 w-4" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {action === "reject" ? "Tolak Pengajuan" : "Setujui Pengajuan"}
          </Button>
        </>
      )}

      {errMsg && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {errMsg}
        </div>
      )}

      <DashboardLink />
    </Shell>
  )
}

/** Kerangka halaman publik. */
function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 flex items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5" />
            Konfirmasi Persetujuan
          </CardTitle>
          <CardDescription>
            Pengajuan yang menunggu keputusan Anda. Tautan berlaku sekali dan
            tidak memerlukan login.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">{children}</CardContent>
      </Card>
    </div>
  )
}

function DashboardLink() {
  return (
    <Button variant="ghost" className="w-full" render={<Link to="/login" />}>
      Buka Dashboard Pintas
    </Button>
  )
}
