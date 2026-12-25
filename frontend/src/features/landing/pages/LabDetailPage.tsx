import { useMemo, useState } from "react"
import { Link, useParams } from "react-router-dom"
import { ArrowLeft, Cpu, LayoutGrid, Mail, MapPin, Network, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import {
  FALLBACK_BG,
  getColorClass,
  getInitials,
  labData,
  type LabPerson,
} from "@/features/landing/data/labStructure"

export default function LabDetailPage() {
  const { code } = useParams<{ code: string }>()
  const [subLabFilter, setSubLabFilter] = useState<string>("all")
  const [selectedPerson, setSelectedPerson] = useState<LabPerson | null>(null)

  const lab = useMemo(
    () => labData.labUnits.find((u) => u.code.toLowerCase() === (code ?? "").toLowerCase()),
    [code],
  )

  useDocumentTitle(lab ? `Laboratorium ${lab.prodi} — Pintas Lab FST` : "Laboratorium Tidak Ditemukan — Pintas Lab FST")

  if (!lab) {
    return (
      <div className="min-h-screen bg-slate-50/60 dark:bg-zinc-950 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h1 className="text-xl font-bold">Unit Laboratorium Tidak Ditemukan</h1>
        <p className="text-sm text-muted-foreground">
          Kode laboratorium <span className="font-mono font-semibold">{code}</span> tidak terdaftar.
        </p>
        <Button render={<Link to="/" />}>
          <ArrowLeft className="h-4 w-4 mr-1.5" /> Kembali ke Halaman Utama
        </Button>
      </div>
    )
  }

  const visibleSubLabs =
    subLabFilter === "all" ? lab.subLabs : lab.subLabs.filter((s) => s.code === subLabFilter)
  const totalAslab = lab.subLabs.reduce((s, l) => s + l.aslab.length, 0)
  const gridColsClass =
    visibleSubLabs.length === 1
      ? "grid-cols-1 max-w-sm mx-auto"
      : visibleSubLabs.length === 2
        ? "grid-cols-1 md:grid-cols-2 max-w-2xl mx-auto"
        : visibleSubLabs.length === 3
          ? "grid-cols-1 md:grid-cols-3"
          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"

  return (
    <div className="min-h-screen bg-slate-50/60 dark:bg-zinc-950 text-foreground">
      {/* HERO BANNER DETAIL LAB */}
      <section className="bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 md:py-12">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 backdrop-blur-sm px-3 py-1.5 text-xs font-medium text-white transition-colors mb-5"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Halaman Utama
          </Link>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-3xl space-y-2.5">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 border border-white/25 px-3 py-1 text-[11px] font-mono font-semibold">
                <Cpu className="h-3.5 w-3.5" />
                {lab.code} • {lab.jurusan}
              </div>
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight leading-tight">
                Laboratorium {lab.prodi}
              </h1>
              <p className="text-xs sm:text-sm md:text-base text-blue-100 leading-relaxed">
                Kaprodi / PJ: <strong className="text-white">{lab.kaprodi}</strong> • Sekprodi:{" "}
                <strong className="text-white">{lab.sekprodi}</strong> • PLP/Laboran:{" "}
                <strong className="text-white">{lab.plp.name}</strong>
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 shrink-0">
              <div className="rounded-xl bg-white/10 border border-white/20 backdrop-blur-sm px-4 py-3 text-center">
                <div className="text-xl sm:text-2xl font-bold">{lab.subLabCount}</div>
                <div className="text-[11px] text-blue-100">Sub-Lab</div>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/20 backdrop-blur-sm px-4 py-3 text-center">
                <div className="text-xl sm:text-2xl font-bold">{totalAslab}</div>
                <div className="text-[11px] text-blue-100">Asisten Lab</div>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/20 backdrop-blur-sm px-4 py-3 text-center">
                <div className="text-xl sm:text-2xl font-bold">{lab.asprak.length}</div>
                <div className="text-[11px] text-blue-100">Asprak</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-10 md:py-12 space-y-12">
        {/* DAFTAR SUB-LAB & FOTO RUANGAN */}
        <section className="space-y-6">
          <div>
            <h2 className="text-xl md:text-2xl font-bold flex items-center gap-2">
              <LayoutGrid className="h-5 w-5 text-blue-600" />
              Daftar Sub-Laboratorium &amp; Foto Ruangan
            </h2>
            <p className="mt-1 text-xs md:text-sm text-muted-foreground">
              Profil singkat, fasilitas utama, kapasitas, serta penanggung jawab asisten di setiap ruangan laboratorium.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {lab.subLabs.map((sub, idx) => {
              const lead = sub.aslab.find((a) => a.isLead) ?? sub.aslab[0]
              const fallback = FALLBACK_BG[idx % FALLBACK_BG.length]
              return (
                <div
                  key={sub.code}
                  className="group rounded-2xl border bg-card overflow-hidden shadow-sm hover:shadow-lg transition-all flex flex-col"
                >
                  <div className={`relative h-52 w-full bg-gradient-to-br ${fallback} overflow-hidden`}>
                    <img
                      src={sub.photo}
                      alt={sub.name}
                      onError={(e) => {
                        e.currentTarget.style.display = "none"
                      }}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />
                    <span className="absolute top-3 left-3 rounded-md bg-white/95 text-slate-900 px-2.5 py-0.5 text-[11px] font-mono font-bold shadow">
                      {sub.code}
                    </span>
                    <div className="absolute bottom-3 left-3 right-3 text-white">
                      <h3 className="text-base font-bold leading-snug drop-shadow">{sub.name}</h3>
                      <p className="text-[11px] text-white/90 flex items-center gap-1 mt-0.5">
                        <MapPin className="h-3 w-3 shrink-0" /> {sub.location}
                      </p>
                    </div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <p className="text-xs leading-relaxed text-muted-foreground">{sub.profile}</p>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-lg bg-muted/60 px-3 py-2">
                          <span className="text-muted-foreground block">Kapasitas</span>
                          <span className="font-semibold">{sub.capacity}</span>
                        </div>
                        <div className="rounded-lg bg-muted/60 px-3 py-2">
                          <span className="text-muted-foreground block">Operasional</span>
                          <span className="font-semibold">{sub.hours}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {sub.facilities.map((f) => (
                          <span key={f} className="rounded-full border bg-muted/40 px-2.5 py-0.5 text-[11px]">
                            {f}
                          </span>
                        ))}
                      </div>
                    </div>

                    {lead && (
                      <div className="pt-3 border-t flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`h-8 w-8 rounded-full shrink-0 flex items-center justify-center text-white text-[10px] font-bold ${getColorClass(lead.name)}`}
                          >
                            {getInitials(lead.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold truncate">{lead.name}</div>
                            <div className="text-[10px] text-blue-600 dark:text-blue-400 truncate">{lead.title}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedPerson({ ...lead, unit: `${sub.code} — ${sub.name}` })}
                          className="text-[11px] font-semibold text-muted-foreground hover:text-blue-600 shrink-0"
                        >
                          Profil →
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* DIAGRAM ASISTEN LABORATORIUM (TREE PER PRODI) */}
        <section className="rounded-2xl border bg-white dark:bg-[#090d16] p-5 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b pb-5">
            <div className="space-y-1 max-w-xl">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                <Network className="h-3.5 w-3.5" /> Struktur Organisasi Terpadu
              </div>
              <h2 className="text-xl md:text-2xl font-bold">
                Diagram Asisten Laboratorium ({lab.prodi})
              </h2>
              <p className="text-xs md:text-sm text-muted-foreground">
                Menampilkan foto, jabatan, serta penempatan lab masing-masing asisten dalam satu bagan. Klik salah satu kartu untuk melihat profil lengkap.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 lg:justify-end max-w-xl">
              <button
                type="button"
                onClick={() => setSubLabFilter("all")}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  subLabFilter === "all"
                    ? "bg-blue-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700"
                }`}
              >
                Semua Divisi
              </button>
              {lab.subLabs.map((sub) => (
                <button
                  key={sub.code}
                  type="button"
                  onClick={() => setSubLabFilter(sub.code)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                    subLabFilter === sub.code
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700"
                  }`}
                >
                  {sub.code}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto pb-4">
            <div className="min-w-[300px] flex flex-col items-center">
              {/* LEVEL 1: Kaprodi / PJ Lab */}
              <button
                type="button"
                onClick={() =>
                  setSelectedPerson({
                    name: lab.kaprodi,
                    role: "Kepala / PJ Lab",
                    title: `Kepala Laboratorium ${lab.prodi}`,
                    unit: `${lab.jurusan} — ${lab.prodi}`,
                    task: `Penanggung jawab akademik dan operasional seluruh sub-lab di ${lab.prodi}.`,
                  })
                }
                className="w-full max-w-xs rounded-2xl border border-blue-500/80 bg-blue-50/70 dark:bg-[#101c3a] p-5 text-center shadow-sm hover:shadow-md transition-all"
              >
                <div className="h-16 w-16 rounded-full mx-auto bg-blue-900 text-white flex items-center justify-center text-xl font-bold ring-4 ring-white dark:ring-zinc-900 shadow">
                  {getInitials(lab.kaprodi)}
                </div>
                <div className="mt-3 text-sm font-bold">{lab.kaprodi}</div>
                <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  Kepala / PJ Lab {lab.prodi}
                </div>
                <div className="text-[10px] font-mono text-muted-foreground mt-0.5">
                  Sekprodi: {lab.sekprodi}
                </div>
              </button>

              <div className="w-[2px] h-7 bg-slate-300 dark:bg-zinc-700" />

              {/* LEVEL 2: PLP / Laboran */}
              <button
                type="button"
                onClick={() =>
                  setSelectedPerson({
                    ...lab.plp,
                    unit: `Laboratorium ${lab.prodi}`,
                  })
                }
                className="w-full max-w-xs rounded-2xl border border-indigo-400/70 bg-white dark:bg-[#161b26] p-5 text-center shadow-sm hover:shadow-md transition-all"
              >
                <div className="h-14 w-14 rounded-full mx-auto bg-blue-600 text-white flex items-center justify-center text-lg font-bold ring-2 ring-indigo-500/40">
                  {getInitials(lab.plp.name)}
                </div>
                <div className="mt-2.5 text-sm font-bold">{lab.plp.name}</div>
                <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">{lab.plp.title}</div>
                <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                  <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 px-2.5 py-0.5 text-[10px] font-semibold">
                    {lab.code}
                  </span>
                  <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 px-2.5 py-0.5 text-[10px] font-semibold">
                    {lab.subLabCount} Sub-Lab
                  </span>
                </div>
              </button>

              <div className="w-[2px] h-7 bg-slate-300 dark:bg-zinc-700" />
              {visibleSubLabs.length > 1 && (
                <div className="hidden lg:block h-[2px] w-[78%] bg-slate-300 dark:bg-zinc-700" />
              )}

              {/* LEVEL 3: Cabang Sub-Lab + Aslab */}
              <div className={`w-full grid ${gridColsClass} gap-5 mt-4 lg:mt-0`}>
                {visibleSubLabs.map((sub) => (
                  <div key={sub.code} className="flex flex-col items-center">
                    <div className="hidden lg:block w-[2px] h-6 bg-slate-300 dark:bg-zinc-700" />
                    <div className="w-full rounded-xl bg-slate-900 dark:bg-zinc-800 text-white px-3 py-2.5 text-center shadow-sm">
                      <div className="text-[10px] font-mono text-blue-300">{sub.code}</div>
                      <div className="text-xs font-bold leading-snug mt-0.5">{sub.name}</div>
                    </div>
                    <div className="w-[2px] h-4 bg-slate-300 dark:bg-zinc-700" />
                    <div className="w-full space-y-2.5">
                      {sub.aslab.map((m) => (
                        <button
                          key={m.id ?? m.name}
                          type="button"
                          onClick={() => setSelectedPerson({ ...m, unit: `${sub.code} — ${sub.name}` })}
                          className={`w-full text-left flex items-start gap-3 rounded-xl border p-3 transition-all hover:shadow-md hover:border-blue-400 ${
                            m.isLead
                              ? "border-blue-500/80 bg-blue-50/40 dark:bg-[#0f172a]"
                              : "border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#161922]"
                          }`}
                        >
                          <div
                            className={`h-11 w-11 rounded-full shrink-0 flex items-center justify-center text-white text-xs font-bold ring-2 ${getColorClass(m.name)} ${
                              m.isLead ? "ring-blue-500/40" : "ring-slate-200 dark:ring-zinc-600"
                            }`}
                          >
                            {getInitials(m.name)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold truncate">{m.name}</div>
                            <div
                              className={`text-[11px] font-medium truncate ${
                                m.isLead ? "text-blue-600 dark:text-blue-400" : "text-muted-foreground"
                              }`}
                            >
                              {m.title}
                            </div>
                            <span className="mt-1.5 inline-block rounded-md bg-slate-100 dark:bg-zinc-700/80 px-1.5 py-0.5 text-[9px] font-semibold">
                              {sub.code}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* MODAL PROFIL PERSONEL */}
      {selectedPerson && (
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
      )}
    </div>
  )
}