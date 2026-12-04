import { useState } from "react"
import {
  Search,
  Users,
  Activity,
  FileText,
  CalendarCheck,
  TrendingUp,
  RotateCcw,
  ZoomIn,
  Info,
  ShieldCheck,
  Server,
  Zap,
  Grid,
} from "lucide-react"
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Brush,
  ReferenceArea,
  ComposedChart,
  Line,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  RadialBarChart,
  RadialBar,
  ScatterChart,
  Scatter,
  ZAxis,
} from "recharts"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { useLanguage } from "@/components/language-provider"

// --------------------------------------------------------------------------
// 1. DATASET HISTORIS & METRIKS
// --------------------------------------------------------------------------

const ENTERPRISE_TRAFFIC_DATA = [
  { index: 1, date: "01 Sep", requests: 1240, activeUsers: 380, latency: 28 },
  { index: 2, date: "02 Sep", requests: 1890, activeUsers: 510, latency: 32 },
  { index: 3, date: "03 Sep", requests: 2390, activeUsers: 640, latency: 35 },
  { index: 4, date: "04 Sep", requests: 2780, activeUsers: 720, latency: 40 },
  { index: 5, date: "05 Sep", requests: 1890, activeUsers: 480, latency: 25 },
  { index: 6, date: "06 Sep", requests: 3490, activeUsers: 890, latency: 45 },
  { index: 7, date: "07 Sep", requests: 4120, activeUsers: 990, latency: 48 },
  { index: 8, date: "08 Sep", requests: 3890, activeUsers: 950, latency: 42 },
  { index: 9, date: "09 Sep", requests: 4520, activeUsers: 1120, latency: 52 },
  { index: 10, date: "10 Sep", requests: 5200, activeUsers: 1300, latency: 60 },
  { index: 11, date: "11 Sep", requests: 4800, activeUsers: 1210, latency: 54 },
  { index: 12, date: "12 Sep", requests: 2900, activeUsers: 680, latency: 30 },
  { index: 13, date: "13 Sep", requests: 2400, activeUsers: 590, latency: 28 },
  { index: 14, date: "14 Sep", requests: 4600, activeUsers: 1180, latency: 50 },
  { index: 15, date: "15 Sep", requests: 5100, activeUsers: 1250, latency: 55 },
  { index: 16, date: "16 Sep", requests: 5800, activeUsers: 1420, latency: 65 },
  { index: 17, date: "17 Sep", requests: 6200, activeUsers: 1510, latency: 68 },
  { index: 18, date: "18 Sep", requests: 5900, activeUsers: 1480, latency: 62 },
  { index: 19, date: "19 Sep", requests: 3200, activeUsers: 740, latency: 34 },
  { index: 20, date: "20 Sep", requests: 2800, activeUsers: 620, latency: 29 },
  { index: 21, date: "21 Sep", requests: 6400, activeUsers: 1600, latency: 72 },
  { index: 22, date: "22 Sep", requests: 7100, activeUsers: 1750, latency: 78 },
  { index: 23, date: "23 Sep", requests: 6900, activeUsers: 1690, latency: 74 },
  { index: 24, date: "24 Sep", requests: 7500, activeUsers: 1820, latency: 80 },
]

const LAB_UTILIZATION_DATA = [
  { day: "Senin", labSI: 9, labKomputasi: 7, labJaringan: 5 },
  { day: "Selasa", labSI: 11, labKomputasi: 8, labJaringan: 6 },
  { day: "Rabu", labSI: 12, labKomputasi: 10, labJaringan: 8 },
  { day: "Kamis", labSI: 10, labKomputasi: 9, labJaringan: 7 },
  { day: "Jumat", labSI: 8, labKomputasi: 6, labJaringan: 5 },
  { day: "Sabtu", labSI: 4, labKomputasi: 3, labJaringan: 2 },
]

const ROLE_DATA = [
  { id: "mhs", name: "Mahasiswa", value: 850, color: "#2563eb" },
  { id: "dsn", name: "Dosen", value: 120, color: "#10b981" },
  { id: "lbr", name: "Laboran", value: 45, color: "#f59e0b" },
  { id: "adm", name: "Super Admin", value: 15, color: "#8b5cf6" },
]

// Data Composed Chart (Volume vs Error Rate)
const COMPOSED_DATA = [
  { hour: "08:00", hits: 450, errorRate: 0.8 },
  { hour: "10:00", hits: 1280, errorRate: 1.4 },
  { hour: "12:00", hits: 980, errorRate: 0.5 },
  { hour: "14:00", hits: 1650, errorRate: 2.1 },
  { hour: "16:00", hits: 1120, errorRate: 1.1 },
  { hour: "18:00", hits: 620, errorRate: 0.3 },
  { hour: "20:00", hits: 390, errorRate: 0.2 },
]

// Data Radar Chart (Kesiapan 5 Dimensi Sistem)
const RADAR_DATA = [
  { metric: "Keamanan SSO", score: 95, target: 90 },
  { metric: "Server Uptime", score: 98, target: 95 },
  { metric: "Kapasitas Node", score: 82, target: 80 },
  { metric: "Okupansi Lab", score: 78, target: 75 },
  { metric: "Toleransi Latensi", score: 88, target: 85 },
]

// Data Radial Bar Chart (Resource Meter / Gauge)
const RESOURCE_USAGE_DATA = [
  { name: "Storage NVMe", usage: 45, fill: "#10b981" },
  { name: "DB Connections", usage: 62, fill: "#f59e0b" },
  { name: "Node RAM", usage: 74, fill: "var(--theme-primary, #2563eb)" },
  { name: "CPU Cluster", usage: 86, fill: "#ef4444" },
]

// Data Scatter Plot (Anomali Latensi)
const LATENCY_SCATTER_DATA = [
  { hour: 8.2, latency: 24, size: 20 },
  { hour: 9.1, latency: 35, size: 30 },
  { hour: 10.4, latency: 120, size: 70 }, // Spike Anomali
  { hour: 11.0, latency: 42, size: 40 },
  { hour: 12.3, latency: 29, size: 25 },
  { hour: 13.8, latency: 38, size: 35 },
  { hour: 14.5, latency: 145, size: 85 }, // Spike Anomali
  { hour: 15.2, latency: 50, size: 45 },
  { hour: 16.9, latency: 34, size: 28 },
  { hour: 18.0, latency: 22, size: 15 },
]

// Data Matriks Heatmap Mingguan (7 Hari x 6 Blok Jam)
const HEATMAP_DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"]
const HEATMAP_HOURS = ["08-10", "10-12", "12-14", "14-16", "16-18", "18-20"]
const HEATMAP_MATRIX = [
  [3, 8, 4, 9, 6, 2], // Sen
  [4, 9, 5, 8, 7, 3], // Sel
  [5, 10, 6, 10, 8, 4], // Rab (Peak)
  [4, 8, 5, 9, 7, 3], // Kam
  [3, 7, 4, 8, 5, 2], // Jum
  [1, 3, 2, 4, 3, 1], // Sab
  [0, 1, 1, 2, 1, 0], // Min
]

// --------------------------------------------------------------------------
// 2. TOOLTIP HELPER
// --------------------------------------------------------------------------
function CustomTooltip({ active, payload, label }: any) {
  if (active && payload && payload.length) {
    return (
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md p-3 shadow-xl text-xs min-w-[170px]">
        <p className="font-semibold text-zinc-900 dark:text-zinc-100 mb-2 border-b border-zinc-100 dark:border-zinc-800 pb-1 flex justify-between">
          <span>{label}</span>
          <span className="text-[10px] text-muted-foreground font-normal">Audit Data</span>
        </p>
        <div className="space-y-1.5">
          {payload.map((entry: any, idx: number) => (
            <div key={`entry-${idx}`} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color || entry.fill }} />
                {entry.name}:
              </span>
              <span className="font-bold font-mono text-zinc-900 dark:text-zinc-100">
                {typeof entry.value === "number" ? entry.value.toLocaleString() : entry.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    )
  }
  return null
}

export default function DashboardPage() {
  const { t } = useLanguage()
  const [searchQuery, setSearchQuery] = useState("")

  // --- STATE ZOOM & BRUSH (Area Chart) ---
  const [zoomLeft, setZoomLeft] = useState<string | null>(null)
  const [zoomRight, setZoomRight] = useState<string | null>(null)
  const [refAreaLeft, setRefAreaLeft] = useState<string | null>(null)
  const [refAreaRight, setRefAreaRight] = useState<string | null>(null)

  // --- STATE TOGGLE LEGEND ---
  const [seriesVisibility, setSeriesVisibility] = useState({
    requests: true,
    activeUsers: true,
    latency: true,
  })

  const [labVisibility, setLabVisibility] = useState({
    labSI: true,
    labKomputasi: true,
    labJaringan: true,
  })

  const [hiddenRoles, setHiddenRoles] = useState<string[]>([])

  // Handler Zoom Drag
  const handleZoom = () => {
    if (!refAreaLeft || !refAreaRight || refAreaLeft === refAreaRight) {
      setRefAreaLeft(null)
      setRefAreaRight(null)
      return
    }

    let left: string = refAreaLeft
    let right: string = refAreaRight

    const indexLeft = ENTERPRISE_TRAFFIC_DATA.findIndex((d) => d.date === left)
    const indexRight = ENTERPRISE_TRAFFIC_DATA.findIndex((d) => d.date === right)

    if (indexLeft > indexRight) {
      const temp = left
      left = right
      right = temp
    }

    setZoomLeft(left)
    setZoomRight(right)
    setRefAreaLeft(null)
    setRefAreaRight(null)
  }

  const handleZoomReset = () => {
    setZoomLeft(null)
    setZoomRight(null)
    setRefAreaLeft(null)
    setRefAreaRight(null)
  }

  const getVisibleData = () => {
    if (typeof zoomLeft !== "string" || typeof zoomRight !== "string") {
      return ENTERPRISE_TRAFFIC_DATA
    }
    const startIdx = ENTERPRISE_TRAFFIC_DATA.findIndex((d) => d.date === zoomLeft)
    const endIdx = ENTERPRISE_TRAFFIC_DATA.findIndex((d) => d.date === zoomRight)
    if (startIdx === -1 || endIdx === -1) return ENTERPRISE_TRAFFIC_DATA
    return ENTERPRISE_TRAFFIC_DATA.slice(startIdx, endIdx + 1)
  }

  const visibleTrafficData = getVisibleData()
  const filteredRoleData = ROLE_DATA.filter((r) => !hiddenRoles.includes(r.name))

  return (
    <div className="flex flex-col gap-6 pb-12">
      {/* ------------------------------------------------------------- */}
      {/* HEADER & SEARCH BAR */}
      {/* ------------------------------------------------------------- */}
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-2">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink href="/dashboard">One Gate</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{t("dashboard") || "Dashboard"}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>

          <div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              Enterprise Telemetry & Analytics
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
              Konsol monitoring operasional multi-dimensi, beban jaringan, dan utilisasi resource lab terpusat.
            </p>
          </div>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 dark:text-zinc-500 pointer-events-none" />
          <Input
            type="search"
            placeholder="Cari indikator atau modul..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
          />
        </div>
      </header>

      {/* ------------------------------------------------------------- */}
      {/* KPI METRIC CARDS */}
      {/* ------------------------------------------------------------- */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { title: "Total Pengguna Portal", value: "1,248", desc: "+12% dari bulan lalu", icon: Users },
          { title: "Kesehatan Gateway Node", value: "99.98%", desc: "8 / 8 Node Normal", icon: Activity },
          { title: "Reservasi Lab Terjadwal", value: "64 Jam", desc: "78% Kapasitas Terpakai", icon: CalendarCheck },
          { title: "Hit Autentikasi SSO", value: "72.4k", desc: "Rata-rata 48ms Latency", icon: FileText },
        ].map((item, idx) => {
          const Icon = item.icon
          return (
            <div
              key={idx}
              className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                  {item.title}
                </span>
                <div
                  className="h-8 w-8 rounded-lg flex items-center justify-center"
                  style={{
                    backgroundColor: "color-mix(in srgb, var(--theme-primary, #2563eb) 12%, transparent)",
                    color: "var(--theme-primary, #2563eb)",
                  }}
                >
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                  {item.value}
                </div>
                <div className="mt-1 flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <TrendingUp className="h-3 w-3" />
                  <span>{item.desc}</span>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 1. AREA CHART: DRAG-TO-ZOOM + TIMELINE BRUSH */}
      {/* ------------------------------------------------------------- */}
      <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-zinc-100 dark:border-zinc-800/80 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Trafik Permintaan & Beban Jaringan (Granular 24-Hari)
              </h2>
              {zoomLeft && (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 font-medium border border-amber-500/20">
                  <ZoomIn className="h-3 w-3" /> Zoomed ({zoomLeft} - {zoomRight})
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 flex items-center gap-1">
              <Info className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
              <span>
                <strong>Interaktif:</strong> Klik & seret mouse pada area grafik untuk zoom-in rentang tanggal tertentu.
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSeriesVisibility((p) => ({ ...p, requests: !p.requests }))}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-all ${
                seriesVisibility.requests
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-zinc-200 dark:border-zinc-800 opacity-40 line-through text-zinc-500"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-[var(--theme-primary,#2563eb)]" />
              <span>API Requests</span>
            </button>

            <button
              type="button"
              onClick={() => setSeriesVisibility((p) => ({ ...p, activeUsers: !p.activeUsers }))}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-all ${
                seriesVisibility.activeUsers
                  ? "border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "border-zinc-200 dark:border-zinc-800 opacity-40 line-through text-zinc-500"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>Active Users</span>
            </button>

            <button
              type="button"
              onClick={() => setSeriesVisibility((p) => ({ ...p, latency: !p.latency }))}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-all ${
                seriesVisibility.latency
                  ? "border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  : "border-zinc-200 dark:border-zinc-800 opacity-40 line-through text-zinc-500"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              <span>Latency (ms)</span>
            </button>

            {zoomLeft && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleZoomReset}
                className="h-7 text-xs gap-1 border-dashed text-zinc-700 dark:text-zinc-300"
              >
                <RotateCcw className="h-3 w-3" /> Reset Zoom
              </Button>
            )}
          </div>
        </div>

        <div className="h-[320px] w-full select-none">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={visibleTrafficData}
              margin={{ top: 10, right: 15, left: -15, bottom: 0 }}
              onMouseDown={(e) => {
                if (e && typeof e.activeLabel === "string") setRefAreaLeft(e.activeLabel)
              }}
              onMouseMove={(e) => {
                if (refAreaLeft && e && typeof e.activeLabel === "string") setRefAreaRight(e.activeLabel)
              }}
              onMouseUp={handleZoom}
            >
              <defs>
                <linearGradient id="gradRequests" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--theme-primary, #2563eb)" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="var(--theme-primary, #2563eb)" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="gradUsers" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" opacity={0.15} vertical={false} />
              <XAxis dataKey="date" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={(val) => `${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`}
              />
              <Tooltip content={<CustomTooltip />} />

              {seriesVisibility.requests && (
                <Area
                  type="monotone"
                  dataKey="requests"
                  name="Requests (Hit)"
                  stroke="var(--theme-primary, #2563eb)"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#gradRequests)"
                />
              )}
              {seriesVisibility.activeUsers && (
                <Area
                  type="monotone"
                  dataKey="activeUsers"
                  name="Active Users"
                  stroke="#10b981"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#gradUsers)"
                />
              )}
              {seriesVisibility.latency && (
                <Area
                  type="monotone"
                  dataKey="latency"
                  name="Latency (ms)"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  fillOpacity={0.1}
                  fill="#f59e0b"
                />
              )}

              {refAreaLeft && refAreaRight && (
                <ReferenceArea
                  x1={refAreaLeft}
                  x2={refAreaRight}
                  strokeOpacity={0.3}
                  fill="var(--theme-primary, #2563eb)"
                  fillOpacity={0.25}
                />
              )}

              <Brush
                dataKey="date"
                height={26}
                stroke="#71717a"
                fill="transparent"
                travellerWidth={8}
                className="opacity-70 dark:opacity-40"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 2 & 3. BAR CHART UTILISASI LAB & DONUT CHART PERAN AKUN */}
      {/* ------------------------------------------------------------- */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Bar Chart: Okupansi Lab */}
        <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 shadow-sm lg:col-span-2 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <CalendarCheck className="h-4 w-4 text-primary" /> Utilisasi Jam Laboratorium
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Klik tombol di kanan untuk menyaring data fasilitas lab tertentu.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {[
                { key: "labSI" as const, label: "Lab SI", color: "var(--theme-primary, #2563eb)" },
                { key: "labKomputasi" as const, label: "Lab Komputasi", color: "#10b981" },
                { key: "labJaringan" as const, label: "Lab Jaringan", color: "#f59e0b" },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setLabVisibility((p) => ({ ...p, [item.key]: !p[item.key] }))}
                  className={`text-[11px] font-medium px-2 py-1 rounded-md border flex items-center gap-1.5 transition-all ${
                    labVisibility[item.key]
                      ? "border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                      : "border-transparent opacity-40 line-through text-zinc-400"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={LAB_UTILIZATION_DATA} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" opacity={0.15} vertical={false} />
                <XAxis dataKey="day" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} unit="j" />
                <Tooltip content={<CustomTooltip />} />
                {labVisibility.labSI && (
                  <Bar dataKey="labSI" name="Lab SI" fill="var(--theme-primary, #2563eb)" radius={[4, 4, 0, 0]} />
                )}
                {labVisibility.labKomputasi && (
                  <Bar dataKey="labKomputasi" name="Lab Komputasi" fill="#10b981" radius={[4, 4, 0, 0]} />
                )}
                {labVisibility.labJaringan && (
                  <Bar dataKey="labJaringan" name="Lab Jaringan" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Donut Chart: Komposisi Akun */}
        <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Distribusi Peran Akun
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Klik nama peran untuk mengisolasi kalkulasi proporsi.
            </p>
          </div>

          <div className="h-[200px] w-full flex items-center justify-center relative my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip content={<CustomTooltip />} />
                <Pie
                  data={filteredRoleData}
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {filteredRoleData.map((entry, index) => (
                    <Cell key={`role-cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
                {filteredRoleData.reduce((acc, curr) => acc + curr.value, 0)}
              </span>
              <span className="text-[10px] text-zinc-500 uppercase tracking-wider">Filtered</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
            {ROLE_DATA.map((item) => {
              const isHidden = hiddenRoles.includes(item.name)
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() =>
                    setHiddenRoles((prev) =>
                      prev.includes(item.name) ? prev.filter((r) => r !== item.name) : [...prev, item.name]
                    )
                  }
                  className={`flex items-center gap-1.5 p-1.5 rounded-md text-xs text-left transition-all ${
                    isHidden
                      ? "opacity-35 line-through hover:opacity-60"
                      : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                  <span className="truncate text-zinc-700 dark:text-zinc-300 flex-1">{item.name}</span>
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">{item.value}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 4 & 5. COMPOSED CHART (VOLUME VS ERROR) & RADIAL GAUGE */}
      {/* ------------------------------------------------------------- */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Composed Chart: Dual Axis Bar & Line */}
        <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 shadow-sm lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-500" /> Volume Request vs Rasio Error (Dual-Axis)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Korelasi beban hit autentikasi (Bar) terhadap persentase failure/timeout gateway (Line).
              </p>
            </div>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={COMPOSED_DATA} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" opacity={0.15} vertical={false} />
                <XAxis dataKey="hour" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis
                  yAxisId="left"
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v}`}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="#ef4444"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  unit="%"
                />
                <Tooltip content={<CustomTooltip />} />
                <Bar
                  yAxisId="left"
                  dataKey="hits"
                  name="Total Hits"
                  fill="var(--theme-primary, #2563eb)"
                  radius={[4, 4, 0, 0]}
                  barSize={24}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="errorRate"
                  name="Error Rate (%)"
                  stroke="#ef4444"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#ef4444" }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Radial Bar Chart: Resource Utilization Meter */}
        <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Server className="h-4 w-4 text-primary" /> Utilisasi Kapasitas Hardware
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Konsumsi beban server cluster backend dan database.
            </p>
          </div>

          <div className="h-[210px] w-full relative flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <RadialBarChart
                cx="50%"
                cy="50%"
                innerRadius="20%"
                outerRadius="90%"
                barSize={9}
                data={RESOURCE_USAGE_DATA}
                startAngle={90}
                endAngle={-270}
              >
                <RadialBar background dataKey="usage" cornerRadius={6} />
                <Tooltip content={<CustomTooltip />} />
              </RadialBarChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 text-xs">
            {RESOURCE_USAGE_DATA.map((item) => (
              <div key={item.name} className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1.5 truncate text-zinc-600 dark:text-zinc-400">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: item.fill }} />
                  {item.name}
                </span>
                <span className="font-semibold font-mono text-zinc-900 dark:text-zinc-100">{item.usage}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 6, 7 & 8. RADAR, SCATTER (LATENCY ANOMALY) & ACTIVITY HEATMAP */}
      {/* ------------------------------------------------------------- */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* 6. Radar Chart: Kesiapan & Kepatuhan Sistem */}
        <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-500" /> Kesiapan Layanan (Radar)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Evaluasi kepatuhan SLA 5 dimensi operasional sistem.
            </p>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart cx="50%" cy="50%" outerRadius="75%" data={RADAR_DATA}>
                <PolarGrid stroke="#27272a" opacity={0.2} />
                <PolarAngleAxis dataKey="metric" stroke="#71717a" fontSize={10} />
                <PolarRadiusAxis angle={30} domain={[0, 100]} stroke="#71717a" fontSize={9} />
                <Radar
                  name="Skor Aktual"
                  dataKey="score"
                  stroke="var(--theme-primary, #2563eb)"
                  fill="var(--theme-primary, #2563eb)"
                  fillOpacity={0.4}
                />
                <Radar
                  name="Target SLA"
                  dataKey="target"
                  stroke="#10b981"
                  fill="#10b981"
                  fillOpacity={0.15}
                />
                <Tooltip content={<CustomTooltip />} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 7. Scatter Plot: Sebaran Anomali Latensi */}
        <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Sebaran Anomali Latensi (Scatter)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Waktu respon API (ms) vs jam operasional hari ini.
            </p>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" opacity={0.15} />
                <XAxis
                  type="number"
                  dataKey="hour"
                  name="Jam"
                  unit=":00"
                  domain={[8, 18]}
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis
                  type="number"
                  dataKey="latency"
                  name="Latency"
                  unit="ms"
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                />
                <ZAxis type="number" dataKey="size" range={[40, 260]} />
                <Tooltip
                  cursor={{ strokeDasharray: "3 3" }}
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload
                      return (
                        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 p-2 text-xs shadow-md">
                          <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                            Pukul {data.hour.toFixed(1)}:00
                          </p>
                          <p className="text-zinc-500">Latency: <span className="font-mono font-bold text-amber-500">{data.latency} ms</span></p>
                        </div>
                      )
                    }
                    return null
                  }}
                />
                <Scatter
                  name="Latency Samples"
                  data={LATENCY_SCATTER_DATA}
                  fill="var(--theme-primary, #2563eb)"
                  stroke="#3b82f6"
                />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 8. Activity Heatmap Grid: Kepadatan Operasional Mingguan */}
        <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Grid className="h-4 w-4 text-primary" /> Matriks Kepadatan Aktivitas
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Frekuensi peminjaman ruang & login SSO (7 Hari × Jam Kerja).
            </p>
          </div>

          <div className="my-auto space-y-2 py-2">
            {/* Header Kolom Jam */}
            <div className="grid grid-cols-7 gap-1 text-[10px] text-center text-zinc-400 font-mono">
              <div>Hari</div>
              {HEATMAP_HOURS.map((hr) => (
                <div key={hr} className="truncate">{hr}</div>
              ))}
            </div>

            {/* Matriks Baris Hari */}
            {HEATMAP_DAYS.map((day, dIdx) => (
              <div key={day} className="grid grid-cols-7 gap-1.5 items-center">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 text-center">
                  {day}
                </span>
                {HEATMAP_MATRIX[dIdx].map((val, hIdx) => {
                  // Skala warna berdasarkan intensitas (0 - 10)
                  const opacity = val === 0 ? 0.05 : Math.min(val / 10, 1)
                  return (
                    <div
                      key={hIdx}
                      className="h-6 rounded flex items-center justify-center text-[10px] font-semibold transition-all hover:scale-110 cursor-pointer border border-transparent hover:border-zinc-400"
                      style={{
                        backgroundColor:
                          val === 0
                            ? "transparent"
                            : `color-mix(in srgb, var(--theme-primary, #2563eb) ${Math.round(
                                opacity * 100
                              )}%, transparent)`,
                        color: opacity > 0.6 ? "#ffffff" : "inherit",
                      }}
                      title={`${day}, Jam ${HEATMAP_HOURS[hIdx]}: Indeks Beban ${val}/10`}
                    >
                      {val > 0 ? val : ""}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
            <span>Rendah</span>
            <div className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded bg-primary/20" />
              <span className="h-2.5 w-2.5 rounded bg-primary/50" />
              <span className="h-2.5 w-2.5 rounded bg-primary/80" />
              <span className="h-2.5 w-2.5 rounded bg-primary" />
            </div>
            <span>Padat</span>
          </div>
        </div>
      </div>
    </div>
  )
}