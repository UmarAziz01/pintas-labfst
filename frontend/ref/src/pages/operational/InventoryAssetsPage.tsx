import { useMemo, useState } from "react"
import { Cpu, Plus, Trash2, Pencil, MapPin, HardDrive, Wifi, Layers, Link2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"
import { Spinner } from "@/components/Spinner"
import { BulkDeleteDialog } from "@/components/BulkDeleteDialog"
import { GenerateFromLabAssetsDialog } from "@/pages/operational/GenerateFromLabAssetsDialog"
import { BulkLinkOrphanPCsDialog } from "@/pages/operational/BulkLinkOrphanPCsDialog"
import {
  usePCAssets,
  useLaboratories,
  useCreatePCAsset,
  useUpdatePCAsset,
  useDeletePCAsset,
  useBulkCreatePCAssets,
} from "@/api/hooks"
import type { PCAsset, Laboratory } from "@/api/endpoints/api.service"
import {
  PC_ASSET_STATUS_LABEL,
  PC_ASSET_STATUS_BADGE,
  isPCAssetStatus,
} from "@/api/types"

interface PCAssetForm {
  laboratory_id: string
  asset_id: string
  alias_pc: string
  hostname: string
  ip_address: string
  mac_address: string
  status: string
  processor_spec: string
  ram_gb: string
  storage_spec: string
}

const EMPTY_FORM: PCAssetForm = {
  laboratory_id: "",
  asset_id: "",
  alias_pc: "",
  hostname: "",
  ip_address: "",
  mac_address: "",
  status: "offline",
  processor_spec: "",
  ram_gb: "",
  storage_spec: "",
}

const PC_STATUS_OPTIONS = [
  { value: "online", label: "Online" },
  { value: "idle", label: "Idle" },
  { value: "in_use", label: "In Use" },
  { value: "locked", label: "Locked" },
  { value: "offline", label: "Offline" },
  { value: "maintenance", label: "Maintenance" },
  { value: "disabled", label: "Disabled" },
  { value: "recovering", label: "Recovering" },
]

// ─── Bulk-Create Dialog ────────────────────────────────────────────────────

function BulkCreateDialog({
  open,
  onOpenChange,
  labs,
  onConfirm,
  loading,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  labs: Laboratory[]
  onConfirm: (data: { laboratory_id: string; count: number; alias_prefix?: string }) => void
  loading: boolean
}) {
  const [labID, setLabID] = useState("")
  const [count, setCount] = useState(30)
  const [aliasPrefix, setAliasPrefix] = useState("PC")

  const selectedLab = labs.find((l) => l.id === labID) ?? null
  const valid = labID && count >= 1 && count <= 100

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Layers className="h-4 w-4" />
            Generate PC Massal
          </DialogTitle>
          <DialogDescription>
            Generate banyak PC sekaligus dengan hostname otomatis dari template
            faculty-prodi-lab. Sequence naik per-lab; tidak ada konflik hostname
            untuk host yang dibuat dari template yang sama.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-4 py-2">
          <div className="col-span-2">
            <Label htmlFor="bulk-lab">Lab *</Label>
            <select
              id="bulk-lab"
              className="mt-1 w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
              value={labID}
              onChange={(e) => setLabID(e.target.value)}
            >
              <option value="">Pilih Lab</option>
              {labs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.code})
                </option>
              ))}
            </select>
            {selectedLab && !selectedLab.next_hostname && (
              <p className="mt-1 text-[11px] text-amber-600">
                ⚠ Lab ini belum punya hostname_prefix lengkap (faculty/prodi/lab).
                Generate tetap jalan tapi hostname akan kosong untuk baris pertama
                — set hostname_prefix di Faculty / Prodi / Lab dulu.
              </p>
            )}
          </div>

          <div>
            <Label htmlFor="bulk-count">Jumlah PC *</Label>
            <Input
              id="bulk-count"
              type="number"
              min="1"
              max="100"
              className="mt-1"
              value={count}
              onChange={(e) => setCount(parseInt(e.target.value, 10) || 0)}
            />
            <p className="mt-1 text-[10px] text-zinc-500">Maks 100 per request.</p>
          </div>

          <div>
            <Label htmlFor="bulk-alias">Alias prefix</Label>
            <Input
              id="bulk-alias"
              className="mt-1"
              placeholder="e.g. PC"
              value={aliasPrefix}
              onChange={(e) => setAliasPrefix(e.target.value)}
            />
            <p className="mt-1 text-[10px] text-zinc-500">
              Alias jadi: {aliasPrefix || "PC"}-01, {aliasPrefix || "PC"}-02, ...
            </p>
          </div>

          {selectedLab?.next_hostname && count > 0 && (
            <div className="col-span-2 rounded-md bg-zinc-100 dark:bg-zinc-800 p-3 text-xs">
              <p className="font-semibold mb-1">Preview hostname:</p>
              <p className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400 break-all">
                {Array.from({ length: Math.min(count, 8) }, (_, i) => {
                  const seq = (selectedLab.asset_number_seed ?? 0) + i + 1
                  const prefix = (selectedLab.next_hostname ?? "").split("-").slice(0, -1).join("-")
                  return `${prefix}-${String(seq).padStart(2, "0")}`
                }).join("\n")}
                {count > 8 && `\n… (+${count - 8} lainnya)`}
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            onClick={() =>
              onConfirm({
                laboratory_id: labID,
                count,
                alias_prefix: aliasPrefix || undefined,
              })
            }
            disabled={!valid || loading}
          >
            {loading ? "Generating..." : `Generate ${count} PC`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Form Dialog ───────────────────────────────────────────────────────────

function PCAssetFormDialog({
  open,
  onOpenChange,
  editing,
  form,
  setForm,
  onSubmit,
  labs,
  loading,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  editing: PCAsset | null
  form: PCAssetForm
  setForm: (f: PCAssetForm) => void
  onSubmit: () => void
  labs: { id: string; name: string }[]
  loading: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit PC Aset" : "Tambah PC Aset"}</DialogTitle>
          <DialogDescription>
            {editing
              ? `Edit data PC ${form.alias_pc || form.hostname}.`
              : "Tambahkan PC baru ke inventaris lab. PC akan otomatis muncul di monitoring grid."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-4 py-2">
          <div className="col-span-2">
            <Label htmlFor="lab">Lab *</Label>
            <select
              id="lab"
              className="mt-1 w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
              value={form.laboratory_id}
              onChange={(e) => setForm({ ...form, laboratory_id: e.target.value })}
            >
              <option value="">Pilih Lab</option>
              {labs.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="asset_id">Kode Aset *</Label>
            <Input
              id="asset_id"
              className="mt-1"
              placeholder="e.g. PCS-001"
              value={form.asset_id}
              onChange={(e) => setForm({ ...form, asset_id: e.target.value })}
            />
          </div>

          <div>
            <Label htmlFor="alias_pc">Alias PC</Label>
            <Input
              id="alias_pc"
              className="mt-1"
              placeholder="e.g. PC-01"
              value={form.alias_pc}
              onChange={(e) => setForm({ ...form, alias_pc: e.target.value })}
            />
          </div>

          <div>
            <Label htmlFor="hostname">Hostname *</Label>
            <Input
              id="hostname"
              className="mt-1"
              placeholder="e.g. LAB-A-01"
              value={form.hostname}
              onChange={(e) => setForm({ ...form, hostname: e.target.value })}
            />
          </div>

          <div>
            <Label htmlFor="ip_address">IP Address</Label>
            <Input
              id="ip_address"
              className="mt-1"
              placeholder="e.g. 192.168.10.1"
              value={form.ip_address}
              onChange={(e) => setForm({ ...form, ip_address: e.target.value })}
            />
          </div>

          <div>
            <Label htmlFor="mac_address">MAC Address</Label>
            <Input
              id="mac_address"
              className="mt-1"
              placeholder="e.g. AA:BB:CC:DD:EE:FF"
              value={form.mac_address}
              onChange={(e) => setForm({ ...form, mac_address: e.target.value })}
            />
          </div>

          <div>
            <Label htmlFor="status">Status</Label>
            <select
              id="status"
              className="mt-1 w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              {PC_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="processor">Processor</Label>
            <Input
              id="processor"
              className="mt-1"
              placeholder="e.g. Intel Core i5-10500"
              value={form.processor_spec}
              onChange={(e) => setForm({ ...form, processor_spec: e.target.value })}
            />
          </div>

          <div>
            <Label htmlFor="ram">RAM (GB)</Label>
            <Input
              id="ram"
              className="mt-1"
              type="number"
              min="1"
              placeholder="e.g. 8"
              value={form.ram_gb}
              onChange={(e) => setForm({ ...form, ram_gb: e.target.value })}
            />
          </div>

          <div className="col-span-2">
            <Label htmlFor="storage">Storage</Label>
            <Input
              id="storage"
              className="mt-1"
              placeholder="e.g. SSD 256GB + HDD 1TB"
              value={form.storage_spec}
              onChange={(e) => setForm({ ...form, storage_spec: e.target.value })}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            onClick={onSubmit}
            disabled={loading || !form.laboratory_id || !form.hostname || !form.asset_id}
          >
            {loading ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Tambah PC"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Delete Dialog ─────────────────────────────────────────────────────────

function DeleteDialog({
  open,
  onOpenChange,
  pc,
  onConfirm,
  loading,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  pc: PCAsset | null
  onConfirm: () => void
  loading: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Hapus PC?</DialogTitle>
          <DialogDescription>
            PC <strong>{pc?.alias_pc ?? pc?.hostname}</strong> akan dihapus dari
            inventaris. Data metric &amp; session history tetap tersimpan.
            Tindakan ini tidak bisa dibatalkan.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={loading}>
            {loading ? "Menghapus..." : "Hapus"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Columns (built inside the page so the select column can read state) ─

// ─── Page ─────────────────────────────────────────────────────────────────

export default function InventoryAssetsPage() {
  const [page] = useState(1)
  const [pageSize] = useState(50)
  const [search, setSearch] = useState("")
  const [labFilter, setLabFilter] = useState("")

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<PCAssetForm>(EMPTY_FORM)
  const [formOpen, setFormOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<PCAsset | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [fromLabOpen, setFromLabOpen] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)

  // Multi-select untuk bulk delete. Sama pattern dengan LongTermAssetsPage:
  // selection efektif = irisan dengan rows yang tampil, jadi tidak perlu
  // useEffect clear-on-page-change (lint react-hooks/set-state-in-effect).
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [bulkDeleting, setBulkDeleting] = useState(false)

  const listQ = usePCAssets({
    page,
    page_size: pageSize,
    laboratory_id: labFilter || undefined,
    hostname: search || undefined,
  })

  const labsQ = useLaboratories({ page: 1, page_size: 200 })
  const labs: { id: string; name: string }[] = labsQ.data?.data ?? []

  const createMut = useCreatePCAsset()
  const updateMut = useUpdatePCAsset()
  const deleteMut = useDeletePCAsset()
  const bulkMut = useBulkCreatePCAssets()

  const rows: PCAsset[] = listQ.data?.data ?? []
  const total = listQ.data?.total ?? 0

  const isLoading = listQ.isLoading && !listQ.data
  const errorMessage = listQ.error instanceof Error ? listQ.error.message : listQ.error ? "Gagal memuat data." : null

  const columns: Column<PCAsset>[] = useMemo(() => {
    const onEdit = (r: PCAsset) => {
      setEditingId(r.id)
      setForm({
        laboratory_id: r.laboratory_id,
        asset_id: r.asset_id,
        alias_pc: r.alias_pc ?? "",
        hostname: r.hostname,
        ip_address: r.ip_address ?? "",
        mac_address: r.mac_address ?? "",
        status: r.status ?? "offline",
        processor_spec: r.processor_spec ?? "",
        ram_gb: r.ram_gb != null ? String(r.ram_gb) : "",
        storage_spec: r.storage_spec ?? "",
      })
      setFormOpen(true)
    }
    const onDelete = (r: PCAsset) => {
      setDeleteTarget(r)
      setDeleteOpen(true)
    }

    return [
      {
        key: "hostname",
        label: "Hostname",
        render: (r) => (
          <div className="flex flex-col gap-0.5">
            <span className="flex items-center gap-1 font-mono text-xs font-semibold text-primary">
              <Cpu className="h-3 w-3" />
              {r.alias_pc ?? r.hostname}
            </span>
            <span className="font-mono text-[10px] text-zinc-400 pl-4">{r.hostname}</span>
          </div>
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
        key: "ip",
        label: "IP / MAC",
        render: (r) => (
          <div className="flex flex-col gap-0.5">
            <span className="flex items-center gap-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
              <Wifi className="h-3 w-3 text-zinc-400" />
              {r.ip_address ?? "—"}
            </span>
            {r.mac_address && (
              <span className="font-mono text-[10px] text-zinc-400 pl-4">{r.mac_address}</span>
            )}
          </div>
        ),
      },
      {
        key: "specs",
        label: "Spesifikasi",
        render: (r) => (
          <div className="flex flex-col gap-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
            {r.processor_spec && <span>{r.processor_spec}</span>}
            {r.ram_gb && <span>{r.ram_gb} GB RAM</span>}
          </div>
        ),
      },
      {
        key: "storage",
        label: "Storage",
        render: (r) => (
          <span className="flex items-center gap-1 font-mono text-[11px] text-zinc-500">
            <HardDrive className="h-3 w-3 text-zinc-400" />
            {r.storage_spec ?? "—"}
          </span>
        ),
      },
      {
        key: "status",
        label: "Status",
        render: (r) => {
          const status = isPCAssetStatus(r.status) ? r.status : null
          if (!status)
            return (
              <Badge variant="outline" className="text-zinc-500 text-xs">
                Unknown
              </Badge>
            )
          return (
            <Badge variant={PC_ASSET_STATUS_BADGE[status]}>
              {PC_ASSET_STATUS_LABEL[status]}
            </Badge>
          )
        },
      },
      {
        key: "actions",
        label: "",
        sortable: false,
        render: (r) => (
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2"
              onClick={() => onEdit(r)}
            >
              <Pencil className="h-3 w-3" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-red-500 hover:text-red-600 hover:bg-red-50"
              onClick={() => onDelete(r)}
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          </div>
        ),
      },
    ]
  }, [])

  function openCreate() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFormOpen(true)
  }

  function handleSubmit() {
    const payload: Omit<PCAsset, "id"> = {
      laboratory_id: form.laboratory_id,
      asset_id: form.asset_id,
      alias_pc: form.alias_pc || undefined,
      hostname: form.hostname,
      ip_address: form.ip_address || undefined,
      mac_address: form.mac_address || undefined,
      status: form.status as PCAsset["status"],
      processor_spec: form.processor_spec || undefined,
      ram_gb: form.ram_gb ? parseInt(form.ram_gb, 10) : undefined,
      storage_spec: form.storage_spec || undefined,
      laboratory_name: undefined,
    }

    if (editingId) {
      updateMut.mutate(
        { id: editingId, data: payload },
        { onSuccess: () => { setFormOpen(false); setEditingId(null) } },
      )
    } else {
      createMut.mutate(payload, { onSuccess: () => { setFormOpen(false) } })
    }
  }

  function handleDelete() {
    if (!deleteTarget) return
    deleteMut.mutate(deleteTarget.id, {
      onSuccess: () => { setDeleteOpen(false); setDeleteTarget(null) },
    })
  }

  function handleBulkConfirm(data: { laboratory_id: string; count: number; alias_prefix?: string }) {
    bulkMut.mutate(data, {
      onSuccess: () => { setBulkOpen(false) },
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Inventaris Lab", href: "/inventory/asset-lists" },
          { label: "PC Assets" },
        ]}
        title="PC Assets"
        description={
          total === 0
            ? "Belum ada PC terdaftar."
            : `${rows.length} PC ditampilkan dari ${total} total`
        }
        actions={
          <div className="flex items-center gap-2">
            <select
              className="h-8 rounded-md border border-input bg-transparent px-3 py-1 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
              value={labFilter}
              onChange={(e) => setLabFilter(e.target.value)}
            >
              <option value="">Semua Lab</option>
              {labs.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
            <Button size="sm" variant="outline" className="gap-1" onClick={() => setBulkOpen(true)}>
              <Layers className="h-4 w-4" />
              Generate Massal
            </Button>
            <Button size="sm" variant="outline" className="gap-1" onClick={() => setFromLabOpen(true)}>
              <Link2 className="h-4 w-4" />
              Generate dari Lab Asset
            </Button>
            <Button size="sm" variant="outline" className="gap-1" onClick={() => setLinkOpen(true)}>
              <Link2 className="h-4 w-4" />
              Link ke Lab Asset
            </Button>
            <Button size="sm" className="gap-1" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Tambah PC
            </Button>
          </div>
        }
      />

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Spinner size="lg" label="Memuat data PC..." />
        </div>
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          loading={listQ.isFetching && !isLoading}
          error={errorMessage}
          searchable
          searchPlaceholder="Cari hostname, IP, alias..."
          searchKeys={["hostname", "alias_pc", "ip_address", "laboratory_name"]}
          searchValue={search}
          onSearchChange={setSearch}
          enableExport
          onRefresh={() => listQ.refetch()}
          csvFilename="pc_assets"
          enableSelection
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
          selectionActions={() => (
            <Button
              size="sm"
              variant="outline"
              className="gap-1 text-red-600 border-red-200 hover:bg-red-50"
              onClick={() => setBulkDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus Massal
            </Button>
          )}
          description={
            errorMessage
              ? "Terjadi kesalahan saat mengambil data. Coba refresh."
              : "PC yang ditambahkan di sini otomatis muncul di Live Grid Workstation. Untuk data real-time (metrics, session), PC harus terhubung ke watchdog daemon."
          }
        />
      )}

      <PCAssetFormDialog
        open={formOpen}
        onOpenChange={(v) => { setFormOpen(v); if (!v) setEditingId(null) }}
        editing={editingId ? rows.find((r) => r.id === editingId) ?? null : null}
        form={form}
        setForm={setForm}
        onSubmit={handleSubmit}
        labs={labs}
        loading={createMut.isPending || updateMut.isPending}
      />

      <DeleteDialog
        open={deleteOpen}
        onOpenChange={(v) => { setDeleteOpen(v); if (!v) setDeleteTarget(null) }}
        pc={deleteTarget}
        onConfirm={handleDelete}
        loading={deleteMut.isPending}
      />

      <BulkCreateDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        labs={labs as Laboratory[]}
        onConfirm={handleBulkConfirm}
        loading={bulkMut.isPending}
      />

      <GenerateFromLabAssetsDialog
        open={fromLabOpen}
        onOpenChange={setFromLabOpen}
      />

      <BulkLinkOrphanPCsDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
      />

      {/* Hapus banyak PC — backend belum punya bulk endpoint,
          jadi jalankan delete paralel dan toleransi sebagian gagal. */}
      <BulkDeleteDialog
        open={bulkDeleteOpen}
        onOpenChange={(v) => {
          setBulkDeleteOpen(v)
          if (!v) setBulkDeleting(false)
        }}
        count={selectedIds.size}
        entityLabel="PC"
        previewItems={rows
          .filter((r) => selectedIds.has(r.id))
          .map((r) => `${r.alias_pc ?? r.hostname} (${r.hostname})`)}
        loading={bulkDeleting}
        onConfirm={async () => {
          const ids = [...selectedIds]
          if (ids.length === 0) return
          setBulkDeleting(true)
          try {
            await Promise.allSettled(
              ids.map((id) => deleteMut.mutateAsync(id)),
            )
          } finally {
            setSelectedIds(new Set())
            setBulkDeleting(false)
          }
        }}
      />
    </div>
  )
}
