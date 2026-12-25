import { useEffect, useMemo, useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import {
  ArrowLeft,
  Ban,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutList,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PageHeader } from "@/components/PageHeader"
import { PublicEventDialog } from "@/features/public-verify/components/PublicEventDialog"
import {
  usePublicCalendar,
  type PublicCalendarEvent,
} from "@/features/public-verify/api/usePublicVerify"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import { formatDate } from "@/features/service-requests/lib/format"
import {
  addDays,
  addMonths,
  addWeeks,
  BULAN_PENDEK,
  dayLabel,
  endOfMonth,
  isoDate,
  jamEvent,
  monthGrid,
  monthLabel,
  shortDay,
  startOfMonth,
  startOfWeek,
  todayUTC,
  weekDays,
  weekLabel,
} from "@/features/public-verify/lib/calendar"

type ViewMode = "list" | "calendar"
type CalendarScale = "month" | "week" | "day"

const WARNA_CADANG = "#a1a1aa"

function warnaEvent(e: PublicCalendarEvent): string {
  return e.color_hex ?? WARNA_CADANG
}

const VALID_MODES: ViewMode[] = ["calendar", "list"]

function getModeFromHash(hash: string): ViewMode {
  const clean = hash.replace("#", "") as ViewMode
  return VALID_MODES.includes(clean) ? clean : "calendar"
}

export default function PublicCalendarPage() {
  useDocumentTitle("Kalender Publik Lab")

  const location = useLocation()
  const navigate = useNavigate()

  const [mode, setMode] = useState<ViewMode>(() => getModeFromHash(location.hash))

  useEffect(() => {
    setMode(getModeFromHash(location.hash))
  }, [location.hash])

  const handleModeChange = (value: string) => {
    const next = value as ViewMode
    setMode(next)
    navigate({ hash: next }, { replace: true })
  }
  const [scale, setScale] = useState<CalendarScale>("week")
  const [anchor, setAnchor] = useState(() => todayUTC())

  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [detail, setDetail] = useState<PublicCalendarEvent | null>(null)

  const filters = useMemo(() => {
    const out: { room_id?: string; prodi_id?: string; start?: string; end?: string } = {}
    if (from) out.start = from
    if (to) out.end = to
    return out
  }, [from, to])

  // Rentang kalender mengikuti mode tampilan: satu bulan penuh, satu minggu
  // berjalan, atau satu hari — terpisah dari saringan manual List View.
  const calendarFilters = useMemo(() => {
    if (scale === "month") {
      return {
        start: isoDate(startOfMonth(anchor)),
        end: isoDate(endOfMonth(anchor)),
      }
    }
    if (scale === "week") {
      const start = startOfWeek(anchor)
      return { start: isoDate(start), end: isoDate(addDays(start, 6)) }
    }
    const day = isoDate(anchor)
    return { start: day, end: day }
  }, [scale, anchor])

  const calendarQ = usePublicCalendar(filters, { enabled: mode === "list" })
  const listEvents = useMemo(() => calendarQ.data?.events ?? [], [calendarQ.data])

  const gridQ = usePublicCalendar(calendarFilters, { enabled: mode === "calendar" })
  const gridEvents = useMemo(() => gridQ.data?.events ?? [], [gridQ.data])

  // Kelompokkan event per tanggal supaya mudah dipindai.
  const byDate = useMemo(() => {
    const map = new Map<string, PublicCalendarEvent[]>()
    for (const e of listEvents) {
      const list = map.get(e.date) ?? []
      list.push(e)
      map.set(e.date, list)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [listEvents])

  const gridByDate = useMemo(() => {
    const map = new Map<string, PublicCalendarEvent[]>()
    for (const e of gridEvents) {
      const list = map.get(e.date) ?? []
      list.push(e)
      map.set(e.date, list)
    }
    return map
  }, [gridEvents])

  // Legenda kode warna per unit organizer.
  const legend = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>()
    for (const e of [...listEvents, ...gridEvents]) {
      const key = e.org_unit_id || e.org_unit_name || "lainnya"
      if (!map.has(key)) {
        map.set(key, { name: e.org_unit_name ?? "Tanpa unit", color: warnaEvent(e) })
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [listEvents, gridEvents])

  const bulanAnchor = anchor.getUTCMonth()
  const hariIni = isoDate(todayUTC())

  const geser = (arah: -1 | 1) => {
    setAnchor((prev) => {
      if (scale === "month") return addMonths(prev, arah)
      if (scale === "week") return addWeeks(prev, arah)
      return addDays(prev, arah)
    })
  }

  const judulPeriode =
    scale === "month" ? monthLabel(anchor) : scale === "week" ? weekLabel(anchor) : dayLabel(anchor)

  return (
    <div className="min-h-screen w-full bg-white dark:bg-zinc-950 p-4 md:p-6 space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <PageHeader
          title="Kalender Jadwal Laboratorium"
          subtitle="Ketersediaan ruang laboratorium publik dengan kode warna per Program Studi."
        />
        <Button variant="outline" size="sm" render={<Link to="/login" />}>
          <ArrowLeft className="h-4 w-4 mr-1.5" /> Masuk ke Pintas
        </Button>
      </div>

      <Tabs
        value={mode}
        onValueChange={handleModeChange}
        className="w-full gap-4"
      >
        <div className="overflow-x-auto border-b">
          <TabsList variant="underline" className="w-max min-w-full h-auto gap-1">
            <TabsTrigger value="calendar" className="h-auto flex-none gap-1.5 px-3.5 py-2.5">
              <CalendarDays className="h-4 w-4" />
              Calendar View
            </TabsTrigger>
            <TabsTrigger value="list" className="h-auto flex-none gap-1.5 px-3.5 py-2.5">
              <LayoutList className="h-4 w-4" />
              List View
            </TabsTrigger>
            
          </TabsList>
        </div>

        <TabsContent value="list" className="space-y-4">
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
                  <Input
                    id="cal-from"
                    type="date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cal-to">Sampai Tanggal</Label>
                  <Input
                    id="cal-to"
                    type="date"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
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
                  : `Menampilkan ${listEvents.length} jadwal aktif.`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {calendarQ.isError ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Gagal memuat kalender. Coba muat ulang halaman.
                </p>
              ) : listEvents.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Belum ada jadwal pemakaian ruang lab yang dipublikasikan.
                </p>
              ) : (
                <div className="space-y-6">
                  {byDate.map(([date, list]) => (
                    <div key={date} className="space-y-2">
                      <h3 className="text-sm font-semibold">{formatDate(date)}</h3>
                      <div className="overflow-x-auto rounded-lg border">
                        <table className="w-full min-w-[56rem] text-sm">
                          <thead className="bg-muted/50">
                            <tr className="text-left">
                              <th className="px-3 py-2 font-medium">Waktu</th>
                              <th className="px-3 py-2 font-medium">Ruang</th>
                              <th className="px-3 py-2 font-medium">Unit</th>
                              <th className="px-3 py-2 font-medium">Jenis</th>
                              <th className="px-3 py-2 font-medium">Peminjam</th>
                              <th className="px-3 py-2 font-medium">Keperluan</th>
                            </tr>
                          </thead>
                          <tbody>
                            {list.map((e) => (
                              <tr
                                key={`${e.kind}-${e.id}`}
                                className="border-t cursor-pointer hover:bg-muted/40"
                                onClick={() => setDetail(e)}
                              >
                                <td className="whitespace-nowrap px-3 py-2">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                                    {jamEvent(e.start)} – {jamEvent(e.end)}
                                  </span>
                                </td>
                                <td className="px-3 py-2">
                                  <span className="inline-flex items-center gap-2">
                                    <span
                                      aria-hidden="true"
                                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                                      style={{ backgroundColor: warnaEvent(e) }}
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
                                <td className="px-3 py-2 text-xs">
                                  {e.service_label ?? "—"}
                                </td>
                                <td className="px-3 py-2 text-xs">
                                  {e.applicant_name ?? "—"}
                                  {e.applicant_id && (
                                    <span className="block text-muted-foreground">
                                      {e.applicant_id}
                                    </span>
                                  )}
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
        </TabsContent>

        <TabsContent value="calendar" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Kalender</CardTitle>
                  <CardDescription>
                    {scale === "month"
                      ? "Tampilan kalender bulanan."
                      : scale === "week"
                        ? "Tampilan kalender mingguan."
                        : "Tampilan kalender harian."}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => geser(-1)}
                      aria-label="Periode sebelumnya"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setAnchor(todayUTC())}
                    >
                      Hari Ini
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => geser(1)}
                      aria-label="Periode berikutnya"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                  <Button
                    variant={scale === "month" ? "default" : "outline"}
                    size="sm"
                    onClick={() => setScale("month")}
                  >
                    Bulanan
                  </Button>
                  <Button
                    variant={scale === "week" ? "default" : "outline"}
                    size="sm"
                    onClick={() => setScale("week")}
                  >
                    Mingguan
                  </Button>
                  <Button
                    variant={scale === "day" ? "default" : "outline"}
                    size="sm"
                    onClick={() => setScale("day")}
                  >
                    Harian
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm font-semibold">{judulPeriode}</p>

              {gridQ.isError ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Gagal memuat kalender. Coba muat ulang halaman.
                </p>
              ) : scale === "month" ? (
                <div className="space-y-2">
                  <div className="overflow-x-auto pb-2">
                    <div className="min-w-[44rem] space-y-2">
                      <div className="grid grid-cols-7 gap-2 text-center text-xs font-medium text-muted-foreground">
                        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                          <div key={i}>{shortDay(i)}</div>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-2">
                        {monthGrid(anchor).map((d) => {
                          const iso = isoDate(d)
                          const list = gridByDate.get(iso) ?? []
                          const bulanIni = d.getUTCMonth() === bulanAnchor
                          const hariIniCell = iso === hariIni
                          return (
                            <div
                              key={iso}
                              className={`min-h-[7rem] rounded-lg border p-2 text-left align-top ${
                                bulanIni ? "bg-card" : "bg-muted/30"
                              } ${hariIniCell ? "border-primary ring-1 ring-primary/40" : ""}`}
                            >
                              <div
                                className={`text-xs font-semibold ${
                                  bulanIni ? "text-foreground" : "text-muted-foreground"
                                }`}
                              >
                                {d.getUTCDate()}
                              </div>
                              <div className="mt-1 space-y-1">
                                {list.slice(0, 3).map((e) => (
                                  <div
                                    key={`${e.kind}-${e.id}`}
                                    title={`${jamEvent(e.start)} – ${jamEvent(e.end)} · ${
                                      e.room_code
                                    } · ${e.service_label ?? "-"} · ${e.applicant_name ?? "-"} · ${
                                      e.org_unit_name ?? "-"
                                    } · ${e.title}`}
                                    onClick={() => setDetail(e)}
                                    className="truncate rounded px-1.5 py-0.5 text-[11px] font-medium text-white cursor-pointer hover:opacity-80"
                                    style={{ backgroundColor: warnaEvent(e) }}
                                  >
                                    {e.kind === "blocked" ? "Blokir · " : ""}
                                    {jamEvent(e.start)} {e.room_code}
                                    {e.service_label ? ` · ${e.service_label}` : ""}
                                  </div>
                                ))}
                                {list.length > 3 && (
                                  <div className="text-[11px] text-muted-foreground">
                                    +{list.length - 3} lainnya
                                  </div>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              ) : scale === "week" ? (
                <div className="space-y-2">
                  <div className="overflow-x-auto pb-2">
                    <div className="min-w-[56rem] space-y-2">
                      <div className="grid grid-cols-7 gap-2 text-center text-xs font-medium text-muted-foreground">
                        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                          <div key={i}>{shortDay(i)}</div>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-2">
                        {weekDays(anchor).map((d) => {
                          const iso = isoDate(d)
                          const list = gridByDate.get(iso) ?? []
                          return (
                            <div
                              key={iso}
                              className={`min-h-[12rem] rounded-lg border p-2 align-top ${
                                iso === hariIni ? "border-primary ring-1 ring-primary/40" : ""
                              }`}
                            >
                              <div className="text-xs font-semibold">
                                {d.getUTCDate()} {BULAN_PENDEK[d.getUTCMonth()]}
                              </div>
                              <div className="mt-2 space-y-1.5">
                                {list.length === 0 && (
                                  <p className="text-[11px] text-muted-foreground">—</p>
                                )}
                                {list.map((e) => (
                                  <div
                                    key={`${e.kind}-${e.id}`}
                                    onClick={() => setDetail(e)}
                                    className="rounded-md border-l-4 bg-muted/40 p-1.5 cursor-pointer hover:bg-muted/70"
                                    style={{ borderLeftColor: warnaEvent(e) }}
                                  >
                                    <div className="text-[11px] font-semibold">
                                      {jamEvent(e.start)} – {jamEvent(e.end)}
                                    </div>
                                    <div className="text-[11px]">{e.room_code}</div>
                                    {e.service_label && (
                                      <div className="truncate text-[11px] text-muted-foreground">
                                        {e.service_label}
                                      </div>
                                    )}
                                    {e.applicant_name && (
                                      <div className="truncate text-[11px] text-muted-foreground">
                                        {e.applicant_name}
                                      </div>
                                    )}
                                    <div className="truncate text-[11px] text-muted-foreground">
                                      {e.kind === "blocked" ? "Blokir · " : ""}
                                      {e.title}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {(() => {
                    const list = gridByDate.get(isoDate(anchor)) ?? []
                    if (list.length === 0) {
                      return (
                        <p className="py-8 text-center text-sm text-muted-foreground">
                          Tidak ada jadwal pada hari ini.
                        </p>
                      )
                    }
                    return (
                      <div className="overflow-x-auto rounded-lg border">
                        <table className="w-full min-w-[56rem] text-sm">
                          <thead className="bg-muted/50">
                            <tr className="text-left">
                              <th className="px-3 py-2 font-medium">Waktu</th>
                              <th className="px-3 py-2 font-medium">Ruang</th>
                              <th className="px-3 py-2 font-medium">Unit</th>
                              <th className="px-3 py-2 font-medium">Jenis</th>
                              <th className="px-3 py-2 font-medium">Peminjam</th>
                              <th className="px-3 py-2 font-medium">Keperluan</th>
                            </tr>
                          </thead>
                          <tbody>
                            {list.map((e) => (
                              <tr
                                key={`${e.kind}-${e.id}`}
                                className="border-t cursor-pointer hover:bg-muted/40"
                                onClick={() => setDetail(e)}
                              >
                                <td className="whitespace-nowrap px-3 py-2">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                                    {jamEvent(e.start)} – {jamEvent(e.end)}
                                  </span>
                                </td>
                                <td className="px-3 py-2">
                                  <span className="inline-flex items-center gap-2">
                                    <span
                                      aria-hidden="true"
                                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                                      style={{ backgroundColor: warnaEvent(e) }}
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
                                <td className="px-3 py-2 text-xs">
                                  {e.service_label ?? "—"}
                                </td>
                                <td className="px-3 py-2 text-xs">
                                  {e.applicant_name ?? "—"}
                                  {e.applicant_id && (
                                    <span className="block text-muted-foreground">
                                      {e.applicant_id}
                                    </span>
                                  )}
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
                    )
                  })()}
                </div>
              )}

              {legend.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-4">
                  <span className="text-xs font-medium text-muted-foreground">
                    Kode warna unit:
                  </span>
                  {legend.map((item) => (
                    <span
                      key={item.name}
                      className="inline-flex items-center gap-1.5 text-xs"
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.name}
                    </span>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <PublicEventDialog
        event={detail}
        onOpenChange={(open) => {
          if (!open) setDetail(null)
        }}
      />
    </div>
  )
}
