import { useState } from "react"
import { useSearchParams, Link } from "react-router-dom"
import { CheckCircle2, Loader2, XCircle } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useOneClickApproval } from "@/features/public-verify/api/usePublicVerify"
import { useOneClickApprovalInfo } from "@/features/service-requests/api/usePublicCatalog"
import { normalizeApiError } from "@/core/api/errorHandler"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

/**
 * Halaman persetujuan satu klik.
 *
 * Tautan email membawa token yang sudah terikat ke satu keputusan
 * (setuju atau tolak), jadi halaman ini hanya menampilkan satu tombol —
 * tombol yang salah akan ditolak server.
 */
export default function OneClickApprovalPage() {
  useDocumentTitle("Persetujuan Satu Klik")
  const [params] = useSearchParams()
  const token = params.get("token") ?? ""
  const actionParam = params.get("action") === "reject" ? "reject" : "approve"
  const infoQ = useOneClickApprovalInfo(token)
  const mutation = useOneClickApproval()
  const [doneMsg, setDoneMsg] = useState<string | null>(null)
  const [errMsg, setErrMsg] = useState<string | null>(null)

  const action = infoQ.data?.action === "reject" ? "reject" : actionParam
  const info = infoQ.data

  const handleConfirm = async () => {
    setErrMsg(null)
    try {
      await mutation.mutateAsync({ token, action })
      setDoneMsg(
        action === "approve"
          ? "Persetujuan berhasil diproses."
          : "Penolakan berhasil diproses.",
      )
    } catch (err) {
      setErrMsg(normalizeApiError(err).message)
    }
  }

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 flex items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Konfirmasi Persetujuan Email</CardTitle>
          <CardDescription>
            Tindakan cepat persetujuan pengajuan layanan laboratorium Pintas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!token ? (
            <p className="text-sm text-red-600">Token persetujuan tidak ditemukan pada URL.</p>
          ) : doneMsg ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300">
              {doneMsg}
            </div>
          ) : (
            <>
              {info ? (
                <div className="space-y-2">
                  {info.ticket_code ? (
                    <div className="flex gap-2 text-sm">
                      <span className="w-32 shrink-0 text-muted-foreground">Nomor tiket</span>
                      <span className="min-w-0 flex-1">{info.ticket_code}</span>
                    </div>
                  ) : null}
                  {info.service_label ? (
                    <div className="flex gap-2 text-sm">
                      <span className="w-32 shrink-0 text-muted-foreground">Layanan</span>
                      <span className="min-w-0 flex-1">{info.service_label}</span>
                    </div>
                  ) : null}
                  {info.title ? (
                    <div className="flex gap-2 text-sm">
                      <span className="w-32 shrink-0 text-muted-foreground">Judul</span>
                      <span className="min-w-0 flex-1">{info.title}</span>
                    </div>
                  ) : null}
                  {info.applicant_name ? (
                    <div className="flex gap-2 text-sm">
                      <span className="w-32 shrink-0 text-muted-foreground">Pemohon</span>
                      <span className="min-w-0 flex-1">{info.applicant_name}</span>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <Button
                className="w-full gap-1.5"
                disabled={mutation.isPending || infoQ.isLoading}
                variant={action === "reject" ? "destructive" : "default"}
                onClick={handleConfirm}
              >
                {mutation.isPending ? (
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

          {infoQ.isError && !doneMsg && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              {normalizeApiError(infoQ.error).message}
            </div>
          )}

          <Button variant="ghost" className="w-full" render={<Link to="/login" />}>
            Buka Dashboard Pintas
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
