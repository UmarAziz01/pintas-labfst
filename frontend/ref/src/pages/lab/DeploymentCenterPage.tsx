import { useMemo, useState } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  Globe,
  Layers,
  Monitor,
  Plus,
  Power,
  RefreshCcw,
  RotateCw,
  Save,
  Server,
  Settings,
  Wifi,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/PageHeader"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { DataTable, type Column } from "@/components/DataTable"
import {
  useAutoBulkSlots,
  useDaemonConfig,
  useDownloadInstaller,
  useLaboratories,
  usePCAssets,
  useRotateToken,
  useUpdateDaemonConfig,
} from "@/api/hooks"
import type { Laboratory, RotateTokenResult } from "@/api/endpoints/api.service"

interface SlotForm {
  count: number
  aliasPrefix: string
  mode: "skip_existing" | "sequential"
  maxSeat: number
}

interface Banner {
  type: "ok" | "err"
  text: string
}

const EMPTY_SLOT_FORM: SlotForm = {
  count: 10,
  aliasPrefix: "",
  mode: "skip_existing",
  maxSeat: 50,
}

export default function DeploymentCenterPage() {
  const labsQ = useLaboratories({ page: 1, page_size: 200 })
  const autoBulkMut = useAutoBulkSlots()
  const downloadInstallerMut = useDownloadInstaller()
  const rotateTokenMut = useRotateToken()
  const daemonConfigQ = useDaemonConfig()
  const updateDaemonConfigMut = useUpdateDaemonConfig()

  const [selectedLabId, setSelectedLabId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [slotForm, setSlotForm] = useState<SlotForm>(EMPTY_SLOT_FORM)
  const [banner, setBanner] = useState<Banner | null>(null)
  // Token rotation modal state
  const [tokenModalOpen, setTokenModalOpen] = useState(false)
  const [tokenResult, setTokenResult] = useState<RotateTokenResult | null>(null)
  const [tokenCopied, setTokenCopied] = useState(false)
  // Daemon config settings
  const [configModalOpen, setConfigModalOpen] = useState(false)
  const [configForm, setConfigForm] = useState({ backend_url: "", wss_port: "9002", rest_port: "8002" })
  const [configBanner, setConfigBanner] = useState<Banner | null>(null)

  // PC query untuk lab yang dipilih (page_size besar supaya semua slot
  // tampil tanpa paginasi internal — halaman ini ringkasan, bukan CRUD).
  const pcsQ = usePCAssets(
    { page: 1, page_size: 200, laboratory_id: selectedLabId ?? "" },
    { enabled: !!selectedLabId },
  )

  const labs: Laboratory[] = labsQ.data?.data ?? []
  const selectedLab = labs.find((l) => l.id === selectedLabId) ?? null
  const pcs = pcsQ.data?.data ?? []

  // Stats summary di header cards
  const stats = useMemo(() => {
    const totalLabs = labs.length
    const operationalLabs = labs.filter((l) => l.is_operational !== false).length
    const withPrefix = labs.filter(
      (l) => l.hostname_prefix && l.hostname_prefix.trim().length > 0,
    ).length
    const totalCapacity = labs.reduce((acc, l) => acc + (l.capacity ?? 0), 0)
    return { totalLabs, operationalLabs, withPrefix, totalCapacity }
  }, [labs])

  const openBulkDialog = (lab: Laboratory) => {
    setSelectedLabId(lab.id)
    setSlotForm({
      ...EMPTY_SLOT_FORM,
      maxSeat: lab.capacity ?? 50,
      aliasPrefix: `PC-${lab.code}`,
    })
    setDialogOpen(true)
  }

  const submitBulk = () => {
    if (!selectedLabId) return
    if (slotForm.count < 1 || slotForm.count > 200) {
      setBanner({
        type: "err",
        text: "Jumlah slot harus antara 1..200.",
      })
      return
    }
    autoBulkMut.mutate(
      {
        labId: selectedLabId,
        data: {
          count: slotForm.count,
          alias_prefix: slotForm.aliasPrefix || undefined,
          mode: slotForm.mode,
          max_seat: slotForm.maxSeat,
        },
      },
      {
        onSuccess: (resp) => {
          const range =
            resp.hostnames.length > 0
              ? `${resp.hostnames[0]} → ${resp.hostnames[resp.hostnames.length - 1]}`
              : ""
          setBanner({
            type: "ok",
            text: `${resp.actual_count} slot PC berhasil dibuat (${resp.mode}). ${range}`,
          })
          setDialogOpen(false)
        },
        onError: (err: unknown) => {
          const msg = err instanceof Error ? err.message : "Gagal generate slot"
          setBanner({ type: "err", text: `Auto-bulk slot gagal: ${msg}` })
        },
      },
    )
  }

  const downloadInstallerFor = (lab: Laboratory) => {
    downloadInstallerMut.mutate(
      { labId: lab.id, labCode: lab.code },
      {
        onSuccess: ({ blob, filename }) => {
          // Trigger browser download via Blob + anchor.
          const url = URL.createObjectURL(blob)
          const a = document.createElement("a")
          a.href = url
          a.download = filename
          document.body.appendChild(a)
          a.click()
          a.remove()
          URL.revokeObjectURL(url)
          setBanner({
            type: "ok",
            text: `Installer bundle ${lab.name} berhasil di-download (${lab.code}). Distribusikan ke PC lab via flashdisk / share folder.`,
          })
        },
        onError: (err: unknown) => {
          const msg = err instanceof Error ? err.message : "Gagal download installer"
          setBanner({ type: "err", text: `Download installer gagal: ${msg}` })
        },
      },
    )
  }

  const openRotateToken = (pc: { id: string; hostname: string }) => {
    rotateTokenMut.mutate(pc.id, {
      onSuccess: (resp) => {
        setTokenResult(resp)
        setTokenCopied(false)
        setTokenModalOpen(true)
      },
      onError: (err: unknown) => {
        const msg = err instanceof Error ? err.message : "Gagal rotate token"
        setBanner({ type: "err", text: `Rotate token gagal: ${msg}` })
      },
    })
  }

  const copyToken = async () => {
    if (!tokenResult) return
    try {
      await navigator.clipboard.writeText(tokenResult.daemon_token)
      setTokenCopied(true)
      setTimeout(() => setTokenCopied(false), 2500)
    } catch {
      // Fallback: select text.
      const el = document.getElementById("token-input") as HTMLInputElement | null
      el?.select()
    }
  }

  const openConfigModal = () => {
    const cfg = daemonConfigQ.data
    setConfigForm({
      backend_url: cfg?.backend_url ?? "",
      wss_port: cfg?.wss_port ?? "9002",
      rest_port: cfg?.rest_port ?? "8002",
    })
    setConfigBanner(null)
    setConfigModalOpen(true)
  }

  const submitConfig = () => {
    if (!configForm.backend_url.trim()) {
      setConfigBanner({ type: "err", text: "Backend URL wajib diisi." })
      return
    }
    updateDaemonConfigMut.mutate(
      {
        backend_url: configForm.backend_url.trim(),
        wss_port: configForm.wss_port || "9002",
        rest_port: configForm.rest_port || "8002",
      },
      {
        onSuccess: (resp) => {
          setConfigBanner({
            type: "ok",
            text: `Konfigurasi berhasil diupdate (v${resp.config_version}). Semua daemon akan switch dalam 10 detik.`,
          })
          daemonConfigQ.refetch()
        },
        onError: (err: unknown) => {
          const msg = err instanceof Error ? err.message : "Gagal update konfigurasi"
          setConfigBanner({ type: "err", text: msg })
        },
      },
    )
  }

  const labColumns: Column<Laboratory>[] = [
    {
      key: "code",
      label: "Kode",
      render: (l) => (
        <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
          {l.code}
        </span>
      ),
    },
    { key: "name", label: "Nama Lab" },
    {
      key: "prefix",
      label: "Prefix",
      render: (l) =>
        l.hostname_prefix ? (
          <Badge variant="secondary" className="font-mono">
            {l.hostname_prefix}
          </Badge>
        ) : (
          <span className="text-xs text-zinc-400">—</span>
        ),
    },
    {
      key: "capacity",
      label: "Kapasitas",
      render: (l) => (
        <span className="text-sm tabular-nums">{l.capacity ?? 0}</span>
      ),
    },
    {
      key: "next",
      label: "Next Hostname",
      render: (l) =>
        l.next_hostname ? (
          <span className="font-mono text-xs text-zinc-600 dark:text-zinc-400">
            {l.next_hostname}
          </span>
        ) : (
          <span className="text-xs text-zinc-400">—</span>
        ),
    },
    {
      key: "actions",
      label: "Aksi",
      render: (l) => (
        <div className="flex items-center gap-1.5">
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              setSelectedLabId(l.id)
            }}
          >
            <Monitor className="mr-1 h-3 w-3" />
            Lihat Slot
          </Button>
          <Button size="xs" onClick={() => openBulkDialog(l)}>
            <Plus className="mr-1 h-3 w-3" />
            Auto-Bulk
          </Button>
          <Button
            size="xs"
            variant="secondary"
            onClick={() => downloadInstallerFor(l)}
            disabled={downloadInstallerMut.isPending}
            title="Download installer bundle (ZIP)"
          >
            <Download className="mr-1 h-3 w-3" />
            Installer
          </Button>
        </div>
      ),
    },
  ]

  const pcColumns: Column<(typeof pcs)[number]>[] = [
    {
      key: "hostname",
      label: "Hostname",
      render: (p) => (
        <span className="font-mono text-sm">{p.hostname}</span>
      ),
    },
    {
      key: "alias",
      label: "Alias",
      render: (p) =>
        p.alias_pc ? (
          <Badge variant="outline">{p.alias_pc}</Badge>
        ) : (
          <span className="text-xs text-zinc-400">—</span>
        ),
    },
    {
      key: "status",
      label: "Status",
      render: (p) =>
        p.status ? (
          <Badge
            variant={p.status === "online" ? "default" : "secondary"}
            className="capitalize"
          >
            {p.status}
          </Badge>
        ) : (
          <Badge variant="outline" className="text-zinc-500">
            Kosong
          </Badge>
        ),
    },
    {
      key: "last",
      label: "Last Ping",
      render: (p) =>
        p.last_ping_at ? (
          <span className="text-xs tabular-nums text-zinc-500">
            {new Date(p.last_ping_at * 1000).toLocaleString("id-ID", {
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        ) : (
          <span className="text-xs text-zinc-400">—</span>
        ),
    },
    {
      key: "actions",
      label: "Aksi",
      render: (p) => (
        <Button
          size="xs"
          variant="outline"
          onClick={() => openRotateToken(p)}
          disabled={rotateTokenMut.isPending}
          title="Force-rotate daemon token (token lama di-revoke)"
        >
          <RotateCw className="mr-1 h-3 w-3" />
          Rotate Token
        </Button>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Manajemen Lab", href: "/laboratorium/master" },
          { label: "Deployment Center" },
        ]}
        title="Deployment Center"
        description="Auto-bulk slot PC, distribusi installer bundle per-lab, dan rotate daemon token untuk on-boarding / re-deployment PC lab."
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => labsQ.refetch()}
            disabled={labsQ.isFetching}
          >
            <RefreshCcw
              className={`mr-1 h-3.5 w-3.5 ${labsQ.isFetching ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        }
      />

      {banner && (
        <div
          role="status"
          className={
            "flex items-start gap-2 rounded-md border p-3 text-sm " +
            (banner.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200"
              : "border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200")
          }
        >
          {banner.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0" />
          ) : (
            <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          )}
          <span className="flex-1">{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs underline opacity-70 hover:opacity-100"
          >
            tutup
          </button>
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Lab</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {stats.totalLabs}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Operasional</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {stats.operationalLabs}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Hostname Prefix OK</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {stats.withPrefix}
              <span className="ml-1 text-sm font-normal text-zinc-500">
                / {stats.totalLabs}
              </span>
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Kapasitas PC</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {stats.totalCapacity}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Daemon Config — Live Push Settings */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Wifi className="h-4 w-4" />
            Konfigurasi Backend Daemon
            <Badge variant="outline" className="ml-1 text-xs font-normal">
              Live Push
            </Badge>
          </CardTitle>
          <CardDescription>
            Update IP/URL backend yang di-push ke semua daemon aktif dalam ~10
            detik. Tidak perlu install ulang agent. Perubahan langsung dicoba
            dalam 20 detik — jika gagal, daemon revert ke config sebelumnya.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {daemonConfigQ.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-zinc-500">
              <div className="h-4 w-4 rounded-full border-2 border-zinc-300 border-t-zinc-600 animate-spin" />
              Memuat konfigurasi...
            </div>
          ) : daemonConfigQ.isError ? (
            <div className="flex items-center gap-2 text-sm text-red-600">
              <XCircle className="h-4 w-4" />
              Gagal memuat konfigurasi daemon
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-4 rounded-md border p-3 text-sm">
                <div>
                  <span className="text-xs text-zinc-500">Backend URL</span>
                  <div className="font-mono font-medium">
                    {daemonConfigQ.data?.backend_url ?? "—"}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-zinc-500">WSS Port</span>
                  <div className="font-mono font-medium">
                    {daemonConfigQ.data?.wss_port ?? "—"}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-zinc-500">REST Port</span>
                  <div className="font-mono font-medium">
                    {daemonConfigQ.data?.rest_port ?? "—"}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-zinc-500">Config Version</span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary" className="font-mono">
                      v{daemonConfigQ.data?.config_version ?? 0}
                    </Badge>
                    <span className="text-xs text-zinc-400">
                      (polled oleh daemon setiap 10s)
                    </span>
                  </div>
                </div>
                <div className="col-span-2">
                  <span className="text-xs text-zinc-500">Backend IPs (4-node round-robin)</span>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {(daemonConfigQ.data?.backend_ips ?? []).map((ip, i) => (
                      <Badge key={i} variant="outline" className="font-mono text-xs">
                        {ip}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <p className="text-xs text-zinc-500">
                  Perubahan berlaku dalam ~10 detik. Daemon akan coba koneksi
                  baru selama 20 detik sebelum revert.
                </p>
                <Button size="sm" variant="outline" onClick={openConfigModal}>
                  <Settings className="mr-1 h-3.5 w-3.5" />
                  Update Config
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Lab table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Server className="h-4 w-4" />
            Daftar Laboratorium
          </CardTitle>
          <CardDescription>
            Pilih lab untuk melihat slot PC, generate slot baru, atau
            download installer bundle untuk distribusi ke lab.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable<Laboratory>
            data={labs}
            columns={labColumns}
            loading={labsQ.isLoading}
            searchable
            searchPlaceholder="Cari kode / nama lab..."
            emptyMessage="Belum ada laboratorium. Buat lab baru terlebih dahulu di Master Prodi & Lab."
          />
        </CardContent>
      </Card>

      {/* Slot PC tabel */}
      {selectedLab && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Cpu className="h-4 w-4" />
              Slot PC — {selectedLab.name} ({pcs.length})
            </CardTitle>
            <CardDescription>
              Hostname format:{" "}
              <span className="font-mono">
                {selectedLab.faculty_name ?? "FST"}-
                {selectedLab.study_program_name?.slice(0, 4).toUpperCase() ??
                  "PRODI"}-
                {selectedLab.hostname_prefix ?? "LAB"}-NN
              </span>
              . PC dengan status "Kosong" belum di-install agent. Klik
              "Rotate Token" untuk force-rotate daemon token PC.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              data={pcs}
              columns={pcColumns}
              loading={pcsQ.isFetching}
              emptyMessage={`Belum ada slot PC di lab ini. Klik Auto-Bulk pada baris lab untuk generate ${selectedLab.capacity ?? 30} slot.`}
            />
          </CardContent>
        </Card>
      )}

      {/* Installer workflow help */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Download className="h-4 w-4" />
            Workflow Bundle Installer
          </CardTitle>
          <CardDescription>
            Bundle installer per-lab berisi binary daemon, config.json
            (lab_code + backend URL ter-bake), install/uninstall script.
            Setelah auto-bulk slot, klik "Installer" pada baris lab untuk
            download ZIP, salin ke flashdisk, jalankan install_service.bat
            sebagai Administrator di tiap PC lab. Zero-touch handshake
            dengan backend (agent-register).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="ml-4 space-y-1 text-sm text-zinc-700 dark:text-zinc-300">
            <li>
              1. Pastikan lab sudah punya <span className="font-mono">hostname_prefix</span>{" "}
              (cek kolom Prefix di tabel lab).
            </li>
            <li>2. Klik Auto-Bulk pada lab untuk generate slot PC.</li>
            <li>3. Klik Installer pada lab untuk download ZIP bundle.</li>
            <li>
              4. Salin ZIP ke flashdisk, jalankan{" "}
              <span className="font-mono">install_service.bat</span> di tiap
              PC sebagai Administrator.
            </li>
            <li>
              5. Service <span className="font-mono">SimlabWatchdog</span>{" "}
              start otomatis & handshake dengan backend.
            </li>
            <li>
              6. Pantau status dari Workstation Monitor atau list PC di
              atas. Token bocor? Klik "Rotate Token" untuk invalidate.
            </li>
          </ol>
        </CardContent>
      </Card>

      {/* Dialog Auto-Bulk Slot */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Power className="h-4 w-4" />
              Auto-Bulk Slot PC
            </DialogTitle>
            <DialogDescription>
              {selectedLab && (
                <>
                  Generate slot PC untuk{" "}
                  <span className="font-semibold">{selectedLab.name}</span>.
                  Backend akan increment seed, insert pc_assets rows, dan
                  return hostname yang ter-reservasi.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Jumlah slot (1..200)
              </label>
              <Input
                type="number"
                min={1}
                max={200}
                value={slotForm.count}
                onChange={(e) =>
                  setSlotForm({ ...slotForm, count: Number(e.target.value) })
                }
              />
            </div>

            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Mode
              </label>
              <select
                value={slotForm.mode}
                onChange={(e) =>
                  setSlotForm({
                    ...slotForm,
                    mode: e.target.value as SlotForm["mode"],
                  })
                }
                className="mt-1 flex h-9 w-full rounded-md border border-zinc-200 bg-white px-3 py-1 text-sm text-zinc-900 shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <option value="skip_existing">
                  skip_existing — reuse seat dari PC yang dihapus
                </option>
                <option value="sequential">
                  sequential — seed berurutan tanpa reuse
                </option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Prefix alias (opsional)
                </label>
                <Input
                  value={slotForm.aliasPrefix}
                  onChange={(e) =>
                    setSlotForm({
                      ...slotForm,
                      aliasPrefix: e.target.value,
                    })
                  }
                  placeholder="PC-LAB1"
                  maxLength={16}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Max seat (skip_existing)
                </label>
                <Input
                  type="number"
                  min={1}
                  max={200}
                  value={slotForm.maxSeat}
                  onChange={(e) =>
                    setSlotForm({
                      ...slotForm,
                      maxSeat: Number(e.target.value),
                    })
                  }
                />
              </div>
            </div>

            <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                <div>
                  Pastikan fakultas + prodi + lab sudah punya{" "}
                  <span className="font-mono">hostname_prefix</span>. Kalau
                  belum, response akan error 500 dan lab akan di-soft-delete
                  (rollback).
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={autoBulkMut.isPending}
            >
              Batal
            </Button>
            <Button
              size="sm"
              onClick={submitBulk}
              disabled={autoBulkMut.isPending}
            >
              {autoBulkMut.isPending ? (
                <>
                  <Layers className="mr-1 h-3.5 w-3.5 animate-pulse" />
                  Generating...
                </>
              ) : (
                <>
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Generate {slotForm.count} Slot
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Rotate Token — tampilkan token SEKALI */}
      <Dialog
        open={tokenModalOpen}
        onOpenChange={(o) => {
          setTokenModalOpen(o)
          if (!o) {
            setTokenResult(null)
            setTokenCopied(false)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RotateCw className="h-4 w-4" />
              Token Baru untuk {tokenResult?.hostname}
            </DialogTitle>
            <DialogDescription>
              Token di bawah ini hanya ditampilkan SEKALI. Salin ke{" "}
              <span className="font-mono">C:\ProgramData\SIMLAB\config.json</span>{" "}
              di PC lab, lalu restart service
              (<span className="font-mono">sc stop &amp;&amp; sc start SimlabWatchdog</span>).
            </DialogDescription>
          </DialogHeader>

          {tokenResult && (
            <div className="space-y-3">
              <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                <div className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                  <div>
                    Token lama sudah di-revoke. PC akan gagal heartbeat
                    sampai config.json di-update.
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Daemon Token
                </label>
                <div className="mt-1 flex items-center gap-1.5">
                  <Input
                    id="token-input"
                    readOnly
                    value={tokenResult.daemon_token}
                    className="font-mono text-xs"
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={copyToken}
                    type="button"
                  >
                    <Copy className="mr-1 h-3 w-3" />
                    {tokenCopied ? "Tersalin" : "Copy"}
                  </Button>
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-zinc-500">
                  <span>
                    Prefix:{" "}
                    <span className="font-mono">
                      {tokenResult.daemon_token_prefix}
                    </span>
                  </span>
                  <span>
                    PC ID:{" "}
                    <span className="font-mono">
                      {tokenResult.pc_id.slice(0, 8)}…
                    </span>
                  </span>
                  <span>
                    Rotated:{" "}
                    {new Date(tokenResult.rotated_at * 1000).toLocaleString(
                      "id-ID",
                    )}
                  </span>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setTokenModalOpen(false)}
            >
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Update Daemon Config */}
      <Dialog
        open={configModalOpen}
        onOpenChange={(o) => {
          setConfigModalOpen(o)
          if (!o) setConfigBanner(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Globe className="h-4 w-4" />
              Update Konfigurasi Backend Daemon
            </DialogTitle>
            <DialogDescription>
              Backend URL baru akan di-push ke semua daemon aktif. Mereka
              otomatis switch dalam ~10 detik. Jika gagal connect selama 20
              detik, daemon revert ke config sebelumnya tanpa install ulang.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {configBanner && (
              <div
                className={
                  "flex items-start gap-2 rounded-md border p-3 text-sm " +
                  (configBanner.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200"
                    : "border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200")
                }
              >
                {configBanner.type === "ok" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                )}
                <span>{configBanner.text}</span>
              </div>
            )}

            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Backend URL
              </label>
              <Input
                value={configForm.backend_url}
                onChange={(e) =>
                  setConfigForm({ ...configForm, backend_url: e.target.value })
                }
                placeholder="http://75.75.75.50:8002"
                className="mt-1 font-mono text-sm"
              />
              <p className="mt-1 text-xs text-zinc-500">
                IP/hostname diekstrak untuk 4-node round-robin
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  WSS Port
                </label>
                <Input
                  value={configForm.wss_port}
                  onChange={(e) =>
                    setConfigForm({ ...configForm, wss_port: e.target.value })
                  }
                  placeholder="9002"
                  className="mt-1 font-mono text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  REST Port
                </label>
                <Input
                  value={configForm.rest_port}
                  onChange={(e) =>
                    setConfigForm({ ...configForm, rest_port: e.target.value })
                  }
                  placeholder="8002"
                  className="mt-1 font-mono text-sm"
                />
              </div>
            </div>

            <div className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                <div>
                  Pastikan backend baru sudah berjalan dan port WSS/REST sudah
                  terbuka di firewall. Jika salah, daemon akan revert setelah
                  20 detik.
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setConfigModalOpen(false)}
              disabled={updateDaemonConfigMut.isPending}
            >
              Batal
            </Button>
            <Button
              size="sm"
              onClick={submitConfig}
              disabled={updateDaemonConfigMut.isPending}
            >
              {updateDaemonConfigMut.isPending ? (
                <>
                  <div className="mr-1 h-3.5 w-3.5 rounded-full border-2 border-white/50 border-t-white animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Save className="mr-1 h-3.5 w-3.5" />
                  Simpan &amp; Push
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}