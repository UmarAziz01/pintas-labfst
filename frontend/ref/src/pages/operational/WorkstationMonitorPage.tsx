import { useState, useMemo } from "react"
import {
  Cpu,
  MapPin,
  Activity,
  HardDrive,
  User,
  Lock,
  Unlock,
  Clock,
  Network,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"
import { Spinner } from "@/components/Spinner"
import { useLivePCs, useLockPC, useLaboratories, useMassLock } from "@/api/hooks"
import type { MonitoringLivePC } from "@/api/types"
import {
  PC_ASSET_STATUS_LABEL,
  PC_ASSET_STATUS_BADGE,
  type PCAssetStatus,
} from "@/api/types"

// ─── Helpers ────────────────────────────────────────────────────────────────

const HEARTBEAT_TIMEOUT_SEC = 60

/** Returns the effective status for display: offline if last_ping > 60s ago. */
function getDerivedStatus(pc: MonitoringLivePC): PCAssetStatus {
  if (pc.last_ping_at != null) {
    const nowSec = Math.floor(Date.now() / 1000)
    const lastPing = pc.last_ping_at < 1e12 ? pc.last_ping_at : Math.floor(pc.last_ping_at / 1000)
    if (nowSec - lastPing > HEARTBEAT_TIMEOUT_SEC) {
      return "offline"
    }
  }
  return pc.status ?? "offline"
}

function formatLastPing(ts: number | null | undefined): string {
  if (!ts) return "—"
  const nowSec = Math.floor(Date.now() / 1000)
  const ms = ts < 1e12 ? ts * 1000 : ts
  const thenSec = Math.floor(ms / 1000)
  const diff = Math.max(0, nowSec - thenSec)
  if (diff < 60) return `${diff}s ago`
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86_400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86_400)}d ago`
}

function formatLoginAt(ts: number | null | undefined): string {
  if (!ts) return "—"
  const ms = ts < 1e12 ? ts * 1000 : ts
  return new Date(ms).toLocaleString("id-ID", {
    dateStyle: "short",
    timeStyle: "short",
  })
}

// ─── Metric Bar ─────────────────────────────────────────────────────────────

function MetricBar({
  label,
  value,
  max,
  unit,
}: {
  label: string
  value: number | null | undefined
  max: number
  unit: string
}) {
  if (value == null) return <span className="text-xs text-zinc-400">—</span>
  const pct = Math.min(100, Math.round((value / max) * 100))
  const color = pct > 80 ? "bg-red-500" : pct > 60 ? "bg-yellow-500" : "bg-emerald-500"
  return (
    <div className="flex items-center gap-2">
      <span className="text-[10px] text-zinc-500 w-8">{label}</span>
      <div className="flex-1 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[10px] font-mono text-zinc-600 dark:text-zinc-400 w-14 text-right">
        {value.toFixed(1)}{unit}
      </span>
    </div>
  )
}

// ─── Lock Dialog ────────────────────────────────────────────────────────────

function LockButton({ pc }: { pc: MonitoringLivePC }) {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState("")
  const lock = useLockPC()
  const derived = getDerivedStatus(pc)
  const isLocked = derived === "locked"

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant={isLocked ? "outline" : "destructive"}
          className="gap-1"
        >
          {isLocked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
          {isLocked ? "Buka" : "Kunci"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isLocked ? "Buka Kunci Workstation" : "Kunci Workstation"}
          </DialogTitle>
          <DialogDescription>
            {isLocked
              ? `Buka kunci ${pc.alias_pc ?? pc.hostname} agar pengguna bisa login.`
              : `Kunci ${pc.alias_pc ?? pc.hostname}. Pengguna saat ini akan di-logout.`}
          </DialogDescription>
        </DialogHeader>
        {!isLocked && (
          <div className="grid gap-2 py-2">
            <Label htmlFor="lock-message">Pesan (opsional)</Label>
            <Input
              id="lock-message"
              placeholder="Contoh: Lab akan ditutup sementara..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Batal
          </Button>
          <Button
            variant={isLocked ? "default" : "destructive"}
            disabled={lock.isPending}
            onClick={() => {
              if (isLocked) {
                lock.mutate(
                  { id: pc.id },
                  {
                    onSuccess: () => setOpen(false),
                  },
                )
              } else {
                lock.mutate(
                  { id: pc.id, message },
                  {
                    onSuccess: () => setOpen(false),
                  },
                )
              }
            }}
          >
            {lock.isPending ? "Memproses..." : isLocked ? "Buka Kunci" : "Kunci Sekarang"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Session Badge ───────────────────────────────────────────────────────────

function SessionBadge({ pc }: { pc: MonitoringLivePC }) {
  if (!pc.session_user_name) {
    return (
      <Badge variant="outline" className="text-zinc-400 gap-1">
        <User className="h-3 w-3" />
        Idle
      </Badge>
    )
  }
  return (
    <div className="flex flex-col gap-0.5">
      <Badge variant="secondary" className="gap-1 text-xs">
        <User className="h-3 w-3" />
        {pc.session_user_name}
      </Badge>
      {pc.session_user_nim && (
        <span className="text-[10px] text-zinc-500 font-mono pl-4">
          {pc.session_user_nim}
        </span>
      )}
    </div>
  )
}

// ─── Columns ────────────────────────────────────────────────────────────────

function buildColumns(): Column<MonitoringLivePC>[] {
  return [
    {
      key: "hostname",
      label: "Hostname",
      render: (r) => (
        <span className="flex items-center gap-1">
          <Cpu className="h-3 w-3 text-zinc-400" />
          <span className="font-mono text-xs font-semibold text-primary">
            {r.alias_pc ?? r.hostname}
          </span>
        </span>
      ),
    },
    {
      key: "ip",
      label: "IP",
      render: (r) => (
        <span className="font-mono text-[11px] text-zinc-500">{r.ip_address ?? "—"}</span>
      ),
    },
    {
      key: "mac",
      label: "MAC",
      render: (r) => (
        <span className="flex items-center gap-1 font-mono text-[10px] text-zinc-400">
          <Network className="h-3 w-3 text-zinc-400" />
          {r.mac_address
            ? r.mac_address.replace(/(.{2})(?=.)/g, "$1:").toUpperCase()
            : "—"}
        </span>
      ),
    },
    {
      key: "lab",
      label: "Lab",
      render: (r) => (
        <span className="flex items-center gap-1 text-xs">
          <MapPin className="h-3 w-3 text-zinc-400" />
          {r.laboratory_name ?? "—"}
        </span>
      ),
    },
    {
      key: "session",
      label: "Pengguna",
      render: (r) => <SessionBadge pc={r} />,
    },
    {
      key: "login_time",
      label: "Login",
      render: (r) => (
        <span className="flex items-center gap-1 text-[11px] text-zinc-500">
          <Clock className="h-3 w-3" />
          {formatLoginAt(r.session_login_at)}
        </span>
      ),
    },
    {
      key: "metrics",
      label: "CPU / RAM",
      sortable: false,
      render: (r) => (
        <div className="flex flex-col gap-1 min-w-[100px]">
          <MetricBar label="CPU" value={r.metric_cpu ?? null} max={100} unit="%" />
          <MetricBar
            label="RAM"
            value={r.metric_ram != null && r.ram_gb != null ? (r.metric_ram / (r.ram_gb * 1024)) * 100 : null}
            max={100}
            unit="%"
          />
        </div>
      ),
    },
    {
      key: "disk",
      label: "Disk Free",
      render: (r) => (
        <span className="flex items-center gap-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
          <HardDrive className="h-3 w-3 text-zinc-400" />
          {r.metric_disk != null ? `${r.metric_disk.toFixed(0)} GB` : "—"}
        </span>
      ),
    },
    {
      key: "lastPing",
      label: "Heartbeat",
      render: (r) => {
        const derived = getDerivedStatus(r)
        const isLive = derived !== "offline"
        return (
          <span className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            {isLive ? (
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
            ) : (
              <span className="h-2 w-2 rounded-full bg-zinc-400" />
            )}
            <Activity className="h-3 w-3" />
            {formatLastPing(r.last_ping_at)}
          </span>
        )
      },
    },
    {
      key: "status",
      label: "Status",
      render: (r) => {
        const status = getDerivedStatus(r)
        return (
          <Badge variant={PC_ASSET_STATUS_BADGE[status]}>
            {PC_ASSET_STATUS_LABEL[status]}
          </Badge>
        )
      },
    },
    {
      key: "actions",
      label: "Aksi",
      render: (r) => <LockButton pc={r} />,
    },
  ]
}

// ─── Lab Filter ────────────────────────────────────────────────────────────

function LabFilter({
  value,
  onChange,
}: {
  value: string
  onChange: (v: string) => void
}) {
  const labsQ = useLaboratories({ page: 1, page_size: 200 })
  const labs = labsQ.data?.data ?? []

  return (
    <select
      className="h-8 rounded-md border border-input bg-transparent px-3 py-1 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Semua Lab</option>
      {labs.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ))}
    </select>
  )
}


// ─── Mass Lock Dialog ────────────────────────────────────────────────────────

function MassLockButton() {
  const [open, setOpen] = useState(false)
  const [selectedLabs, setSelectedLabs] = useState<string[]>([])
  const [message, setMessage] = useState("")
  const massLock = useMassLock()
  const labsQ = useLaboratories({ page: 1, page_size: 500 })
  const labs = labsQ.data?.data ?? []

  function toggleLab(id: string) {
    setSelectedLabs((prev) =>
      prev.includes(id) ? prev.filter((l) => l !== id) : [...prev, id],
    )
  }

  function handleConfirm() {
    if (selectedLabs.length === 0) return
    massLock.mutate(
      { labIds: selectedLabs, message },
      {
        onSuccess: (locked) => {
          setOpen(false)
          setSelectedLabs([])
          setMessage("")
          console.info(`[MassLock] ${locked} kiosks locked.`)
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="destructive" className="gap-1">
          <Lock className="h-3 w-3" />
          Matikan Semua
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Matikan Semua Kiosk</DialogTitle>
          <DialogDescription>
            Kunci semua PC di lab yang dipilih. Semua sesi aktif akan diakhiri
            dan layar akan terkunci. Watchdog daemon tetap berjalan.
          </DialogDescription>
        </DialogHeader>

        {labsQ.isLoading ? (
          <div className="flex items-center justify-center py-6">
            <Spinner size="sm" />
          </div>
        ) : (
          <div className="grid gap-2 py-2 max-h-60 overflow-y-auto">
            {labs.map((lab) => (
              <label
                key={lab.id}
                className="flex items-center gap-3 cursor-pointer hover:bg-accent rounded-md px-2 py-1.5"
              >
                <input
                  type="checkbox"
                  checked={selectedLabs.includes(lab.id)}
                  onChange={() => toggleLab(lab.id)}
                  className="rounded border-input"
                />
                <span className="text-sm">{lab.name}</span>
              </label>
            ))}
          </div>
        )}

        <div className="grid gap-2 pt-2 border-t">
          <Label htmlFor="mass-lock-message">Pesan (opsional)</Label>
          <Input
            id="mass-lock-message"
            placeholder="Contoh: Lab ditutup untuk maintenance..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Batal
          </Button>
          <Button
            variant="destructive"
            disabled={selectedLabs.length === 0 || massLock.isPending}
            onClick={handleConfirm}
          >
            {massLock.isPending ? (
              <span className="flex items-center gap-2">
                <Spinner size="sm" /> Mengunci...
              </span>
            ) : (
              `Kunci ${selectedLabs.length} Lab`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
// ─── Page ───────────────────────────────────────────────────────────────────

export default function WorkstationMonitorPage() {
  const [labFilter, setLabFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [search, setSearch] = useState("")

  const params = useMemo(
    () => ({
      laboratory_id: labFilter || undefined,
      status: statusFilter || undefined,
    }),
    [labFilter, statusFilter],
  )

  // Poll every 10s — no loading overlay on background refetch (React reconciliation
  // via row keys handles cell-level updates without a full page refresh).
  const pcsQ = useLivePCs(params, {
    refetchInterval: 10_000,
    // Keep previous data visible while refetching in the background
    placeholderData: (prev) => prev,
  })

  const stations = useMemo(() => pcsQ.data?.data ?? [], [pcsQ.data])
  const total = useMemo(() => pcsQ.data?.total ?? 0, [pcsQ.data])

  // Counts use derived status (heartbeat > 60s = offline)
  const derivedCounts = useMemo(() => {
    let online = 0, inUse = 0, offline = 0
    for (const s of stations) {
      const st = getDerivedStatus(s)
      if (st === "online" || st === "idle") online++
      else if (st === "in_use") inUse++
      else if (st === "offline") offline++
    }
    return { online, inUse, offline }
  }, [stations])

  const isInitialLoading = pcsQ.isLoading && !pcsQ.data

  const errorMessage =
    pcsQ.error instanceof Error
      ? pcsQ.error.message
      : pcsQ.error
        ? "Gagal memuat data workstation."
        : null

  // Re-build columns only once
  const columns = useMemo(() => buildColumns(), [])

  // Filter by derived status (not DB status) so offline-by-heartbeat shows correctly
  const filtered = useMemo(() => {
    let result = stations

    if (search) {
      const q = search.toLowerCase()
      result = result.filter(
        (s) =>
          s.hostname.toLowerCase().includes(q) ||
          (s.alias_pc ?? "").toLowerCase().includes(q) ||
          (s.laboratory_name ?? "").toLowerCase().includes(q) ||
          (s.session_user_name ?? "").toLowerCase().includes(q) ||
          (s.ip_address ?? "").toLowerCase().includes(q),
      )
    }

    if (statusFilter) {
      result = result.filter((s) => getDerivedStatus(s) === statusFilter)
    }

    return result
  }, [stations, search, statusFilter])

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Monitoring", href: "/monitoring/workstations" },
          { label: "Live Grid Workstation" },
        ]}
        title="Live Grid Workstation"
        description={
          total === 0
            ? "Belum ada workstation terdaftar."
            : `${derivedCounts.online} online • ${derivedCounts.inUse} digunakan • ${derivedCounts.offline} offline • ${stations.length} total • refresh tiap 10 detik`
        }
        actions={
          <div className="flex items-center gap-2">
            <LabFilter value={labFilter} onChange={setLabFilter} />
            <select
              className="h-8 rounded-md border border-input bg-transparent px-3 py-1 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Semua Status</option>
              <option value="online">Online</option>
              <option value="idle">Idle</option>
              <option value="in_use">In Use</option>
              <option value="locked">Locked</option>
              <option value="offline">Offline</option>
              <option value="maintenance">Maintenance</option>
              <option value="disabled">Disabled</option>
            </select>
            <MassLockButton />
          </div>
        }
      />

      {isInitialLoading ? (
        <div className="flex items-center justify-center py-16">
          <Spinner size="lg" label="Memuat data workstation..." />
        </div>
      ) : (
        <DataTable
          data={filtered}
          columns={columns}
          // Never show loading overlay on background refetch — row-level React reconciliation handles updates
          loading={false}
          error={errorMessage}
          searchable
          searchPlaceholder="Cari hostname, IP, lab, pengguna..."
          searchKeys={["hostname", "ip_address", "laboratory_name", "session_user_name"]}
          searchValue={search}
          onSearchChange={setSearch}
          enableExport
          onRefresh={() => pcsQ.refetch()}
          csvFilename="workstation_live_grid"
          description={
            errorMessage
              ? "Terjadi kesalahan saat mengambil data. Coba refresh."
              : "PC dengan heartbeat > 60 detik otomatis ditampilkan sebagai offline. Refresh tiap 10 detik tanpa loading overlay — hanya sel yang berubah yang di-update."
          }
        />
      )}
    </div>
  )
}
