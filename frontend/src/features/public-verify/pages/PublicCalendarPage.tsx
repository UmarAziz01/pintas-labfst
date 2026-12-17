import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Calendar, ArrowLeft, Ban, Clock } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/PageHeader"
import {
  usePublicCalendar,
  type PublicCalendarEvent,
} from "@/features/public-verify/api/usePublicVerify"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

/** Format jam dari ISO string. */
function formatTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "-"
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
}

/** Format tanggal panjang Bahasa Indonesia. */
function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "-"
  return d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
}

export default function PublicCalendarPage() {
  useDocumentTitle("Kalender Publik Lab")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")

  const filters = useMemo(() => {
    const out: { room_id?: string; prodi_id?: string; start?: string; end?: string } = {}
    if (from) out.start = from
    if (to) out.end = to
    return out
  }, [from, to])

  const calendarQ = usePublicCalendar(filters)
  const events = useMemo(() => calendarQ.data?.events ?? [], [calendarQ.data])

  // Kelompokkan event per tanggal supaya mudah dipindai.
  const byDate = useMemo(() => {
    const map = new Map<string, PublicCalendarEvent[]>()
    for (const e of events) {
      const list = map.get(e.date) ?? []
      list.push(e)
      map.set(e.date, list)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [events])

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
          <CardTitle className="text-base">Saring Rentang Tanggal</CardTitle>
          <CardDescription>
            Kosongkan bila ingin melihat jadwal dua minggu ke depan.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="cal-from">Dari Tanggal</Label>
              <Input id="cal-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cal-to">Sampai Tanggal</Label>
              <Input id="cal-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <div className="flex items-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFrom("")
                  setTo("")
                }}
                disabled={!from && !to}
              >
                Reset Saringan
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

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
          {calendarQ.isError ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Gagal memuat kalender. Coba muat ulang halaman.
            </p>
          ) : events.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Belum ada jadwal pemakaian ruang lab yang dipublikasikan.
            </p>
          ) : (
            <div className="space-y-6">
              {byDate.map(([date, list]) => (
                <div key={date} className="space-y-2">
                  <h3 className="text-sm font-semibold">{formatDate(date)}</h3>
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full min-w-[40rem] text-sm">
                      <thead className="bg-muted/50">
                        <tr className="text-left">
                          <th className="px-3 py-2 font-medium">Waktu</th>
                          <th className="px-3 py-2 font-medium">Ruang</th>
                          <th className="px-3 py-2 font-medium">Unit</th>
                          <th className="px-3 py-2 font-medium">Keperluan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.map((e) => (
                          <tr key={`${e.kind}-${e.id}`} className="border-t">
                            <td className="whitespace-nowrap px-3 py-2">
                              <span className="inline-flex items-center gap-1.5">
                                <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                                {formatTime(e.start)} – {formatTime(e.end)}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              <span className="inline-flex items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: e.color_hex ?? "#a1a1aa" }}
                                />
                                <span>
                                  <span className="font-medium">{e.room_code}</span>
                                  <span className="block text-xs text-muted-foreground">
                                    {e.room_name}
                                  </span>
                                </span>
                              </span>
                            </td>
                            <td className="px-3 py-2 text-xs text-muted-foreground">
                              {e.org_unit_name ?? "—"}
                            </td>
                            <td className="px-3 py-2">
                              {e.kind === "blocked" ? (
                                <Badge variant="outline" className="gap-1">
                                  <Ban className="h-3 w-3" />
                                  {e.title}
                                </Badge>
                              ) : (
                                e.title
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
