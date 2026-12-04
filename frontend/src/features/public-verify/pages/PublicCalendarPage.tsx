import { Link } from "react-router-dom"
import { Calendar, ArrowLeft } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/PageHeader"
import { usePublicCalendar } from "@/features/public-verify/api/usePublicVerify"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export default function PublicCalendarPage() {
  useDocumentTitle("Kalender Publik Lab")
  const calendarQ = usePublicCalendar()
  const events = calendarQ.data?.events ?? []

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 p-6 md:p-10 max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <PageHeader
          title="Kalender Jadwal Laboratorium"
          subtitle="Ketersediaan ruang laboratorium publik dengan kode warna per Program Studi."
          icon={Calendar}
        />
        <Button variant="outline" size="sm" render={<Link to="/login" />}>
          <ArrowLeft className="h-4 w-4 mr-1.5" /> Masuk ke Pintas
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Jadwal Okupansi Ruang</CardTitle>
          <CardDescription>
            {calendarQ.isLoading
              ? "Memuat jadwal publik..."
              : `Menampilkan ${events.length} jadwal aktif.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              Belum ada jadwal pemakaian ruang lab yang dipublikasikan.
            </p>
          ) : (
            <pre className="text-xs bg-muted p-4 rounded-md overflow-auto">
              {JSON.stringify(events, null, 2)}
            </pre>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
