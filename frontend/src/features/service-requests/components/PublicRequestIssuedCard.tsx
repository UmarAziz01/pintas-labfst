import { Link } from "react-router-dom"
import { CheckCircle2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

/**
 * Kartu hasil pengajuan yang berhasil — dipakai bersama oleh form gabungan
 * dan halaman per layanan.
 */
export function PublicRequestIssuedCard({
  ticketCode,
  letterNo,
  onReset,
}: {
  ticketCode: string
  letterNo: string
  onReset?: () => void
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          Pengajuan diterima &amp; bukti tiket terbit
        </CardTitle>
        <CardDescription>
          Simpan nomor tiket dan nomor surat berikut — keduanya diperlukan untuk melacak status
          pengajuan.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border bg-muted/30 p-3">
            <div className="text-[11px] text-muted-foreground">Nomor Tiket</div>
            <div className="mt-0.5 font-mono text-sm font-bold">{ticketCode}</div>
          </div>
          <div className="rounded-xl border bg-muted/30 p-3">
            <div className="text-[11px] text-muted-foreground">Nomor Surat</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-teal-800">{letterNo}</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button render={<Link to={`/public/track?kode=${encodeURIComponent(ticketCode)}`} />}>
            Lacak Status Pengajuan
          </Button>
          {onReset && (
            <Button variant="outline" onClick={onReset}>
              Ajukan Pengajuan Lain
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
