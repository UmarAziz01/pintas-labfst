import { Link } from "react-router-dom"
import { ArrowLeft, Network } from "lucide-react"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import { LabStructureSection } from "@/features/landing/components/LabStructureSection"

export default function LabStructurePage() {
  useDocumentTitle("Struktur & Unit Laboratorium — Pintas Lab FST")

  return (
    <div className="min-h-screen bg-slate-50/60 dark:bg-zinc-950 text-foreground">
      {/* Header / Hero */}
      <section className="bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 md:py-12">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 backdrop-blur-sm px-3 py-1.5 text-xs font-medium text-white transition-colors mb-5"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Halaman Utama
          </Link>

          <div className="max-w-3xl space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 border border-white/25 px-3 py-1 text-[11px] font-semibold">
              <Network className="h-3.5 w-3.5" />
              Struktur Organisasi Terpadu
            </div>
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight">
              Struktur Makro &amp; Semua Unit Laboratorium FST
            </h1>
            <p className="text-xs sm:text-sm text-blue-100 leading-relaxed">
              Jelajahi bagan pimpinan fakultas, jurusan, hingga seluruh unit dan sub-laboratorium.
              Klik salah satu program studi untuk membuka halaman profil dan tree asistennya.
            </p>
          </div>
        </div>
      </section>

      {/* Isi Utama: Tree Semua Unit & Tree Makro */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-10 md:py-12">
        <LabStructureSection />
      </main>
    </div>
  )
}
