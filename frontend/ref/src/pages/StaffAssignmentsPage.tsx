import { useMemo, useState } from "react"
import { Plus, Briefcase, FlaskConical, Layers } from "lucide-react"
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
  useAssignmentsStore,
  type AssignmentCreateInput,
  type AssignmentItem,
} from "@/stores/useAssignmentsStore"
import { usePeriodStore } from "@/stores/usePeriodStore"
import { useUserStore } from "@/stores/useUserStore"
import { useAcademicLabStore } from "@/stores/useAcademicLabStore"

const EMPTY_FORM: AssignmentCreateInput = {
  laboratory_id: "",
  user_id: "",
  period_id: "",
  role_title: "",
  sk_document_id: "00000000-0000-0000-0000-000000000000",
  is_active: true,
  start_date: "",
  end_date: "",
}

export default function StaffAssignmentsPage() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)

  const store = useAssignmentsStore({ page, page_size: pageSize })
  const items = store.items

  const periodStore = usePeriodStore({ page: 1, page_size: 200 })
  const userStore = useUserStore({ page: 1, page_size: 200 })
  const labStore = useAcademicLabStore({ page: 1, page_size: 200 })

  const labById = useMemo(() => {
    const m = new Map<string, { name: string; code?: string | null }>()
    for (const l of labStore.labList) m.set(l.id, { name: l.name, code: l.code })
    return m
  }, [labStore.labList])

  // Hitung berapa lab yang dinaungi tiap user (untuk badge "N lab").
  const userLabCount = useMemo(() => {
    const m = new Map<string, number>()
    for (const it of items) m.set(it.user_id, (m.get(it.user_id) ?? 0) + 1)
    return m
  }, [items])

  const addMut = useCrudMutation({
    mutator: (data: AssignmentCreateInput) => store.addAssignment(data),
    invalidateKey: ["periods", "assignments"],
  })
  const updateMut = useCrudMutation({
    mutator: (p: { id: string; item: AssignmentCreateInput }) =>
      store.updateAssignment(p.id, p.item),
    invalidateKey: ["periods", "assignments"],
  })
  const deleteMut = useCrudMutation({
    mutator: (id: string) => store.deleteAssignment(id),
    invalidateKey: ["periods", "assignments"],
  })

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<AssignmentCreateInput>(EMPTY_FORM)

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.laboratory_id || !form.user_id || !form.period_id || !form.role_title) {
      return
    }
    if (!form.start_date || !form.end_date) return

    if (editingId) updateMut.mutate({ id: editingId, item: form })
    else addMut.mutate(form)
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  const edit = (i: AssignmentItem) => {
    setEditingId(i.id)
    setForm({
      laboratory_id: i.laboratory_id,
      user_id: i.user_id,
      period_id: i.period_id,
      role_title: i.role_title,
      sk_document_id: i.sk_document_id ?? "00000000-0000-0000-0000-000000000000",
      is_active: i.is_active ?? true,
      start_date: i.start_date ?? "",
      end_date: i.end_date ?? "",
    })
  }

  const close = () => { setEditingId(null); setForm(EMPTY_FORM) }
  const openAdd = () => { splitEditorStore.openPanel(); setEditingId(""); setForm(EMPTY_FORM) }
  const openEdit = (i: AssignmentItem) => { splitEditorStore.openPanel(); edit(i) }

  const columns: Column<AssignmentItem>[] = [
    {
      key: "user_full_name",
      label: "Aslab / Staff",
      render: (i) => {
        const count = userLabCount.get(i.user_id) ?? 1
        return (
          <div className="flex flex-col">
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              {i.user_full_name ?? i.user_id}
            </span>
            {count > 1 && (
              <Badge variant="secondary" className="gap-1 mt-0.5 w-fit text-[10px]">
                <Layers className="h-3 w-3" />
                Menaungi {count} lab
              </Badge>
            )}
          </div>
        )
      },
    },
    {
      key: "laboratory_name",
      label: "Laboratorium",
      render: (i) => {
        const lab = labById.get(i.laboratory_id)
        return (
          <div className="flex flex-col">
            <span className="text-xs text-zinc-700 dark:text-zinc-200">
              {lab?.name ?? i.laboratory_name ?? "—"}
            </span>
            {lab?.code && (
              <span className="text-[10px] text-zinc-500 font-mono">{lab.code}</span>
            )}
          </div>
        )
      },
    },
    {
      key: "role_title",
      label: "Jabatan",
      render: (i) => (
        <Badge variant="outline" className="gap-1">
          <Briefcase className="h-3 w-3" />
          {i.role_title}
        </Badge>
      ),
    },
    {
      key: "period_name",
      label: "Periode",
      render: (i) => (
        <span className="text-xs font-mono text-zinc-700 dark:text-zinc-200">
          {i.period_name ?? i.period_id}
        </span>
      ),
    },
    {
      key: "start_date",
      label: "Mulai – Selesai",
      render: (i) => (
        <span className="text-[11px] text-zinc-600 dark:text-zinc-300">
          {i.start_date ?? "—"} → {i.end_date ?? "—"}
        </span>
      ),
    },
    {
      key: "is_active",
      label: "Status",
      sortable: false,
      render: (i) =>
        i.is_active === false ? (
          <Badge variant="secondary">Non-Aktif</Badge>
        ) : (
          <Badge>Aktif</Badge>
        ),
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Periode & Pengurus Lab", href: "/admin/academic-periods" },
          { label: "Penugasan Aslab & Staff" },
        ]}
        title="Penugasan Aslab & Staff"
        description="SK penugasan aslab/staff untuk periode akademik tertentu. Satu orang dapat menaungi banyak laboratorium (tambah beberapa baris penugasan)."
      />

      <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/40 px-3 py-2 text-[11px] text-zinc-600 dark:text-zinc-300 flex items-start gap-2">
        <FlaskConical className="h-3.5 w-3.5 mt-0.5 shrink-0" />
        <span>
          Notifikasi kerusakan aset / pelanggaran di sebuah lab akan dikirim ke semua aslab/staff yang punya baris penugasan <strong>aktif</strong> untuk lab tersebut pada periode yang sedang berjalan.
        </span>
      </div>

      <CrudLayout
        panel={
          <SplitEditor
            open={isOpen}
            title={isAdd ? "Tambah Penugasan" : "Edit Penugasan"}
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
                  Aslab / Staff *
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
                  {labStore.labList.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} {l.code ? `(${l.code})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Periode Akademik *
                </label>
                <select
                  value={form.period_id}
                  onChange={(e) => setForm({ ...form, period_id: e.target.value })}
                  required
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="">— Pilih periode —</option>
                  {periodStore.periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.period_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Jabatan *
                </label>
                <Input
                  value={form.role_title}
                  onChange={(e) => setForm({ ...form, role_title: e.target.value })}
                  required
                  placeholder="Kepala Lab / Aslab / Staff"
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
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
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
                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="is_active"
                  type="checkbox"
                  checked={form.is_active ?? true}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="h-4 w-4 rounded border-zinc-300 text-primary focus:ring-primary"
                />
                <label
                  htmlFor="is_active"
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Penugasan aktif (otomatis menerima notifikasi)
                </label>
              </div>
              <div className="rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                Untuk menaungi <strong>lebih dari 1 laboratorium</strong> dengan periode & jabatan yang sama, buat baris penugasan terpisah untuk masing-masing lab.
              </div>
            </form>
          </SplitEditor>
        }
      >
        <DataTable
          data={items}
          columns={columns}
          searchable
          searchPlaceholder="Cari nama user / laboratorium / jabatan..."
          /* --- Tambahkan props di bawah ini --- */
          enableExport
          enableTemplate
          enableImport
          csvFilename="staff_assignments"
          onImport={(rows) => {
            rows.forEach((r) => {
              // 1. Ambil nilai dari kolom CSV (header mengikuti label kolom DataTable)
              const userVal = (r["Aslab / Staff"] || "").trim().toLowerCase()
              const labVal = (r["Laboratorium"] || "").trim().toLowerCase()
              const periodVal = (r["Periode"] || "").trim().toLowerCase()
              const roleTitle = (r["Jabatan"] || "").trim()
              const dateRange = (r["Mulai – Selesai"] || "").split("→").map((s) => s.trim())
              const statusVal = (r["Status"] || "").trim().toLowerCase()

              if (!userVal || !labVal || !periodVal || !roleTitle) return

              // 2. Cocokkan nama/username/email ke ID User
              const foundUser = userStore.users.find(
                (u) =>
                  u.full_name?.toLowerCase() === userVal ||
                  u.username.toLowerCase() === userVal ||
                  u.email?.toLowerCase() === userVal ||
                  u.id === userVal
              )

              // 3. Cocokkan nama/kode lab ke ID Laboratorium
              const foundLab = labStore.labList.find(
                (l) =>
                  l.name.toLowerCase() === labVal ||
                  l.code?.toLowerCase() === labVal ||
                  l.id === labVal
              )

              // 4. Cocokkan nama periode ke ID Periode
              const foundPeriod = periodStore.periods.find(
                (p) =>
                  p.period_name.toLowerCase() === periodVal ||
                  p.id === periodVal
              )

              // Jika salah satu relasi wajib tidak ditemukan di master data, lewati baris ini
              if (!foundUser || !foundLab || !foundPeriod) return

              // 5. Eksekusi mutasi pembuatan assignment baru
              addMut.mutate({
                user_id: foundUser.id,
                laboratory_id: foundLab.id,
                period_id: foundPeriod.id,
                role_title: roleTitle,
                sk_document_id: "00000000-0000-0000-0000-000000000000",
                start_date: dateRange[0] || new Date().toISOString().slice(0, 10),
                end_date: dateRange[1] || new Date().toISOString().slice(0, 10),
                is_active: statusVal !== "non-aktif",
              })
            })
          }}
          /* ------------------------------------- */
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
              <span>Tambah Penugasan</span>
            </button>
          }
          onEdit={openEdit}
          onDelete={(i) => {
            const labName = labById.get(i.laboratory_id)?.name ?? i.laboratory_name ?? i.laboratory_id
            if (
              confirm(
                `Hapus penugasan ${i.user_full_name ?? i.user_id} di ${labName}?`,
              )
            )
              deleteMut.mutate(i.id)
          }}
        />
      </CrudLayout>
    </div>
  )
}
