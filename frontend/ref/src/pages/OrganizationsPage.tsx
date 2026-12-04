import { useState } from "react"
import { Plus } from "lucide-react"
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
  useOrganizationStore,
  type OrganizationItem,
} from "@/stores/useOrganizationStore"

type OrganizationType = "UKM" | "Himpunan" | "Komunitas"

const TYPE_OPTIONS: OrganizationType[] = ["UKM", "Himpunan", "Komunitas"]

const TYPE_BADGE: Record<OrganizationType, string> = {
  UKM: "default",
  Himpunan: "secondary",
  Komunitas: "outline",
}

const EMPTY_FORM: Omit<OrganizationItem, "id"> = {
  name: "",
  type: "UKM",
  description: "",
}

const COLUMNS: Column<OrganizationItem>[] = [
  {
    key: "name",
    label: "Nama Organisasi",
    render: (o) => (
      <span className="font-medium text-zinc-900 dark:text-zinc-100">
        {o.name}
      </span>
    ),
  },
  {
    key: "type",
    label: "Tipe",
    render: (o) => (
      <Badge
        variant={
          (o.type ? TYPE_BADGE[o.type as OrganizationType] : "default") as
            | "default"
            | "secondary"
            | "outline"
        }
      >
        {o.type ?? "—"}
      </Badge>
    ),
  },
  {
    key: "description",
    label: "Deskripsi",
    render: (o) => (
      <span className="line-clamp-2 text-xs">{o.description ?? "—"}</span>
    ),
  },
]

export default function OrganizationsPage() {
  // State pagination lokal — server-side. Tiap halaman pegang page/pageSize
  // sendiri; store hook menerima params untuk fetch halaman yang diminta.
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const store = useOrganizationStore({ page, page_size: pageSize })
  const items = store.items

  const addMut = useCrudMutation({
    mutator: (item: Omit<OrganizationItem, "id">) =>
      store.addOrganization(item),
    invalidateKey: ["organizations"],
  })
  const updateMut = useCrudMutation({
    mutator: (p: { id: string; item: Partial<OrganizationItem> }) =>
      store.updateOrganization(p.id, p.item),
    invalidateKey: ["organizations"],
  })
  const deleteMut = useCrudMutation({
    mutator: (id: string) => store.deleteOrganization(id),
    invalidateKey: ["organizations"],
  })

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Omit<OrganizationItem, "id">>(EMPTY_FORM)

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name) return
    if (editingId) {
      updateMut.mutate({ id: editingId, item: form })
    } else {
      addMut.mutate(form)
    }
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  const edit = (o: OrganizationItem) => {
    setEditingId(o.id)
    setForm({ name: o.name, type: o.type, description: o.description ?? "" })
  }

  const openAdd = () => { splitEditorStore.openPanel(); setEditingId(""); setForm(EMPTY_FORM) }
  const openEdit = (o: OrganizationItem) => { splitEditorStore.openPanel(); edit(o) }

  const close = () => {
    setEditingId("")
    setForm(EMPTY_FORM)
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Master Data Core", href: "/admin/organizations" },
          { label: "Organisasi Kampus" },
        ]}
        title="Organisasi Kampus"
        description="Daftar UKM, himpunan mahasiswa, dan komunitas untuk kolaborasi kegiatan & reservasi."
      />

      <CrudLayout
        panel={
          <SplitEditor
            open={isOpen}
            title={isAdd ? "Tambah Organisasi" : "Edit Organisasi"}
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
                  Nama Organisasi *
                </label>
                <Input
                  value={form.name}
                  onChange={(e) =>
                    setForm({ ...form, name: e.target.value })
                  }
                  placeholder="BEM / HMJ / Komunitas..."
                  className="mt-1"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Tipe *
                </label>
                <select
                  value={form.type}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      type: e.target.value as OrganizationType,
                    })
                  }
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {TYPE_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Deskripsi
                </label>
                <textarea
                  value={form.description ?? ""}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  placeholder="Deskripsi singkat organisasi..."
                  rows={4}
                  className="mt-1 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                />
              </div>
            </form>
          </SplitEditor>
        }
      >
        <DataTable
          data={items}
          columns={COLUMNS}
          searchable
          searchPlaceholder="Cari nama / tipe..."
          enableExport
          enableImport
          enableTemplate
          csvFilename="organizations"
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
              if (!r.Nama) return
              addMut.mutate({
                name: r.Nama,
                type: (r.Tipe as OrganizationType) ?? "UKM",
                description: r.Deskripsi ?? "",
              })
            })
          }}
          onEdit={openEdit}
          onDelete={(o) => {
            if (
              confirm(`Hapus organisasi ${o.name}?`)
            )
              deleteMut.mutate(o.id)
          }}
        />
      </CrudLayout>
    </div>
  )
}
