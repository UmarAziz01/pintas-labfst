import { CalendarClock, FlaskConical } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/PageHeader"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export function BookingsListPage() {
  useDocumentTitle("Peminjaman Ruang & Alat")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Peminjaman Ruang & Alat"
        subtitle="Pengajuan peminjaman multi-item anti-bentrok, check-in QR, dan logistik serah terima."
        icon={CalendarClock}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Tiket Peminjaman</CardTitle>
          <CardDescription>Termasuk status serah terima, pengembalian, dan tanggungan alat.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Siap dihubungkan dengan endpoint `/api/v1/bookings`.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function PracticumCatalogPage() {
  useDocumentTitle("Mata Kuliah & Modul Praktikum")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Katalog Praktikum"
        subtitle="Kelola mata kuliah, modul PDF praktikum, dan preset daftar alat standar."
        icon={FlaskConical}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Mata Kuliah & Acara Praktikum</CardTitle>
          <CardDescription>Siap dihubungkan dengan `/api/v1/practicum-courses` & `/practicum-modules`.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Belum ada modul praktikum terdaftar.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
