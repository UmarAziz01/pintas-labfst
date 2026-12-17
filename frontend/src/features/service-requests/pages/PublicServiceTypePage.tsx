import { useState } from "react"
import { Link, useParams } from "react-router-dom"
import { ArrowLeft, Ticket } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PublicRequestIssuedCard } from "@/features/service-requests/components/PublicRequestIssuedCard"
import { PublicServiceRequestForm } from "@/features/service-requests/components/PublicServiceRequestForm"
import { findServiceBySlug } from "@/features/service-requests/data/serviceCatalog"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

/**
 * Halaman form pengajuan per jenis layanan (`/public/requests/:slug`).
 *
 * Tiap layanan punya tautan sendiri supaya pemohon dapat langsung menuju
 * formulir yang tepat tanpa memilih jenis layanan lagi.
 */
export default function PublicServiceTypePage() {
  const { slug } = useParams<{ slug: string }>()
  const entry = findServiceBySlug(slug)
  const [issued, setIssued] = useState<{
    ticket_code: string
    letter_no: string
  } | null>(null)

  useDocumentTitle(entry ? entry.title : "Pengajuan Layanan")

  if (!entry) {
    return (
      <div className="min-h-screen bg-white p-6 md:p-10 dark:bg-zinc-950">
        <div className="mx-auto max-w-3xl space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Layanan tidak ditemukan</CardTitle>
              <CardDescription>
                Tautan pengajuan yang Anda buka tidak terdaftar. Pilih layanan pada daftar di
                bawah.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button render={<Link to="/public/requests" />}>
                <ArrowLeft className="h-4 w-4 mr-1.5" /> Daftar Semua Layanan
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-white p-6 md:p-10 dark:bg-zinc-950">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <PageHeader
            title={entry.title}
            subtitle={entry.description}
            icon={Ticket}
          />
          <Button variant="outline" size="sm" render={<Link to="/public/requests" />}>
            <ArrowLeft className="h-4 w-4 mr-1.5" /> Daftar Layanan
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="w-fit border-emerald-200 bg-emerald-50 text-[11px] uppercase text-emerald-800"
          >
            Akses Publik Tanpa Login
          </Badge>
          <Badge variant="secondary" className="text-[11px]">
            Kode Surat: {entry.code}
            {entry.subType ? ` — ${entry.subType}` : ""}
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            {entry.category === "internal" ? "Internal" : "Eksternal"}
          </Badge>
        </div>

        {issued ? (
          <PublicRequestIssuedCard
            ticketCode={issued.ticket_code}
            letterNo={issued.letter_no}
            onReset={() => setIssued(null)}
          />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Data Pengajuan {entry.title}</CardTitle>
              <CardDescription>
                Isi data pemohon. Nomor surat terbit otomatis setelah pengajuan dikirim.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PublicServiceRequestForm
                onSuccess={setIssued}
                lockedService={{
                  category: entry.category,
                  code: entry.code,
                  subType: entry.subType,
                }}
              />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
