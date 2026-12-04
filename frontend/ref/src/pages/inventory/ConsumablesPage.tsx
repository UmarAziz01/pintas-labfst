import { useState } from "react"
import { Package, Plus, Trash2, Pencil, AlertTriangle, ArrowDownToLine, ArrowUpFromLine } from "lucide-react"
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
  useConsumableStocks,
  useConsumableStockLogs,
  useCreateConsumableStockLog,
  useCreateConsumableStock,
  useUpdateConsumableStock,
  useDeleteConsumableStock,
  useLabAssets,
} from "@/api/hooks"
import type { ConsumableStock } from "@/api/endpoints/api.service"

interface StockForm {
  asset_id: string
  current_stock: number
  unit_name: string
  min_stock_threshold: number
}
const EMPTY_STOCK: StockForm = {
  asset_id: "",
  current_stock: 0,
  unit_name: "pcs",
  min_stock_threshold: 5,
}

export default function ConsumablesPage() {
  const [searchParams, setSearchParams] = useSearchParams() // <-- Titik 1.b: Panggil hook ini
  const activeTab = searchParams.get("tab") || "stock"
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Inventaris Lab", href: "/inventory/consumables" },
          { label: "Barang Habis Pakai" },
        ]}
        title="Barang Habis Pakai"
        description="Stok barang consumable (tinta, kertas, kabel, dll). Threshold minimum akan memicu peringatan otomatis saat stok menipis."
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
          <TabsTrigger value="stock" icon={<Package className="h-4 w-4" />}>
            Stok & Batas
          </TabsTrigger>
          <TabsTrigger value="logs" icon={<ArrowDownToLine className="h-4 w-4" />}>
            Log Mutasi
          </TabsTrigger>
        </TabsList>
        <TabsContent value="stock">
          <StockTab />
        </TabsContent>
        <TabsContent value="logs">
          <LogsTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ─── Stock CRUD ──────────────────────────────────────────────────────────
function StockTab() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState("")
  const [lowOnly, setLowOnly] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<StockForm>(EMPTY_STOCK)

  const listQ = useConsumableStocks({
    page,
    page_size: pageSize,
    low_stock: lowOnly ? "true" : "",
  })
  const rows: ConsumableStock[] = listQ.data?.data ?? []
  const total = listQ.data?.total ?? 0

  // Ambil SELURUH record stok (page_size besar) untuk menentukan aset mana
  // yang sudah punya stock. consumable_stock punya UNIQUE(asset_id) di DB —
  // jadi kalau kita filter hanya dari `rows` (halaman aktif), aset yang sudah
  // punya stock di halaman lain tetap muncul di dropdown dan insert baru
  // akan kena 23505 duplicate-key. Sama dengan pola FULL_LOOKUP_PAGE
  // di useAcademicLabStore.
  const allStocksQ = useConsumableStocks({ page: 1, page_size: 200 })
  const allStocks = allStocksQ.data?.data ?? []

  // Aset belum punya stock record (untuk dropdown asset_id saat create).
  // Filter category_type=CONSUMABLE di server: halaman Barang Habis Pakai
  // hanya mengelola stok untuk kategori CONSUMABLE — aset hardware/software
  // berada di halaman Aset Jangka Panjang.
  const assetsQ = useLabAssets({
    page: 1,
    page_size: 200,
    category_type: "CONSUMABLE",
  })
  const allAssets = assetsQ.data?.data ?? []
  const usedAssetIds = new Set(allStocks.map((r) => r.asset_id))
  const availableAssets = allAssets.filter((a) => !usedAssetIds.has(a.id))
  const assetById = Object.fromEntries(allAssets.map((a) => [a.id, a]))

  const createMut = useCreateConsumableStock()
  const updateMut = useUpdateConsumableStock()
  const deleteMut = useDeleteConsumableStock()

  const addMut = useCrudMutation({
    mutator: (data: StockForm) =>
      createMut.mutateAsync({
        asset_id: data.asset_id,
        current_stock: data.current_stock,
        unit_name: data.unit_name,
        min_stock_threshold: data.min_stock_threshold,
      }),
    invalidateKey: ["assets", "consumable-stock"],
    onSuccess: () => {
      setEditingId(null)
      setForm(EMPTY_STOCK)
      splitEditorStore.closePanel()
    },
  })
  const updateMut2 = useCrudMutation({
    mutator: (vars: { id: string; data: StockForm }) =>
      updateMut.mutateAsync({
        id: vars.id,
        data: {
          current_stock: vars.data.current_stock,
          unit_name: vars.data.unit_name,
          min_stock_threshold: vars.data.min_stock_threshold,
        },
      }),
    invalidateKey: ["assets", "consumable-stock"],
    onSuccess: () => {
      setEditingId(null)
      setForm(EMPTY_STOCK)
      splitEditorStore.closePanel()
    },
  })
  const delMut = useCrudMutation({
    mutator: (id: string) => deleteMut.mutateAsync(id),
    invalidateKey: ["assets", "consumable-stock"],
  })

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.asset_id || !form.unit_name) return
    if (editingId) {
      updateMut2.mutate({ id: editingId, data: form })
    } else {
      addMut.mutate(form)
    }
  }

  const submitErrMsg = addMut.isError
    ? String((addMut.error as Error)?.message || addMut.error)
    : updateMut2.isError
    ? String((updateMut2.error as Error)?.message || updateMut2.error)
    : null

  const openAdd = () => {
    addMut.reset()
    updateMut2.reset()
    splitEditorStore.openPanel()
    setEditingId("")
    setForm(EMPTY_STOCK)
  }
  const openEdit = (r: ConsumableStock) => {
    addMut.reset()
    updateMut2.reset()
    splitEditorStore.openPanel()
    setEditingId(r.id)
    setForm({
      asset_id: r.asset_id,
      current_stock: r.current_stock,
      unit_name: r.unit_name,
      min_stock_threshold: r.min_stock_threshold ?? 5,
    })
  }
  const close = () => {
    addMut.reset()
    updateMut2.reset()
    setEditingId(null)
    setForm(EMPTY_STOCK)
    splitEditorStore.closePanel()
  }

  const filteredRows = search
    ? rows.filter(
        (r) =>
          (r.asset_name || "").toLowerCase().includes(search.toLowerCase()) ||
          (r.asset_code || "").toLowerCase().includes(search.toLowerCase()),
      )
    : rows

  const columns: Column<ConsumableStock>[] = [
    {
      key: "asset_code",
      label: "Kode Aset",
      render: (r) => (
        <span className="font-mono font-semibold text-primary text-xs">
          {r.asset_code ?? assetById[r.asset_id]?.asset_code ?? "—"}
        </span>
      ),
    },
    {
      key: "asset_name",
      label: "Nama Aset",
      render: (r) => r.asset_name ?? assetById[r.asset_id]?.name ?? "—",
    },
    {
      key: "current_stock",
      label: "Stok",
      render: (r) => (
        <span className="font-mono font-medium">
          {r.current_stock} {r.unit_name}
        </span>
      ),
    },
    { key: "min_stock_threshold", label: "Threshold Min", render: (r) => r.min_stock_threshold ?? 0 },
    {
      key: "status",
      label: "Status",
      sortable: false,
      render: (r) => {
        const min = r.min_stock_threshold ?? 5
        if (r.current_stock <= min) {
          return (
            <Badge variant="destructive" className="gap-1">
              <AlertTriangle className="h-3 w-3" /> Menipis
            </Badge>
          )
        }
        return <Badge className="bg-emerald-600 hover:bg-emerald-700">Aman</Badge>
      },
    },
  ]

  return (
    <CrudLayout
      panel={
        <SplitEditor
          open={isOpen}
          title={isAdd ? "Tambah Stok Consumable" : "Edit Stok Consumable"}
          onClose={close}
          saveLabel={isAdd ? "Simpan" : "Perbarui"}
          footerActions={
            <Button type="submit" form="stock-form" size="sm">
              {isAdd ? "Simpan" : "Perbarui"}
            </Button>
          }
        >
          <form id="stock-form" onSubmit={submit} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Aset *
              </label>
              {isAdd ? (
                <select
                  value={form.asset_id}
                  onChange={(e) => setForm({ ...form, asset_id: e.target.value })}
                  required
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
                >
                  <option value="">— Pilih aset —</option>
                  {availableAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      [{a.asset_code}] {a.name}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300 px-3 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60">
                  {assetById[form.asset_id]?.asset_code ?? form.asset_id} —{" "}
                  {assetById[form.asset_id]?.name ?? ""}
                </p>
              )}
              {isAdd && availableAssets.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                  Semua aset sudah punya record stok. Hapus record lama dulu untuk menggunakan aset yang sama.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Stok Saat Ini *
                </label>
                <Input
                  type="number"
                  value={form.current_stock}
                  onChange={(e) =>
                    setForm({ ...form, current_stock: Number(e.target.value) })
                  }
                  min={0}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Satuan *
                </label>
                <Input
                  value={form.unit_name}
                  onChange={(e) => setForm({ ...form, unit_name: e.target.value })}
                  placeholder="pcs / box / meter"
                  required
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Threshold Minimum
              </label>
              <Input
                type="number"
                value={form.min_stock_threshold}
                onChange={(e) =>
                  setForm({ ...form, min_stock_threshold: Number(e.target.value) })
                }
                min={0}
              />
              <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                Stok ≤ nilai ini akan ditandai "Menipis" dan memicu peringatan.
              </p>
            </div>
            {submitErrMsg && (
              <div className="rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {submitErrMsg}
              </div>
            )}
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
        searchPlaceholder="Cari nama / kode aset..."
        searchKeys={["asset_name", "asset_code"]}
        enableExport
        csvFilename="consumable_stock"
        // description={`${total} record stok`}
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
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={lowOnly}
                onChange={(e) => {
                  setLowOnly(e.target.checked)
                  setPage(1)
                }}
                className="h-4 w-4 rounded border-zinc-300 text-primary"
              />
              Hanya yang menipis
            </label>
              <Button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0"
                >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Stock</span>
              </Button>
          </div>
        }
        rowActions={(r) => (
          <div className="inline-flex items-center gap-1 justify-end">
            <Button
              size="icon-xs"
              variant="ghost"
              onClick={() => openEdit(r)}
              title="Edit stok"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
              onClick={() => {
                if (confirm(`Hapus record stok ${r.asset_name}?`)) delMut.mutate(r.id)
              }}
              title="Hapus record stok"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      />
    </CrudLayout>
  )
}

// ─── Log Mutasi Tab ───────────────────────────────────────────────────
function LogsTab() {
  const logsQ = useConsumableStockLogs({ page: 1, page_size: 50 })
  const stocksQ = useConsumableStocks({ page: 1, page_size: 200 })
  const createMut = useCreateConsumableStockLog()

  type FormShape = {
    consumable_stock_id: string
    change_type: "IN" | "OUT" | "ADJUSTMENT"
    quantity: number
    notes: string
  }
  const EMPTY_LOG: FormShape = {
    consumable_stock_id: "",
    change_type: "IN",
    quantity: 1,
    notes: "",
  }

  const [editing, setEditing] = useState<FormShape | null>(null)
  const [changeTypeFilter, setChangeTypeFilter] = useState<"" | "IN" | "OUT" | "ADJUSTMENT">("")
  const [stockFilter, setStockFilter] = useState("")
  const [logsPage, setLogsPage] = useState(1)
  const [logsPageSize, setLogsPageSize] = useState(50)

  // Re-query dengan filter agar tabel + total update
  const filteredLogsQ = useConsumableStockLogs({
    page: logsPage,
    page_size: logsPageSize,
    consumable_stock_id: stockFilter || "",
    change_type: changeTypeFilter,
  })
  const logsRows = filteredLogsQ.data?.data ?? []
  const logsTotal = filteredLogsQ.data?.total ?? 0

  const stockById = Object.fromEntries((stocksQ.data?.data ?? []).map((s) => [s.id, s]))

  const openCreate = (preset: "IN" | "OUT" | "ADJUSTMENT") => {
    createMut.reset()
    setEditing({ ...EMPTY_LOG, change_type: preset })
  }
  const close = () => setEditing(null)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editing) return
    if (!editing.consumable_stock_id) return
    // IN/OUT butuh quantity > 0; ADJUSTMENT boleh signed.
    if (editing.change_type !== "ADJUSTMENT" && editing.quantity <= 0) return
    if (editing.change_type === "ADJUSTMENT" && editing.quantity === 0) return
    createMut.mutate(
      {
        consumable_stock_id: editing.consumable_stock_id,
        change_type: editing.change_type,
        quantity: editing.quantity,
        notes: editing.notes.trim() || null,
      },
      { onSuccess: () => setEditing(null) },
    )
  }

  const submitErrMsg = createMut.isError
    ? String((createMut.error as Error)?.message || createMut.error)
    : null

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-5 space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <ArrowDownToLine className="h-4 w-4 text-primary" /> Log Mutasi Stok
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Riwayat IN / OUT / ADJUSTMENT untuk tiap record stok. Setiap mutasi otomatis menyesuaikan current_stock.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button size="sm" className="gap-1.5" onClick={() => openCreate("IN")}>
            <ArrowDownToLine className="h-3.5 w-3.5" /> Catat Stok Masuk
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => openCreate("OUT")}>
            <ArrowUpFromLine className="h-3.5 w-3.5" /> Catat Stok Keluar
          </Button>
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => openCreate("ADJUSTMENT")}>
            <Pencil className="h-3.5 w-3.5" /> Adjustment
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={stockFilter}
          onChange={(e) => {
            setStockFilter(e.target.value)
            setLogsPage(1)
          }}
          className="h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-2 text-xs"
        >
          <option value="">Semua Stok</option>
          {(stocksQ.data?.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              [{s.asset_code ?? "—"}] {s.asset_name ?? s.id.slice(0, 8)}
            </option>
          ))}
        </select>
        <select
          value={changeTypeFilter}
          onChange={(e) => {
            setChangeTypeFilter(e.target.value as typeof changeTypeFilter)
            setLogsPage(1)
          }}
          className="h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-2 text-xs"
        >
          <option value="">Semua Tipe</option>
          <option value="IN">IN</option>
          <option value="OUT">OUT</option>
          <option value="ADJUSTMENT">ADJUSTMENT</option>
        </select>
      </div>

      {logsQ.isError && (
        <div className="rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          Gagal memuat log: {String((logsQ.error as Error)?.message || logsQ.error)}
        </div>
      )}

      <DataTable
        data={logsRows}
        columns={[
          {
            key: "created_at",
            label: "Waktu",
            render: (r) => (r.created_at ? new Date(r.created_at * 1000).toLocaleString("id-ID") : "—"),
          },
          {
            key: "asset_code",
            label: "Kode Aset",
            render: (r) => {
              const stock = stockById[r.consumable_stock_id]
              return (
                <span className="font-mono text-[10px] text-primary">
                  {stock?.asset_code ?? "—"}
                </span>
              )
            },
          },
          {
            key: "asset_name",
            label: "Nama Aset",
            render: (r) => {
              const stock = stockById[r.consumable_stock_id]
              return (
                <span className="text-xs truncate">
                  {stock?.asset_name ?? r.consumable_stock_id.slice(0, 8)}
                </span>
              )
            },
          },
          {
            key: "change_type",
            label: "Tipe",
            render: (r) => {
              const meta: Record<string, string> = {
                IN: "bg-emerald-600 hover:bg-emerald-700",
                OUT: "bg-amber-600 hover:bg-amber-700",
                ADJUSTMENT: "bg-zinc-600 hover:bg-zinc-700",
              }
              return <Badge className={meta[r.change_type] || ""}>{r.change_type}</Badge>
            },
          },
          {
            key: "quantity",
            label: "Jumlah",
            render: (r) => {
              const sign = r.change_type === "OUT" ? "−" : r.change_type === "ADJUSTMENT" && r.quantity < 0 ? "" : "+"
              return (
                <span className="font-mono font-medium">
                  {sign}
                  {Math.abs(r.quantity)}
                </span>
              )
            },
          },
          {
            key: "user_full_name",
            label: "Oleh",
            render: (r) => r.user_full_name ?? "—",
          },
          { key: "notes", label: "Catatan", render: (r) => r.notes ?? "—" },
        ]}
        loading={filteredLogsQ.isLoading}
        description={`${logsTotal} log tercatat`}
        serverSide
        currentPage={logsPage}
        pageSize={logsPageSize}
        total={logsTotal}
        onPageChange={setLogsPage}
        onPageSizeChange={(n) => {
          setLogsPageSize(n)
          setLogsPage(1)
        }}
      />

      {/* Modal form Create Log */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl">
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="font-semibold text-sm">
                Catat Mutasi: {editing.change_type}
              </h3>
              <button
                onClick={close}
                className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 text-xl leading-none"
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <form onSubmit={submit} className="p-5 space-y-4">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Stok *
                </label>
                <select
                  value={editing.consumable_stock_id}
                  onChange={(e) => setEditing({ ...editing, consumable_stock_id: e.target.value })}
                  required
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
                >
                  <option value="">— Pilih stok —</option>
                  {(stocksQ.data?.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      [{s.asset_code ?? "—"}] {s.asset_name ?? s.id.slice(0, 8)} (saat ini: {s.current_stock} {s.unit_name})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Jumlah *
                  {editing.change_type === "ADJUSTMENT" && (
                    <span className="ml-2 text-[10px] text-zinc-500">(boleh negatif untuk koreksi)</span>
                  )}
                </label>
                <Input
                  type="number"
                  value={editing.quantity}
                  onChange={(e) => setEditing({ ...editing, quantity: Number(e.target.value) })}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Catatan
                </label>
                <Input
                  value={editing.notes}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  placeholder="Pembelian bulanan / distribusi ke lab X / koreksi stock opname"
                />
              </div>
              {editing.consumable_stock_id && (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Stok saat ini:{" "}
                  <span className="font-mono font-semibold">
                    {stockById[editing.consumable_stock_id]?.current_stock ?? "?"}{" "}
                    {stockById[editing.consumable_stock_id]?.unit_name ?? ""}
                  </span>
                  {editing.quantity !== 0 && (() => {
                    const delta =
                      editing.change_type === "OUT"
                        ? -Math.abs(editing.quantity)
                        : editing.change_type === "ADJUSTMENT"
                        ? editing.quantity
                        : Math.abs(editing.quantity)
                    const cur = stockById[editing.consumable_stock_id]?.current_stock ?? 0
                    const next = cur + delta
                    return (
                      <>
                        {" → "}
                        <span className={`font-mono font-semibold ${next < 0 ? "text-red-600" : "text-emerald-600"}`}>
                          {next}
                        </span>
                      </>
                    )
                  })()}
                </p>
              )}
              {submitErrMsg && (
                <div className="rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                  {submitErrMsg}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={close}>
                  Batal
                </Button>
                <Button type="submit" size="sm" disabled={createMut.isPending}>
                  {createMut.isPending ? "Menyimpan…" : "Simpan"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
