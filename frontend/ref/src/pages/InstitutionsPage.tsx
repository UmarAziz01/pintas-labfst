import { useState } from "react"
import { Plus, Mail, Phone, MapPin } from "lucide-react"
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
  useInstitutionStore,
  type InstitutionItem,
  type InstitutionType,
} from "@/stores/useInstitutionStore"

const TYPE_OPTIONS: InstitutionType[] = [
  "University",
  "Company",
  "School",
  "Government",
]

const TYPE_BADGE: Record<InstitutionType, string> = {
  University: "default",
  Company: "secondary",
  School: "outline",
  Government: "secondary",
}

const EMPTY_FORM: Omit<InstitutionItem, "id"> = {
  name: "",
  type: "University",
  address: "",
  phone: "",
  email: "",
}

const COLUMNS: Column<InstitutionItem>[] = [
  {
    key: "name",
    label: "Nama",
    render: (i) => (
      <span className="font-medium text-zinc-900 dark:text-zinc-100">
        {i.name}
      </span>
    ),
  },
  {
    key: "address",
    label: "Alamat",
    render: (i) =>
      i.address ? (
        <span className="text-xs text-zinc-600 dark:text-zinc-300 flex items-center gap-1">
          <MapPin className="h-3 w-3 shrink-0 text-zinc-400" />
          {i.address}
        </span>
      ) : (
        "—"
      ),
  },
  {
    key: "type",
    label: "Tipe",
    render: (i) => (
      <Badge
        variant={TYPE_BADGE[i.type] as "default" | "secondary" | "outline"}
      >
        {i.type}
      </Badge>
    ),
  },
  {
    key: "phone",
    label: "No. Telp",
    render: (i) =>
      i.phone ? (
        <span className="text-xs text-zinc-600 dark:text-zinc-300 flex items-center gap-1">
          <Phone className="h-3 w-3 shrink-0 text-zinc-400" />
          {i.phone}
        </span>
      ) : (
        "—"
      ),
  },
  {
    key: "email",
    label: "Email",
    render: (i) =>
      i.email ? (
        <span className="text-xs text-zinc-600 dark:text-zinc-300 flex items-center gap-1">
          <Mail className="h-3 w-3 shrink-0 text-zinc-400" />
          {i.email}
        </span>
      ) : (
        "—"
      ),
  },
]

export default function InstitutionsPage() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const store = useInstitutionStore({ page, page_size: pageSize })
  const items = store.items

  const addMut = useCrudMutation({
    mutator: (item: Omit<InstitutionItem, "id">) =>
      store.addInstitution(item),
    invalidateKey: ["institutions"],
  })
  const updateMut = useCrudMutation({
    mutator: (p: { id: string; item: Partial<InstitutionItem> }) =>
      store.updateInstitution(p.id, p.item),
    invalidateKey: ["institutions"],
  })
  const deleteMut = useCrudMutation({
    mutator: (id: string) => store.deleteInstitution(id),
    invalidateKey: ["institutions"],
  })

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Omit<InstitutionItem, "id">>(EMPTY_FORM)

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

  const edit = (i: InstitutionItem) => {
    setEditingId(i.id)
    setForm({
      name: i.name,
      type: i.type,
      address: i.address ?? "",
      phone: i.phone ?? "",
      email: i.email ?? "",
    })
  }

  const close = () => { setEditingId(null); setForm(EMPTY_FORM) }
  const openAdd = () => { splitEditorStore.openPanel(); setEditingId(""); setForm(EMPTY_FORM) }
  const openEdit = (i: InstitutionItem) => { splitEditorStore.openPanel(); edit(i) }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Master Data Core", href: "/admin/institutions" },
          { label: "Instansi & Kampus" },
        ]}
        title="Data Instansi & Kampus"
        description="Referensi institusi mitra, eksternal, pemerintahan, dan internal untuk penugasan & kunjungan."
      />

      <CrudLayout
        panel={
          <SplitEditor
            open={isOpen}
            title={isAdd ? "Tambah Instansi" : "Edit Instansi"}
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
                  Nama Instansi *
                </label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Universitas X"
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
                      type: e.target.value as InstitutionType,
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
                  Alamat
                </label>
                <Input
                  value={form.address ?? ""}
                  onChange={(e) =>
                    setForm({ ...form, address: e.target.value })
                  }
                  placeholder="Jl. ..."
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Telepon
                  </label>
                  <Input
                    value={form.phone ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, phone: e.target.value })
                    }
                    placeholder="(031) ..."
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Email
                  </label>
                  <Input
                    type="email"
                    value={form.email ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, email: e.target.value })
                    }
                    placeholder="info@..."
                  />
                </div>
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
          csvFilename="institutions"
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
              const rawType = (r.Tipe as InstitutionType) ?? "University"
              const safeType: InstitutionType = (
                ["University", "Company", "School", "Government"] as const
              ).includes(rawType as InstitutionType)
                ? (rawType as InstitutionType)
                : "University"
              addMut.mutate({
                name: r.Nama,
                type: safeType,
                address: r.Alamat ?? "",
                phone: r.Telepon ?? "",
                email: r.Email ?? "",
              })
            })
          }}
          onEdit={openEdit}
          onDelete={(i) => {
            if (confirm(`Hapus instansi ${i.name}?`))
              deleteMut.mutate(i.id)
          }}
        />
      </CrudLayout>
    </div>
  )
}
