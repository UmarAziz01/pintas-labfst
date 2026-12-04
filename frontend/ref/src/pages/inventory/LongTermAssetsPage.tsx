import { useMemo, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { Plus, Trash2, Pencil, MapPin, Layers, Link2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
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
import { CrudLayout } from "@/components/CrudLayout"
import { SplitEditor } from "@/components/SplitEditor"
import { InlineEditCell } from "@/components/InlineEditCell"
import { BulkEditLabAssetsDialog } from "@/pages/inventory/BulkEditLabAssetsDialog"
import { BulkDeleteDialog } from "@/components/BulkDeleteDialog"
import { GenerateFromLabAssetsDialog } from "@/pages/operational/GenerateFromLabAssetsDialog"
import { useCrudMutation } from "@/lib/queryAdapter"
import { splitEditorStore } from "@/stores/useSplitEditorStore"
import {
  useLabAssets,
  useLaboratories,
  useAssetCategories,
  useCreateLabAsset,
  useUpdateLabAsset,
  useDeleteLabAsset,
} from "@/api/hooks"
import type { LabAsset } from "@/api/endpoints/api.service"

// Tipe atas yang valid (3 nilai) — dipakai untuk filter top-level. Nilai
// ini sebenarnya berasal dari asset_categories.type (divalidasi backend:
// oneof=HARDWARE SOFTWARE CONSUMABLE), bukan statis dari UI.
const TOP_TYPES = ["HARDWARE", "SOFTWARE", "CONSUMABLE"] as const
type TopType = (typeof TOP_TYPES)[number]

const CONDITION_BADGE: Record<string, { variant: "default" | "secondary" | "destructive" | "outline"; label: string }> = {
  good: { variant: "default", label: "Baik" },
  rusak_ringan: { variant: "secondary", label: "Rusak Ringan" },
  rusak_berat: { variant: "destructive", label: "Rusak Berat" },
  decommissioned: { variant: "outline", label: "Tidak Aktif" },
}

// Label untuk top-type. Dipakai badge Kategori di tabel & option dropdown.
const TOP_TYPE_LABEL: Record<TopType, string> = {
  HARDWARE: "Hardware",
  SOFTWARE: "Software",
  CONSUMABLE: "Habis Pakai",
}

interface AssetForm {
  laboratory_id: string
  category_id: string
  asset_code: string
  name: string
  brand_model: string
  serial_number: string
  condition_status: string
  is_pc: boolean
  location_detail: string
}
// asset_type TIDAK ada di form — kolom itu cache denormalized dari
// category.name, di-set otomatis oleh service backend. Frontend tidak perlu
// mengirim/menampilkannya.
const EMPTY_FORM: AssetForm = {
  laboratory_id: "",
  category_id: "",
  asset_code: "",
  name: "",
  brand_model: "",
  serial_number: "",
  condition_status: "good",
  is_pc: false,
  location_detail: "",
}

export default function LongTermAssetsPage() {
  const [searchParams] = useSearchParams()
  // URL filter: ?category_type=HARDWARE (3 nilai) — bukan statis 10 nilai lagi.
  const initialTopType = (searchParams.get("category_type") || "") as TopType | ""

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState("")
  const [filterLab, setFilterLab] = useState("")
  const [filterCategory, setFilterCategory] = useState("")
  const [filterTopType, setFilterTopType] = useState<TopType | "">(initialTopType)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<AssetForm>(EMPTY_FORM)
  // formTopType = state khusus form untuk filter dropdown Kategori sesuai
  // klasifikasi atas yang dipilih user. Tidak dikirim ke backend — backend
  // memvalidasi konsistensi via service layer (asset_type = category.name).
  const [formTopType, setFormTopType] = useState<TopType | "">("")

  // F1b/F2a state — dialogs edit-massal & generate-PC.
  const [bulkOpen, setBulkOpen] = useState(false)
  const [generateOpen, setGenerateOpen] = useState(false)

  // Lookup tables pakai page_size besar supaya dropdown bisa pilih semua.
  const labsQ = useLaboratories({ page: 1, page_size: 200 })
  const categoriesQ = useAssetCategories({ page: 1, page_size: 200 })

  const listQ = useLabAssets({
    page,
    page_size: pageSize,
    name: search || "",
    laboratory_id: filterLab || "00000000-0000-0000-0000-000000000000",
    category_id: filterCategory || "00000000-0000-0000-0000-000000000000",
    // Halaman Daftar Aset: hanya menampilkan kategori HARDWARE &
    // SOFTWARE. Barang CONSUMABLE masuk di halaman Barang Habis Pakai.
    // Saat user pilih top-type spesifik (dropdown), override exclude supaya
    // bisa filter CONSUMABLE eksplisit dari halaman ini juga.
    category_type: filterTopType || "",
    exclude_category_type: filterTopType ? "" : "CONSUMABLE",
  })
  const rows: LabAsset[] = useMemo(() => listQ.data?.data ?? [], [listQ.data])
  const total = listQ.data?.total ?? 0

  const labById = Object.fromEntries((labsQ.data?.data ?? []).map((l) => [l.id, l]))
  const catById = Object.fromEntries((categoriesQ.data?.data ?? []).map((c) => [c.id, c]))

  // F1a/F1b/F2a state — selection multi-row.
  // Disimpan di sini (bukan di dalam DataTable) supaya dialog bulk delete,
  // generate, dan edit-massal bisa membaca IDs + rows lengkap.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  // State dialog delete. singleDelete untuk hapus 1 baris (menggantikan
  // confirm() browser), bulkDeleteOpen untuk hapus banyak baris.
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [singleDelete, setSingleDelete] = useState<LabAsset | null>(null)
  const [bulkDeleting, setBulkDeleting] = useState(false)

  const createMut = useCreateLabAsset()
  const updateMut = useUpdateLabAsset()
  const deleteMut = useDeleteLabAsset()

  const addMut = useCrudMutation({
    mutator: (data: AssetForm) =>
      createMut.mutateAsync({
        laboratory_id: data.laboratory_id,
        category_id: data.category_id,
        asset_code: data.asset_code,
        name: data.name,
        brand_model: data.brand_model || null,
        serial_number: data.serial_number || null,
        // asset_type diomit — service backend auto-fill dari category.name.
        condition_status: data.condition_status,
        is_pc: data.is_pc,
        location_detail: data.location_detail || null,
      }),
    invalidateKey: ["assets", "lab-assets"],
  })
  const updateMut2 = useCrudMutation({
    mutator: (vars: { id: string; data: AssetForm }) =>
      updateMut.mutateAsync({
        id: vars.id,
        data: {
          laboratory_id: vars.data.laboratory_id,
          category_id: vars.data.category_id,
          asset_code: vars.data.asset_code,
          name: vars.data.name,
          brand_model: vars.data.brand_model || null,
          serial_number: vars.data.serial_number || null,
          // asset_type diomit.
          is_pc: vars.data.is_pc,
          condition_status: vars.data.condition_status,
          location_detail: vars.data.location_detail || null,
        },
      }),
    invalidateKey: ["assets", "lab-assets"],
  })
  const delMut = useCrudMutation({
    mutator: (id: string) => deleteMut.mutateAsync(id),
    invalidateKey: ["assets", "lab-assets"],
  })

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (
      !form.laboratory_id ||
      !form.category_id ||
      !form.asset_code ||
      !form.name ||
      !formTopType
    )
      return
    if (editingId) {
      updateMut2.mutate({ id: editingId, data: form })
    } else {
      addMut.mutate(form)
    }
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFormTopType("")
    splitEditorStore.closePanel()
  }

  const openAdd = () => {
    splitEditorStore.openPanel()
    setEditingId("")
    setForm(EMPTY_FORM)
    setFormTopType("")
  }
  const openEdit = (r: LabAsset) => {
    splitEditorStore.openPanel()
    setEditingId(r.id)
    // Seed formTopType dari kategori agar dropdown Kategori ter-filter benar.
    const c = catById[r.category_id]
    setFormTopType((c?.type as TopType) ?? "")
    setForm({
      laboratory_id: r.laboratory_id,
      category_id: r.category_id,
      asset_code: r.asset_code,
      name: r.name,
      brand_model: r.brand_model ?? "",
      serial_number: r.serial_number ?? "",
      // asset_type di-drop dari form — turunan category.name di backend.
      condition_status: r.condition_status || "good",
      is_pc: r.is_pc ?? false,
      location_detail: r.location_detail ?? "",
    })
  }
  const close = () => {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFormTopType("")
    splitEditorStore.closePanel()
  }

  const columns: Column<LabAsset>[] = [
    {
      key: "asset_code",
      label: "Kode",
      render: (r) => (
        <InlineEditCell
          value={r.asset_code}
          placeholder="AST-001"
          onSave={async (next) => {
            // F1a: butuh full payload untuk endpoint PUT. asset_type di-drop
            // (auto-fill dari category.name di service backend).
            await updateMut.mutateAsync({
              id: r.id,
              data: {
                laboratory_id: r.laboratory_id,
                category_id: r.category_id,
                asset_code: next,
                name: r.name,
                brand_model: r.brand_model ?? null,
                serial_number: r.serial_number ?? null,
                condition_status: r.condition_status ?? null,
                is_pc: r.is_pc ?? false,
                location_detail: r.location_detail ?? null,
              },
            })
          }}
        />
      ),
    },
    {
      key: "name",
      label: "Nama Aset",
      render: (r) => (
        <div className="min-w-0">
          <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{r.name}</p>
          {r.brand_model && (
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{r.brand_model}</p>
          )}
        </div>
      ),
    },
    {
      key: "category_id",
      label: "Kategori",
      sortable: false,
      render: (r) => {
        const c = catById[r.category_id]
        // Tampilkan nama kategori + top-type badge kecil supaya user bisa
        // melihat klasifikasi atas (HARDWARE/SOFTWARE/CONSUMABLE) tanpa
        // membuka menu filter.
        const topLabel = c?.type ? TOP_TYPE_LABEL[c.type as TopType] : null
        return (
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="truncate">{c?.name ?? r.category_name ?? "—"}</span>
            {topLabel && (
              <Badge variant="outline" className="text-[9px] font-mono px-1.5 py-0 shrink-0">
                {c?.type}
              </Badge>
            )}
          </div>
        )
      },
    },
    {
      key: "laboratory_id",
      label: "Lokasi",
      sortable: false,
      render: (r) => {
        const lab = labById[r.laboratory_id]
        return (
          <span className="flex items-center gap-1 text-xs">
            <MapPin className="h-3 w-3 text-zinc-400" />
            <span className="truncate">{lab?.name ?? r.laboratory_name ?? "—"}</span>
          </span>
        )
      },
    },
    {
      key: "condition_status",
      label: "Kondisi",
      render: (r) => {
        const meta = CONDITION_BADGE[r.condition_status || ""] ?? {
          variant: "outline" as const,
          label: r.condition_status || "—",
        }
        return <Badge variant={meta.variant}>{meta.label}</Badge>
      },
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Inventaris Lab", href: "/inventory/asset-lists" },
          { label: "Daftar Aset" },
        ]}
        title="Daftar Aset"
        description="Master aset non-consumable: laptop, desktop, printer, proyektor, dll. Dipakai untuk pelacakan kondisi, pemeliharaan, dan pelaporan kerusakan."
      />

      <CrudLayout
        panel={
          <SplitEditor
            open={isOpen}
            title={isAdd ? "Tambah Aset" : "Edit Aset"}
            onClose={close}
            saveLabel={isAdd ? "Simpan" : "Perbarui"}
            footerActions={
              <Button type="submit" form="asset-form" size="sm">
                {isAdd ? "Simpan" : "Perbarui"}
              </Button>
            }
          >
            <form id="asset-form" onSubmit={submit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Kode *
                  </label>
                  <Input
                    value={form.asset_code}
                    onChange={(e) =>
                      setForm({ ...form, asset_code: e.target.value.toUpperCase() })
                    }
                    placeholder="AST-001"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Top Type *
                  </label>
                  <select
                    value={formTopType}
                    onChange={(e) => {
                      const next = e.target.value as TopType
                      setFormTopType(next)
                      // Reset category_id kalau top-type berubah supaya
                      // kategori tidak lagi match (mencegah kategori
                      // konsumable tersimpan di aset hardware, dll).
                      setForm({ ...form, category_id: "" })
                    }}
                    required
                    className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
                  >
                    <option value="">— Pilih Top Type —</option>
                    {TOP_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {TOP_TYPE_LABEL[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Nama Aset *
                </label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Laptop ASUS ROG Strix"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Brand / Model
                  </label>
                  <Input
                    value={form.brand_model}
                    onChange={(e) => setForm({ ...form, brand_model: e.target.value })}
                    placeholder="ASUS ROG"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Serial Number
                  </label>
                  <Input
                    value={form.serial_number}
                    onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
                    placeholder="SN12345"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Laboratorium *
                </label>
                <select
                  value={form.laboratory_id}
                  onChange={(e) => setForm({ ...form, laboratory_id: e.target.value })}
                  required
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
                >
                  <option value="">— Pilih Lab —</option>
                  {Object.values(labById).map((l) => (
                    <option key={l.id} value={l.id}>
                      [{l.code}] {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Kategori *
                </label>
                <select
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                  required
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
                >
                  <option value="">— Pilih Kategori —</option>
                  {Object.values(catById)
                    .filter(
                      (c) =>
                        // Default (no top-type): sembunyikan CONSUMABLE
                        // karena halaman ini long-term only. Kalau user pilih
                        // top-type, filter sesuai pilihannya.
                        formTopType
                          ? c.type === formTopType
                          : c.type !== "CONSUMABLE",
                    )
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.type}] {c.name} ({c.code})
                      </option>
                    ))}
                </select>
                {formTopType && (
                  <p className="text-[10px] text-zinc-500 mt-1">
                    Hanya kategori dengan top-type <strong>{formTopType}</strong> yang
                    ditampilkan. Pilih top-type berbeda untuk ganti klasifikasi.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Kondisi *
                  </label>
                  <select
                    value={form.condition_status}
                    onChange={(e) =>
                      setForm({ ...form, condition_status: e.target.value })
                    }
                    required
                    className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
                  >
                    <option value="good">Baik</option>
                    <option value="rusak_ringan">Rusak Ringan</option>
                    <option value="rusak_berat">Rusak Berat</option>
                    <option value="decommissioned">Tidak Aktif</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Lokasi Detail
                  </label>
                  <Input
                    value={form.location_detail}
                    onChange={(e) =>
                      setForm({ ...form, location_detail: e.target.value })
                    }
                    placeholder="Meja 1 / Rak B-3"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_pc}
                  onChange={(e) => setForm({ ...form, is_pc: e.target.checked })}
                  className="h-4 w-4 rounded border-zinc-300 text-primary focus:ring-primary"
                />
                <span>Aset ini adalah PC / Workstation (muncul di monitoring)</span>
              </label>
            </form>
          </SplitEditor>
        }
      >
        <DataTable
          data={rows}
          columns={columns}
          loading={listQ.isLoading}
          searchable
          searchValue={search}
          onSearchChange={(v) => {
            setSearch(v)
            setPage(1)
          }}
          searchPlaceholder="Cari nama / kode aset..."
          searchKeys={["asset_code", "name", "brand_model"]}
          enableExport
          csvFilename="long_term_assets"
          // description={`${total} aset terdaftar`}
          serverSide
          currentPage={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(n) => {
            setPageSize(n)
            setPage(1)
          }}
          enableSelection
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
          selectionActions={() => (
            <Button
              type="button"
              onClick={() => setBulkDeleteOpen(true)}
              variant="outline"
              className="inline-flex items-center justify-center h-7 px-2.5 rounded-md text-xs font-medium gap-1.5 shrink-0 text-red-600 border-red-200 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Hapus Massal</span>
            </Button>
          )}
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterLab}
                onChange={(e) => {
                  setFilterLab(e.target.value)
                  setPage(1)
                }}
                className="h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-2 text-xs"
              >
                <option value="">Semua Lab</option>
                {Object.values(labById).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code}
                  </option>
                ))}
              </select>
              <select
                value={filterCategory}
                onChange={(e) => {
                  setFilterCategory(e.target.value)
                  setPage(1)
                }}
                className="h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-2 text-xs"
              >
                <option value="">Semua Kategori</option>
                {Object.values(catById)
                  .filter((c) => c.type !== "CONSUMABLE")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
              <select
                value={filterTopType}
                onChange={(e) => {
                  setFilterTopType(e.target.value as TopType | "")
                  setPage(1)
                }}
                className="h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-2 text-xs"
              >
                <option value="">Semua Top Type</option>
                {TOP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TOP_TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0"
                >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah</span>
              </Button>
              <Button
                type="button"
                onClick={() => setBulkOpen(true)}
                disabled={selectedIds.size === 0}
                variant="outline"
                className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium gap-1.5 shrink-0"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Edit Massal</span>
              </Button>
              <Button
                type="button"
                onClick={() => setGenerateOpen(true)}
                disabled={selectedIds.size === 0}
                variant="outline"
                className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium gap-1.5 shrink-0"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>Buat PC</span>
              </Button>
            </div>
          }
          rowActions={(r) => (
            <div className="inline-flex items-center gap-1 justify-end">
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={() => openEdit(r)}
                title="Edit aset"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
                onClick={() => setSingleDelete(r)}
                title="Hapus aset"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        />
      </CrudLayout>

      <BulkEditLabAssetsDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        selectedIds={[...selectedIds]}
        onSuccess={(updated) => {
          // Clear selection setelah bulk update sukses
          setSelectedIds(new Set())
          if (updated > 0) {
            // Optional: tampilkan toast — biarkan silent untuk v1
          }
        }}
      />

      <GenerateFromLabAssetsDialog
        open={generateOpen}
        onOpenChange={(o) => {
          setGenerateOpen(o)
          if (!o) setSelectedIds(new Set())
        }}
        onSuccess={(res) => {
          if (res.created.length > 0) {
            // created → hapus dari selection (sudah jadi PC).
            // skipped/errors tetap di selection untuk reference.
            const createdIds = new Set(res.created.map((c) => c.lab_asset_id))
            setSelectedIds((prev) => {
              const next = new Set(prev)
              createdIds.forEach((id) => next.delete(id))
              return next
            })
          }
        }}
      />

      {/* Hapus banyak aset — backend belum punya bulk endpoint,
          jadi jalankan delete paralel dan toleransi sebagian gagal. */}
      <BulkDeleteDialog
        open={bulkDeleteOpen}
        onOpenChange={(v) => {
          setBulkDeleteOpen(v)
          if (!v) setBulkDeleting(false)
        }}
        count={selectedIds.size}
        entityLabel="aset"
        previewItems={rows
          .filter((r) => selectedIds.has(r.id))
          .map((r) => `${r.asset_code} — ${r.name}`)}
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

      {/* Hapus satu aset — modal konfirmasi (menggantikan confirm() browser). */}
      <Dialog
        open={!!singleDelete}
        onOpenChange={(v) => {
          if (!v) setSingleDelete(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-red-600" />
              Hapus aset?
            </DialogTitle>
            <DialogDescription>
              Aset <strong>{singleDelete?.name}</strong> (
              <span className="font-mono">{singleDelete?.asset_code}</span>) akan
              dihapus dari inventaris. Tindakan ini tidak dapat dibatalkan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSingleDelete(null)}
              disabled={delMut.isPending}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={delMut.isPending || !singleDelete}
              onClick={() => {
                if (!singleDelete) return
                const id = singleDelete.id
                delMut.mutate(id, {
                  onSuccess: () => setSingleDelete(null),
                })
              }}
            >
              {delMut.isPending ? "Menghapus…" : "Hapus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
