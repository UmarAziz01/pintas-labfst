import { useState, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import {
  ChevronRight,
  ChevronDown,
  Building2,
  GraduationCap,
  Network,
  Table as TableIcon,
  Search,
  Monitor,
  MapPin,
  Power,
  Users,
  User,
  Eye,
  ChevronsDownUp,
  ChevronsUpDown,
} from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { useAcademicLabStore } from "@/stores/useAcademicLabStore"

export default function AcademicHierarchyPage() {
  const navigate = useNavigate()
  const { prodiList, labList } = useAcademicLabStore()

  const [viewMode, setViewMode] = useState<"table" | "tree">("table")
  const [searchQuery, setSearchQuery] = useState("")

  // State ekspansi per fakultas & per prodi
  const [collapsedFaculties, setCollapsedFaculties] = useState<Record<string, boolean>>({})
  const [collapsedProdis, setCollapsedProdis] = useState<Record<string, boolean>>({})

  const toggleFaculty = (fac: string) => {
    setCollapsedFaculties((prev) => ({ ...prev, [fac]: !prev[fac] }))
  }

  const toggleProdi = (id: string) => {
    setCollapsedProdis((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const handleExpandAll = () => {
    setCollapsedFaculties({})
    setCollapsedProdis({})
  }

  const handleCollapseAll = () => {
    const allFaculties = Array.from(new Set(prodiList.map((p) => p.faculty || "Lainnya")))
    const facObj: Record<string, boolean> = {}
    allFaculties.forEach((f) => (facObj[f] = true))

    const prodiObj: Record<string, boolean> = {}
    prodiList.forEach((p) => (prodiObj[p.id] = true))

    setCollapsedFaculties(facObj)
    setCollapsedProdis(prodiObj)
  }

  // Pengelompokan & Filter data
  const faculties = useMemo(() => {
    return Array.from(new Set(prodiList.map((p) => p.faculty || "Fakultas Lainnya")))
  }, [prodiList])

  const filteredData = useMemo(() => {
    const query = searchQuery.toLowerCase().trim()
    if (!query) return { prodiList, labList }

    const matchedProdis = prodiList.filter(
      (p) =>
        p.name.toLowerCase().includes(query) ||
        p.code.toLowerCase().includes(query) ||
        (p.faculty || "").toLowerCase().includes(query)
    )

    const matchedLabs = labList.filter(
      (l) =>
        l.name.toLowerCase().includes(query) ||
        l.code.toLowerCase().includes(query)
    )

    // Sertakan prodi dari lab yang cocok
    const parentProdiIds = Array.from(
      new Set(
        matchedLabs.map((l) => l.study_program_id ?? l.prodiId).filter(Boolean) as string[],
      ),
    )
    const finalProdis = prodiList.filter(
      (p) => matchedProdis.some((mp) => mp.id === p.id) || parentProdiIds.includes(p.id)
    )

    return {
      prodiList: finalProdis,
      labList: labList.filter(
        (l) =>
          matchedLabs.some((ml) => ml.id === l.id) ||
          finalProdis.some((fp) => fp.id === (l.study_program_id ?? l.prodiId))
      ),
    }
  }, [prodiList, labList, searchQuery])

  return (
    <div className="flex flex-col gap-6">
      {/* Header Halaman */}
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-2">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink href="/dashboard">One Gate</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink href="/laboratorium/master">Fasilitas Lab</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>Hierarki Unit</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>

          <div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              Hierarki Fakultas, Prodi & Lab
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
              Visualisasi struktur tingkatan organisasi akademik dan sebaran unit komputasi.
            </p>
          </div>
        </div>

        {/* Action Toolbar: Mode Switch & Filter */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-60">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400 pointer-events-none" />
            <Input
              placeholder="Cari fakultas, prodi, lab..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 h-9 text-xs bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800"
            />
          </div>

          <div className="flex items-center p-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-all ${
                viewMode === "table"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              }`}
            >
              <TableIcon className="h-3.5 w-3.5" />
              <span>Tabel Hierarki</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("tree")}
              className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-all ${
                viewMode === "tree"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              }`}
            >
              <Network className="h-3.5 w-3.5" />
              <span>Pohon Tree</span>
            </button>
          </div>

          {viewMode === "tree" && (
            <div className="flex gap-1">
              <Button
                variant="outline"
                size="icon"
                onClick={handleExpandAll}
                className="h-9 w-9 text-zinc-600 dark:text-zinc-300"
                title="Buka Semua Cabang"
              >
                <ChevronsUpDown className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={handleCollapseAll}
                className="h-9 w-9 text-zinc-600 dark:text-zinc-300"
                title="Tutup Semua Cabang"
              >
                <ChevronsDownUp className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </header>

      {/* TAMPILAN 1: TABEL STRUKTUR HIERARKI */}
      {viewMode === "table" && (
        <section className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <TableIcon className="h-4 w-4 text-primary" /> Matriks Tingkatan Entitas
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Representasi relasi linear induk fakultas terhadap program studi dan unit laboratorium.
            </p>
          </div>

          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden">
            <Table>
              <TableHeader className="bg-zinc-50 dark:bg-zinc-900/80 text-xs">
                <TableRow>
                  <TableHead className="w-[28%]">Tingkat 1: Fakultas</TableHead>
                  <TableHead className="w-[32%]">Tingkat 2: Program Studi</TableHead>
                  <TableHead className="w-[40%]">Tingkat 3: Laboratorium</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                {faculties.map((faculty) => {
                  const prodis = filteredData.prodiList.filter(
                    (p) => (p.faculty || "Fakultas Lainnya") === faculty
                  )

                  if (prodis.length === 0) return null

                  return prodis.map((prodi, pIdx) => {
                    const labs = filteredData.labList.filter(
                      (l) => (l.study_program_id ?? l.prodiId) === prodi.id,
                    )

                    return (
                      <TableRow
                        key={prodi.id}
                        className="hover:bg-zinc-50/70 dark:hover:bg-zinc-900/50"
                      >
                        {/* Kolom Fakultas (Ditampilkan pada baris pertama prodi) */}
                        <TableCell className="align-top font-semibold text-zinc-900 dark:text-zinc-100 border-r border-zinc-100 dark:border-zinc-800/80">
                          {pIdx === 0 ? (
                            <div className="flex items-center gap-2">
                              <Building2 className="h-4 w-4 text-primary shrink-0" />
                              <span>{faculty}</span>
                            </div>
                          ) : (
                            <span className="text-zinc-300 dark:text-zinc-700 select-none pl-6">
                              ↳
                            </span>
                          )}
                        </TableCell>

                        {/* Kolom Program Studi */}
                        <TableCell className="align-top border-r border-zinc-100 dark:border-zinc-800/80">
                          <div className="flex items-start gap-2">
                            <GraduationCap className="h-4 w-4 text-zinc-500 shrink-0 mt-0.5" />
                            <div>
                              <p className="font-medium text-zinc-900 dark:text-zinc-200">
                                {prodi.name}
                              </p>
                              <span className="font-mono text-[11px] text-primary">
                                {prodi.code}
                              </span>
                            </div>
                          </div>
                        </TableCell>

                        {/* Kolom Daftar Laboratorium */}
                        <TableCell className="align-top">
                          {labs.length === 0 ? (
                            <span className="text-zinc-400 dark:text-zinc-500 italic text-[11px]">
                              Tidak ada unit lab
                            </span>
                          ) : (
                            <div className="space-y-2">
                              {labs.map((lab) => (
                                <LabCard key={lab.id} lab={lab} navigate={navigate} variant="compact" />
                              ))}
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })
                })}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      {/* TAMPILAN 2: TREE STRUKTUR MASING-MASING FAKULTAS */}
      {viewMode === "tree" && (
        <div className="space-y-6">
          {faculties.map((faculty) => {
            const prodisInFaculty = filteredData.prodiList.filter(
              (p) => (p.faculty || "Fakultas Lainnya") === faculty
            )

            if (prodisInFaculty.length === 0) return null

            const isFacCollapsed = collapsedFaculties[faculty]

            // Hitung total lab di bawah fakultas ini
            const totalLabsInFac = filteredData.labList.filter((l) =>
              prodisInFaculty.some((p) => p.id === (l.study_program_id ?? l.prodiId))
            ).length

            return (
              <section
                key={faculty}
                className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 space-y-4"
              >
                {/* Node Akar: Fakultas */}
                <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => toggleFaculty(faculty)}
                    className="flex items-center gap-2.5 text-left group"
                  >
                    <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-primary transition-colors">
                        {faculty}
                      </h2>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {prodisInFaculty.length} Prodi • {totalLabsInFac} Unit Lab
                      </p>
                    </div>
                    {isFacCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-zinc-400 ml-1" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-zinc-400 ml-1" />
                    )}
                  </button>

                  <span className="text-xs font-mono px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-800 text-zinc-500">
                    Pohon Fakultas
                  </span>
                </div>

                {/* Badan Cabang Tree Fakultas */}
                {!isFacCollapsed && (
                  <div className="relative pl-6 sm:pl-8 space-y-5 pt-2">
                    {/* Garis vertikal penghubung utama fakultas */}
                    <div className="absolute left-3 sm:left-4 top-0 bottom-6 w-px bg-zinc-200 dark:bg-zinc-800" />

                    {prodisInFaculty.map((prodi) => {
                      const labs = filteredData.labList.filter(
                        (l) => (l.study_program_id ?? l.prodiId) === prodi.id,
                      )
                      const isProdiOpen = !collapsedProdis[prodi.id]

                      return (
                        <div key={prodi.id} className="relative space-y-3">
                          {/* Garis horizontal ke node prodi */}
                          <div className="absolute -left-3 sm:-left-4 top-4 w-3 sm:w-4 h-px bg-zinc-200 dark:bg-zinc-800" />

                          {/* Node Program Studi */}
                          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/75 dark:bg-zinc-900/60 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => toggleProdi(prodi.id)}
                              className="w-full flex items-center justify-between p-3 text-left hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50 transition-colors"
                            >
                              <div className="flex items-center gap-2">
                                {isProdiOpen ? (
                                  <ChevronDown className="h-4 w-4 text-zinc-500" />
                                ) : (
                                  <ChevronRight className="h-4 w-4 text-zinc-500" />
                                )}
                                <GraduationCap className="h-4 w-4 text-primary shrink-0" />
                                <span className="font-semibold text-xs sm:text-sm text-zinc-900 dark:text-zinc-100">
                                  {prodi.name}
                                </span>
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-200/60 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                                  {prodi.code}
                                </span>
                              </div>

                              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                {labs.length} Laboratorium
                              </span>
                            </button>

                            {/* Daun Node: Laboratorium */}
                            {isProdiOpen && (
                              <div className="p-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
                                {labs.length === 0 ? (
                                  <p className="text-xs text-zinc-400 italic pl-2">
                                    Belum ada laboratorium terdaftar di bawah prodi ini.
                                  </p>
                                ) : (
                                  <div className="relative pl-6 space-y-2.5">
                                    {/* Garis vertikal penghubung sub-tree lab */}
                                    <div className="absolute left-2.5 top-2 bottom-4 w-px bg-zinc-200 dark:border-zinc-800" />

                                    {labs.map((lab) => (
                                      <LabCard key={lab.id} lab={lab} navigate={navigate} variant="tree" />
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Kartu lab reusable (dipakai tabel & tree view) ─────────────────────────
// Hover di SELURUH kartu (bukan cuma tombol Eye) memunculkan pop-up ringkas
// berisi info paling penting: lokasi, kapasitas, fakultas, status operasional,
// kepala lab. Klik Eye / klik kartu → navigasi ke halaman detail.
interface LabCardProps {
  lab: {
    id: string
    code: string
    name: string
    location?: string | null
    capacity?: number | null
    is_operational?: boolean
    faculty_name?: string | null
    study_program_name?: string | null
  }
  navigate: (path: string) => void
  // Penampilan ringkas (untuk tree view) atau lebih lapang (untuk table view).
  variant?: "compact" | "tree"
}

function LabCard({ lab, navigate, variant = "compact" }: LabCardProps) {
  const isOperational = lab.is_operational ?? true
  const containerCls =
    variant === "tree"
      ? "relative p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      : "group/labcard p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 flex items-center justify-between gap-3 hover:border-primary/50 hover:bg-zinc-100/70 dark:hover:bg-zinc-900/60 transition-colors"

  return (
    <div
      key={lab.id}
      className={containerCls}
      // Klik di seluruh kartu (selain tombol) → buka detail.
      onClick={(e) => {
        const target = e.target as HTMLElement
        if (target.closest("button, a")) return
        navigate(`/admin/laboratories/${lab.id}`)
      }}
    >
      {/* Tree view pakai connector line absolute; diabaikan di compact variant. */}
      {variant === "tree" && (
        <div className="absolute -left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-px bg-zinc-200 dark:bg-zinc-800" />
      )}

      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10px] font-bold text-primary px-1 rounded bg-primary/10">
            {lab.code}
          </span>
          <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
            {lab.name}
          </span>
          {!isOperational && (
            <span className="text-[9px] font-bold uppercase tracking-wider px-1 rounded bg-zinc-300 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200">
              Off
            </span>
          )}
        </div>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
          Kalab: -
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <span className="text-[11px] font-medium text-zinc-500 flex items-center gap-1">
          <Monitor className="h-3 w-3" /> {lab.capacity} PC
        </span>
        <Button
          size="icon-sm"
          variant="ghost"
          className="h-8 w-8 text-zinc-600 dark:text-zinc-300 hover:text-primary hover:bg-primary/10"
          onClick={() => navigate(`/admin/laboratories/${lab.id}`)}
          title="Lihat detail laboratorium"
        >
          <Eye className="h-4 w-4" />
        </Button>
      </div>

      {/* Hover overlay — muncul di atas kartu sebagai pop-up ringkas. Pakai
          CSS group-hover supaya tidak perlu state React tambahan. */}
      <div
        className="pointer-events-none absolute z-20 left-0 right-0 -bottom-2 translate-y-full
                   opacity-0 group-hover/labcard:opacity-100 transition-opacity
                   rounded-md border border-primary/30 bg-white dark:bg-zinc-950
                   shadow-lg ring-1 ring-primary/10 px-3 py-2.5 text-[11px]
                   text-zinc-700 dark:text-zinc-200 min-w-[16rem]"
      >
        <p className="text-[10px] uppercase tracking-wider text-primary font-semibold mb-1.5">
          Info Cepat — {lab.code}
        </p>
        <ul className="space-y-1">
          <li className="flex items-start gap-2">
            <Building2 className="h-3 w-3 mt-0.5 text-primary shrink-0" />
            <span>
              {lab.faculty_name || "Fakultas —"}
              {lab.study_program_name ? ` · ${lab.study_program_name}` : ""}
            </span>
          </li>
          <li className="flex items-start gap-2">
            <MapPin className="h-3 w-3 mt-0.5 text-primary shrink-0" />
            <span>{lab.location || "Lokasi belum diisi"}</span>
          </li>
          <li className="flex items-start gap-2">
            <Users className="h-3 w-3 mt-0.5 text-primary shrink-0" />
            <span>{lab.capacity ?? "—"} orang</span>
          </li>
          <li className="flex items-start gap-2">
            <User className="h-3 w-3 mt-0.5 text-primary shrink-0" />
            <span>Kepala Lab: belum ditentukan</span>
          </li>
          <li className="flex items-start gap-2">
            <Power className="h-3 w-3 mt-0.5 text-primary shrink-0" />
            <span>{isOperational ? "Operasional" : "Tidak operasional"}</span>
          </li>
        </ul>
        <p className="mt-2 pt-2 border-t border-zinc-200 dark:border-zinc-800 text-[10px] text-zinc-500 flex items-center gap-1">
          <Eye className="h-3 w-3" /> Klik kartu atau ikon ini untuk halaman detail lengkap.
        </p>
      </div>
    </div>
  )
}