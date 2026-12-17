import { useState } from "react"
import {
  Activity,
  Building2,
  ShieldCheck,
  AppWindow,
  Settings,
  Loader2,
  RotateCcw,
  Search,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import { useDebouncedValue } from "@/hooks/useDebouncedValue"
import {
  useAuditLogDetail,
  useAuditLogs,
  type AuditLog,
} from "@/features/admin/api/useAuditLogs"

export function OrgStructurePage() {
  useDocumentTitle("Struktur Organisasi")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Struktur Organisasi & Periode"
        subtitle="Hierarki Fakultas, Program Studi, Laboratorium, dan periode akademik aktif."
        icon={Building2}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pohon Unit Organisasi</CardTitle>
          <CardDescription>Siap dihubungkan dengan `/api/v1/org-units` & `/academic-periods`.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Belum ada unit organisasi dikonfigurasi.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function RolesPermissionsPage() {
  useDocumentTitle("Role & Hak Akses")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Role & Matriks Hak Akses"
        subtitle="Kontrol akses Scoped RBAC, User Override, dan pengajuan role mandiri."
        icon={ShieldCheck}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Matriks Role x Permission</CardTitle>
          <CardDescription>Siap dihubungkan dengan `/api/v1/roles` & `/permissions`.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Konfigurasi role tenant akan tampil di sini.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function PortalLauncherPage() {
  useDocumentTitle("Portal Aplikasi Kampus")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Portal Launcher"
        subtitle="Akses cepat ke aplikasi kampus eksternal sesuai peran Anda."
        icon={AppWindow}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Aplikasi Terhubung</CardTitle>
          <CardDescription>Siap dihubungkan dengan `/api/v1/portal/applications`.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Belum ada aplikasi eksternal yang ditambahkan.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function TenantGeneralSettingsPage() {
  useDocumentTitle("Pengaturan Tenant")
  const { tenant } = usePintasAuthStore()
  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Tenant & SSO"
        subtitle="Profil institusi, konfigurasi domain, serta integrasi IdP OIDC."
        icon={Settings}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Informasi Tenant Aktif</CardTitle>
          <CardDescription>{tenant?.name ?? "Belum ada tenant aktif"}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex justify-between py-1 border-b">
            <span className="text-muted-foreground">Kode</span>
            <span className="font-medium">{tenant?.code ?? "-"}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-muted-foreground">Slug</span>
            <span className="font-medium">{tenant?.slug ?? "-"}</span>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export function AuditLogsPage() {
  useDocumentTitle("Jejak Audit Sistem")

  const [actor, setActor] = useState("")
  const [entityType, setEntityType] = useState("")
  const [action, setAction] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)
  const [activeLogId, setActiveLogId] = useState<string | null>(null)

  const debouncedSearch = useDebouncedValue(search, 350)

  const logsQ = useAuditLogs({
    actor: actor.trim() || null,
    entityType: entityType.trim() || null,
    action: action.trim() || null,
    dateFrom: dateFrom ? `${dateFrom}T00:00:00` : null,
    dateTo: dateTo ? `${dateTo}T23:59:59` : null,
    search: debouncedSearch || null,
    page,
    perPage,
  })

  const rows = logsQ.data?.items ?? []
  const meta = logsQ.data?.meta ?? null
  const totalPages = meta?.total_pages ?? 0
  const total = meta?.total ?? 0

  const resetFilters = () => {
    setActor("")
    setEntityType("")
    setAction("")
    setDateFrom("")
    setDateTo("")
    setSearch("")
    setPage(1)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[{ label: "Pengaturan" }, { label: "Jejak Audit" }]}
        title="Audit Logs"
        subtitle="Riwayat perubahan data sensitif dan aktivitas autentikasi (append-only, tidak dapat diubah)."
        icon={Activity}
      />

      <div className="rounded-xl border bg-card p-3.5">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="relative lg:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari aksi, entitas, aktor, IP..."
              className="pl-9"
              aria-label="Cari jejak audit"
            />
          </div>
          <div className="lg:col-span-2">
            <Input
              value={actor}
              onChange={(e) => {
                setActor(e.target.value)
                setPage(1)
              }}
              placeholder="Aktor"
              aria-label="Filter aktor"
            />
          </div>
          <div className="lg:col-span-2">
            <Input
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value)
                setPage(1)
              }}
              placeholder="Entity type"
              aria-label="Filter entity type"
            />
          </div>
          <div className="lg:col-span-2">
            <Input
              value={action}
              onChange={(e) => {
                setAction(e.target.value)
                setPage(1)
              }}
              placeholder="Aksi"
              aria-label="Filter aksi"
            />
          </div>
          <div className="flex items-center gap-2 lg:col-span-2">
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value)
                setPage(1)
              }}
              aria-label="Tanggal mulai"
              title="Dari tanggal"
            />
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value)
                setPage(1)
              }}
              aria-label="Tanggal akhir"
              title="Sampai tanggal"
            />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            {logsQ.isLoading
              ? "Memuat jejak audit..."
              : `Menampilkan ${rows.length} dari ${total} entri audit.`}
          </p>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={resetFilters}
            title="Reset filter"
            aria-label="Reset filter"
          >
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Waktu</th>
                <th className="px-4 py-3">Aktor</th>
                <th className="px-4 py-3">Aksi</th>
                <th className="px-4 py-3">Entitas</th>
                <th className="px-4 py-3">Ringkasan Perubahan</th>
                <th className="px-4 py-3">IP / User Agent</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {logsQ.isLoading && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    <span className="inline-flex items-center gap-2 text-sm">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Memuat jejak audit...
                    </span>
                  </td>
                </tr>
              )}
              {!logsQ.isLoading && rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="text-sm font-medium">Tidak ada jejak audit ditemukan</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Ubah filter pencarian atau rentang tanggal.
                    </p>
                  </td>
                </tr>
              )}
              {rows.map((log) => (
                <tr
                  key={log.id}
                  onClick={() => setActiveLogId(log.id)}
                  className="group cursor-pointer transition-colors hover:bg-muted/40"
                >
                  <td className="whitespace-nowrap px-4 py-3.5 align-top text-xs">
                    {formatAuditDateTime(log.created_at)}
                  </td>
                  <td className="px-4 py-3.5 align-top">
                    <div className="text-sm font-medium">{log.actor_name ?? "-"}</div>
                    {log.actor_role ? (
                      <div className="text-[11px] text-muted-foreground">{log.actor_role}</div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3.5 align-top">
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {log.action}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5 align-top">
                    <div className="font-mono text-xs font-semibold group-hover:text-emerald-700">
                      {log.entity_type}
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {log.entity_id}
                    </div>
                  </td>
                  <td className="max-w-sm px-4 py-3.5 align-top text-xs text-muted-foreground">
                    {summarizeAuditChange(log) ?? "-"}
                  </td>
                  <td className="px-4 py-3.5 align-top text-xs text-muted-foreground">
                    <div className="font-mono">{log.ip_address ?? "-"}</div>
                    <div className="mt-0.5 line-clamp-1 max-w-[16rem] text-[11px]">
                      {log.user_agent ?? "-"}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {meta ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>
                Halaman {meta.page} dari {Math.max(totalPages, 1)}
              </span>
              <select
                value={String(perPage)}
                onChange={(e) => {
                  setPerPage(Number(e.target.value))
                  setPage(1)
                }}
                aria-label="Jumlah baris per halaman"
                className="h-7 rounded-lg border border-input bg-background px-2 text-xs outline-none focus-visible:border-ring"
              >
                {[20, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size} / halaman
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={totalPages > 0 && page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <AuditLogDetailDialog logId={activeLogId} onClose={() => setActiveLogId(null)} />
    </div>
  )
}

/** Format timestamp ISO audit menjadi `12 Mar 2025, 09:30`. */
function formatAuditDateTime(value: string | null | undefined): string {
  if (!value) return "-"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

/** Ringkasan perubahan singkat dari pasangan `before_data` / `after_data`. */
function summarizeAuditChange(log: AuditLog): string | null {
  const before = log.before_data ?? {}
  const after = log.after_data ?? {}
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]))
  if (keys.length === 0) return null

  const changed = keys
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .slice(0, 3)
  if (changed.length === 0) return null

  const parts = changed.map((key) => {
    const from = formatAuditValue(before[key])
    const to = formatAuditValue(after[key])
    if (from === undefined && to === undefined) return key
    return `${key}: ${from ?? "∅"} → ${to ?? "∅"}`
  })
  return parts.join("; ")
}

/** Nilai JSON ringkas untuk ditampilkan pada ringkasan perubahan. */
function formatAuditValue(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  return JSON.stringify(value)
}

/** Dialog detail satu entri jejak audit. */
function AuditLogDetailDialog({
  logId,
  onClose,
}: {
  logId: string | null
  onClose: () => void
}) {
  const detailQ = useAuditLogDetail(logId)
  const log = detailQ.data

  return (
    <Dialog open={Boolean(logId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Detail Jejak Audit</DialogTitle>
          <DialogDescription>
            Data audit bersifat append-only — entri tidak dapat diubah maupun dihapus.
          </DialogDescription>
        </DialogHeader>

        {detailQ.isLoading && (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Memuat detail...
          </div>
        )}

        {!detailQ.isLoading && !log && (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Entri jejak audit tidak ditemukan.
          </p>
        )}

        {log ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <DetailRow label="ID" value={log.id} mono />
              <DetailRow label="Waktu" value={formatAuditDateTime(log.created_at)} />
              <DetailRow label="Aktor" value={log.actor_name ?? "-"} />
              <DetailRow label="Peran" value={log.actor_role ?? "-"} />
              <DetailRow label="Aksi" value={log.action} mono />
              <DetailRow label="Entity Type" value={log.entity_type} mono />
              <DetailRow label="Entity ID" value={log.entity_id} mono />
              <DetailRow label="Aktor (User ID)" value={log.actor_user_id ?? "-"} mono />
              <DetailRow label="IP Address" value={log.ip_address ?? "-"} mono />
              <DetailRow label="Request ID" value={log.request_id ?? "-"} mono />
            </div>

            <Separator />

            <div className="space-y-2">
              <Label>User Agent</Label>
              <p className="break-all rounded-lg bg-muted/50 px-3 py-2 font-mono text-xs">
                {log.user_agent ?? "-"}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="space-y-2">
                <Label>Sebelum</Label>
                <pre className="max-h-60 overflow-auto rounded-lg bg-muted/50 px-3 py-2 font-mono text-[11px] leading-relaxed">
                  {log.before_data
                    ? JSON.stringify(log.before_data, null, 2)
                    : "—"}
                </pre>
              </div>
              <div className="space-y-2">
                <Label>Sesudah</Label>
                <pre className="max-h-60 overflow-auto rounded-lg bg-muted/50 px-3 py-2 font-mono text-[11px] leading-relaxed">
                  {log.after_data ? JSON.stringify(log.after_data, null, 2) : "—"}
                </pre>
              </div>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/** Satu baris label–nilai pada dialog detail. */
function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b py-1">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span
        className={`truncate text-right text-xs ${mono ? "font-mono" : "font-medium"}`}
        title={value}
      >
        {value}
      </span>
    </div>
  )
}
