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
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h1 className="text-xl font-bold">Unit Laboratorium Tidak Ditemukan</h1>
        <p className="text-sm text-blue-100/70">
          Kode laboratorium <span className="font-mono font-semibold text-cyan-300">{code}</span> tidak
          terdaftar.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-blue-900/40 transition hover:bg-blue-500"
        >
          <ArrowLeft className="h-4 w-4" /> Kembali ke Halaman Utama
        </Link>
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
    <div className="min-h-screen bg-slate-950 text-white">
      {/* HERO BANNER DETAIL LAB */}
      <section className="relative overflow-hidden bg-gradient-to-br from-blue-950 via-blue-900 to-indigo-950 text-white">
        <div className="absolute inset-0 bg-lab-grid opacity-20" />
        <div className="absolute -top-24 -left-16 h-72 w-72 rounded-full bg-blue-500/25 blur-3xl animate-lab-drift" />
        <div
          className="absolute top-10 -right-20 h-80 w-80 rounded-full bg-cyan-500/20 blur-3xl animate-lab-drift"
          style={{ animationDelay: "-8s" }}
        />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-slate-950/70 to-transparent" />

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 py-8 md:py-12">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 backdrop-blur-sm px-3 py-1.5 text-xs font-medium text-white transition-colors mb-5"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Halaman Utama
          </Link>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-3xl space-y-2.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[11px] font-mono font-semibold backdrop-blur-sm">
                <Cpu className="h-3.5 w-3.5 text-cyan-300" />
                {lab.code} • {lab.jurusan}
              </div>
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight leading-tight">
                Laboratorium {lab.prodi}
              </h1>
              <p className="text-xs sm:text-sm md:text-base text-blue-100/85 leading-relaxed">
                Kaprodi / PJ: <strong className="text-white">{lab.kaprodi}</strong> • Sekprodi:{" "}
                <strong className="text-white">{lab.sekprodi}</strong> • PLP/Laboran:{" "}
                <strong className="text-white">{lab.plp.name}</strong>
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 shrink-0">
              {[
                { value: lab.subLabCount, label: "Sub-Lab" },
                { value: totalAslab, label: "Asisten Lab" },
                { value: lab.asprak.length, label: "Asprak" },
              ].map((s) => (
                <div
                  key={s.label}
                  className="rounded-2xl border border-white/15 bg-white/[0.07] backdrop-blur-md px-4 py-3 text-center transition hover:border-blue-400/40 hover:bg-white/10"
                >
                  <div className="text-xl sm:text-2xl font-bold tabular-nums">{s.value}</div>
                  <div className="text-[11px] uppercase tracking-wide text-blue-200/80">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <main className="relative mx-auto max-w-7xl px-4 sm:px-6 py-10 md:py-12 space-y-12">
        {/* DAFTAR SUB-LAB & FOTO RUANGAN */}
        <section className="space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
              <LayoutGrid className="h-3.5 w-3.5" /> Ruang Praktik
            </div>
            <h2 className="text-xl md:text-2xl font-bold tracking-tight">
              Daftar Sub-Laboratorium &amp; Foto Ruangan
            </h2>
            <p className="text-xs md:text-sm text-blue-100/70 leading-relaxed max-w-3xl">
              Profil singkat, fasilitas utama, kapasitas, serta penanggung jawab asisten di setiap
              ruangan laboratorium.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {lab.subLabs.map((sub, idx) => {
              const lead = sub.aslab.find((a) => a.isLead) ?? sub.aslab[0]
              const fallback = FALLBACK_BG[idx % FALLBACK_BG.length]
              return (
                <div
                  key={sub.code}
                  className="group rounded-2xl border border-white/15 bg-white/[0.07] backdrop-blur-md overflow-hidden shadow-sm hover:border-blue-400/40 hover:bg-white/10 transition-all flex flex-col"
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
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                    <span className="absolute top-3 left-3 rounded-md border border-white/25 bg-white/95 text-slate-900 px-2.5 py-0.5 text-[11px] font-mono font-bold shadow">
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
                      <p className="text-xs leading-relaxed text-blue-100/80">{sub.profile}</p>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-lg border border-white/10 bg-white/[0.05] px-3 py-2">
                          <span className="text-blue-200/70 block">Kapasitas</span>
                          <span className="font-semibold">{sub.capacity}</span>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-white/[0.05] px-3 py-2">
                          <span className="text-blue-200/70 block">Operasional</span>
                          <span className="font-semibold">{sub.hours}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {sub.facilities.map((f) => (
                          <span
                            key={f}
                            className="rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-0.5 text-[11px] text-blue-100/85"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    </div>

                    {lead && (
                      <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`h-8 w-8 rounded-full shrink-0 flex items-center justify-center text-white text-[10px] font-bold ring-2 ring-white/15 ${getColorClass(lead.name)}`}
                          >
                            {getInitials(lead.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold truncate">{lead.name}</div>
                            <div className="text-[10px] text-cyan-300 truncate">{lead.title}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedPerson({ ...lead, unit: `${sub.code} — ${sub.name}` })}
                          className="text-[11px] font-semibold text-blue-100/70 hover:text-cyan-300 shrink-0"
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
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-8 backdrop-blur-sm space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-white/10 pb-5">
            <div className="space-y-1 max-w-xl">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                <Network className="h-3.5 w-3.5" /> Struktur Organisasi Terpadu
              </div>
              <h2 className="text-xl md:text-2xl font-bold tracking-tight">
                Diagram Asisten Laboratorium ({lab.prodi})
              </h2>
              <p className="text-xs md:text-sm text-blue-100/70 leading-relaxed">
                Menampilkan jabatan serta penempatan lab masing-masing asisten dalam satu bagan. Klik
                salah satu kartu untuk melihat profil lengkap.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 lg:justify-end max-w-xl">
              <button
                type="button"
                onClick={() => setSubLabFilter("all")}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  subLabFilter === "all"
                    ? "bg-blue-600 text-white shadow-sm"
                    : "border border-white/10 bg-white/[0.06] text-blue-100/80 hover:bg-white/10 hover:text-white"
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
                      : "border border-white/10 bg-white/[0.06] text-blue-100/80 hover:bg-white/10 hover:text-white"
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
                className="w-full max-w-xs rounded-2xl border border-blue-400/60 bg-white/[0.07] p-5 text-center backdrop-blur-sm transition hover:border-blue-300 hover:bg-white/10"
              >
                <div className="h-16 w-16 rounded-full mx-auto bg-blue-600 text-white flex items-center justify-center text-xl font-bold ring-4 ring-white/10 shadow">
                  {getInitials(lab.kaprodi)}
                </div>
                <div className="mt-3 text-sm font-bold">{lab.kaprodi}</div>
                <div className="text-xs font-semibold text-cyan-300">
                  Kepala / PJ Lab {lab.prodi}
                </div>
                <div className="font-mono text-[10px] text-blue-200/60 mt-0.5">Sekprodi: {lab.sekprodi}</div>
              </button>

              <div className="w-[2px] h-7 bg-white/20" />

              {/* LEVEL 2: PLP / Laboran */}
              <button
                type="button"
                onClick={() =>
                  setSelectedPerson({
                    ...lab.plp,
                    unit: `Laboratorium ${lab.prodi}`,
                  })
                }
                className="w-full max-w-xs rounded-2xl border border-white/15 bg-white/[0.07] p-5 text-center backdrop-blur-sm transition hover:border-cyan-400/40 hover:bg-white/10"
              >
                <div className="h-14 w-14 rounded-full mx-auto bg-cyan-600 text-white flex items-center justify-center text-lg font-bold ring-2 ring-white/15">
                  {getInitials(lab.plp.name)}
                </div>
                <div className="mt-2.5 text-sm font-bold">{lab.plp.name}</div>
                <div className="text-xs font-semibold text-cyan-300">{lab.plp.title}</div>
                <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                  <span className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-blue-100">
                    {lab.code}
                  </span>
                  <span className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[10px] font-semibold text-blue-100">
                    {lab.subLabCount} Sub-Lab
                  </span>
                </div>
              </button>

              <div className="w-[2px] h-7 bg-white/20" />
              {visibleSubLabs.length > 1 && (
                <div className="hidden lg:block h-[2px] w-[78%] bg-white/20" />
              )}

              {/* LEVEL 3: Cabang Sub-Lab + Aslab */}
              <div className={`w-full grid ${gridColsClass} gap-5 mt-4 lg:mt-0`}>
                {visibleSubLabs.map((sub) => (
                  <div key={sub.code} className="flex flex-col items-center">
                    <div className="hidden lg:block w-[2px] h-6 bg-white/20" />
                    <div className="w-full rounded-xl border border-white/15 bg-white/[0.07] px-3 py-2.5 text-center backdrop-blur-sm">
                      <div className="font-mono text-[10px] text-cyan-300">{sub.code}</div>
                      <div className="text-xs font-bold leading-snug mt-0.5">{sub.name}</div>
                    </div>
                    <div className="w-[2px] h-4 bg-white/20" />
                    <div className="w-full space-y-2.5">
                      {sub.aslab.map((m) => (
                        <button
                          key={m.id ?? m.name}
                          type="button"
                          onClick={() => setSelectedPerson({ ...m, unit: `${sub.code} — ${sub.name}` })}
                          className={`w-full text-left flex items-start gap-3 rounded-xl border p-3 transition-all hover:shadow-md hover:border-cyan-400/50 hover:bg-white/[0.08] ${
                            m.isLead
                              ? "border-blue-400/60 bg-white/[0.07]"
                              : "border-white/10 bg-white/[0.03]"
                          }`}
                        >
                          <div
                            className={`h-11 w-11 rounded-full shrink-0 flex items-center justify-center text-white text-xs font-bold ring-2 ${getColorClass(m.name)} ${
                              m.isLead ? "ring-blue-400/40" : "ring-white/10"
                            }`}
                          >
                            {getInitials(m.name)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold truncate">{m.name}</div>
                            <div
                              className={`text-[11px] font-medium truncate ${
                                m.isLead ? "text-cyan-300" : "text-blue-100/70"
                              }`}
                            >
                              {m.title}
                            </div>
                            <span className="mt-1.5 inline-block rounded-md border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-blue-100">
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
                  <div className="text-[10px] font-bold uppercase tracking-wide text-blue-200/80">
                    Fokus Tugas
                  </div>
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
      )}
    </div>
  )
}
