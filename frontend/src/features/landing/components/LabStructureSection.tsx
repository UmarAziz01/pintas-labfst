import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Building2, Mail, Network, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { getColorClass, getInitials, type LabPerson } from "@/features/landing/data/labStructure"
import { useLabStructure } from "@/features/landing/api/useLabStructure"

type MainTab = "unit" | "macro"

export function LabStructureSection() {
  const labData = useLabStructure()
  const [mainTab, setMainTab] = useState<MainTab>("unit")
  const [prodiFilter, setProdiFilter] = useState<string>("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedPerson, setSelectedPerson] = useState<LabPerson | null>(null)

  const totalAslabAll = useMemo(
    () => labData.labUnits.reduce((sum, u) => sum + u.subLabs.reduce((s, l) => s + l.aslab.length, 0), 0),
    [labData],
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
  }, [labData, prodiFilter, searchQuery])

  const nipLine = (name?: string) => {
    const n = name ? labData.nipByName?.[name] : undefined
    return n ? <div className="font-mono text-[10px] text-blue-200/60 mt-0.5">{n}</div> : null
  }

  const renderPersonModal = () => {
    if (!selectedPerson) return null
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
        onClick={() => setSelectedPerson(null)}
      >
        <div
          className="w-full max-w-md rounded-2xl border border-white/15 bg-slate-900/95 text-white shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
            <span className="rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-blue-100 backdrop-blur-sm">
              {selectedPerson.role}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-blue-100 hover:bg-white/10 hover:text-white"
              onClick={() => setSelectedPerson(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="p-5 flex items-start gap-4">
            <div
              className={`h-14 w-14 rounded-full shrink-0 flex items-center justify-center text-white text-lg font-bold ring-2 ring-white/20 ${getColorClass(selectedPerson.name)}`}
            >
              {getInitials(selectedPerson.name)}
            </div>
            <div className="min-w-0 space-y-0.5">
              <h3 className="font-bold text-base leading-tight">{selectedPerson.name}</h3>
              <div className="text-xs font-medium text-cyan-300">{selectedPerson.title}</div>
              <div className="font-mono text-[11px] text-blue-200/60">
                {selectedPerson.nip ?? selectedPerson.nim ?? "-"}
              </div>
            </div>
          </div>
          <div className="px-5 pb-5 space-y-2.5 text-xs">
            <div className="rounded-xl border border-white/10 bg-white/[0.05] p-3">
              <div className="text-[10px] font-bold uppercase tracking-wide text-blue-200/80">
                Unit / Sub-Lab
              </div>
              <div className="font-medium mt-0.5">{selectedPerson.unit ?? "-"}</div>
            </div>
            {selectedPerson.task && (
              <div className="rounded-xl border border-white/10 bg-white/[0.05] p-3">
                <div className="text-[10px] font-bold uppercase tracking-wide text-blue-200/80">Fokus Tugas</div>
                <div className="text-blue-100/80 mt-0.5 leading-relaxed">{selectedPerson.task}</div>
              </div>
            )}
            {selectedPerson.email && (
              <div className="flex items-center gap-2 text-blue-100/80 pt-1">
                <Mail className="h-3.5 w-3.5 text-cyan-300" />
                <span>{selectedPerson.email}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <section id="fasilitas" className="scroll-mt-24">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-blue-950 via-slate-950 to-indigo-950 text-white shadow-xl">
        {/* Lapisan latar: pola grid + blob beranimasi */}
        <div className="absolute inset-0 bg-lab-grid opacity-20" />
        <div className="absolute -top-28 right-0 h-72 w-72 rounded-full bg-blue-500/20 blur-3xl animate-lab-drift" />
        <div
          className="absolute -bottom-28 left-1/4 h-64 w-64 rounded-full bg-indigo-500/20 blur-3xl animate-lab-drift"
          style={{ animationDelay: "-9s" }}
        />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-slate-950/60 to-transparent" />

        <div className="relative space-y-10 p-5 sm:p-8 lg:p-10">
          {/* 1. KARTU TIAP PRODI (BISA DIKLIK KE DETAIL LAB) */}
          <div className="space-y-5">
            <div className="space-y-2.5">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-[11px] font-medium text-blue-100 backdrop-blur-sm">
                <Building2 className="h-3.5 w-3.5 text-cyan-300" />
                Fakultas Sains dan Teknologi
              </span>
              <h2 className="text-lg sm:text-xl md:text-2xl font-bold tracking-tight">
                Unit Laboratorium FST ({labData.meta.totalLabUnits})
              </h2>
              <p className="text-xs md:text-sm text-blue-100/80 leading-relaxed max-w-2xl">
                Klik salah satu unit laboratorium untuk membuka halaman detail foto ruangan, profil
                sub-lab, dan diagram pohon aslabnya.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {labData.labUnits.map((unit) => (
                <Link
                  key={unit.code}
                  to={`/laboratorium/${unit.code}`}
                  className="group block w-full rounded-2xl border border-white/15 bg-white/[0.07] backdrop-blur-md px-4 py-3 text-left shadow-sm transition hover:border-blue-400/40 hover:bg-white/10"
                >
                  <div className="font-mono text-[10px] text-cyan-300">{unit.code}</div>
                  <div className="text-xs font-bold leading-snug mt-0.5">{unit.prodi}</div>
                  <div className="mt-1.5 text-[10px] uppercase tracking-wide text-blue-200/70">
                    {unit.subLabCount} sub-lab
                  </div>
                </Link>
              ))}
            </div>
          </div>

          {/* 2. BAGAN TREE UTAMA: TAB FOKUS UNIT LAB (ALL / FILTER PRODI) & STRUKTUR MAKRO */}
          <div className="space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="inline-flex p-1 rounded-xl border border-white/15 bg-white/[0.05] w-fit">
                <button
                  type="button"
                  onClick={() => setMainTab("unit")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    mainTab === "unit"
                      ? "bg-blue-600 text-white shadow-sm"
                      : "text-blue-100/70 hover:text-white hover:bg-white/5"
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
                      : "text-blue-100/70 hover:text-white hover:bg-white/5"
                  }`}
                >
                  Struktur Makro Fakultas
                </button>
              </div>

              {mainTab === "unit" && (
                <div className="relative w-full md:w-72 shrink-0">
                  <Search className="h-4 w-4 text-blue-200/60 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari prodi, sub-lab, atau aslab..."
                    aria-label="Cari prodi, sub-lab, atau asisten laboratorium"
                    className="w-full h-10 pl-11 pr-4 rounded-xl border border-white/15 bg-white/[0.07] text-xs text-white placeholder:text-blue-200/50 backdrop-blur-sm outline-none transition focus:border-blue-400/60 focus:bg-white/10 focus:ring-4 focus:ring-blue-500/20"
                  />
                </div>
              )}
            </div>

            {mainTab === "unit" ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-8 backdrop-blur-sm space-y-6">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-white/10 pb-5">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                      <Network className="h-3.5 w-3.5" /> Diagram Terpadu Lab FST
                    </div>
                    <h3 className="text-lg sm:text-xl font-bold">
                      Struktur Unit Laboratorium ({totalAslabAll} Aslab)
                    </h3>
                    <p className="text-xs text-blue-100/70">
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
                          : "border border-white/10 bg-white/[0.06] text-blue-100/80 hover:bg-white/10 hover:text-white"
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
                            : "border border-white/10 bg-white/[0.06] text-blue-100/80 hover:bg-white/10 hover:text-white"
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
                      className="w-full max-w-xs rounded-2xl border border-blue-400/60 bg-white/[0.07] p-4 text-center backdrop-blur-sm transition hover:border-blue-300 hover:bg-white/10"
                    >
                      <div className="h-14 w-14 rounded-full mx-auto bg-blue-600 text-white flex items-center justify-center text-lg font-bold ring-4 ring-white/10 shadow">
                        {getInitials(labData.facultyLeadership.ketuaLaboratorium.name)}
                      </div>
                      <div className="mt-2.5 text-sm font-bold">
                        {labData.facultyLeadership.ketuaLaboratorium.name}
                      </div>
                      <div className="text-xs font-semibold text-cyan-300">
                        {labData.facultyLeadership.ketuaLaboratorium.role}
                      </div>
                      {nipLine(labData.facultyLeadership.ketuaLaboratorium.name)}
                    </button>

                    <div className="w-[2px] h-7 bg-white/20" />
                    {filteredHomeUnits.length > 1 && (
                      <div className="hidden lg:block h-[2px] w-[78%] bg-white/20" />
                    )}

                    {filteredHomeUnits.length === 0 ? (
                      <div className="w-full text-center text-xs text-blue-100/70 py-8 border border-dashed border-white/15 rounded-xl mt-4">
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
                            <div className="hidden lg:block w-[2px] h-6 bg-white/20" />
                            <Link
                              to={`/laboratorium/${unit.code}`}
                              className="block w-full rounded-xl border border-white/15 bg-white/[0.07] px-3 py-2.5 text-center backdrop-blur-sm transition hover:border-blue-400/40 hover:bg-white/10"
                            >
                              <div className="font-mono text-[10px] text-cyan-300">{unit.code}</div>
                              <div className="text-xs font-bold leading-snug mt-0.5">{unit.prodi}</div>
                            </Link>
                            <div className="w-[2px] h-4 bg-white/20" />
                            <div className="w-full space-y-2">
                              {unit.subLabs.map((sub) => (
                                <div
                                  key={sub.code}
                                  className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-left backdrop-blur-sm"
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="font-mono text-[10px] font-bold text-cyan-300">
                                      {sub.code}
                                    </span>
                                    <span className="text-[9px] uppercase tracking-wide text-blue-200/60">
                                      {sub.aslab.length} aslab
                                    </span>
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
                <div className="w-full max-w-sm rounded-2xl border-2 border-blue-500/80 bg-white/[0.07] p-4 text-center backdrop-blur-sm">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                    {labData.facultyLeadership.dekan.role}
                  </div>
                  <div className="font-bold text-sm mt-1">{labData.facultyLeadership.dekan.name}</div>
                  {nipLine(labData.facultyLeadership.dekan.name)}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full max-w-5xl">
                  {labData.facultyLeadership.wakilDekan.map((wd) => (
                    <div
                      key={wd.role}
                      className="rounded-2xl border border-white/15 bg-white/[0.07] p-4 text-center backdrop-blur-sm transition hover:border-blue-400/40 hover:bg-white/10"
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                        {wd.role}
                      </div>
                      <div className="text-[11px] text-blue-100/70">{wd.division}</div>
                      <div className="font-bold text-sm mt-1">{wd.name}</div>
                      {nipLine(wd.name)}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 w-full">
                  {labData.departments.map((dept) => {
                    const units = labData.labUnits.filter((u) => dept.prodiCodes.includes(u.code))
                    return (
                      <div
                        key={dept.id}
                        className={`rounded-2xl border bg-white/[0.04] backdrop-blur-sm overflow-hidden ${
                          dept.id === "jur-fakultas" ? "border-blue-500/70" : "border-white/10"
                        }`}
                      >
                        <div className="pb-2 border-b border-white/10 px-4 pt-4">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                            {dept.name}
                          </div>
                          {dept.id !== "jur-fakultas" && (
                            <>
                              <div className="text-xs">
                                Kajur / Ketua: <strong>{dept.kajur}</strong>
                              </div>
                              {nipLine(dept.kajur)}
                              <div className="text-xs">
                                Sekjur: <strong>{dept.sekjur}</strong>
                              </div>
                              {nipLine(dept.sekjur)}
                            </>
                          )}
                        </div>
                        <div className="pt-3 space-y-2 px-4 pb-4">
                          {units.map((u) => (
                            <Link
                              key={u.code}
                              to={`/laboratorium/${u.code}`}
                              className="block w-full text-left rounded-xl border border-white/10 bg-white/[0.04] hover:border-blue-400/40 hover:bg-white/[0.08] p-2.5 text-xs transition-colors"
                            >
                              <div className="flex justify-between items-center gap-2">
                                <span className="font-bold">{u.prodi}</span>
                                <span className="font-mono text-[10px] text-cyan-300">{u.subLabCount} sub-lab</span>
                              </div>
                              <div className="text-[11px] text-blue-100/70">
                                {dept.id !== "jur-fakultas" && "Kaprodi: "}
                                {u.kaprodi}
                              </div>
                              {nipLine(u.kaprodi)}
                            </Link>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {renderPersonModal()}
    </section>
  )
}
