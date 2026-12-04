import { useMemo, useState } from "react"
import { Plus, FlaskConical } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"
import { CrudLayout } from "@/components/CrudLayout"
import { SplitEditor } from "@/components/SplitEditor"
import { useCrudMutation } from "@/lib/queryAdapter"
import { splitEditorStore } from "@/stores/useSplitEditorStore"
import {
  useLabStaffStore,
  type LabStaffProfileCreateInput,
  type LabStaffProfileItem,
} from "@/stores/useLabStaffStore"
import { useUserStore } from "@/stores/useUserStore"
import { useAcademicLabStore } from "@/stores/useAcademicLabStore"

const EMPTY_FORM: LabStaffProfileCreateInput = {
  user_id: "",
  employee_number: "",
  laboratory_id: "",
  position: "",
}

export default function AslabStaffPage() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const store = useLabStaffStore({ page, page_size: pageSize })
  const items = store.items

  const userStore = useUserStore({ page: 1, page_size: 200 })
  // useAcademicLabStore exposes labList with joined faculty_id/code/name/location.
  const lab = useAcademicLabStore({ page: 1, page_size: 200 })
  const labList = lab.labList

  const labById = useMemo(() => {
    const m = new Map<string, string>()
    for (const l of labList) m.set(l.id, l.name)
    return m
  }, [labList])

  const addMut = useCrudMutation({
    mutator: (item: LabStaffProfileCreateInput) => store.addLabStaff(item),
    invalidateKey: ["profiles", "lab-staff"],
  })
  const updateMut = useCrudMutation({
    mutator: (p: { id: string; item: Partial<LabStaffProfileCreateInput> }) =>
      store.updateLabStaff(p.id, p.item),
    invalidateKey: ["profiles", "lab-staff"],
  })
  const deleteMut = useCrudMutation({
    mutator: (id: string) => store.deleteLabStaff(id),
    invalidateKey: ["profiles", "lab-staff"],
  })

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<LabStaffProfileCreateInput>(EMPTY_FORM)

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.user_id || !form.laboratory_id) return
    const payload: LabStaffProfileCreateInput = {
      user_id: form.user_id,
      employee_number: form.employee_number?.trim() || null,
      laboratory_id: form.laboratory_id,
      position: form.position?.trim() || null,
    }
    if (editingId) updateMut.mutate({ id: editingId, item: payload })
    else addMut.mutate(payload)
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  const edit = (i: LabStaffProfileItem) => {
    setEditingId(i.id)
    setForm({
      user_id: i.user_id,
      employee_number: i.employee_number ?? "",
      laboratory_id: i.laboratory_id,
      position: i.position ?? "",
    })
  }

  const close = () => { setEditingId(null); setForm(EMPTY_FORM) }
  const openAdd = () => { splitEditorStore.openPanel(); setEditingId(""); setForm(EMPTY_FORM) }
  const openEdit = (i: LabStaffProfileItem) => { splitEditorStore.openPanel(); edit(i) }

  const columns: Column<LabStaffProfileItem>[] = [
    {
      key: "employee_number",
      label: "No. Induk",
      render: (i) => (
        <span className="font-mono text-xs text-primary">
          {i.employee_number ?? "—"}
        </span>
      ),
    },
    {
      key: "user_full_name",
      label: "Nama",
      render: (i) => (
        <div className="flex flex-col">
          <span className="font-medium text-zinc-900 dark:text-zinc-100">
            {i.user_full_name ?? "—"}
          </span>
          {i.user_email && (
            <span className="text-[11px] text-zinc-500">{i.user_email}</span>
          )}
        </div>
      ),
    },
    {
      key: "laboratory_id",
      label: "Laboratorium",
      render: (i) => (
        <span className="text-xs text-zinc-700 dark:text-zinc-200">
          {labById.get(i.laboratory_id) ?? "—"}
        </span>
      ),
    },
    {
      key: "position",
      label: "Jabatan",
      render: (i) => (
        <span className="text-xs text-zinc-700 dark:text-zinc-200">{i.position ?? "—"}</span>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Master Data Core", href: "/admin/institutions" },
          { label: "Data Aslab & Staff" },
        ]}
        title="Data Aslab & Staff Laboratorium"
        description="Profil asisten laboratorium dan staff: nomor induk, laboratorium penugasan, dan jabatan."
      />

      <CrudLayout
        panel={
          <SplitEditor
            open={isOpen}
            title={isAdd ? "Tambah Aslab/Staff" : "Edit Aslab/Staff"}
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
                  User *
                </label>
                <select
                  value={form.user_id}
                  onChange={(e) => setForm({ ...form, user_id: e.target.value })}
                  required
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="">— Pilih user —</option>
                  {userStore.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name || u.username} {u.email ? `(${u.email})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Laboratorium *
                </label>
                <select
                  value={form.laboratory_id}
                  onChange={(e) =>
                    setForm({ ...form, laboratory_id: e.target.value })
                  }
                  required
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="">— Pilih laboratorium —</option>
                  {labList.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} {l.code ? `(${l.code})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Nomor Induk Karyawan
                  </label>
                  <Input
                    value={form.employee_number ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, employee_number: e.target.value })
                    }
                    placeholder="LAB-001"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Jabatan
                  </label>
                  <Input
                    value={form.position ?? ""}
                    onChange={(e) => setForm({ ...form, position: e.target.value })}
                    placeholder="Kepala Lab / Aslab"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                <FlaskConical className="h-3.5 w-3.5" />
                Setiap user hanya boleh punya satu profil aslab/staff.
              </div>
            </form>
          </SplitEditor>
        }
      >
        <DataTable
          data={items}
          columns={columns}
          searchable
          searchPlaceholder="Cari nomor induk / nama / laboratorium..."
          serverSide
          currentPage={page}
          pageSize={pageSize}
          total={store.total}
          onPageChange={setPage}
          onPageSizeChange={(n) => { setPageSize(n); setPage(1) }}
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
          onEdit={openEdit}
          onDelete={(i) => {
            if (confirm(`Hapus profil aslab/staff ${i.user_full_name ?? i.id}?`))
              deleteMut.mutate(i.id)
          }}
        />
      </CrudLayout>
    </div>
  )
}
