import { useState } from "react"
import { Variable, Braces, User, Building2, Package } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

export interface VariableOption {
  key: string
  label: string
  description?: string
  category: "user" | "lab" | "asset" | "custom" | "system"
}

const DB_VARIABLES: VariableOption[] = [
  // User (auto-filled from JWT)
  {
    key: "user.full_name",
    label: "Nama User",
    description: "Nama lengkap user yang login",
    category: "user",
  },
  {
    key: "user.email",
    label: "Email User",
    description: "Alamat email user",
    category: "user",
  },
  {
    key: "user.role",
    label: "Role User",
    description: "Role user (Mahasiswa/Dosen/Aslab/KALAB/dll)",
    category: "user",
  },
  // Laboratory
  {
    key: "lab.name",
    label: "Nama Lab",
    description: "Nama laboratorium",
    category: "lab",
  },
  {
    key: "lab.code",
    label: "Kode Lab",
    description: "Kode laboratorium",
    category: "lab",
  },
  {
    key: "lab.building",
    label: "Gedung Lab",
    description: "Lokasi gedung laboratorium",
    category: "lab",
  },
  // Asset / Surat
  {
    key: "surat.document_number",
    label: "No. Surat",
    description: "Nomor dokumen surat",
    category: "asset",
  },
  {
    key: "surat.created_at",
    label: "Tanggal Surat",
    description: "Tanggal surat dibuat (format: DD Month YYYY)",
    category: "asset",
  },
  // System
  {
    key: "surat.purpose",
    label: "Keperluan",
    description: "Keperluan peminjaman (dari form)",
    category: "custom",
  },
  {
    key: "surat.start_time",
    label: "Waktu Mulai",
    description: "Waktu mulai peminjaman (dari form)",
    category: "custom",
  },
  {
    key: "surat.end_time",
    label: "Waktu Selesai",
    description: "Waktu selesai peminjaman (dari form)",
    category: "custom",
  },
]

const CATEGORY_META: Record<VariableOption["category"], { label: string; icon: React.ReactNode; color: string }> = {
  user: { label: "Data User", icon: <User className="h-3.5 w-3.5" />, color: "text-blue-600" },
  lab: { label: "Laboratorium", icon: <Building2 className="h-3.5 w-3.5" />, color: "text-green-600" },
  asset: { label: "Surat", icon: <Package className="h-3.5 w-3.5" />, color: "text-purple-600" },
  custom: { label: "Form Input", icon: <Braces className="h-3.5 w-3.5" />, color: "text-amber-600" },
  system: { label: "Sistem", icon: <Variable className="h-3.5 w-3.5" />, color: "text-zinc-600" },
}

interface VariableInserterProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Custom variables from form_schema fields to append to the list */
  customFields?: { key: string; label: string }[]
  /** Called when user selects a variable */
  onInsert: (variable: string) => void
}

export function VariableInserter({ open, onOpenChange, customFields = [], onInsert }: VariableInserterProps) {
  const [search, setSearch] = useState("")

  const allVars = [
    ...DB_VARIABLES,
    ...customFields.map((f) => ({
      key: f.key,
      label: f.label,
      description: "Variabel dari form",
      category: "custom" as const,
    })),
  ]

  const filtered = search.trim()
    ? allVars.filter(
        (v) =>
          v.key.toLowerCase().includes(search.toLowerCase()) ||
          v.label.toLowerCase().includes(search.toLowerCase()),
      )
    : allVars

  const grouped = filtered.reduce<Record<string, VariableOption[]>>((acc, v) => {
    acc[v.category] = acc[v.category] ?? []
    acc[v.category].push(v)
    return acc
  }, {})

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Variable className="h-4 w-4" />
            Sisipkan Variabel
          </DialogTitle>
        </DialogHeader>

        <Input
          placeholder="Cari variabel..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="mb-3"
          autoFocus
        />

        <div className="space-y-4 max-h-80 overflow-y-auto">
          {Object.entries(grouped).map(([cat, vars]) => {
            const meta = CATEGORY_META[cat as VariableOption["category"]]
            return (
              <div key={cat} className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500 uppercase tracking-wide">
                  <span className={cn("shrink-0", meta.color)}>{meta.icon}</span>
                  {meta.label}
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {vars.map((v) => (
                    <button
                      key={v.key}
                      type="button"
                      onClick={() => {
                        onInsert(`{{${v.key}}}`)
                        onOpenChange(false)
                        setSearch("")
                      }}
                      className="flex items-start gap-2.5 p-2 rounded-md border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 text-left transition-colors"
                    >
                      <code className="text-xs font-mono text-primary bg-primary/5 px-1.5 py-0.5 rounded shrink-0 mt-0.5">
                        {`{{${v.key}}}`}
                      </code>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                          {v.label}
                        </p>
                        {v.description && (
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {v.description}
                          </p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )
          })}

          {filtered.length === 0 && (
            <p className="text-sm text-zinc-500 text-center py-4">
              Tidak ada variabel yang cocok.
            </p>
          )}
        </div>

        <DialogFooter className="mt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
