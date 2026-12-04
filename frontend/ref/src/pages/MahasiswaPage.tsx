import { useEffect, useMemo, useState } from "react"
import { Plus, GraduationCap } from "lucide-react"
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
  useStudentsStore,
  type StudentProfileCreateInput,
  type StudentProfileItem,
} from "@/stores/useStudentsStore"
import { useUserStore } from "@/stores/useUserStore"
import { useFacultyProdiStore } from "@/stores/useFacultyProdiStore"

const STATUS_BADGE: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  ACTIVE: { label: "Aktif", variant: "default" },
  INACTIVE: { label: "Non-Aktif", variant: "secondary" },
  GRADUATED: { label: "Lulus", variant: "outline" },
  ON_LEAVE: { label: "Cuti", variant: "outline" },
}

const EMPTY_FORM: StudentProfileCreateInput = {
  user_id: "",
  nim: "",
  faculty_id: "",
  study_program_id: "",
  class_name: "",
  semester: 0,
  batch_year: 0,
  academic_status: "ACTIVE",
}

export default function MahasiswaPage() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const store = useStudentsStore({ page, page_size: pageSize })
  const items = store.items

  const userStore = useUserStore({ page: 1, page_size: 200 })
  const facProdi = useFacultyProdiStore({ page: 1, page_size: 200 })
  const facultyList = facProdi.faculties
  const prodiList = facProdi.prodiList

  const facultyById = useMemo(() => {
    const m = new Map<string, string>()
    for (const f of facultyList) m.set(f.id, f.name)
    return m
  }, [facultyList])
  const prodiById = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of prodiList) m.set(p.id, p.name)
    return m
  }, [prodiList])

  const addMut = useCrudMutation({
    mutator: (item: StudentProfileCreateInput) => store.addStudent(item),
    invalidateKey: ["profiles", "students"],
  })
  const updateMut = useCrudMutation({
    mutator: (p: { id: string; item: Partial<StudentProfileCreateInput> }) =>
      store.updateStudent(p.id, p.item),
    invalidateKey: ["profiles", "students"],
  })
  const deleteMut = useCrudMutation({
    mutator: (id: string) => store.deleteStudent(id),
    invalidateKey: ["profiles", "students"],
  })

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<StudentProfileCreateInput>(EMPTY_FORM)

  useEffect(() => {
    setForm((f) => ({ ...f, study_program_id: "" }))
  }, [form.faculty_id])

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.user_id || !form.nim || !form.faculty_id || !form.study_program_id) return
    const payload: StudentProfileCreateInput = {
      user_id: form.user_id,
      nim: form.nim.trim(),
      faculty_id: form.faculty_id,
      study_program_id: form.study_program_id,
      class_name: form.class_name || null,
      semester: form.semester || null,
      batch_year: form.batch_year || null,
      academic_status: form.academic_status || "ACTIVE",
    }
    if (editingId) updateMut.mutate({ id: editingId, item: payload })
    else addMut.mutate(payload)
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  const edit = (i: StudentProfileItem) => {
    setEditingId(i.id)
    setForm({
      user_id: i.user_id,
      nim: i.nim,
      faculty_id: i.faculty_id,
      study_program_id: i.study_program_id,
      class_name: i.class_name ?? "",
      semester: i.semester ?? 0,
      batch_year: i.batch_year ?? 0,
      academic_status: i.academic_status ?? "ACTIVE",
    })
  }

  const close = () => { setEditingId(null); setForm(EMPTY_FORM) }
  const openAdd = () => { splitEditorStore.openPanel(); setEditingId(""); setForm(EMPTY_FORM) }
  const openEdit = (i: StudentProfileItem) => { splitEditorStore.openPanel(); edit(i) }

  const filteredProdi = prodiList.filter((p) => !form.faculty_id || p.faculty_id === form.faculty_id)

  const columns: Column<StudentProfileItem>[] = [
    {
      key: "nim",
      label: "NIM",
      render: (i) => (
        <span className="font-mono text-xs text-primary font-medium">{i.nim}</span>
      ),
    },
    {
      key: "username",
      label: "Username",
      render: (i) =>
        i.username ? (
          <span className="font-mono text-xs text-primary font-medium">
            @{i.username}
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "user_full_name",
      label: "Nama Mahasiswa",
      render: (i) => (
        <span className="font-medium text-zinc-900 dark:text-zinc-100">
          {i.user_full_name ?? "—"}
        </span>
      ),
    },
    {
      key: "user_email",
      label: "Email",
      render: (i) =>
        i.user_email ? (
          <span className="text-xs text-zinc-600 dark:text-zinc-300">
            {i.user_email}
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "faculty_id",
      label: "Fakultas",
      render: (i) => (
        <span className="text-xs text-zinc-700 dark:text-zinc-200">
          {facultyById.get(i.faculty_id) ?? "—"}
        </span>
      ),
    },
    {
      key: "study_program_id",
      label: "Program Studi",
      render: (i) => (
        <span className="text-xs text-zinc-600 dark:text-zinc-300">
          {prodiById.get(i.study_program_id) ?? "—"}
        </span>
      ),
    },
    {
      key: "class_name",
      label: "Kelas",
      render: (i) => (
        <span className="text-xs text-zinc-700 dark:text-zinc-200">
          {i.class_name ?? "—"}
        </span>
      ),
    },
    {
      key: "semester",
      label: "Semester",
      render: (i) => (
        <span className="text-xs font-mono text-zinc-600 dark:text-zinc-400">
          {i.semester != null ? `Semester ${i.semester}` : "—"}
        </span>
      ),
    },
    {
      key: "batch_year",
      label: "Angkatan",
      render: (i) => (
        <span className="text-xs font-mono text-zinc-600 dark:text-zinc-400">
          {i.batch_year ?? "—"}
        </span>
      ),
    },
    {
      key: "academic_status",
      label: "Status",
      render: (i) => {
        const cfg = STATUS_BADGE[i.academic_status ?? "ACTIVE"] ?? STATUS_BADGE.ACTIVE
        return <Badge variant={cfg.variant}>{cfg.label}</Badge>
      },
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Master Data Core", href: "/admin/institutions" },
          { label: "Data Mahasiswa" },
        ]}
        title="Data Mahasiswa"
        description="Profil mahasiswa: NIM, fakultas, program studi, semester, dan status akademik."
      />

      <CrudLayout
        panel={
          <SplitEditor
            open={isOpen}
            title={isAdd ? "Tambah Mahasiswa" : "Edit Mahasiswa"}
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
                  NIM *
                </label>
                <Input
                  value={form.nim}
                  onChange={(e) => setForm({ ...form, nim: e.target.value })}
                  placeholder="21010111120001"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Fakultas *
                  </label>
                  <select
                    value={form.faculty_id}
                    onChange={(e) =>
                      setForm({ ...form, faculty_id: e.target.value, study_program_id: "" })
                    }
                    required
                    className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="">— Pilih —</option>
                    {facultyList.map((f) => (
                      <option key={f.id} value={f.id}>{f.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Prodi *
                  </label>
                  <select
                    value={form.study_program_id}
                    onChange={(e) =>
                      setForm({ ...form, study_program_id: e.target.value })
                    }
                    required
                    disabled={!form.faculty_id}
                    className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
                  >
                    <option value="">— Pilih —</option>
                    {filteredProdi.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Kelas
                  </label>
                  <Input
                    value={form.class_name ?? ""}
                    onChange={(e) => setForm({ ...form, class_name: e.target.value })}
                    placeholder="TI-3A"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Semester
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={form.semester ?? 0}
                    onChange={(e) =>
                      setForm({ ...form, semester: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Angkatan
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={form.batch_year ?? 0}
                    onChange={(e) =>
                      setForm({ ...form, batch_year: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Status Akademik
                </label>
                <select
                  value={form.academic_status ?? "ACTIVE"}
                  onChange={(e) =>
                    setForm({ ...form, academic_status: e.target.value })
                  }
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {Object.keys(STATUS_BADGE).map((s) => (
                    <option key={s} value={s}>{STATUS_BADGE[s].label}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                <GraduationCap className="h-3.5 w-3.5" />
                Setiap user hanya boleh punya satu profil mahasiswa.
              </div>
            </form>
          </SplitEditor>
        }
      >
        <DataTable
          data={items}
          columns={columns}
          searchable
          searchPlaceholder="Cari NIM, username, nama, fakultas..."
          searchKeys={["nim", "username", "user_full_name", "user_email"]}
          enableExport
          enableTemplate
          csvFilename="student_profiles"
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
            if (confirm(`Hapus profil mahasiswa ${i.user_full_name ?? i.nim}?`))
              deleteMut.mutate(i.id)
          }}
        />
      </CrudLayout>
    </div>
  )
}