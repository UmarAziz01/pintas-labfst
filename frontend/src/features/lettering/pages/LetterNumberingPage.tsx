import { useMemo, useState } from "react"
import { Hash, Loader2, RotateCcw, Save } from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { hasPermission } from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import {
  useLetterSequences,
  useResetLetterSequence,
  useUpsertLetterSequence,
  type LetterSequence,
} from "@/features/lettering/api/useLettering"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

/** Segmen surat bawaan beserta jenis layanannya. */
const KNOWN_SEGMENTS: { code: string; label: string }[] = [
  { code: "P", label: "Praktikum" },
  { code: "PM", label: "Penelitian Mahasiswa (Individu)" },
  { code: "PMK", label: "Penelitian Mahasiswa Kolektif" },
  { code: "PD", label: "Penelitian Dosen" },
  { code: "K", label: "Peminjaman Ruang & Fasilitas" },
  { code: "PAL", label: "Peminjaman Alat ke Lapangan" },
  { code: "L", label: "Izin Lembur Individu" },
  { code: "LK", label: "Izin Lembur Kolektif" },
  { code: "BL", label: "Surat Keterangan Bebas Tanggungan" },
  { code: "Z-P-EKS", label: "Praktikum Eksternal" },
  { code: "Z-L-EKS", label: "Penelitian Eksternal" },
  { code: "Z-UJI", label: "Pengujian" },
  { code: "Z-PAL-EKS", label: "Peminjaman Alat Eksternal" },
]

/** Segmen penomoran nomor tiket pengajuan (bukan nomor surat). */
const TICKET_SEGMENT = "REQ"

interface SegmentRow {
  segment: string
  label: string
  lastNumber: number
  nextNumber: number
  nextLetterNo: string
  prefix: string
  format: string
  startNumber: string
}

/** Bagian baris yang boleh diedit pengguna sebelum disimpan. */
type SegmentDraft = Pick<SegmentRow, "startNumber" | "prefix" | "format">

const CURRENT_YEAR = new Date().getFullYear()

export default function LetterNumberingPage() {
  useDocumentTitle("Penomoran Surat")
  const permissions = useEffectivePermissions()
  const canManage = hasPermission(permissions, ["number_format:manage"])

  const [year, setYear] = useState(CURRENT_YEAR)
  const sequencesQ = useLetterSequences(year, canManage)
  const upsert = useUpsertLetterSequence()
  const reset = useResetLetterSequence()

  const [drafts, setDrafts] = useState<Record<string, SegmentDraft>>({})

  const rows = useMemo<SegmentRow[]>(() => {
    const existing: LetterSequence[] = sequencesQ.data ?? []
    const bySegment = new Map(existing.map((seq) => [seq.segment, seq]))
    // Segmen "REQ" menyimpan counter nomor tiket, bukan nomor surat, jadi
    // tidak ditampilkan di halaman penomoran surat.
    const codes = new Set<string>([
      ...KNOWN_SEGMENTS.map((s) => s.code),
      ...existing.map((s) => s.segment).filter((s) => s !== TICKET_SEGMENT),
    ])
    return [...codes].map((segment) => {
      const seq = bySegment.get(segment)
      const known = KNOWN_SEGMENTS.find((s) => s.code === segment)
      const base: SegmentRow = {
        segment,
        label: known?.label ?? "Segmen kustom",
        lastNumber: seq?.last_number ?? 0,
        nextNumber: seq?.next_number ?? 1,
        nextLetterNo: seq?.next_letter_no ?? `001/Lab-FST/${segment}/XII/${year}`,
        prefix: seq?.prefix ?? "Lab-FST",
        format: seq?.format ?? "{seq}/{prefix}/{segment}/{month}/{year}",
        startNumber: String(seq?.next_number ?? 1),
      }
      const draft = drafts[segment]
      return draft ? { ...base, ...draft } : base
    })
  }, [sequencesQ.data, drafts, year])

  const updateDraft = (row: SegmentRow, patch: Partial<SegmentDraft>) => {
    setDrafts((prev) => {
      const current = prev[row.segment]
      const merged: SegmentDraft = {
        startNumber: current?.startNumber ?? row.startNumber,
        prefix: current?.prefix ?? row.prefix,
        format: current?.format ?? row.format,
      }
      return { ...prev, [row.segment]: { ...merged, ...patch } }
    })
  }

  const handleSave = async (row: SegmentRow) => {
    const start = Number(row.startNumber)
    await upsert.mutateAsync({
      segment: row.segment,
      year,
      payload: {
        start_number: Number.isFinite(start) && start >= 1 ? start : undefined,
        prefix: row.prefix,
        format: row.format,
      },
    })
  }

  const handleReset = async (row: SegmentRow) => {
    await reset.mutateAsync({ segment: row.segment, year })
    updateDraft(row, { startNumber: "1" })
  }

  if (!canManage) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Penomoran Surat"
          subtitle="Atur nomor mulai dan reset penomoran surat per jenis layanan."
          // icon={Hash}
        />
        <Card>
          <CardContent className="py-6 text-center text-sm text-muted-foreground">
            Anda tidak memiliki izin untuk mengelola penomoran surat.
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Penomoran Surat"
        subtitle="Atur nomor mulai per jenis layanan (bisa mulai dari angka berjalan) dan reset ke 1 saat dibutuhkan."
        // icon={Hash}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Penomoran per Segmen</CardTitle>
          <CardDescription>
            Nomor berikutnya yang terbit = <strong>Mulai Nomor</strong>. Bila penomoran
            sudah berjalan sampai 80, isi 81. Format baku:{" "}
            <code>{"{seq}/{prefix}/{segment}/{month}/{year}"}</code> —{" "}
            <code>{"{month}"}</code> diisi bulan issuance dalam angka romawi.
          </CardDescription>
          <div className="flex flex-wrap items-end gap-3 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="lettering-year">Tahun</Label>
              <Input
                id="lettering-year"
                type="number"
                min={2000}
                max={9999}
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="h-8 w-28"
              />
            </div>
            <Badge variant="outline">Format: 081/Lab-FST/P/XII/2026</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {sequencesQ.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat penomoran...
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[64rem] text-sm">
                <thead className="bg-muted/50">
                  <tr className="text-left">
                    <th className="px-3 py-2 font-medium">Segmen</th>
                    <th className="px-3 py-2 font-medium">Jenis Layanan</th>
                    <th className="px-3 py-2 text-right font-medium">Terakhir</th>
                    <th className="px-3 py-2 font-medium">Mulai Nomor</th>
                    <th className="px-3 py-2 font-medium">Prefix</th>
                    <th className="px-3 py-2 font-medium">Format</th>
                    <th className="px-3 py-2 font-medium">Nomor Berikutnya</th>
                    <th className="px-3 py-2 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.segment} className="border-t">
                      <td className="px-3 py-2 font-mono font-medium">{row.segment}</td>
                      <td className="px-3 py-2 text-muted-foreground">{row.label}</td>
                      <td className="px-3 py-2 text-right font-mono">{row.lastNumber}</td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          min={1}
                          value={row.startNumber}
                          onChange={(e) =>
                            updateDraft(row, { startNumber: e.target.value })
                          }
                          className="h-8 w-28"
                          aria-label={`Mulai nomor ${row.segment}`}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          value={row.prefix}
                          onChange={(e) =>
                            updateDraft(row, { prefix: e.target.value })
                          }
                          className="h-8 w-32"
                          aria-label={`Prefix ${row.segment}`}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          value={row.format}
                          onChange={(e) =>
                            updateDraft(row, { format: e.target.value })
                          }
                          className="h-8 w-52 font-mono text-xs"
                          aria-label={`Format ${row.segment}`}
                        />
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">
                        {row.nextLetterNo}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            onClick={() => void handleSave(row)}
                            disabled={upsert.isPending}
                          >
                            <Save className="h-4 w-4" />
                            Simpan
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleReset(row)}
                            disabled={reset.isPending}
                            title="Reset penomoran ke 1"
                          >
                            <RotateCcw className="h-4 w-4" />
                            Reset
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
