import { FileText, FilePlus2, Settings2 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/PageHeader"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export function LettersListPage() {
  useDocumentTitle("Daftar Persuratan")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Persuratan Laboratorium"
        subtitle="Kelola pengajuan surat izin penelitian, praktikum, lembur, bebas lab, dan Form F-06."
        icon={FileText}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Surat</CardTitle>
          <CardDescription>Menampilkan surat masuk, keluar, dan pengajuan Anda.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Siap dihubungkan dengan endpoint `/api/v1/letters`.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function LetterCreatePage() {
  useDocumentTitle("Buat Pengajuan Surat")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Ajukan Surat Baru"
        subtitle="Pilih jenis surat dan lengkapi formulir dinamis."
        icon={FilePlus2}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Formulir Pengajuan Surat</CardTitle>
          <CardDescription>Mendukung validasi luaran penelitian dan tanggungan alat.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            DynamicFormRenderer siap dirender dari `letter_type_versions.form_schema`.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function LetterAdminConfigPage() {
  useDocumentTitle("Konfigurasi Persuratan")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Konfigurasi Surat & Penomoran"
        subtitle="Atur kop surat, pola nomor otomatis, dan versi template HTML."
        icon={Settings2}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Master Jenis Surat & Kop</CardTitle>
          <CardDescription>Format nomor dinamis: `{"{{SEQ}}/{{DOC_CODE}}/{{UNIT_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}"}`.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Siap dihubungkan dengan `/api/v1/letter-types`, `/letterheads`, dan `/number-formats`.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
