import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Building2, Mail, Network, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  getColorClass,
  getInitials,
  labData,
  type LabPerson,
} from "@/features/landing/data/labStructure"

type MainTab = "unit" | "macro"

export function LabStructureSection() {
  const [mainTab, setMainTab] = useState<MainTab>("unit")
  const [prodiFilter, setProdiFilter] = useState<string>("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedPerson, setSelectedPerson] = useState<LabPerson | null>(null)

  const totalAslabAll = useMemo(
    () => labData.labUnits.reduce((sum, u) => sum + u.subLabs.reduce((s, l) => s + l.aslab.length, 0), 0),
    [],
  )

  const filteredHomeUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return labData.labUnits.filter((unit) => {
      if (prodiFilter !== "all" && unit.code !== prodiFilter) return false
      if (!q) return true
      return (
        unit.code.toLowerCase().includes(q) ||
        unit.prodi.toLowerCase().includes(q) ||
        unit.kaprodi.toLowerCase().includes(q) ||
        unit.subLabs.some(
          (sub) =>
            sub.code.toLowerCase().includes(q) ||
            sub.name.toLowerCase().includes(q) ||
            sub.aslab.some((a) => a.name.toLowerCase().includes(q)),
        )
      )
    })
  }, [prodiFilter, searchQuery])

  const renderPersonModal = () => {
    if (!selectedPerson) return null
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
        onClick={() => setSelectedPerson(null)}
      >
        <div
          className="w-full max-w-md rounded-2xl border bg-card shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-5 py-3.5 border-b">
            <span className="rounded-full bg-blue-600/10 text-blue-600 border border-blue-600/20 px-2.5 py-0.5 text-[10px] font-bold">
              {selectedPerson.role}
            </span>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSelectedPerson(null)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="p-5 flex items-start gap-4">
            <div
              className={`h-14 w-14 rounded-full shrink-0 flex items-center justify-center text-white text-lg font-bold ring-2 ring-blue-500/30 ${getColorClass(selectedPerson.name)}`}
            >
              {getInitials(selectedPerson.name)}
            </div>
            <div className="min-w-0 space-y-0.5">
              <h3 className="font-bold text-base leading-tight">{selectedPerson.name}</h3>
              <div className="text-xs font-medium text-blue-600 dark:text-blue-400">{selectedPerson.title}</div>
              <div className="text-[11px] font-mono text-muted-foreground">
                {selectedPerson.nip ?? selectedPerson.nim ?? "-"}
              </div>
            </div>
          </div>
          <div className="px-5 pb-5 space-y-2.5 text-xs">
            <div className="rounded-xl bg-muted/50 p-3">
              <div className="text-[10px] font-bold uppercase text-muted-foreground">Unit / Sub-Lab</div>
              <div className="font-medium mt-0.5">{selectedPerson.unit ?? "-"}</div>
            </div>
            {selectedPerson.task && (
              <div className="rounded-xl bg-muted/50 p-3">
                <div className="text-[10px] font-bold uppercase text-muted-foreground">Fokus Tugas</div>
                <div className="text-muted-foreground mt-0.5 leading-relaxed">{selectedPerson.task}</div>
              </div>
            )}
            {selectedPerson.email && (
              <div className="flex items-center gap-2 text-muted-foreground pt-1">
                <Mail className="h-3.5 w-3.5 text-blue-600" />
                <span>{selectedPerson.email}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <section id="fasilitas" className="scroll-mt-24 space-y-10">
      {/* 1. CARD TIAP PRODI (BISA DIKLIK KE DETAIL LAB) */}
      <div className="space-y-5">
        <div>
          <h2 className="text-lg sm:text-xl md:text-2xl font-bold flex items-start gap-2">
            <Building2 className="h-5 w-5 mt-1 shrink-0 text-blue-600" />
            <span>Unit Laboratorium FST ({labData.meta.totalLabUnits})</span>
          </h2>
          <p className="mt-1 text-xs md:text-sm text-muted-foreground leading-relaxed">
            Klik salah satu unit laboratorium untuk membuka halaman detail foto ruangan, profil sub-lab, dan
            diagram pohon aslabnya.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {labData.labUnits.map((unit) => (
            <Link
              key={unit.code}
              to={`/laboratorium/${unit.code}`}
              className="block w-full rounded-xl bg-slate-900 dark:bg-zinc-800 hover:bg-blue-700 text-white px-3 py-2.5 text-center shadow-sm transition-colors"
            >
              <div className="text-[10px] font-mono text-blue-300">{unit.code}</div>
              <div className="text-xs font-bold leading-snug">{unit.prodi}</div>
            </Link>
          ))}
        </div>
      </div>

      {/* 2. BAGAN TREE UTAMA: TAB FOKUS UNIT LAB (ALL / FILTER PRODI) & STRUKTUR MAKRO */}
      <div className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl border bg-card w-fit">
            <button
              type="button"
              onClick={() => setMainTab("unit")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                mainTab === "unit"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Fokus Unit Lab ({labData.meta.totalSubLabs} Sub-Lab)
            </button>
            <button
              type="button"
              onClick={() => setMainTab("macro")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                mainTab === "macro"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Struktur Makro Fakultas
            </button>
          </div>

          {mainTab === "unit" && (
            <div className="relative w-full md:w-72 shrink-0">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari prodi, sub-lab, atau aslab..."
                className="pl-9 h-9 bg-background text-xs"
              />
            </div>
          )}
        </div>

        {mainTab === "unit" ? (
          <div className="rounded-2xl border bg-white dark:bg-[#090d16] p-5 sm:p-8 shadow-sm space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b pb-5">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  <Network className="h-3.5 w-3.5" /> Diagram Terpadu Lab FST
                </div>
                <h3 className="text-lg sm:text-xl font-bold">
                  Struktur Unit Laboratorium ({totalAslabAll} Aslab)
                </h3>
                <p className="text-xs text-muted-foreground">
                  Filter berdasarkan program studi atau tampilkan semua unit sekaligus.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5 lg:justify-end">
                <button
                  type="button"
                  onClick={() => setProdiFilter("all")}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                    prodiFilter === "all"
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-200"
                  }`}
                >
                  Semua Prodi
                </button>
                {labData.labUnits.map((u) => (
                  <button
                    key={u.code}
                    type="button"
                    onClick={() => setProdiFilter(u.code)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                      prodiFilter === u.code
                        ? "bg-blue-600 text-white shadow-sm"
                        : "bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-200"
                    }`}
                  >
                    {u.prodi}
                  </button>
                ))}
              </div>
            </div>

            {/* TREE UTAMA: Ketua Lab FST -> Unit Prodi -> Sub-Lab */}
            <div className="overflow-x-auto pb-4">
              <div className="min-w-[300px] flex flex-col items-center">
                {/* LEVEL 1: Ketua Laboratorium FST */}
                <button
                  type="button"
                  onClick={() =>
                    setSelectedPerson({
                      name: labData.facultyLeadership.ketuaLaboratorium.name,
                      role: "Kepala Laboratorium FST",
                      title: labData.facultyLeadership.ketuaLaboratorium.role,
                      unit: labData.meta.institution,
                      task: "Mengkoordinasikan seluruh unit laboratorium lintas program studi di lingkungan Fakultas Sains dan Teknologi.",
                    })
                  }
                  className="w-full max-w-xs rounded-2xl border border-blue-500/80 bg-blue-50/70 dark:bg-[#101c3a] p-4 text-center shadow-sm"
                >
                  <div className="h-14 w-14 rounded-full mx-auto bg-blue-900 text-white flex items-center justify-center text-lg font-bold ring-4 ring-white dark:ring-zinc-900 shadow">
                    {getInitials(labData.facultyLeadership.ketuaLaboratorium.name)}
                  </div>
                  <div className="mt-2.5 text-sm font-bold">
                    {labData.facultyLeadership.ketuaLaboratorium.name}
                  </div>
                  <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                    {labData.facultyLeadership.ketuaLaboratorium.role}
                  </div>
                </button>

                <div className="w-[2px] h-7 bg-slate-300 dark:bg-zinc-700" />
                {filteredHomeUnits.length > 1 && (
                  <div className="hidden lg:block h-[2px] w-[78%] bg-slate-300 dark:bg-zinc-700" />
                )}

                {filteredHomeUnits.length === 0 ? (
                  <div className="w-full text-center text-xs text-muted-foreground py-8 border border-dashed rounded-xl mt-4">
                    Tidak ada unit lab yang cocok dengan pencarian &ldquo;{searchQuery}&rdquo;.
                  </div>
                ) : (
                  <div
                    className={`w-full grid gap-5 mt-4 lg:mt-0 ${
                      filteredHomeUnits.length === 1
                        ? "grid-cols-1 max-w-sm mx-auto"
                        : filteredHomeUnits.length === 2
                          ? "grid-cols-1 md:grid-cols-2 max-w-2xl mx-auto"
                          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                    }`}
                  >
                    {filteredHomeUnits.map((unit) => (
                      <div key={unit.code} className="flex flex-col items-center">
                        <div className="hidden lg:block w-[2px] h-6 bg-slate-300 dark:bg-zinc-700" />
                        <Link
                          to={`/laboratorium/${unit.code}`}
                          className="block w-full rounded-xl bg-slate-900 dark:bg-zinc-800 hover:bg-blue-700 text-white px-3 py-2.5 text-center shadow-sm transition-colors"
                        >
                          <div className="text-[10px] font-mono text-blue-300">{unit.code}</div>
                          <div className="text-xs font-bold leading-snug">{unit.prodi}</div>
                        </Link>
                        <div className="w-[2px] h-4 bg-slate-300 dark:bg-zinc-700" />
                        <div className="w-full space-y-2">
                          {unit.subLabs.map((sub) => (
                            <div
                              key={sub.code}
                              className="rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#161922] p-2.5 text-left"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-mono font-bold text-blue-600">{sub.code}</span>
                                <span className="text-[9px] text-muted-foreground">{sub.aslab.length} aslab</span>
                              </div>
                              <div className="text-[11px] font-semibold leading-snug mt-0.5">{sub.name}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* TAB 2: STRUKTUR MAKRO FAKULTAS */
          <div className="flex flex-col items-center space-y-5">
            <div className="w-full max-w-sm rounded-2xl border-2 border-blue-600 bg-card p-4 text-center shadow-sm">
              <div className="text-[10px] font-bold uppercase tracking-wider text-blue-600">
                {labData.facultyLeadership.dekan.role}
              </div>
              <div className="font-bold text-sm mt-1">{labData.facultyLeadership.dekan.name}</div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full max-w-5xl">
              {labData.facultyLeadership.wakilDekan.map((wd) => (
                <Card key={wd.role} className="text-center">
                  <CardContent className="pt-4">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-blue-600">{wd.role}</div>
                    <div className="text-[11px] text-muted-foreground">{wd.division}</div>
                    <div className="font-bold text-sm mt-1">{wd.name}</div>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 w-full">
              {labData.departments.map((dept) => {
                const units = labData.labUnits.filter((u) => dept.prodiCodes.includes(u.code))
                return (
                  <Card key={dept.id} className={dept.id === "jur-fakultas" ? "border-2 border-blue-600/70" : ""}>
                    <CardHeader className="pb-2 border-b">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-blue-600">{dept.name}</div>
                      <div className="text-xs">
                        Kajur / Ketua: <strong>{dept.kajur}</strong>
                      </div>
                      <div className="text-xs">
                        Sekjur: <strong>{dept.sekjur}</strong>
                      </div>
                    </CardHeader>
                    <CardContent className="pt-3 space-y-2">
                      {units.map((u) => (
                        <Link
                          key={u.code}
                          to={`/laboratorium/${u.code}`}
                          className="block w-full text-left rounded-xl bg-muted/40 hover:bg-muted border hover:border-blue-500 p-2.5 text-xs transition-colors"
                        >
                          <div className="flex justify-between items-center">
                            <span className="font-bold">{u.prodi}</span>
                            <span className="text-[10px] font-mono text-blue-600">{u.subLabCount} sub-lab</span>
                          </div>
                          <div className="text-[11px] text-muted-foreground">Kaprodi: {u.kaprodi}</div>
                        </Link>
                      ))}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {renderPersonModal()}
    </section>
  )
}
