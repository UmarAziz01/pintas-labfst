import { useState } from "react"
import { Plus, Power } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"
import { CrudLayout } from "@/components/CrudLayout"
import { SplitEditor } from "@/components/SplitEditor"
import { useCrudMutation } from "@/lib/queryAdapter"
import { splitEditorStore } from "@/stores/useSplitEditorStore"
import {
  usePeriodStore,
  type AcademicPeriodItem,
} from "@/stores/usePeriodStore"

const EMPTY_FORM: Omit<AcademicPeriodItem, "id"> = {
  period_name: "",
  start_date: "",
  end_date: "",
  is_active: false,
}

const COLUMNS: Column<AcademicPeriodItem>[] = [
  { key: "period_name", label: "Nama Periode" },
  { key: "start_date", label: "Mulai" },
  { key: "end_date", label: "Selesai" },
  {
    key: "is_active",
    label: "Status",
    sortable: false,
    render: (p) =>
      p.is_active ? (
        <Badge className="gap-1">Aktif</Badge>
      ) : (
        <Badge variant="secondary">Non-Aktif</Badge>
      ),
  },
]

export default function AcademicPeriodsPage() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const store = usePeriodStore({ page, page_size: pageSize })
  const periods = store.periods

  const addMut = useCrudMutation({
    mutator: (p: Omit<AcademicPeriodItem, "id">) => store.addPeriod(p),
    invalidateKey: ["periods"],
  })
  const updateMut = useCrudMutation({
    mutator: (p: { id: string; item: Partial<AcademicPeriodItem> }) =>
      store.updatePeriod(p.id, p.item),
    invalidateKey: ["periods"],
  })
  const deleteMut = useCrudMutation({
    mutator: (id: string) => store.deletePeriod(id),
    invalidateKey: ["periods"],
  })
  const activateMut = useCrudMutation({
    mutator: (id: string) => store.activatePeriod(id),
    invalidateKey: ["periods"],
  })

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Omit<AcademicPeriodItem, "id">>(EMPTY_FORM)
  const [error, setError] = useState<string | null>(null)

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.period_name || !form.start_date || !form.end_date) return
    if (form.start_date >= form.end_date) {
      setError("Tanggal mulai harus lebih awal dari tanggal selesai.")
      return
    }
    setError(null)

    if (editingId) {
      updateMut.mutate({ id: editingId, item: form })
    } else {
      addMut.mutate(form)
    }
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  const edit = (p: AcademicPeriodItem) => {
    setEditingId(p.id)
    setForm({
      period_name: p.period_name,
      start_date: p.start_date,
      end_date: p.end_date,
      is_active: p.is_active,
    })
    setError(null)
  }

  const close = () => { setEditingId(null); setForm(EMPTY_FORM); setError(null) }
  const openAdd = () => { splitEditorStore.openPanel(); setEditingId(""); setForm(EMPTY_FORM); setError(null) }
  const openEdit = (p: AcademicPeriodItem) => { splitEditorStore.openPanel(); edit(p) }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Periode & Pengurus Lab", href: "/admin/academic-periods" },
          { label: "Periode Akademik" },
        ]}
        title="Master Tahun Ajaran / Periode Akademik"
        description="Satu periode aktif menentukan masa berlaku penugasan Aslab di seluruh sistem."
      />

      <CrudLayout
        panel={
          <SplitEditor
            open={isOpen}
            title={isAdd ? "Tambah Periode" : "Edit Periode"}
            onClose={close}
            saveLabel={isAdd ? "Simpan" : "Perbarui"}
            footerActions={
              <Button type="submit" form="editor-form" size="sm">
                {isAdd ? "Simpan" : "Perbarui"}
              </Button>
            }
          >
            <form id="editor-form" onSubmit={submit} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Nama Periode *
                </label>
                <Input
                  value={form.period_name}
                  onChange={(e) =>
                    setForm({ ...form, period_name: e.target.value })
                  }
                  placeholder="2026/2027 Genap"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Mulai *
                  </label>
                  <Input
                    type="date"
                    value={form.start_date}
                    onChange={(e) =>
                      setForm({ ...form, start_date: e.target.value })
                    }
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Selesai *
                  </label>
                  <Input
                    type="date"
                    value={form.end_date}
                    onChange={(e) =>
                      setForm({ ...form, end_date: e.target.value })
                    }
                    required
                  />
                </div>
              </div>

              {error && (
                <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-md p-2">
                  {error}
                </p>
              )}

              <label className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) =>
                    setForm({ ...form, is_active: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-zinc-300 text-primary focus:ring-primary"
                />
                <span>Set sebagai periode aktif (nonaktifkan yang lain)</span>
              </label>
            </form>
          </SplitEditor>
        }
      >
        <DataTable
          data={periods}
          columns={COLUMNS}
          searchable
          searchPlaceholder="Cari nama periode..."
          // description={`${store.total} periode terdaftar`}
          enableExport
          enableImport
          enableTemplate
          csvFilename="academic_periods"
          serverSide
          currentPage={page}
          pageSize={pageSize}
          total={store.total}
          onPageChange={setPage}
          onPageSizeChange={(n) => {
            setPageSize(n)
            setPage(1)
          }}
          actions={
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah</span>
            </button>
          }
          onImport={(rows) => {
            rows.forEach((r) => {
              if (!r["Nama Periode"]) return
              addMut.mutate({
                period_name: r["Nama Periode"],
                start_date: r.Mulai ?? "",
                end_date: r.Selesai ?? "",
                is_active: r.Status === "Aktif",
              })
            })
          }}
          rowActions={(p) => (
            <div className="inline-flex items-center gap-1 justify-end">
              {!p.is_active && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  onClick={() => activateMut.mutate(p.id)}
                  title="Aktifkan periode ini"
                >
                  <Power className="h-3 w-3 mr-1" />
                  Aktifkan
                </Button>
              )}
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={() => openEdit(p)}
                title="Edit"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
                </svg>
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
                onClick={() => deleteMut.mutate(p.id)}
                disabled={p.is_active}
                title={
                  p.is_active
                    ? "Nonaktifkan dulu sebelum menghapus"
                    : "Hapus"
                }
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6" />
                  <path d="M10 11v6" />
                  <path d="M14 11v6" />
                  <path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
                </svg>
              </Button>
            </div>
          )}
        />
      </CrudLayout>
    </div>
  )
}
