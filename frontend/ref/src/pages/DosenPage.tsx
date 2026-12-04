import { useState } from "react"
import { Plus, Briefcase } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"
import { CrudLayout } from "@/components/CrudLayout"
import { SplitEditor } from "@/components/SplitEditor"
import { useCrudMutation } from "@/lib/queryAdapter"
import { splitEditorStore } from "@/stores/useSplitEditorStore"
import {
  useLecturersStore,
  type LecturerProfileCreateInput,
  type LecturerProfileItem,
} from "@/stores/useLecturersStore"
import { useUserStore } from "@/stores/useUserStore"

const EMPTY_FORM: LecturerProfileCreateInput = {
  user_id: "",
  nidn: "",
  nip: "",
  functional_position: "",
  degree: "",
  expertise: "",
}

export default function DosenPage() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const store = useLecturersStore({ page, page_size: pageSize })
  const items = store.items

  const userStore = useUserStore({ page: 1, page_size: 200 })

  const addMut = useCrudMutation({
    mutator: (item: LecturerProfileCreateInput) => store.addLecturer(item),
    invalidateKey: ["profiles", "lecturers"],
  })
  const updateMut = useCrudMutation({
    mutator: (p: { id: string; item: Partial<LecturerProfileCreateInput> }) =>
      store.updateLecturer(p.id, p.item),
    invalidateKey: ["profiles", "lecturers"],
  })
  const deleteMut = useCrudMutation({
    mutator: (id: string) => store.deleteLecturer(id),
    invalidateKey: ["profiles", "lecturers"],
  })

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<LecturerProfileCreateInput>(EMPTY_FORM)

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.user_id) return
    const payload: LecturerProfileCreateInput = {
      user_id: form.user_id,
      nidn: form.nidn?.trim() || null,
      nip: form.nip?.trim() || null,
      functional_position: form.functional_position?.trim() || null,
      degree: form.degree?.trim() || null,
      expertise: form.expertise?.trim() || null,
    }
    if (editingId) updateMut.mutate({ id: editingId, item: payload })
    else addMut.mutate(payload)
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  const edit = (i: LecturerProfileItem) => {
    setEditingId(i.id)
    setForm({
      user_id: i.user_id,
      nidn: i.nidn ?? "",
      nip: i.nip ?? "",
      functional_position: i.functional_position ?? "",
      degree: i.degree ?? "",
      expertise: i.expertise ?? "",
    })
  }

  const close = () => { setEditingId(null); setForm(EMPTY_FORM) }
  const openAdd = () => { splitEditorStore.openPanel(); setEditingId(""); setForm(EMPTY_FORM) }
  const openEdit = (i: LecturerProfileItem) => { splitEditorStore.openPanel(); edit(i) }

  const columns: Column<LecturerProfileItem>[] = [
    {
      key: "nidn",
      label: "NIDN / NIP",
      render: (i) => (
        <div className="flex flex-col gap-0.5">
          <span className="font-mono text-xs text-primary">{i.nidn ?? "—"}</span>
          {i.nip && <span className="text-[11px] text-zinc-500 font-mono">NIP {i.nip}</span>}
        </div>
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
      key: "functional_position",
      label: "Jabatan / Golongan",
      render: (i) => (
        <div className="flex flex-col text-xs">
          <span className="text-zinc-700 dark:text-zinc-200">{i.functional_position ?? "—"}</span>
          {i.degree && <span className="text-zinc-500">{i.degree}</span>}
        </div>
      ),
    },
    {
      key: "expertise",
      label: "Bidang Keahlian",
      render: (i) => (
        <span className="text-xs text-zinc-700 dark:text-zinc-200">{i.expertise ?? "—"}</span>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Master Data Core", href: "/admin/institutions" },
          { label: "Data Dosen" },
        ]}
        title="Data Dosen"
        description="Profil dosen: NIDN/NIP, jabatan fungsional, gelar, dan bidang keahlian."
      />

      <CrudLayout
        panel={
          <SplitEditor
            open={isOpen}
            title={isAdd ? "Tambah Dosen" : "Edit Dosen"}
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
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    NIDN
                  </label>
                  <Input
                    value={form.nidn ?? ""}
                    onChange={(e) => setForm({ ...form, nidn: e.target.value })}
                    placeholder="0012345678"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    NIP
                  </label>
                  <Input
                    value={form.nip ?? ""}
                    onChange={(e) => setForm({ ...form, nip: e.target.value })}
                    placeholder="19900101..."
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Jabatan Fungsional
                  </label>
                  <Input
                    value={form.functional_position ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, functional_position: e.target.value })
                    }
                    placeholder="Lektor / Asisten Ahli"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Gelar
                  </label>
                  <Input
                    value={form.degree ?? ""}
                    onChange={(e) => setForm({ ...form, degree: e.target.value })}
                    placeholder="S.Kom., M.Kom."
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Bidang Keahlian
                </label>
                <Input
                  value={form.expertise ?? ""}
                  onChange={(e) => setForm({ ...form, expertise: e.target.value })}
                  placeholder="Data Mining, IoT, ..."
                />
              </div>
              <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                <Briefcase className="h-3.5 w-3.5" />
                Setiap user hanya boleh punya satu profil dosen.
              </div>
            </form>
          </SplitEditor>
        }
      >
        <DataTable
          data={items}
          columns={columns}
          searchable
          searchPlaceholder="Cari NIDN / NIP / nama / keahlian..."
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
            if (confirm(`Hapus profil dosen ${i.user_full_name ?? i.nidn ?? i.id}?`))
              deleteMut.mutate(i.id)
          }}
        />
      </CrudLayout>
    </div>
  )
}
