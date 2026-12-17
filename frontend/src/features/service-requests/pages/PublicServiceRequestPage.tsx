import { useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { ArrowRight, Ticket } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PublicRequestIssuedCard } from "@/features/service-requests/components/PublicRequestIssuedCard"
import { PublicServiceRequestForm } from "@/features/service-requests/components/PublicServiceRequestForm"
import { usePublicPrefill } from "@/features/service-requests/api/useServiceRequests"
import { SERVICE_CATALOG } from "@/features/service-requests/data/serviceCatalog"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

/**
 * Halaman publik form pengajuan layanan.
 *
 * Berada di luar area admin — dapat diakses tanpa login dan menjadi tujuan
 * tombol "Ajukan Layanan" pada landing page.
 *
 * Halaman ini menyediakan dua cara: form gabungan (pilih jenis layanan
 * sendiri) dan tautan per layanan di bawahnya.
 */
export default function PublicServiceRequestPage() {
  useDocumentTitle("Pengajuan Layanan")
  const [params] = useSearchParams()
  const [issued, setIssued] = useState<{
    ticket_code: string
    letter_no: string
  } | null>(null)

  // Mode "Ajukan Ulang" — data tiket lama disalin ke form.
  const resubmitTicket = params.get("kode")
  const resubmitNim = params.get("nim")
  const prefillQ = usePublicPrefill(resubmitTicket, resubmitNim)

  const internal = SERVICE_CATALOG.filter((s) => s.category === "internal")
  const external = SERVICE_CATALOG.filter((s) => s.category === "external")

  return (
    <div className="min-h-screen bg-white p-6 md:p-10 dark:bg-zinc-950">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <PageHeader
            title="Form Pengajuan Layanan Lab-FST"
            subtitle="Ajukan penggunaan ruang, alat, atau laboratorium tanpa perlu login."
            icon={Ticket}
          />
          <Button variant="outline" size="sm" render={<Link to="/" />}>
            Kembali ke Beranda
          </Button>
        </div>

        <Badge
          variant="outline"
          className="w-fit border-emerald-200 bg-emerald-50 text-[11px] uppercase text-emerald-800"
        >
          Akses Publik Tanpa Login
        </Badge>

        {issued ? (
          <PublicRequestIssuedCard
            ticketCode={issued.ticket_code}
            letterNo={issued.letter_no}
            onReset={() => setIssued(null)}
          />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Data Pengajuan</CardTitle>
              <CardDescription>
                {prefillQ.data
                  ? "Data pengajuan lama disalin ke form — perbarui bagian yang perlu diubah lalu kirim ulang."
                  : "Isi data pemohon dan jenis layanan. Nomor surat terbit otomatis setelah pengajuan dikirim."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PublicServiceRequestForm onSuccess={setIssued} prefill={prefillQ.data} />
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Form Pengajuan per Layanan</CardTitle>
            <CardDescription>
              Pilih jenis layanan untuk membuka halaman pengajuan khusus layanan tersebut.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                Layanan Internal
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {internal.map((entry) => (
                  <Link
                    key={entry.slug}
                    to={`/public/requests/${entry.slug}`}
                    className="group flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 text-xs transition-colors hover:border-primary/40 hover:bg-accent"
                  >
                    <span className="font-medium">{entry.title}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary" />
                  </Link>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                Layanan Eksternal
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {external.map((entry) => (
                  <Link
                    key={entry.slug}
                    to={`/public/requests/${entry.slug}`}
                    className="group flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 text-xs transition-colors hover:border-primary/40 hover:bg-accent"
                  >
                    <span className="font-medium">{entry.title}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary" />
                  </Link>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
