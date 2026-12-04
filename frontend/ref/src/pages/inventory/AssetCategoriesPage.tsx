import { useState } from "react"
import { Plus, Trash2, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"
import { CrudLayout } from "@/components/CrudLayout"
import { SplitEditor } from "@/components/SplitEditor"
import { useCrudMutation } from "@/lib/queryAdapter"
import { splitEditorStore } from "@/stores/useSplitEditorStore"
import {
  useAssetCategories,
  useCreateAssetCategory,
  useUpdateAssetCategory,
  useDeleteAssetCategory,
} from "@/api/hooks"
import type { AssetCategory } from "@/api/endpoints/api.service"

const TYPE_BADGE: Record<string, { variant: "default" | "secondary" | "outline"; label: string }> = {
  HARDWARE: { variant: "default", label: "Hardware" },
  SOFTWARE: { variant: "secondary", label: "Software" },
  CONSUMABLE: { variant: "outline", label: "Habis Pakai" },
}

interface CategoryForm {
  code: string
  name: string
  type: string
}
const EMPTY_FORM: CategoryForm = { code: "", name: "", type: "" }

export default function AssetCategoriesPage() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState("")
  const [filterType, setFilterType] = useState<string>("")

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<CategoryForm>(EMPTY_FORM)

  const listQ = useAssetCategories({
    page,
    page_size: pageSize,
    name: search || "",
    type: filterType || "",
  })
  const rows: AssetCategory[] = listQ.data?.data ?? []
  const total = listQ.data?.total ?? 0

  const createMut = useCreateAssetCategory()
  const updateMut = useUpdateAssetCategory()
  const deleteMut = useDeleteAssetCategory()

  const addMut = useCrudMutation({
    mutator: (data: CategoryForm) =>
      createMut.mutateAsync({ code: data.code.toUpperCase(), name: data.name, type: data.type }),
    invalidateKey: ["assets", "categories"],
  })
  const updateMut2 = useCrudMutation({
    mutator: (vars: { id: string; data: CategoryForm }) =>
      updateMut.mutateAsync({
        id: vars.id,
        data: { code: vars.data.code.toUpperCase(), name: vars.data.name, type: vars.data.type },
      }),
    invalidateKey: ["assets", "categories"],
  })
  const delMut = useCrudMutation({
    mutator: (id: string) => deleteMut.mutateAsync(id),
    invalidateKey: ["assets", "categories"],
  })

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.code || !form.name || !form.type) return
    if (editingId) {
      updateMut2.mutate({ id: editingId, data: form })
    } else {
      addMut.mutate(form)
    }
    setEditingId(null)
    setForm(EMPTY_FORM)
    splitEditorStore.closePanel()
  }

  const openAdd = () => {
    splitEditorStore.openPanel()
    setEditingId("")
    setForm(EMPTY_FORM)
  }

  const openEdit = (r: AssetCategory) => {
    splitEditorStore.openPanel()
    setEditingId(r.id)
    setForm({ code: r.code, name: r.name, type: r.type })
  }

  const closeEditor = () => {
    setEditingId(null)
    setForm(EMPTY_FORM)
    splitEditorStore.closePanel()
  }

  const columns: Column<AssetCategory>[] = [
    {
      key: "code",
      label: "Kode",
      render: (r) => (
        <span className="font-mono font-semibold text-primary text-xs">{r.code}</span>
      ),
    },
    { key: "name", label: "Nama Kategori" },
    {
      key: "type",
      label: "Tipe",
      sortable: false,
      render: (r) => {
        const meta = TYPE_BADGE[r.type] ?? { variant: "outline" as const, label: r.type }
        return <Badge variant={meta.variant}>{meta.label}</Badge>
      },
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Inventaris Lab", href: "/inventory/categories" },
          { label: "Kategori Aset" },
        ]}
        title="Kategori Aset"
        description="Master kategori pengelompokan aset (Hardware, Software, Barang Habis Pakai). Dipakai oleh modul Aset, Consumable, dan Damage."
      />

      <CrudLayout
        panel={
          <SplitEditor
            open={isOpen}
            title={isAdd ? "Tambah Kategori" : "Edit Kategori"}
            onClose={closeEditor}
            saveLabel={isAdd ? "Simpan" : "Perbarui"}
            footerActions={
              <Button type="submit" form="category-form" size="sm">
                {isAdd ? "Simpan" : "Perbarui"}
              </Button>
            }
          >
            <form id="category-form" onSubmit={submit} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Kode *
                </label>
                <Input
                  value={form.code}
                  onChange={(e) =>
                    setForm({ ...form, code: e.target.value.toUpperCase() })
                  }
                  placeholder="CAT-LAPTOP"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Nama *
                </label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Laptop"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Tipe *
                </label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                  required
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="">— Pilih —</option>
                  <option value="HARDWARE">Hardware</option>
                  <option value="SOFTWARE">Software</option>
                  <option value="CONSUMABLE">Barang Habis Pakai</option>
                </select>
              </div>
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
          searchPlaceholder="Cari nama kategori..."
          searchKeys={["name", "code"]}
          enableExport
          csvFilename="asset_categories"
          description={`${total} kategori terdaftar`}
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
              <select
                value={filterType}
                onChange={(e) => {
                  setFilterType(e.target.value)
                  setPage(1)
                }}
                className="h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-2 text-xs text-zinc-700 dark:text-zinc-200"
              >
                <option value="">Semua Tipe</option>
                <option value="HARDWARE">Hardware</option>
                <option value="SOFTWARE">Software</option>
                <option value="CONSUMABLE">Habis Pakai</option>
              </select>
              <Button type="button" onClick={openAdd} className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0">
                <Plus className="h-3.5 w-3.5" />
                Tambah Kategori
              </Button>
            </div>
          }
          rowActions={(r) => (
            <div className="inline-flex items-center gap-1 justify-end">
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={() => openEdit(r)}
                title="Edit kategori"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
                onClick={() => {
                  if (confirm(`Hapus kategori ${r.name}?`)) delMut.mutate(r.id)
                }}
                title="Hapus kategori"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        />
      </CrudLayout>
    </div>
  )
}
