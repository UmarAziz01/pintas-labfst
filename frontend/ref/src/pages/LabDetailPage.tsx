import { useMemo } from "react"
import { Link, useParams } from "react-router-dom"
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  ClipboardList,
  Cpu,
  Eye,
  GraduationCap,
  Hammer,
  Layers,
  MapPin,
  Monitor,
  Package,
  ShieldCheck,
  User,
  Wrench,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/PageHeader"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Spinner } from "@/components/Spinner"
import {
  useAssignments,
  useDamageReports,
  useLabAssets,
  useLabStaff,
  useMaintenanceLogs,
  usePCAssets,
  useSurat,
  useLaboratory,
} from "@/api/hooks"

// Pakai page_size besar supaya data lab yang diambil (aset, PC, dsb.)
// tampil lengkap tanpa paginasi internal — halaman ini bukan tabel
// CRUD, melainkan dashboard ringkasan.
const LOOKUP_PAGE = { page: 1, page_size: 200 } as const

// Unix-ms → string tanggal singkat (id-ID). Toleran terhadap input
// null/undefined supaya empty state tidak meledak.
function fmtDate(ts?: number | null): string {
  if (!ts) return "—"
  const ms = ts < 1e12 ? ts * 1000 : ts
  return new Date(ms).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

// String tanggal (YYYY-MM-DD dari backend) → string tanggal singkat.
function fmtDateString(s?: string | null): string {
  if (!s) return "—"
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return s
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

function fmtDateTime(ts?: number | null): string {
  if (!ts) return "—"
  const ms = ts < 1e12 ? ts * 1000 : ts
  return new Date(ms).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

// Unix-ms → batas hari ini (00:00 dan 24:00) untuk filter "reservasi hari ini".
function todayBounds(): { start: number; end: number } {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
  return {
    start: Math.floor(start.getTime() / 1000),
    end: Math.floor(end.getTime() / 1000),
  }
}

// UUID v1-v5 longgar (menerima bentuk apa pun yang dipakai Postgres `gen_random_uuid`
// / `uuid`). Kalau user mengetik kode lab seperti "LAB-01" atau "7.1" di URL
// secara manual, kita tidak akan membakar semua sub-query dengan nilai
// invalid (yang akan menghasilkan 500 dari backend) — tampilkan "ID tidak valid".
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function isUuid(s: string | null | undefined): s is string {
  return !!s && UUID_RE.test(s)
}

export default function LabDetailPage() {
  const { id } = useParams<{ id: string }>()
  const validId = isUuid(id) ? (id as string) : null

  // Sumber data utama — semua filter laboratory_id di sisi server.
  // Kalau id di URL bukan UUID, JANGAN panggil BE sama sekali (backend akan
  // 500 dengan "invalid input syntax for type uuid"); tampilkan empty state.
  const labQ = useLaboratory(validId)
  const assignmentsQ = useAssignments(
    validId ? { ...LOOKUP_PAGE, laboratory_id: validId, is_active: "true" } : LOOKUP_PAGE,
  )
  const labStaffQ = useLabStaff(validId ? { ...LOOKUP_PAGE, laboratory_id: validId } : LOOKUP_PAGE)
  const assetsQ = useLabAssets(validId ? { ...LOOKUP_PAGE, laboratory_id: validId } : LOOKUP_PAGE)
  const pcsQ = usePCAssets(validId ? { ...LOOKUP_PAGE, laboratory_id: validId } : LOOKUP_PAGE)
  const suratQ = useSurat(validId ? { ...LOOKUP_PAGE, laboratory_id: validId } : LOOKUP_PAGE)
  const damageQ = useDamageReports(
    // Status aktif: bukan RESOLVED. Pakai pendekatan client-side di
    // bawah (saring yang status !== "RESOLVED") karena BE list endpoint
    // damage hanya terima satu nilai status (oneof REPORTED|IN_REPAIR|RESOLVED).
    validId ? { ...LOOKUP_PAGE, laboratory_id: validId } : LOOKUP_PAGE,
  )
  const maintQ = useMaintenanceLogs(
    validId ? { ...LOOKUP_PAGE, laboratory_id: validId } : LOOKUP_PAGE,
  )

  const lab = labQ.data
  const assignments = assignmentsQ.data?.data ?? []
  const labStaff = labStaffQ.data?.data ?? []
  const assets = assetsQ.data?.data ?? []
  const pcs = pcsQ.data?.data ?? []
  const suratList = suratQ.data?.data ?? []
  const allDamages = damageQ.data?.data ?? []
  const maintenances = maintQ.data?.data ?? []

  // Filter "kerusakan aktif" = belum RESOLVED.
  const damages = useMemo(
    () => allDamages.filter((d) => (d.status ?? "") !== "RESOLVED"),
    [allDamages],
  )

  // Kepala lab = baris lab_staff_profiles dengan posisi "Kepala Lab"
  // untuk lab ini. Kalau ada beberapa (anomali), tampilkan semua.
  const kepalaLabs = useMemo(
    () => labStaff.filter((s) => (s.position ?? "").toLowerCase() === "kepala lab"),
    [labStaff],
  )

  // Filter reservasi hanya yang overlap dengan hari ini.
  const { start: todayStart, end: todayEnd } = todayBounds()
  const suratToday = useMemo(
    () =>
      suratList.filter(
        (s) => s.start_time < todayEnd && s.end_time >= todayStart,
      ),
    [suratList, todayStart, todayEnd],
  )

  const isLoading =
    labQ.isLoading ||
    assignmentsQ.isLoading ||
    labStaffQ.isLoading ||
    assetsQ.isLoading ||
    pcsQ.isLoading ||
    suratQ.isLoading ||
    damageQ.isLoading ||
    maintQ.isLoading

  if (!validId) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          breadcrumbs={[
            { label: "One Gate", href: "/dashboard" },
            { label: "Master Lab", href: "/laboratorium/master" },
            { label: "Detail Lab" },
          ]}
          title="Detail Laboratorium"
          description="ID laboratorium tidak valid."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link to="/laboratorium/master">
                <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Kembali
              </Link>
            </Button>
          }
        />
        <Card>
          <CardContent className="py-10 text-center text-sm text-zinc-500 space-y-2">
            <p>
              Nilai <code className="font-mono">{id}</code> bukan ID laboratorium yang valid (UUID).
            </p>
            <p>
              Buka halaman detail lewat tombol{" "}
              <span className="inline-flex items-center align-middle">
                <Eye className="h-3.5 w-3.5 mx-1" />
              </span>{" "}
              (Lihat detail) di baris lab pada menu{" "}
              <Link to="/laboratorium/master" className="text-primary underline">
                Manajemen Lab
              </Link>
              .
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (labQ.isError) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          breadcrumbs={[
            { label: "One Gate", href: "/dashboard" },
            { label: "Master Lab", href: "/laboratorium/master" },
            { label: "Detail Lab" },
          ]}
          title="Detail Laboratorium"
          description="Laboratorium tidak ditemukan."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link to="/laboratorium/master">
                <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Kembali
              </Link>
            </Button>
          }
        />
        <Card>
          <CardContent className="py-10 text-center text-sm text-zinc-500">
            Lab dengan ID <code className="font-mono">{validId}</code> tidak ditemukan atau Anda tidak punya akses.
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Master Lab", href: "/laboratorium/master" },
          { label: lab?.name ?? "Detail Lab" },
        ]}
        title={lab?.name ?? "Detail Laboratorium"}
        description={
          lab
            ? `${lab.code} — ${lab.study_program_name ?? ""}${
                lab.faculty_name ? ` · ${lab.faculty_name}` : ""
              }`
            : "Ringkasan 360° untuk satu unit laboratorium."
        }
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/laboratorium/master">
              <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Kembali ke Master
            </Link>
          </Button>
        }
      />

      {isLoading && !lab && (
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <Spinner className="h-4 w-4" /> Memuat data laboratorium...
        </div>
      )}

      {lab && (
        <LabSummary
          lab={lab}
          counts={{
            staff: labStaff.length,
            assignment: assignments.length,
            assets: assets.length,
            pcs: pcs.length,
            reservationsToday: suratToday.length,
            damages: damages.length,
            maintenances: maintenances.length,
          }}
        />
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Section icon={<User className="h-4 w-4" />} title="Kepala Lab">
          {kepalaLabs.length === 0 ? (
            <Empty msg="Belum ada Kepala Lab terdaftar untuk laboratorium ini." />
          ) : (
            <ul className="space-y-2 text-xs">
              {kepalaLabs.map((k) => (
                <li
                  key={k.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 px-3 py-2"
                >
                  <div>
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">
                      {k.user_full_name ?? "—"}
                    </p>
                    <p className="text-[11px] text-zinc-500">{k.user_email ?? ""}</p>
                  </div>
                  <div className="flex flex-col items-end text-[11px] text-zinc-500">
                    {k.employee_number && (
                      <span className="font-mono">NIP/NIPK {k.employee_number}</span>
                    )}
                    <Badge variant="secondary" className="mt-0.5">
                      {k.position}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          icon={<ClipboardList className="h-4 w-4" />}
          title="Staf Bertugas (Assignment Aktif)"
        >
          {assignments.length === 0 ? (
            <Empty msg="Tidak ada penugasan aktif untuk lab ini." />
          ) : (
            <ul className="space-y-2 text-xs">
              {assignments.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 px-3 py-2"
                >
                  <div>
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">
                      {a.user_full_name ?? "—"}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {a.role_title} · {a.period_name ?? "—"}
                    </p>
                  </div>
                  <span className="text-[11px] text-zinc-500">
                    {fmtDateString(a.start_date)} → {fmtDateString(a.end_date)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section icon={<Cpu className="h-4 w-4" />} title="Aset Lab">
          <Subtotal total={assets.length} sub={`${pcs.length} unit PC`} />
          {assets.length === 0 ? (
            <Empty msg="Belum ada aset tercatat di laboratorium ini." />
          ) : (
            <ul className="space-y-1.5 text-xs">
              {assets.slice(0, 8).map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 px-3 py-2"
                >
                  <div>
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">
                      {a.name}
                    </p>
                    <p className="text-[11px] text-zinc-500 font-mono">
                      {a.asset_code}
                      {a.brand_model ? ` · ${a.brand_model}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-0.5 text-[11px]">
                    {a.condition_status && (
                      <Badge variant="outline">{a.condition_status}</Badge>
                    )}
                    {a.is_pc && (
                      <span className="text-[10px] text-zinc-500">PC</span>
                    )}
                  </div>
                </li>
              ))}
              {assets.length > 8 && (
                <li className="text-[11px] text-zinc-500 pl-1">
                  +{assets.length - 8} aset lainnya...
                </li>
              )}
            </ul>
          )}
        </Section>

        <Section icon={<Monitor className="h-4 w-4" />} title="Unit PC">
          <Subtotal total={pcs.length} sub="workstation" />
          {pcs.length === 0 ? (
            <Empty msg="Belum ada PC yang terhubung ke laboratorium ini." />
          ) : (
            <ul className="space-y-1.5 text-xs">
              {pcs.slice(0, 8).map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 px-3 py-2"
                >
                  <div>
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">
                      {p.alias_pc ?? p.hostname}
                    </p>
                    <p className="text-[11px] text-zinc-500 font-mono">{p.hostname}</p>
                  </div>
                  <div className="flex flex-col items-end gap-0.5 text-[11px]">
                    {p.status && <Badge variant="outline">{p.status}</Badge>}
                    {p.last_ping_at && (
                      <span className="text-[10px] text-zinc-500">
                        ping {fmtDateTime(p.last_ping_at)}
                      </span>
                    )}
                  </div>
                </li>
              ))}
              {pcs.length > 8 && (
                <li className="text-[11px] text-zinc-500 pl-1">
                  +{pcs.length - 8} PC lainnya...
                </li>
              )}
            </ul>
          )}
        </Section>

        <Section icon={<Calendar className="h-4 w-4" />} title="Reservasi Hari Ini">
          <Subtotal total={suratToday.length} sub="peminjaman" />
          {suratToday.length === 0 ? (
            <Empty msg="Tidak ada surat peminjaman yang berjalan hari ini." />
          ) : (
            <ul className="space-y-1.5 text-xs">
              {suratToday.map((s) => (
                <li
                  key={s.id}
                  className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">
                      {s.user_full_name ?? "—"}
                    </p>
                    <Badge variant="outline">{s.status ?? "—"}</Badge>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    {fmtDateTime(s.start_time)} → {fmtDateTime(s.end_time)}
                  </p>
                  {s.purpose && (
                    <p className="text-[11px] text-zinc-500 mt-0.5 line-clamp-2">
                      {s.purpose}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          icon={<AlertTriangle className="h-4 w-4" />}
          title="Kerusakan Aktif"
          tone={damages.length > 0 ? "warn" : "default"}
        >
          <Subtotal total={damages.length} sub="laporan OPEN" />
          {damages.length === 0 ? (
            <Empty msg="Tidak ada laporan kerusakan berstatus OPEN." />
          ) : (
            <ul className="space-y-1.5 text-xs">
              {damages.map((d) => (
                <li
                  key={d.id}
                  className="rounded-md border border-amber-300/60 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">
                      {d.asset_name ?? "Aset"}{" "}
                      {d.asset_code && (
                        <span className="text-[11px] text-zinc-500 font-mono">
                          {d.asset_code}
                        </span>
                      )}
                    </p>
                    <Badge variant="destructive">{d.damage_level}</Badge>
                  </div>
                  {d.description && (
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-1 line-clamp-2">
                      {d.description}
                    </p>
                  )}
                  <p className="text-[11px] text-zinc-500 mt-1">
                    Dilaporkan oleh {d.reporter_full_name ?? "—"} · {fmtDate(d.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          icon={<Hammer className="h-4 w-4" />}
          title="Riwayat Maintenance"
          wide
        >
          <Subtotal total={maintenances.length} sub="log perbaikan" />
          {maintenances.length === 0 ? (
            <Empty msg="Belum ada log perbaikan untuk laboratorium ini." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[11px] uppercase text-zinc-500 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800">
                  <tr>
                    <th className="text-left py-2 pr-3">Tanggal</th>
                    <th className="text-left py-2 pr-3">Penindak</th>
                    <th className="text-left py-2 pr-3">Tindakan</th>
                    <th className="text-left py-2 pr-3">Status Akhir</th>
                    <th className="text-right py-2">Biaya</th>
                  </tr>
                </thead>
                <tbody>
                  {maintenances.map((m) => (
                    <tr
                      key={m.id}
                      className="border-b border-zinc-100 dark:border-zinc-800/60 last:border-0"
                    >
                      <td className="py-2 pr-3 align-top">
                        {fmtDateTime(m.repaired_at)}
                      </td>
                      <td className="py-2 pr-3 align-top">
                        {m.handler_full_name ?? "—"}
                      </td>
                      <td className="py-2 pr-3 align-top max-w-[18rem]">
                        <span className="line-clamp-2">{m.action_taken}</span>
                      </td>
                      <td className="py-2 pr-3 align-top">
                        <Badge variant="outline">{m.status_after}</Badge>
                      </td>
                      <td className="py-2 text-right align-top font-mono">
                        {m.repair_cost ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      </div>
    </div>
  )
}

// ─── Sub-komponen lokal ───────────────────────────────────────────────

function LabSummary({
  lab,
  counts,
}: {
  lab: NonNullable<ReturnType<typeof useLaboratory>["data"]>
  counts: {
    staff: number
    assignment: number
    assets: number
    pcs: number
    reservationsToday: number
    damages: number
    maintenances: number
  }
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <CardDescription className="text-[11px] uppercase tracking-wider">
              {lab.code}
            </CardDescription>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Layers className="h-4 w-4 text-primary" /> {lab.name}
            </CardTitle>
          </div>
          <Badge variant={lab.is_operational ? "default" : "secondary"}>
            {lab.is_operational ? "Operasional" : "Off"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        <SummaryItem
          icon={<Building2 className="h-3.5 w-3.5 text-primary" />}
          label="Fakultas"
          value={lab.faculty_name ?? "—"}
        />
        <SummaryItem
          icon={<GraduationCap className="h-3.5 w-3.5 text-primary" />}
          label="Program Studi"
          value={lab.study_program_name ?? "—"}
        />
        <SummaryItem
          icon={<MapPin className="h-3.5 w-3.5 text-primary" />}
          label="Lokasi"
          value={lab.location ?? "—"}
        />
        <SummaryItem
          icon={<Monitor className="h-3.5 w-3.5 text-primary" />}
          label="Kapasitas"
          value={lab.capacity ? `${lab.capacity} orang` : "—"}
        />
      </CardContent>
      <CardContent className="border-t border-zinc-200 dark:border-zinc-800 pt-3 grid grid-cols-3 md:grid-cols-7 gap-3 text-xs">
        <Counter icon={<User />} label="Aslab/Staff" n={counts.staff} />
        <Counter icon={<ClipboardList />} label="Assignment" n={counts.assignment} />
        <Counter icon={<Package />} label="Aset" n={counts.assets} />
        <Counter icon={<Cpu />} label="PC" n={counts.pcs} />
        <Counter icon={<Calendar />} label="Reservasi" n={counts.reservationsToday} sub="hari ini" />
        <Counter
          icon={<AlertTriangle />}
          label="Kerusakan"
          n={counts.damages}
          tone={counts.damages > 0 ? "warn" : "default"}
        />
        <Counter icon={<Wrench />} label="Maintenance" n={counts.maintenances} />
      </CardContent>
    </Card>
  )
}

function Section({
  icon,
  title,
  tone,
  wide,
  children,
}: {
  icon: React.ReactNode
  title: string
  tone?: "default" | "warn"
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <Card className={wide ? "xl:col-span-2" : ""}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <span className={tone === "warn" ? "text-amber-500" : "text-primary"}>
            {icon}
          </span>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function Subtotal({ total, sub }: { total: number; sub: string }) {
  return (
    <div className="text-[11px] text-zinc-500 mb-2">
      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
        {total}
      </span>{" "}
      {sub}
    </div>
  )
}

function Empty({ msg }: { msg: string }) {
  return (
    <div className="rounded-md border border-dashed border-zinc-200 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-900/40 px-3 py-4 text-[11px] text-zinc-500 flex items-center gap-2">
      <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
      {msg}
    </div>
  )
}

function SummaryItem({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode
  label: string
  value: string
}) {
  return (
    <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-900/40 px-3 py-2">
      <p className="text-[10px] uppercase tracking-wider text-zinc-500 flex items-center gap-1">
        {icon} {label}
      </p>
      <p className="font-medium text-zinc-900 dark:text-zinc-100 mt-0.5">
        {value}
      </p>
    </div>
  )
}

function Counter({
  icon,
  label,
  n,
  sub,
  tone,
}: {
  icon: React.ReactNode
  label: string
  n: number
  sub?: string
  tone?: "default" | "warn"
}) {
  return (
    <div
      className={`rounded-md border px-3 py-2 ${
        tone === "warn"
          ? "border-amber-300 dark:border-amber-900 bg-amber-50/40 dark:bg-amber-950/20"
          : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/30"
      }`}
    >
      <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-zinc-500">
        <span className={tone === "warn" ? "text-amber-500" : "text-primary"}>
          {icon}
        </span>
        {label}
      </div>
      <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
        {n}
        {sub && <span className="text-[10px] font-normal text-zinc-500 ml-1">{sub}</span>}
      </p>
    </div>
  )
}
