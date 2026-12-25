import { Link, useParams } from "react-router-dom"
import { ShieldCheck, ShieldX, ShieldAlert, ArrowLeft, QrCode } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useVerifyLetterQr } from "@/features/public-verify/api/usePublicVerify"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import { formatDate, formatDateTime } from "@/features/service-requests/lib/format"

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
    ["Tanggal Terbit", formatDate(data?.issued_date)],
    ["Penerbit", data?.issuing_organisation],
  ]
  if (data?.revoked) {
    rows.push(["Tanggal Dicabut", formatDateTime(data.revoked_at)])
    rows.push(["Alasan Dicabut", data.revocation_reason])
  }

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 px-4 py-6 sm:p-6 md:p-10 flex items-center justify-center">
      <Card className="w-full max-w-lg min-w-0">
        <CardHeader className="min-w-0">
          <div className="flex items-center gap-2 text-primary mb-1">
            <ShieldCheck className="h-5 w-5 shrink-0" />
            <span className="text-xs font-semibold uppercase tracking-wider break-words">
              Pintas QR Verification
            </span>
          </div>
          <CardTitle className="leading-snug break-words">Verifikasi Keaslian Dokumen</CardTitle>
          <CardDescription className="flex items-start gap-1.5 min-w-0">
            <QrCode className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span className="min-w-0 break-all font-mono text-xs leading-relaxed">
              Token QR: {qrToken || "-"}
            </span>
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 min-w-0">
          {verifyQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Memeriksa keaslian dokumen...</p>
          ) : verifyQ.isError ? (
            <p className="text-sm text-muted-foreground leading-relaxed break-words">
              Gagal menghubungi server verifikasi. Coba muat ulang halaman.
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="text-sm font-medium">Status Verifikasi</span>
                <Badge
                  variant="secondary"
                  className={`h-auto max-w-full whitespace-normal py-1 text-left leading-snug ${VERDICT[verdict].className}`}
                >
                  <Icon className="h-3.5 w-3.5 mr-1 shrink-0" />
                  <span className="break-words">{VERDICT[verdict].label}</span>
                </Badge>
              </div>

              {data?.message && (
                <p className="text-sm text-muted-foreground leading-relaxed break-words">
                  {data.message}
                </p>
              )}

              {/* Di mobile: label di atas, nilai di bawah. Di sm ke atas: dua kolom. */}
              <dl className="grid grid-cols-1 gap-x-3 gap-y-3 text-sm sm:grid-cols-[7.5rem_1fr] sm:gap-y-1.5">
                {rows.map(([label, value]) => (
                  <div
                    key={label}
                    className="grid grid-cols-1 gap-0.5 border-b border-border/60 pb-2 last:border-b-0 sm:contents sm:border-0 sm:pb-0"
                  >
                    <dt className="text-muted-foreground break-words">{label}</dt>
                    <dd className="min-w-0 break-words [overflow-wrap:anywhere] font-medium sm:font-normal">
                      {value || "-"}
                    </dd>
                  </div>
                ))}
              </dl>

              {data?.file_hash ? (
                <div className="rounded-lg border p-3">
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Sidik Jari Dokumen (SHA-256)
                  </p>
                  <p className="break-all font-mono text-[11px] leading-relaxed">
                    {data.file_hash}
                  </p>
                </div>
              ) : null}

              {data?.tte_signatures?.length ? (
                <div className="rounded-lg border p-3">
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Riwayat Tanda Tangan Elektronik
                  </p>
                  <ul className="space-y-1 text-sm">
                    {data.tte_signatures.map((signature, index) => (
                      <li key={`${signature.slot}-${index}`} className="leading-relaxed">
                        <span className="font-medium">{signature.name || signature.slot}</span>
                        {signature.identifier ? (
                          <span className="text-muted-foreground"> — {signature.identifier}</span>
                        ) : null}
                        {signature.anchor ? (
                          <span className="block break-all font-mono text-[11px] text-muted-foreground">
                            anchor: {signature.anchor}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {data?.approval_logs?.length ? (
                <div className="rounded-lg border p-3">
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Riwayat Persetujuan
                  </p>
                  <ul className="space-y-1 text-sm">
                    {data.approval_logs.map((log, index) => (
                      <li key={`${log.approver_id ?? "unknown"}-${index}`} className="leading-relaxed">
                        <Badge variant="outline" className="mr-1.5 text-[10px]">
                          {log.action}
                        </Badge>
                        <span className="font-mono text-xs">{log.role_level || "-"}</span>
                        {log.approved_at ? (
                          <span className="text-muted-foreground"> — {formatDateTime(log.approved_at)}</span>
                        ) : null}
                        {log.catatan ? (
                          <span className="block text-xs text-muted-foreground">{log.catatan}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {data?.attachments?.length ? (
                <div className="rounded-lg border p-3">
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Lampiran (Sidik Jari SHA-256)
                  </p>
                  <ul className="space-y-1 text-sm">
                    {data.attachments.map((attachment, index) => (
                      <li key={`${attachment.filename}-${index}`} className="leading-relaxed">
                        <span className="font-medium break-words">{attachment.filename}</span>
                        {attachment.file_hash ? (
                          <span className="block break-all font-mono text-[11px] text-muted-foreground">
                            {attachment.file_hash}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <p className="text-xs text-muted-foreground leading-relaxed break-words">
                Hasil ini dihasilkan otomatis dari token QR pada surat. Validitas dokumen
                tetap mengikuti keputusan Issuing Organization.
              </p>
            </>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="outline"
              className="h-auto min-h-10 w-full whitespace-normal py-2 text-center sm:flex-1"
              render={<Link to="/verify" />}
            >
              <QrCode className="h-4 w-4 mr-1.5 shrink-0" />
              <span>Cek Surat Lain</span>
            </Button>
            <Button
              variant="ghost"
              className="h-auto min-h-10 w-full whitespace-normal py-2 text-center sm:flex-1"
              render={<Link to="/" />}
            >
              <ArrowLeft className="h-4 w-4 mr-1.5 shrink-0" />
              <span>Kembali ke Halaman Utama</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}