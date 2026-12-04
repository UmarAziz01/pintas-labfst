import { useParams, Link } from "react-router-dom"
import { ShieldCheck, ArrowLeft } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { useVerifyLetterQr } from "@/features/public-verify/api/usePublicVerify"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export default function VerifyDocumentPage() {
  useDocumentTitle("Verifikasi Dokumen QR")
  const { qrToken = "" } = useParams<{ qrToken: string }>()
  const verifyQ = useVerifyLetterQr(qrToken)

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 flex items-center justify-center p-6">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="flex items-center gap-2 text-primary mb-1">
            <ShieldCheck className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">Pintas QR Verification</span>
          </div>
          <CardTitle>Verifikasi Keaslian Dokumen</CardTitle>
          <CardDescription>Token QR: {qrToken || "-"}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {verifyQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Memeriksa keaslian dokumen...</p>
          ) : (
            <div className="flex items-center justify-between border rounded-lg p-3">
              <span className="text-sm font-medium">Status Verifikasi</span>
              <StatusBadge status={verifyQ.data?.verified ? "approved" : "pending"} />
            </div>
          )}
          <Button variant="outline" className="w-full" render={<Link to="/login" />}>
            <ArrowLeft className="h-4 w-4 mr-1.5" /> Kembali ke Halaman Masuk
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
