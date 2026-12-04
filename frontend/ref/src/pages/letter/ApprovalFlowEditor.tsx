import { useState } from "react"
import { Plus, Trash2, GripVertical, ChevronDown, ChevronUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"

export interface ApprovalStep {
  step: number
  role: string
  label: string
}

export interface ApprovalFlowSchema {
  steps: ApprovalStep[]
}

const AVAILABLE_ROLES = [
  { value: "KALAB", label: "KALAB", description: "Kepala Laboratorium" },
  { value: "KAPRODI", label: "KAPRODI", description: "Kepala Program Studi" },
  { value: "KAJUR", label: "KAJUR", description: "Kepala Jurusan" },
  { value: "ADMIN", label: "ADMIN", description: "Administrator" },
  { value: "DOSEN", label: "DOSEN", description: "Dosen" },
  { value: "ASLAB", label: "ASLAB", description: "Asisten Laboratorium" },
]

interface ApprovalFlowEditorProps {
  value: ApprovalStep[]
  onChange: (steps: ApprovalStep[]) => void
  readonly?: boolean
}

export function ApprovalFlowEditor({ value: steps, onChange, readonly = false }: ApprovalFlowEditorProps) {
  const [showAdd, setShowAdd] = useState(false)
  const [selectedRole, setSelectedRole] = useState("")
  const [customLabel, setCustomLabel] = useState("")

  const addStep = () => {
    const role = AVAILABLE_ROLES.find((r) => r.value === selectedRole)
    if (!selectedRole || !role) return
    const label = customLabel.trim() || role.label
    const newStep: ApprovalStep = {
      step: steps.length + 1,
      role: selectedRole,
      label,
    }
    onChange([...steps, newStep])
    setSelectedRole("")
    setCustomLabel("")
    setShowAdd(false)
  }

  const removeStep = (index: number) => {
    const updated = steps
      .filter((_, i) => i !== index)
      .map((s, i) => ({ ...s, step: i + 1 }))
    onChange(updated)
  }

  const moveStep = (from: number, to: number) => {
    if (to < 0 || to >= steps.length) return
    const updated = [...steps]
    const [moved] = updated.splice(from, 1)
    updated.splice(to, 0, moved)
    updated.forEach((s, i) => (s.step = i + 1))
    onChange(updated)
  }

  const updateLabel = (index: number, label: string) => {
    const updated = steps.map((s, i) => (i === index ? { ...s, label } : s))
    onChange(updated)
  }

  return (
    <div className="space-y-2">
      {steps.length === 0 && (
        <p className="text-xs text-zinc-400 italic py-2">
          Belum ada langkah approval. Tambahkan langkah di bawah.
        </p>
      )}

      <div className="space-y-1.5">
        {steps.map((s, idx) => (
          <div
            key={`${s.role}-${idx}`}
            className="flex items-center gap-2 p-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50"
          >
            {/* Step number */}
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
              {s.step}
            </span>

            {/* Drag handle */}
            {!readonly && (
              <button
                type="button"
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 cursor-grab shrink-0"
                title="Geser untuk reorder"
              >
                <GripVertical className="h-4 w-4" />
              </button>
            )}

            {/* Role badge */}
            <Badge variant="outline" className="font-mono text-[10px] shrink-0">
              {s.role}
            </Badge>

            {/* Label input */}
            <input
              type="text"
              value={s.label}
              onChange={(e) => updateLabel(idx, e.target.value)}
              readOnly={readonly}
              placeholder="Label langkah..."
              className="flex-1 min-w-0 text-sm bg-transparent border-none outline-none focus:ring-0 text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400"
            />

            {/* Reorder buttons */}
            {!readonly && (
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => moveStep(idx, idx - 1)}
                  disabled={idx === 0}
                  className="p-1 rounded text-zinc-400 hover:text-zinc-600 disabled:opacity-30"
                  title="Pindah ke atas"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveStep(idx, idx + 1)}
                  disabled={idx === steps.length - 1}
                  className="p-1 rounded text-zinc-400 hover:text-zinc-600 disabled:opacity-30"
                  title="Pindah ke bawah"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => removeStep(idx)}
                  className="p-1 rounded text-red-400 hover:text-red-600"
                  title="Hapus langkah"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {!readonly && (
        <div className="pt-1">
          {showAdd ? (
            <div className="space-y-2 p-3 rounded-md border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/50 dark:bg-zinc-900/30">
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                className="w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="">— Pilih Role —</option>
                {AVAILABLE_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label} — {r.description}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="Label opsional (misal: 'Persetujuan KALAB')"
                className="w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <div className="flex gap-2">
                <Button size="sm" onClick={addStep} disabled={!selectedRole}>
                  Tambah
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setShowAdd(false)
                    setSelectedRole("")
                    setCustomLabel("")
                  }}
                >
                  Batal
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowAdd(true)}
              className="w-full"
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Tambah Langkah Approval
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
