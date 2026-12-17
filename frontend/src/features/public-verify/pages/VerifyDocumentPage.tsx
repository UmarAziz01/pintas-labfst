import { Link, useParams } from "react-router-dom"
import { ShieldCheck, ShieldX, ShieldAlert, ArrowLeft, QrCode } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useVerifyLetterQr } from "@/features/public-verify/api/usePublicVerify"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

type Verdict = "valid" | "revoked" | "pending" | "missing"

const VERDICT: Record<Verdict, { label: string; icon: typeof ShieldCheck; className: string }> = {
  valid: {
    label: "Surat Asli & Berlaku",
    icon: ShieldCheck,
    className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  revoked: {
    label: "Surat Dicabut",
    icon: ShieldX,
    className: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300",
  },
  pending: {
    label: "Belum Diterbitkan",
    icon: ShieldAlert,
    className: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
  missing: {
    label: "Surat Tidak Ditemukan",
    icon: ShieldX,
    className: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300",
  },
}

function resolveVerdict(data: {
  found?: boolean
  revoked?: boolean
  verified?: boolean
} | undefined): Verdict {
  if (!data?.found) return "missing"
  if (data.revoked) return "revoked"
  if (data.verified) return "valid"
  return "pending"
}

export default function VerifyDocumentPage() {
  useDocumentTitle("Verifikasi Dokumen QR")
  const { qrToken = "" } = useParams<{ qrToken: string }>()
  const verifyQ = useVerifyLetterQr(qrToken)
  const data = verifyQ.data
  const verdict = resolveVerdict(data)
  const Icon = VERDICT[verdict].icon

  const rows: Array<[string, string | null | undefined]> = [
    ["Nomor Surat", data?.letter_no],
    ["Kode Dokumen", data?.doc_code],
    ["Jenis Surat", data?.letter_type_code],
    ["Judul", data?.subject],
    ["Tanggal Terbit", data?.issued_date],
    ["Penerbit", data?.issuing_organisation],
  ]
  if (data?.revoked) {
    rows.push(["Tanggal Dicabut", data.revoked_at])
    rows.push(["Alasan Dicabut", data.revocation_reason])
  }

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 p-6 md:p-10 flex items-center justify-center">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="flex items-center gap-2 text-primary mb-1">
            <ShieldCheck className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Pintas QR Verification
            </span>
          </div>
          <CardTitle>Verifikasi Keaslian Dokumen</CardTitle>
          <CardDescription className="flex items-center gap-1.5 break-all">
            <QrCode className="h-3.5 w-3.5 shrink-0" />
            Token QR: {qrToken || "-"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {verifyQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Memeriksa keaslian dokumen...</p>
          ) : verifyQ.isError ? (
            <p className="text-sm text-muted-foreground">
              Gagal menghubungi server verifikasi. Coba muat ulang halaman.
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 border rounded-lg p-3">
                <span className="text-sm font-medium">Status Verifikasi</span>
                <Badge variant="secondary" className={VERDICT[verdict].className}>
                  <Icon className="h-3.5 w-3.5 mr-1" />
                  {VERDICT[verdict].label}
                </Badge>
              </div>

              <p className="text-sm text-muted-foreground">{data?.message}</p>

              <dl className="grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-1.5 text-sm">
                {rows.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="break-words">{value || "-"}</dd>
                  </div>
                ))}
              </dl>

              <p className="text-xs text-muted-foreground leading-relaxed">
                Hasil ini dihasilkan otomatis dari token QR pada surat. Validitas dokumen
                tetap mengikuti keputusan Issuing Organization.
              </p>
            </>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <Button variant="outline" className="flex-1" render={<Link to="/verify" />}>
              <QrCode className="h-4 w-4 mr-1.5" /> Cek Surat Lain
            </Button>
            <Button variant="ghost" className="flex-1" render={<Link to="/" />}>
              <ArrowLeft className="h-4 w-4 mr-1.5" /> Kembali ke Beranda
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
