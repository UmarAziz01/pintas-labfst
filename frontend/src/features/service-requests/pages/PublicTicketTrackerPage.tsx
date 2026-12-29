import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { ArrowLeft, Search } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PublicTicketTracker } from "@/features/service-requests/components/PublicTicketTracker"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

/**
 * Halaman publik pelacakan tiket.
 *
 * Query `?kode=` dipakai untuk pratinjau otomatis nomor tiket (mis. dari
 * halaman form pengajuan atau tombol "Ajukan Ulang").
 */
export default function PublicTicketTrackerPage() {
  useDocumentTitle("Cek Status Tiket")
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const initialTicket = params.get("kode") ?? ""
  const trackingToken = params.get("token") ?? ""

  return (
    <div className="min-h-screen bg-white p-6 md:p-10 dark:bg-zinc-950">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <PageHeader
            title="Cek Status Pengajuan & Bukti Tiket"
            subtitle="Lacak status tiket pengajuan layanan Lab-FST."
            // icon={Search}
          />
          <Button variant="outline" size="sm" render={<Link to="/" />}>
            <ArrowLeft className="h-4 w-4 mr-1.5" /> Kembali ke Halaman Utama
          </Button>
        </div>

        <Badge
          variant="outline"
          className="w-fit border-teal-200 bg-teal-50 text-[11px] uppercase text-teal-800"
        >
          Portal Publik Pemohon
        </Badge>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lacak Tiket</CardTitle>
            <CardDescription>
              Masukkan nomor tiket beserta nomor surat atau NIM/NIP pemohon
              sebagai verifikasi.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PublicTicketTracker
              initialTicketCode={initialTicket}
              trackingToken={trackingToken}
              onResubmit={(ticketCode, applicantId) =>
                navigate(
                  `/forms?kode=${encodeURIComponent(ticketCode)}&nim=${encodeURIComponent(applicantId)}`,
                )
              }
            />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
