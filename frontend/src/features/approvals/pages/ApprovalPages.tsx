import { CheckSquare, GitBranch } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/PageHeader"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export function ApprovalInboxPage() {
  useDocumentTitle("Kotak Masuk Persetujuan")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Perlu Persetujuan Saya"
        subtitle="Daftar pengajuan surat, peminjaman ruang/alat, dan sertifikat yang menunggu keputusan Anda."
        icon={CheckSquare}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Inbox Tugas Persetujuan</CardTitle>
          <CardDescription>Terhubung ke modul backend approvals.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Belum ada tugas persetujuan tertunda.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function ApprovalFlowsPage() {
  useDocumentTitle("Alur Persetujuan")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Konfigurasi Alur Persetujuan"
        subtitle="Susun template langkah persetujuan berjenjang dan aturan SLA."
        icon={GitBranch}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Template Alur Persetujuan</CardTitle>
          <CardDescription>Dipakai ulang oleh Persuratan, Peminjaman, dan Sertifikat.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Siap dihubungkan dengan endpoint `/api/v1/approval-flows`.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
