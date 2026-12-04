import { CalendarClock, DoorOpen, FlaskConical, Boxes } from "lucide-react"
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

export function RoomsCatalogPage() {
  useDocumentTitle("Ruang Laboratorium")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Katalog Ruang Laboratorium"
        subtitle="Informasi kapasitas ruang, fasilitas, aturan peminjaman, dan jadwal blokir."
        icon={DoorOpen}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Ruang Lab</CardTitle>
          <CardDescription>Siap dihubungkan dengan endpoint `/api/v1/rooms`.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Belum ada data ruang laboratorium.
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

export function InventoryCatalogPage() {
  useDocumentTitle("Inventaris & Aset Lab")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventaris Aset & Stok"
        subtitle="Pelacakan aset individual ber-QR, barang quantity, dan bahan habis pakai."
        icon={Boxes}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Katalog Barang & Unit Fisik</CardTitle>
          <CardDescription>Siap dihubungkan dengan `/api/v1/assets/items`, `/units`, dan `/stocks`.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Belum ada data inventaris aset.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
