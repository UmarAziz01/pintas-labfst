import { useState } from "react"
import {
  AlertTriangle,
  Wrench,
  Plus,
  Trash2,
  Pencil,
  CheckCircle2,
  Hammer,
  Clock,
  PlayCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"
import { CrudLayout } from "@/components/CrudLayout"
import { SplitEditor } from "@/components/SplitEditor"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/Tabs"
import { useCrudMutation } from "@/lib/queryAdapter"
import { splitEditorStore } from "@/stores/useSplitEditorStore"
import { useSearchParams } from "react-router-dom"
import {
  useDamageReports,
  useLabAssets,
  useLaboratories,
  useUsers,
  useMaintenanceLogs,
  useCreateDamageReport,
  useUpdateDamageReport,
  useUpdateDamageStatus,
  useDeleteDamageReport,
  useCreateMaintenanceLog,
  useDeleteMaintenanceLog,
} from "@/api/hooks"
import type { AssetDamageReport, AssetMaintenanceLog } from "@/api/endpoints/api.service"

const STATUS_BADGE: Record<string, { variant: "default" | "secondary" | "destructive" | "outline"; label: string; icon: React.ReactNode }> = {
  REPORTED: { variant: "outline", label: "Dilaporkan", icon: <Clock className="h-3 w-3" /> },
  IN_REPAIR: { variant: "default", label: "Sedang Diperbaiki", icon: <PlayCircle className="h-3 w-3" /> },
  RESOLVED: { variant: "secondary", label: "Selesai", icon: <CheckCircle2 className="h-3 w-3" /> },
}
const LEVEL_BADGE: Record<string, { variant: "default" | "secondary" | "destructive"; label: string }> = {
  RINGAN: { variant: "secondary", label: "Ringan" },
  SEDANG: { variant: "default", label: "Sedang" },
  BERAT: { variant: "destructive", label: "Berat" },
}

interface DamageForm {
  asset_id: string
  laboratory_id: string
  reported_by: string
  damage_level: string
  description: string
  photo_url: string
  status: string
}
const EMPTY_DAMAGE: DamageForm = {
  asset_id: "",
  laboratory_id: "",
  reported_by: "",
  damage_level: "SEDANG",
  description: "",
  photo_url: "",
  status: "REPORTED",
}

interface MaintForm {
  damage_report_id: string
  handled_by: string
  action_taken: string
  repair_cost: string
  status_after: string
}
const EMPTY_MAINT: MaintForm = {
  damage_report_id: "",
  handled_by: "",
  action_taken: "",
  repair_cost: "0",
  status_after: "RINGAN",
}

export default function DamageReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams() // <-- Titik 1.b: Panggil hook ini
  const activeTab = searchParams.get("tab") || "reports"
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Maintenance", href: "/inventory/damages" },
          { label: "Data Kerusakan" },
        ]}
        title="Data Kerusakan Aset"
        description="Laporan kerusakan aset laboratorium: pelaporan oleh user, transisi status (Dilaporkan → Diperbaiki → Selesai), hingga histori perbaikan oleh teknisi."
      />

      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          setSearchParams((prev) => {
            prev.set("tab", val)
            return prev
          }, { replace: true })
        }}
        variant="underline"
      >
        <TabsList>
          <TabsTrigger value="reports" icon={<AlertTriangle className="h-4 w-4" />}>
            Laporan Kerusakan
          </TabsTrigger>
          <TabsTrigger value="maintenance" icon={<Wrench className="h-4 w-4" />}>
            Riwayat Maintenance
          </TabsTrigger>
        </TabsList>
        <TabsContent value="reports">
          <ReportsTab />
        </TabsContent>
        <TabsContent value="maintenance">
          <MaintenanceTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ─── Reports CRUD ───────────────────────────────────────────────────────
function ReportsTab() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState("")
  const [filterStatus, setFilterStatus] = useState("")
  const [filterLevel, setFilterLevel] = useState("")
  const [filterLab, setFilterLab] = useState("")

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<DamageForm>(EMPTY_DAMAGE)

  const listQ = useDamageReports({
    page,
    page_size: pageSize,
    status: filterStatus || "",
    damage_level: filterLevel || "",
    laboratory_id: filterLab || "00000000-0000-0000-0000-000000000000",
  })
  const rows: AssetDamageReport[] = listQ.data?.data ?? []
  const total = listQ.data?.total ?? 0

  const assetsQ = useLabAssets({ page: 1, page_size: 200 })
  const labsQ = useLaboratories({ page: 1, page_size: 200 })
  const usersQ = useUsers({ page: 1, page_size: 200 })

  const assets = assetsQ.data?.data ?? []
  const labs = labsQ.data?.data ?? []
  const users = usersQ.data?.data ?? []

  const labById = Object.fromEntries(labs.map((l) => [l.id, l]))
  const assetById = Object.fromEntries(assets.map((a) => [a.id, a]))
  const userById = Object.fromEntries(users.map((u) => [u.id, u]))

  const createMut = useCreateDamageReport()
  const updateMut = useUpdateDamageReport()
  const statusMut = useUpdateDamageStatus()
  const deleteMut = useDeleteDamageReport()

  const addMut = useCrudMutation({
    mutator: (data: DamageForm) =>
      createMut.mutateAsync({
        asset_id: data.asset_id,
        laboratory_id: data.laboratory_id,
        reported_by: data.reported_by,
        damage_level: data.damage_level,
        description: data.description,
        photo_url: data.photo_url || null,
        status: data.status,
      }),
    invalidateKey: ["damages", "reports"],
  })
  const updateMut2 = useCrudMutation({
    mutator: (vars: { id: string; data: DamageForm }) =>
      updateMut.mutateAsync({
        id: vars.id,
        data: {
          damage_level: vars.data.damage_level,
          description: vars.data.description,
          photo_url: vars.data.photo_url || null,
          status: vars.data.status,
        },
      }),
    invalidateKey: ["damages", "reports"],
  })
  const statusMut2 = useCrudMutation({
    mutator: (vars: { id: string; status: string }) =>
      statusMut.mutateAsync(vars),
    invalidateKey: ["damages", "reports"],
  })
  const delMut = useCrudMutation({
    mutator: (id: string) => deleteMut.mutateAsync(id),
    invalidateKey: ["damages", "reports"],
  })

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.asset_id || !form.laboratory_id || !form.reported_by || !form.damage_level || !form.description)
      return
    if (editingId) {
      updateMut2.mutate({ id: editingId, data: form })
    } else {
      addMut.mutate(form)
    }
    setEditingId(null)
    setForm(EMPTY_DAMAGE)
    splitEditorStore.closePanel()
  }

  const openAdd = () => {
    splitEditorStore.openPanel()
    setEditingId("")
    setForm(EMPTY_DAMAGE)
  }
  const openEdit = (r: AssetDamageReport) => {
    splitEditorStore.openPanel()
    setEditingId(r.id)
    setForm({
      asset_id: r.asset_id,
      laboratory_id: r.laboratory_id,
      reported_by: r.reported_by,
      damage_level: r.damage_level,
      description: r.description,
      photo_url: r.photo_url ?? "",
      status: r.status || "REPORTED",
    })
  }
  const close = () => {
    setEditingId(null)
    setForm(EMPTY_DAMAGE)
    splitEditorStore.closePanel()
  }

  const filteredRows = search
    ? rows.filter(
        (r) =>
          (r.asset_name || "").toLowerCase().includes(search.toLowerCase()) ||
          (r.asset_code || "").toLowerCase().includes(search.toLowerCase()) ||
          (r.description || "").toLowerCase().includes(search.toLowerCase()),
      )
    : rows

  const columns: Column<AssetDamageReport>[] = [
    {
      key: "created_at",
      label: "Dilaporkan",
      render: (r) =>
        r.created_at ? (
          <span className="text-xs text-zinc-700 dark:text-zinc-300">
            {new Date(r.created_at * 1000).toLocaleString("id-ID")}
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "asset_id",
      label: "Aset",
      render: (r) => {
        const a = assetById[r.asset_id] ?? { asset_code: r.asset_code, name: r.asset_name }
        return (
          <div className="min-w-0">
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
              {a.name ?? "—"}
            </p>
            <p className="font-mono text-[10px] text-primary">{a.asset_code ?? "—"}</p>
          </div>
        )
      },
    },
    {
      key: "laboratory_id",
      label: "Lokasi",
      sortable: false,
      render: (r) => labById[r.laboratory_id]?.name ?? r.laboratory_name ?? "—",
    },
    {
      key: "reported_by",
      label: "Pelapor",
      render: (r) => r.reporter_full_name ?? userById[r.reported_by]?.full_name ?? "—",
    },
    {
      key: "damage_level",
      label: "Tingkat",
      render: (r) => {
        const m = LEVEL_BADGE[r.damage_level] ?? { variant: "outline" as const, label: r.damage_level }
        return <Badge variant={m.variant}>{m.label}</Badge>
      },
    },
    {
      key: "status",
      label: "Status",
      render: (r) => {
        const m = STATUS_BADGE[r.status || ""] ?? {
          variant: "outline" as const,
          label: r.status || "—",
          icon: null,
        }
        return (
          <Badge variant={m.variant} className="gap-1">
            {m.icon}
            {m.label}
          </Badge>
        )
      },
    },
  ]

  return (
    <CrudLayout
      panel={
        <SplitEditor
          open={isOpen}
          title={isAdd ? "Laporkan Kerusakan" : "Edit Laporan"}
          onClose={close}
          saveLabel={isAdd ? "Laporkan" : "Perbarui"}
          footerActions={
            <Button type="submit" form="damage-form" size="sm">
              {isAdd ? "Laporkan" : "Perbarui"}
            </Button>
          }
        >
          <form id="damage-form" onSubmit={submit} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Aset *
              </label>
              <select
                value={form.asset_id}
                onChange={(e) => {
                  const newAssetId = e.target.value
                  const a = assetById[newAssetId]
                  setForm({
                    ...form,
                    asset_id: newAssetId,
                    laboratory_id: a?.laboratory_id ?? form.laboratory_id,
                  })
                }}
                required
                className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
              >
                <option value="">— Pilih aset —</option>
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    [{a.asset_code}] {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Lab *
                </label>
                <select
                  value={form.laboratory_id}
                  onChange={(e) => setForm({ ...form, laboratory_id: e.target.value })}
                  required
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
                >
                  <option value="">— Pilih lab —</option>
                  {labs.map((l) => (
                    <option key={l.id} value={l.id}>
                      [{l.code}] {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Tingkat *
                </label>
                <select
                  value={form.damage_level}
                  onChange={(e) => setForm({ ...form, damage_level: e.target.value })}
                  required
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
                >
                  <option value="RINGAN">Ringan</option>
                  <option value="SEDANG">Sedang</option>
                  <option value="BERAT">Berat</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Pelapor *
              </label>
              <select
                value={form.reported_by}
                onChange={(e) => setForm({ ...form, reported_by: e.target.value })}
                required
                className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
              >
                <option value="">— Pilih pelapor —</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name ?? u.username ?? u.email ?? u.id}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Deskripsi *
              </label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Layar laptop bergaris vertikal…"
                required
                rows={3}
                className="mt-1 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 py-2 text-sm placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-primary resize-y"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  URL Foto
                </label>
                <Input
                  value={form.photo_url}
                  onChange={(e) => setForm({ ...form, photo_url: e.target.value })}
                  placeholder="https://…"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Status *
                </label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  required
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
                >
                  <option value="REPORTED">Dilaporkan</option>
                  <option value="IN_REPAIR">Sedang Diperbaiki</option>
                  <option value="RESOLVED">Selesai</option>
                </select>
              </div>
            </div>
          </form>
        </SplitEditor>
      }
    >
      <DataTable
        data={filteredRows}
        columns={columns}
        loading={listQ.isLoading}
        searchable
        searchValue={search}
        onSearchChange={(v) => {
          setSearch(v)
          setPage(1)
        }}
        searchPlaceholder="Cari aset / deskripsi..."
        searchKeys={["asset_name", "asset_code", "description"]}
        enableExport
        csvFilename="damage_reports"
        description={`${total} laporan`}
        serverSide
        currentPage={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n)
          setPage(1)
        }}
        toolbar={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value)
                setPage(1)
              }}
              className="h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-2 text-xs"
            >
              <option value="">Semua Status</option>
              <option value="REPORTED">Dilaporkan</option>
              <option value="IN_REPAIR">Sedang Diperbaiki</option>
              <option value="RESOLVED">Selesai</option>
            </select>
            <select
              value={filterLevel}
              onChange={(e) => {
                setFilterLevel(e.target.value)
                setPage(1)
              }}
              className="h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-2 text-xs"
            >
              <option value="">Semua Tingkat</option>
              <option value="RINGAN">Ringan</option>
              <option value="SEDANG">Sedang</option>
              <option value="BERAT">Berat</option>
            </select>
            <select
              value={filterLab}
              onChange={(e) => {
                setFilterLab(e.target.value)
                setPage(1)
              }}
              className="h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-2 text-xs"
            >
              <option value="">Semua Lab</option>
              {labs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.code}
                </option>
              ))}
            </select>
            <Button type="button" onClick={openAdd} className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0">
              <Plus className="h-3.5 w-3.5" />
              Laporkan
            </Button>
          </div>
        }
        rowActions={(r) => (
          <div className="inline-flex items-center gap-1 justify-end">
            {/* Quick status transitions */}
            {r.status !== "IN_REPAIR" && r.status !== "RESOLVED" && (
              <Button
                size="icon-xs"
                variant="ghost"
                title="Mulai perbaikan"
                onClick={() => statusMut2.mutate({ id: r.id, status: "IN_REPAIR" })}
              >
                <PlayCircle className="h-3.5 w-3.5 text-blue-600" />
              </Button>
            )}
            {r.status !== "RESOLVED" && (
              <Button
                size="icon-xs"
                variant="ghost"
                title="Tandai selesai"
                onClick={() => statusMut2.mutate({ id: r.id, status: "RESOLVED" })}
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              </Button>
            )}
            <Button
              size="icon-xs"
              variant="ghost"
              onClick={() => openEdit(r)}
              title="Edit laporan"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
              onClick={() => {
                if (confirm(`Hapus laporan kerusakan ini?`)) delMut.mutate(r.id)
              }}
              title="Hapus laporan"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      />
    </CrudLayout>
  )
}

// ─── Maintenance Tab ────────────────────────────────────────────────────
function MaintenanceTab() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [form, setForm] = useState<MaintForm>(EMPTY_MAINT)

  const listQ = useMaintenanceLogs({ page, page_size: pageSize })
  const reportsQ = useDamageReports({ page: 1, page_size: 200 })
  const usersQ = useUsers({ page: 1, page_size: 200 })

  const rows: AssetMaintenanceLog[] = listQ.data?.data ?? []
  const total = listQ.data?.total ?? 0

  const reports = reportsQ.data?.data ?? []
  const users = usersQ.data?.data ?? []

  const createMut = useCreateMaintenanceLog()
  const deleteMut = useDeleteMaintenanceLog()

  const addMut = useCrudMutation({
    mutator: (data: MaintForm) =>
      createMut.mutateAsync({
        damage_report_id: data.damage_report_id,
        handled_by: data.handled_by,
        action_taken: data.action_taken,
        repair_cost: data.repair_cost,
        status_after: data.status_after,
      } as any),
    invalidateKey: ["damages", "maintenance-logs"],
  })
  const delMut = useCrudMutation({
    mutator: (id: string) => deleteMut.mutateAsync(id),
    invalidateKey: ["damages", "maintenance-logs"],
  })

  const isOpen = splitEditorStore.isOpen

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (
      !form.damage_report_id ||
      !form.handled_by ||
      !form.action_taken ||
      !form.status_after
    )
      return
    addMut.mutate(form)
    setForm(EMPTY_MAINT)
    splitEditorStore.closePanel()
  }

  const openAdd = () => {
    splitEditorStore.openPanel()
    setForm(EMPTY_MAINT)
  }
  const close = () => {
    setForm(EMPTY_MAINT)
    splitEditorStore.closePanel()
  }

  const reportById = Object.fromEntries(reports.map((r) => [r.id, r]))

  const columns: Column<AssetMaintenanceLog>[] = [
    {
      key: "repaired_at",
      label: "Tanggal",
      render: (r) =>
        r.repaired_at ? new Date(r.repaired_at * 1000).toLocaleString("id-ID") : "—",
    },
    {
      key: "damage_report_id",
      label: "Laporan",
      render: (r) => {
        const dr = reportById[r.damage_report_id]
        return dr ? `[${dr.asset_code}] ${dr.asset_name}` : r.damage_report_id.slice(0, 8) + "…"
      },
    },
    {
      key: "handled_by",
      label: "Penangan",
      render: (r) => r.handler_full_name ?? users.find((u) => u.id === r.handled_by)?.full_name ?? r.handled_by.slice(0, 8) + "…",
    },
    {
      key: "action_taken",
      label: "Tindakan",
      sortable: false,
      render: (r) => (
        <span className="text-xs text-zinc-700 dark:text-zinc-300 line-clamp-2">
          {r.action_taken}
        </span>
      ),
    },
    {
      key: "repair_cost",
      label: "Biaya",
      render: (r) => (
        <span className="font-mono">
          {r.repair_cost
            ? new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(r.repair_cost))
            : "—"}
        </span>
      ),
    },
    {
      key: "status_after",
      label: "Status Akhir",
      render: (r) => {
        const m = LEVEL_BADGE[r.status_after] ?? { variant: "outline" as const, label: r.status_after }
        return <Badge variant={m.variant}>{m.label}</Badge>
      },
    },
  ]

  return (
    <CrudLayout
      panel={
        <SplitEditor
          open={isOpen}
          title="Catat Maintenance Log"
          onClose={close}
          saveLabel="Simpan"
          footerActions={
            <Button type="submit" form="maint-form" size="sm">
              Simpan
            </Button>
          }
        >
          <form id="maint-form" onSubmit={submit} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Laporan Kerusakan *
              </label>
              <select
                value={form.damage_report_id}
                onChange={(e) =>
                  setForm({ ...form, damage_report_id: e.target.value })
                }
                required
                className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
              >
                <option value="">— Pilih laporan —</option>
                {reports.map((r) => (
                  <option key={r.id} value={r.id}>
                    [{r.asset_code}] {r.asset_name} — {r.damage_level}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Penangan *
              </label>
              <select
                value={form.handled_by}
                onChange={(e) => setForm({ ...form, handled_by: e.target.value })}
                required
                className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
              >
                <option value="">— Pilih penangan —</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name ?? u.username ?? u.email ?? u.id}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Tindakan *
              </label>
              <textarea
                value={form.action_taken}
                onChange={(e) =>
                  setForm({ ...form, action_taken: e.target.value })
                }
                placeholder="Ganti LCD baru dengan tipe…"
                required
                rows={3}
                className="mt-1 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary resize-y"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Biaya (IDR)
                </label>
                <Input
                  type="number"
                  value={form.repair_cost}
                  onChange={(e) =>
                    setForm({ ...form, repair_cost: e.target.value })
                  }
                  min={0}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Status Akhir *
                </label>
                <select
                  value={form.status_after}
                  onChange={(e) =>
                    setForm({ ...form, status_after: e.target.value })
                  }
                  required
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
                >
                  <option value="RINGAN">Ringan</option>
                  <option value="SEDANG">Sedang</option>
                  <option value="BERAT">Berat</option>
                </select>
              </div>
            </div>
          </form>
        </SplitEditor>
      }
    >
      <DataTable
        data={rows}
        columns={columns}
        loading={listQ.isLoading}
        enableExport
        csvFilename="maintenance_logs"
        description={`${total} log perbaikan`}
        serverSide
        currentPage={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n)
          setPage(1)
        }}
        toolbar={
          <Button type="button" onClick={openAdd} className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0">
            <Hammer className="h-3.5 w-3.5" />
            Catat Maintenance
          </Button>
        }
        rowActions={(r) => (
          <div className="inline-flex items-center gap-1 justify-end">
            <Button
              size="icon-xs"
              variant="ghost"
              className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
              onClick={() => {
                if (confirm("Hapus log maintenance ini?")) delMut.mutate(r.id)
              }}
              title="Hapus log"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      />
    </CrudLayout>
  )
}
