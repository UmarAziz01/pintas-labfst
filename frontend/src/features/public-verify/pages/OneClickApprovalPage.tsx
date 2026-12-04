import { useState } from "react"
import { useSearchParams, Link } from "react-router-dom"
import { CheckCircle2, XCircle } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useOneClickApproval } from "@/features/public-verify/api/usePublicVerify"
import { normalizeApiError } from "@/core/api/errorHandler"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export default function OneClickApprovalPage() {
  useDocumentTitle("Persetujuan Satu Klik")
  const [params] = useSearchParams()
  const token = params.get("token") ?? ""
  const actionParam = params.get("action") === "reject" ? "reject" : "approve"
  const mutation = useOneClickApproval()
  const [doneMsg, setDoneMsg] = useState<string | null>(null)
  const [errMsg, setErrMsg] = useState<string | null>(null)

  const handleConfirm = async (action: "approve" | "reject") => {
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
            <div className="flex gap-2">
              <Button
                className="flex-1 gap-1.5"
                disabled={mutation.isPending}
                variant={actionParam === "approve" ? "default" : "outline"}
                onClick={() => handleConfirm("approve")}
              >
                <CheckCircle2 className="h-4 w-4" /> Setujui
              </Button>
              <Button
                className="flex-1 gap-1.5"
                disabled={mutation.isPending}
                variant={actionParam === "reject" ? "destructive" : "outline"}
                onClick={() => handleConfirm("reject")}
              >
                <XCircle className="h-4 w-4" /> Tolak
              </Button>
            </div>
          )}

          {errMsg && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {errMsg}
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
