import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { GraduationCap, Layers, MapPin, Power, Plus, Eye, Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/Tabs"
import { CrudLayout } from "@/components/CrudLayout"
import { SplitEditor } from "@/components/SplitEditor"
import { useCrudMutation } from "@/lib/queryAdapter"
import { splitEditorStore } from "@/stores/useSplitEditorStore"
import { useAcademicLabStore, type LabItem, type ProdiItem } from "@/stores/useAcademicLabStore"
import { useFaculties, useStudyPrograms, useLaboratories } from "@/api/hooks"
import { useSearchParams } from "react-router-dom"

type ProdiRow = ProdiItem
type LabRow = LabItem

interface ProdiForm {
  code: string
  name: string
  faculty: string
  hostname_prefix?: string
}

interface LabForm {
  code: string
  name: string
  studyProgramId: string
  capacity: number
  location: string
  is_operational: boolean
  hostname_prefix?: string
  installer_url?: string
  initial_slot_count?: number
  initial_alias_prefix?: string
}

const EMPTY_PRODI: ProdiForm = {
  code: "",
  name: "",
  faculty: "",
  hostname_prefix: "",
}
const EMPTY_LAB: LabForm = {
  code: "",
  name: "",
  studyProgramId: "",
  capacity: 30,
  location: "",
  is_operational: true,
  hostname_prefix: "",
  installer_url: "",
  initial_slot_count: 30,
  initial_alias_prefix: "PC-LAB",
}

export default function ManageProdiLabPage() {
  // Fakultas dipakai untuk lookup nama di dropdown prodi (form create/edit)
  // — list kecil, muat sekali dengan page_size maksimum.
  const facultiesQ = useFaculties({ page: 1, page_size: 200 })
  const [searchParams, setSearchParams] = useSearchParams() // <-- Titik 1.b: Panggil hook ini
  const activeTab = searchParams.get("tab") || "prodi"

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Manajemen Lab", href: "/laboratorium/master" },
          { label: "Master Prodi & Lab" },
        ]}
        title="Master Prodi & Laboratorium"
        description="Kelola program studi dan laboratorium yang menjadi dasar penjadwalan serta penugasan asisten."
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
          <TabsTrigger
            value="prodi"
            icon={<GraduationCap className="h-4 w-4" />}
          >
            Program Studi
          </TabsTrigger>
          <TabsTrigger value="lab" icon={<Layers className="h-4 w-4" />}>
            Laboratorium
          </TabsTrigger>
        </TabsList>

        {/* Prodi Tab */}
        <TabsContent value="prodi">
          <ProdiTab faculties={facultiesQ.data?.data ?? []} />
        </TabsContent>

        {/* Lab Tab */}
        <TabsContent value="lab">
          <LabTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ── Prodi Tab ─────────────────────────────────────────────────────────────────

function ProdiTab({ faculties }: { faculties: Array<{ id: string; name: string }> }) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const { addProdi, updateProdi, deleteProdi } = useAcademicLabStore({
    page,
    page_size: pageSize,
  })
  const prodiQ = useStudyPrograms({ page, page_size: pageSize })
  const facultyById = Object.fromEntries(faculties.map((f) => [f.id, f.name]))
  const prodiList: ProdiRow[] = (prodiQ.data?.data ?? []).map((p) => ({
    ...p,
    faculty: (p.faculty_id && facultyById[p.faculty_id]) || "",
  }))
  const total = prodiQ.data?.total ?? 0

  const addProdiMut = useCrudMutation({
    mutator: (p: ProdiForm) => addProdi(p),
    invalidateKey: ["study-programs"],
  })
  const updateProdiMut = useCrudMutation({
    mutator: (p: { id: string; item: ProdiForm }) => updateProdi(p.id, p.item),
    invalidateKey: ["study-programs"],
  })
  const deleteProdiMut = useCrudMutation({
    mutator: (id: string) => deleteProdi(id),
    invalidateKey: ["study-programs"],
  })

  const [editingProdiId, setEditingProdiId] = useState<string | null>(null)
  const [prodiForm, setProdiForm] = useState<ProdiForm>(EMPTY_PRODI)

  const prodiIsOpen = splitEditorStore.isOpen
  const isAdd = editingProdiId === ""

  const submitProdi = (e: React.FormEvent) => {
    e.preventDefault()
    if (!prodiForm.code || !prodiForm.name || !prodiForm.faculty) return
    if (editingProdiId) {
      updateProdiMut.mutate({ id: editingProdiId, item: prodiForm })
    } else {
      addProdiMut.mutate(prodiForm)
    }
    setEditingProdiId(null)
    setProdiForm(EMPTY_PRODI)
  }

  const editProdi = (p: ProdiRow) => {
    setEditingProdiId(p.id)
    setProdiForm({ code: p.code, name: p.name, faculty: p.faculty ?? "", hostname_prefix: p.hostname_prefix ?? "" })
  }

  const closeProdi = () => { setEditingProdiId(null); setProdiForm(EMPTY_PRODI) }
  const openAddProdi = () => { splitEditorStore.openPanel(); setEditingProdiId(""); setProdiForm(EMPTY_PRODI) }
  const openEditProdi = (p: ProdiRow) => { splitEditorStore.openPanel(); editProdi(p) }

  const prodiColumns: Column<ProdiRow>[] = [
    {
      key: "code",
      label: "Kode",
      render: (p) => (
        <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
          {p.code}
        </span>
      ),
    },
    { key: "name", label: "Nama Prodi" },
    {
      key: "faculty",
      label: "Fakultas",
      render: (p) => <Badge variant="outline">[{p.faculty}]</Badge>,
    },
  ]

  return (
    <CrudLayout
      panel={
        <SplitEditor
          open={prodiIsOpen}
          title={isAdd ? "Tambah Prodi" : "Edit Prodi"}
          onClose={closeProdi}
          saveLabel={isAdd ? "Simpan" : "Perbarui"}
          footerActions={
            <Button type="submit" form="editor-form" size="sm">
              {isAdd ? "Simpan" : "Perbarui"}
            </Button>
          }
        >
          <form
            id="editor-form"
            onSubmit={submitProdi}
            className="space-y-4"
          >
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Kode *
              </label>
              <Input
                value={prodiForm.code}
                onChange={(e) =>
                  setProdiForm({
                    ...prodiForm,
                    code: e.target.value.toUpperCase(),
                  })
                }
                placeholder="TIF"
                required
              />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Nama Prodi *
              </label>
              <Input
                value={prodiForm.name}
                onChange={(e) =>
                  setProdiForm({ ...prodiForm, name: e.target.value })
                }
                placeholder="Teknik Informatika"
                required
              />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Fakultas *
              </label>
              <select
                value={prodiForm.faculty}
                onChange={(e) =>
                  setProdiForm({ ...prodiForm, faculty: e.target.value })
                }
                className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                required
              >
                <option value="">-- Pilih Fakultas --</option>
                {faculties.map((f) => (
                  <option key={f.id} value={f.name}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Hostname Prefix
              </label>
              <Input
                value={prodiForm.hostname_prefix ?? ""}
                onChange={(e) =>
                  setProdiForm({ ...prodiForm, hostname_prefix: e.target.value.toUpperCase() })
                }
                placeholder="TEKINF"
                maxLength={10}
              />
              <p className="mt-1 text-[10px] text-zinc-500">
                Disatukan ke hostname PC: FST-{`{prefix}`}-LAB-NN. Kosongkan untuk
                fallback ke kode prodi.
              </p>
            </div>
          </form>
        </SplitEditor>
      }
    >
      <DataTable
        data={prodiList}
        columns={prodiColumns}
        searchable
        searchPlaceholder="Cari nama / kode..."
        enableExport
        enableImport
        enableTemplate
        csvFilename="lab_study_programs"
        description={`${total} program studi`}
        serverSide
        currentPage={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n)
          setPage(1)
        }}
        actions={
            <button
              type="button"
              onClick={openAddProdi}
              className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah</span>
            </button>
          }
        onImport={(rows) => {
          rows.forEach((r) => {
            if (!r.Kode || !r["Nama Prodi"]) return
            addProdiMut.mutate({
              code: r.Kode,
              name: r["Nama Prodi"],
              faculty: r.Fakultas ?? "",
            })
          })
        }}
        onEdit={openEditProdi}
        onDelete={(p) => deleteProdiMut.mutate(p.id)}
      />
    </CrudLayout>
  )
}

// ── Lab Tab ───────────────────────────────────────────────────────────────────

function LabTab() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const { addLab, updateLab, deleteLab } = useAcademicLabStore({
    page,
    page_size: pageSize,
  })
  const labQ = useLaboratories({ page, page_size: pageSize })
  const prodiQ = useStudyPrograms({ page: 1, page_size: 200 })
  const facultiesQ = useFaculties({ page: 1, page_size: 200 })

  const facultyById = Object.fromEntries(
    (facultiesQ.data?.data ?? []).map((f) => [f.id, f.name]),
  )
  const prodiById = Object.fromEntries(
    (prodiQ.data?.data ?? []).map((p) => [p.id, p]),
  )

  const labList: LabRow[] = (labQ.data?.data ?? []).map((l) => ({
    ...l,
    prodiId: l.study_program_id ?? null,
    headOfLab: "",
    faculty:
      l.faculty_name ??
      (l.study_program_id && prodiById[l.study_program_id]?.faculty_id
        ? facultyById[prodiById[l.study_program_id].faculty_id!]
        : ""),
  }))
  const total = labQ.data?.total ?? 0

  const addLabMut = useCrudMutation({
    mutator: (l: LabForm) => addLab(l),
    invalidateKey: ["laboratories"],
  })
  const updateLabMut = useCrudMutation({
    mutator: (p: { id: string; item: LabForm }) => updateLab(p.id, p.item),
    invalidateKey: ["laboratories"],
  })
  const deleteLabMut = useCrudMutation({
    mutator: (id: string) => deleteLab(id),
    invalidateKey: ["laboratories"],
  })

  const [editingLabId, setEditingLabId] = useState<string | null>(null)
  const [labForm, setLabForm] = useState<LabForm>(EMPTY_LAB)

  const labIsOpen = splitEditorStore.isOpen
  const isAdd = editingLabId === ""

  const submitLab = (e: React.FormEvent) => {
    e.preventDefault()
    if (!labForm.code || !labForm.name || !labForm.studyProgramId) return
    if (editingLabId) {
      updateLabMut.mutate({ id: editingLabId, item: labForm })
    } else {
      addLabMut.mutate(labForm)
    }
    setEditingLabId(null)
    setLabForm(EMPTY_LAB)
  }

  const editLab = (l: LabRow) => {
    setEditingLabId(l.id)
    setLabForm({
      code: l.code,
      name: l.name,
      studyProgramId: l.study_program_id ?? "",
      capacity: l.capacity ?? 30,
      location: l.location ?? "",
      is_operational: l.is_operational ?? true,
      hostname_prefix: l.hostname_prefix ?? "",
      installer_url: l.installer_url ?? "",
      initial_slot_count: 0,
      initial_alias_prefix: "",
    })
  }

  const closeLab = () => { setEditingLabId(null); setLabForm(EMPTY_LAB) }
  const openAddLab = () => { splitEditorStore.openPanel(); setEditingLabId(""); setLabForm(EMPTY_LAB) }
  const openEditLab = (l: LabRow) => { splitEditorStore.openPanel(); editLab(l) }

  const labColumns: Column<LabRow>[] = [
    {
      key: "code",
      label: "Kode",
      render: (l) => (
        <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
          {l.code}
        </span>
      ),
    },
    { key: "name", label: "Nama Lab" },
    {
      key: "studyProgramId",
      label: "Prodi",
      sortable: false,
      render: (l) => {
        const spId = l.study_program_id ?? l.prodiId
        const p = spId ? prodiById[spId] : undefined
        return p ? (
          <Badge variant="outline">{p.code}</Badge>
        ) : (
          <Badge variant="destructive">—</Badge>
        )
      },
    },
    {
      key: "location",
      label: "Lokasi",
      render: (l) => (
        <span className="flex items-center gap-1 text-zinc-600 dark:text-zinc-300 text-xs">
          <MapPin className="h-3 w-3" />
          {l.location ?? "—"}
        </span>
      ),
    },
    {
      key: "capacity",
      label: "Kapasitas",
      render: (l) => <span className="text-xs">{l.capacity} orang</span>,
    },
    {
      key: "is_operational",
      label: "Status",
      sortable: false,
      render: (l) =>
        l.is_operational ? (
          <Badge className="gap-1">Operasional</Badge>
        ) : (
          <Badge variant="secondary">Off</Badge>
        ),
    },
    {
      key: "installer_url",
      label: "Installer",
      sortable: false,
      render: (l) =>
        l.installer_url ? (
          <a
            href={l.installer_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          >
            <Download className="h-3 w-3" />
            Download
          </a>
        ) : (
          <span className="text-xs text-zinc-400">—</span>
        ),
    },
  ]

  return (
    <CrudLayout
      panel={
        <SplitEditor
          open={labIsOpen}
          title={isAdd ? "Tambah Lab" : "Edit Lab"}
          onClose={closeLab}
          saveLabel={isAdd ? "Simpan" : "Perbarui"}
          footerActions={
            <Button type="submit" form="editor-form" size="sm">
              {isAdd ? "Simpan" : "Perbarui"}
            </Button>
          }
        >
          <form id="editor-form" onSubmit={submitLab} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Kode *
              </label>
              <Input
                value={labForm.code}
                onChange={(e) =>
                  setLabForm({
                    ...labForm,
                    code: e.target.value.toUpperCase(),
                  })
                }
                placeholder="LAB-01"
                required
              />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Nama Lab *
              </label>
              <Input
                value={labForm.name}
                onChange={(e) =>
                  setLabForm({ ...labForm, name: e.target.value })
                }
                placeholder="Lab Komputer 1"
                required
              />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Prodi Induk *
              </label>
              <select
                value={labForm.studyProgramId}
                onChange={(e) =>
                  setLabForm({ ...labForm, studyProgramId: e.target.value })
                }
                className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                required
              >
                <option value="">-- Pilih Prodi --</option>
                {Object.values(prodiById).map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.code}] {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Kapasitas
                </label>
                <Input
                  type="number"
                  value={labForm.capacity}
                  onChange={(e) =>
                    setLabForm({
                      ...labForm,
                      capacity: Number(e.target.value),
                    })
                  }
                  min={1}
                />
              </div>
            </div>
            {!editingLabId && (
              <div className="rounded-md border border-dashed border-zinc-300 bg-zinc-50/60 p-3 dark:border-zinc-700 dark:bg-zinc-900/40">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <Power className="h-3.5 w-3.5" />
                  Auto-bulk slot saat lab dibuat
                </div>
                <p className="mb-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Slot PC di-hasing dengan prefix
                  <span className="font-mono"> faculty-prodi-lab-NN</span>.
                  Kosongkan untuk membuat lab tanpa slot (generate manual nanti).
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-zinc-600 dark:text-zinc-400">
                      Jumlah slot
                    </label>
                    <Input
                      type="number"
                      value={labForm.initial_slot_count ?? 0}
                      onChange={(e) =>
                        setLabForm({
                          ...labForm,
                          initial_slot_count: Number(e.target.value),
                        })
                      }
                      min={0}
                      max={200}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-zinc-600 dark:text-zinc-400">
                      Prefix alias
                    </label>
                    <Input
                      value={labForm.initial_alias_prefix ?? ""}
                      onChange={(e) =>
                        setLabForm({
                          ...labForm,
                          initial_alias_prefix: e.target.value,
                        })
                      }
                      placeholder="PC-LAB"
                      maxLength={16}
                    />
                  </div>
                </div>
              </div>
            )}
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Lokasi
              </label>
              <Input
                value={labForm.location}
                onChange={(e) =>
                  setLabForm({ ...labForm, location: e.target.value })
                }
                placeholder="Gedung A Lt. 2"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Hostname Prefix
              </label>
              <Input
                value={labForm.hostname_prefix ?? ""}
                onChange={(e) =>
                  setLabForm({ ...labForm, hostname_prefix: e.target.value.toUpperCase() })
                }
                placeholder="LABJAR"
                maxLength={10}
              />
              <p className="mt-1 text-[10px] text-zinc-500">
                Bagian ke-3 hostname PC: FST-{`{PRODI}`}-{`{prefix}`}-NN. Kosongkan
                untuk fallback ke kode lab.
              </p>
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                URL Installer Agent
              </label>
              <Input
                type="url"
                value={labForm.installer_url ?? ""}
                onChange={(e) =>
                  setLabForm({ ...labForm, installer_url: e.target.value })
                }
                placeholder="https://github.com/org/repo/releases/download/v1.0/agent.exe"
              />
              <p className="mt-1 text-[10px] text-zinc-500">
                Link eksternal ke installer (GitHub release / cloud storage). Agent
                download dari URL ini saat instalasi awal.
              </p>
            </div>
            <div className="rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
              Kepala lab tidak disimpan di tabel laboratorium. Atur via menu
              <strong> Data Aslab &amp; Staff</strong> (kolom <em>position</em>).
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={labForm.is_operational}
                onChange={(e) =>
                  setLabForm({
                    ...labForm,
                    is_operational: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-zinc-300 text-primary focus:ring-primary"
              />
              <span>Lab operasional (aktif menerima reservasi)</span>
            </label>
          </form>
        </SplitEditor>
      }
    >
      <DataTable
        data={labList}
        columns={labColumns}
        searchable
        searchPlaceholder="Cari nama / kode lab..."
        enableExport
        enableImport
        enableTemplate
        csvFilename="laboratories"
        description={`${total} laboratorium`}
        serverSide
        currentPage={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n)
          setPage(1)
        }}
        actions={
            <button
              type="button"
              onClick={openAddLab}
              className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah</span>
            </button>
          }
        onImport={(rows) => {
          rows.forEach((r) => {
            if (!r.Kode || !r["Nama Lab"]) return
            const prodi = Object.values(prodiById).find(
              (p) => p.code === r.Prodi,
            )
            addLabMut.mutate({
              code: r.Kode,
              name: r["Nama Lab"],
              studyProgramId: prodi?.id ?? "",
              capacity: Number(r.Kapasitas) || 30,
              location: r.Lokasi ?? "",
              is_operational: r.Status !== "Off",
            })
          })
        }}
        rowActions={(l) => (
          <div className="inline-flex items-center gap-1 justify-end">
            <Button
              size="icon-xs"
              variant="ghost"
              onClick={() => navigate(`/admin/laboratories/${l.id}`)}
              title="Lihat detail"
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              onClick={() =>
                updateLabMut.mutate({
                  id: l.id,
                  item: {
                    code: l.code,
                    name: l.name,
                    studyProgramId: l.study_program_id ?? "",
                    capacity: l.capacity ?? 30,
                    location: l.location ?? "",
                    is_operational: !(l.is_operational ?? true),
                  },
                })
              }
              title="Toggle operasional"
            >
              <Power className="h-3 w-3 mr-1" />
              {l.is_operational ? "Off" : "On"}
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              onClick={() => openEditLab(l)}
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
              onClick={() => deleteLabMut.mutate(l.id)}
              title="Hapus"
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
  )
}
