import { useState } from "react"
import { School, GraduationCap, Plus } from "lucide-react"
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
import { useSearchParams } from "react-router-dom"
import {
  useFacultyProdiStore,
  type FacultyItem,
  type StudyProgramItem,
} from "@/stores/useFacultyProdiStore"

const EMPTY_FAC: Omit<FacultyItem, "id"> = { code: "", name: "", hostname_prefix: "" }
const EMPTY_PRODI: Omit<StudyProgramItem, "id"> = {
  faculty_id: "",
  code: "",
  name: "",
  hostname_prefix: "",
}

const FAC_COLUMNS: Column<FacultyItem>[] = [
  {
    key: "code",
    label: "Kode",
    render: (f) => (
      <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
        {f.code}
      </span>
    ),
  },
  { key: "name", label: "Nama Fakultas" },
]

export default function FacultiesProdiPage() {
  // Fakultas & Prodi masing-masing punya pagination sendiri. Panggil
  // store hook 2× dengan key berbeda supaya react-query cache-nya terpisah.
  const [searchParams, setSearchParams] = useSearchParams() // <-- Titik 1.b: Panggil hook ini
  const activeTab = searchParams.get("tab") || "faculty"
  const [facPage, setFacPage] = useState(1)
  const [facPageSize, setFacPageSize] = useState(20)
  const [prodiPage, setProdiPage] = useState(1)
  const [prodiPageSize, setProdiPageSize] = useState(20)

  const facStore = useFacultyProdiStore({ page: facPage, page_size: facPageSize })
  const prodiStore = useFacultyProdiStore({ page: prodiPage, page_size: prodiPageSize })

  // Pakai list faculty dari facStore untuk dropdown di form prodi (master
  // referensi). Cukup halaman pertama karena total faculty biasanya kecil.
  const faculties = facStore.faculties
  const prodiList = prodiStore.prodiList

  const addFacMut = useCrudMutation({
    mutator: (f: Omit<FacultyItem, "id">) => facStore.addFaculty(f),
    invalidateKey: ["faculties", "study_programs"],
  })
  const updateFacMut = useCrudMutation({
    mutator: (p: { id: string; item: Partial<FacultyItem> }) =>
      facStore.updateFaculty(p.id, p.item),
    invalidateKey: ["faculties"],
  })
  const deleteFacMut = useCrudMutation({
    mutator: (id: string) => facStore.deleteFaculty(id),
    invalidateKey: ["faculties", "study_programs"],
  })

  const addProdiMut = useCrudMutation({
    mutator: (p: Omit<StudyProgramItem, "id">) => prodiStore.addProdi(p),
    invalidateKey: ["study_programs"],
  })
  const updateProdiMut = useCrudMutation({
    mutator: (p: { id: string; item: Partial<StudyProgramItem> }) =>
      prodiStore.updateProdi(p.id, p.item),
    invalidateKey: ["study_programs"],
  })
  const deleteProdiMut = useCrudMutation({
    mutator: (id: string) => prodiStore.deleteProdi(id),
    invalidateKey: ["study_programs"],
  })

  const [editingFacId, setEditingFacId] = useState<string | null>(null)
  const [facForm, setFacForm] = useState<Omit<FacultyItem, "id">>(EMPTY_FAC)

  const [editingProdiId, setEditingProdiId] = useState<string | null>(null)
  const [prodiForm, setProdiForm] = useState<Omit<StudyProgramItem, "id">>(
    EMPTY_PRODI
  )

  const facIsOpen = splitEditorStore.isOpen
  const prodiIsOpen = splitEditorStore.isOpen

  const submitFac = (e: React.FormEvent) => {
    e.preventDefault()
    if (!facForm.code || !facForm.name) return
    if (editingFacId) {
      updateFacMut.mutate({ id: editingFacId, item: facForm })
    } else {
      addFacMut.mutate(facForm)
    }
    setEditingFacId(null)
    setFacForm(EMPTY_FAC)
  }

  const submitProdi = (e: React.FormEvent) => {
    e.preventDefault()
    if (!prodiForm.code || !prodiForm.name || !prodiForm.faculty_id) return
    if (editingProdiId) {
      updateProdiMut.mutate({ id: editingProdiId, item: prodiForm })
    } else {
      addProdiMut.mutate(prodiForm)
    }
    setEditingProdiId(null)
    setProdiForm(EMPTY_PRODI)
  }

  const editFac = (f: FacultyItem) => {
    setEditingFacId(f.id)
    setFacForm({ code: f.code, name: f.name, hostname_prefix: f.hostname_prefix ?? "" })
  }

  const closeFac = () => { setEditingFacId(null); setFacForm(EMPTY_FAC) }
  const openAddFac = () => { splitEditorStore.openPanel(); setEditingFacId(""); setFacForm(EMPTY_FAC) }
  const openEditFac = (f: FacultyItem) => { splitEditorStore.openPanel(); editFac(f) }

  const editProdi = (p: StudyProgramItem) => {
    setEditingProdiId(p.id)
    setProdiForm({
      faculty_id: p.faculty_id,
      code: p.code,
      name: p.name,
      hostname_prefix: p.hostname_prefix ?? "",
    })
  }

  const closeProdi = () => { setEditingProdiId(null); setProdiForm(EMPTY_PRODI) }
  const openAddProdi = () => { splitEditorStore.openPanel(); setEditingProdiId(""); setProdiForm(EMPTY_PRODI) }
  const openEditProdi = (p: StudyProgramItem) => { splitEditorStore.openPanel(); editProdi(p) }

  const prodiCountByFaculty = prodiList.reduce<Record<string, number>>(
    (acc, p) => {
      if (!p.faculty_id) return acc
      acc[p.faculty_id] = (acc[p.faculty_id] ?? 0) + 1
      return acc
    },
    {}
  )

  const facColumns: Column<FacultyItem>[] = [
    ...FAC_COLUMNS,
    {
      key: "id",
      label: "Jumlah Prodi",
      sortable: false,
      render: (f) => (
        <Badge variant="secondary">
          {prodiCountByFaculty[f.id] ?? 0} prodi
        </Badge>
      ),
    },
  ]

  const prodiColumns: Column<StudyProgramItem>[] = [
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
      key: "faculty_id",
      label: "Fakultas",
      sortable: false,
      render: (p) => {
        const fac = faculties.find((f) => f.id === p.faculty_id)
        return fac ? (
          <Badge variant="outline">[{fac.code}] {fac.name}</Badge>
        ) : (
          <Badge variant="destructive">Fakultas hilang</Badge>
        )
      },
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Master Data Core", href: "/admin/faculties-prodi" },
          { label: "Fakultas & Prodi" },
        ]}
        title="Fakultas & Program Studi"
        description={`Hirarki akademik perguruan tinggi.`}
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
            value="faculty"
            icon={<School className="h-4 w-4" />}
          >
            Fakultas
          </TabsTrigger>
          <TabsTrigger
            value="prodi"
            icon={<GraduationCap className="h-4 w-4" />}
          >
            Program Studi
          </TabsTrigger>
        </TabsList>

        {/* Fakultas */}
        <TabsContent value="faculty">
          <CrudLayout
            panel={
              <SplitEditor
                open={facIsOpen}
                title={editingFacId ? "Edit Fakultas" : "Tambah Fakultas"}
                onClose={closeFac}
                saveLabel={editingFacId ? "Perbarui" : "Simpan"}
                footerActions={
                  <Button type="submit" form="editor-form" size="sm">
                    {editingFacId ? "Perbarui" : "Simpan"}
                  </Button>
                }
              >
                <form
                  id="editor-form"
                  onSubmit={submitFac}
                  className="space-y-4"
                >
                  <div>
                    <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Kode *
                    </label>
                    <Input
                      value={facForm.code}
                      onChange={(e) =>
                        setFacForm({
                          ...facForm,
                          code: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder="FIK"
                      maxLength={10}
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Nama Fakultas *
                    </label>
                    <Input
                      value={facForm.name}
                      onChange={(e) =>
                        setFacForm({ ...facForm, name: e.target.value })
                      }
                      placeholder="Fakultas Ilmu Komputer"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Hostname Prefix
                    </label>
                    <Input
                      value={facForm.hostname_prefix ?? ""}
                      onChange={(e) =>
                        setFacForm({ ...facForm, hostname_prefix: e.target.value.toUpperCase() })
                      }
                      placeholder="FILKOM"
                      maxLength={10}
                    />
                    <p className="mt-1 text-[10px] text-zinc-500">
                      Bagian ke-1 hostname PC. Kosongkan untuk fallback ke kode fakultas.
                    </p>
                  </div>
                </form>
              </SplitEditor>
            }
          >
            <DataTable
              data={facStore.faculties}
              columns={facColumns}
              searchable
              searchPlaceholder="Cari nama / kode..."
              enableExport
              enableImport
              enableTemplate
              csvFilename="faculties"
              serverSide
              currentPage={facPage}
              pageSize={facPageSize}
              total={facStore.total}
              onPageChange={setFacPage}
              onPageSizeChange={(n) => {
                setFacPageSize(n)
                setFacPage(1)
              }}
          actions={
            <button
              type="button"
              onClick={openAddFac}
              className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah</span>
            </button>
          }
              onImport={(rows) => {
                rows.forEach((r) => {
                  if (!r.Kode || !r["Nama Fakultas"]) return
                  addFacMut.mutate({
                    code: r.Kode,
                    name: r["Nama Fakultas"],
                  })
                })
              }}
              onEdit={openEditFac}
              onDelete={(f) => {
                if (
                  confirm(
                    `Hapus fakultas ${f.name}? Semua prodi di dalamnya ikut terhapus.`
                  )
                )
                  deleteFacMut.mutate(f.id)
              }}
            />
          </CrudLayout>
        </TabsContent>

        {/* Prodi */}
        <TabsContent value="prodi">
          <CrudLayout
            panel={
              <SplitEditor
                open={prodiIsOpen}
                title={editingProdiId ? "Edit Prodi" : "Tambah Prodi"}
                onClose={closeProdi}
                saveLabel={editingProdiId ? "Perbarui" : "Simpan"}
                footerActions={
                  <Button type="submit" form="editor-form" size="sm">
                    {editingProdiId ? "Perbarui" : "Simpan"}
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
                      Fakultas Induk *
                    </label>
                    <select
                      value={prodiForm.faculty_id}
                      onChange={(e) =>
                        setProdiForm({
                          ...prodiForm,
                          faculty_id: e.target.value,
                        })
                      }
                      className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                      required
                    >
                      <option value="">-- Pilih Fakultas --</option>
                      {faculties.map((f) => (
                        <option key={f.id} value={f.id}>
                          [{f.code}] {f.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Kode Prodi *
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
                      maxLength={10}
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
                      Bagian ke-2 hostname PC. Kosongkan untuk fallback ke kode prodi.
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
              searchPlaceholder="Cari nama / kode prodi..."
              enableExport
              enableImport
              enableTemplate
              csvFilename="study_programs"
              serverSide
              currentPage={prodiPage}
              pageSize={prodiPageSize}
              total={prodiStore.total}
              onPageChange={setProdiPage}
              onPageSizeChange={(n) => {
                setProdiPageSize(n)
                setProdiPage(1)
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
                  const fac = faculties.find((f) => f.code === r.Fakultas)
                  if (!fac) return
                  addProdiMut.mutate({
                    faculty_id: fac.id,
                    code: r.Kode,
                    name: r["Nama Prodi"],
                  })
                })
              }}
              onEdit={openEditProdi}
              onDelete={(p) => deleteProdiMut.mutate(p.id)}
            />
          </CrudLayout>
        </TabsContent>
      </Tabs>
    </div>
  )
}
