// ============================================================
// ApprovalFlowEditor — list of steps with assignees (ROLE or USER).
// Used for Dynamic Approval Flow entity. Reorderable, deletable.
// ============================================================
import { useMemo } from "react"
import { Plus, Trash2, ChevronUp, ChevronDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SearchableSelect } from "@/components/SearchableSelect"
import { useRoles, useUsers } from "@/api/hooks"
import type {
  ApprovalFlowAssignee,
  ApprovalFlowStep,
} from "@/api/endpoints/dynamicForms"

interface ApprovalFlowEditorProps {
  value: ApprovalFlowStep[]
  onChange: (steps: ApprovalFlowStep[]) => void
  readonly?: boolean
}

function emptyStep(step: number): ApprovalFlowStep {
  return {
    step,
    label: "",
    mode: "ANY",
    assignees: [],
  }
}

function StepRow({
  step,
  index,
  total,
  readonly,
  onChange,
  onRemove,
  onMove,
}: {
  step: ApprovalFlowStep
  index: number
  total: number
  readonly: boolean
  onChange: (next: ApprovalFlowStep) => void
  onRemove: () => void
  onMove: (dir: -1 | 1) => void
}) {
  const addAssignee = () => {
    onChange({
      ...step,
      assignees: [...step.assignees, { type: "ROLE", value: "" }],
    })
  }

  const updateAssignee = (
    idx: number,
    next: Partial<ApprovalFlowAssignee>,
  ) => {
    onChange({
      ...step,
      assignees: step.assignees.map((a, i) =>
        i === idx ? { ...a, ...next } : a,
      ),
    })
  }

  const removeAssignee = (idx: number) => {
    onChange({
      ...step,
      assignees: step.assignees.filter((_, i) => i !== idx),
    })
  }

  return (
    <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-3 space-y-2">
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
          {step.step}
        </span>
        <Input
          className="flex-1 h-8 text-xs"
          value={step.label}
          onChange={(e) => onChange({ ...step, label: e.target.value })}
          readOnly={readonly}
          placeholder="Label langkah (mis. Persetujuan Kepala Lab)"
        />
        <select
          value={step.mode}
          onChange={(e) =>
            onChange({ ...step, mode: e.target.value as "ANY" | "ALL" })
          }
          disabled={readonly}
          className="h-8 w-24 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="ANY">ANY</option>
          <option value="ALL">ALL</option>
        </select>
        {!readonly && (
          <div className="flex items-center gap-0.5 shrink-0">
            <Button
              size="icon-xs"
              variant="ghost"
              onClick={() => onMove(-1)}
              disabled={index === 0}
              title="Pindah ke atas"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              onClick={() => onMove(1)}
              disabled={index === total - 1}
              title="Pindah ke bawah"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              onClick={onRemove}
              title="Hapus langkah"
              className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-1.5 pl-9">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Assignees
        </p>
        {step.assignees.length === 0 && (
          <p className="text-[11px] text-zinc-400 italic">
            Belum ada assignee — tambahkan role atau user di bawah.
          </p>
        )}
        {step.assignees.map((a, i) => (
          <AssigneeRow
            key={i}
            assignee={a}
            readonly={readonly}
            onChange={(next) => updateAssignee(i, next)}
            onRemove={() => removeAssignee(i)}
          />
        ))}
        {!readonly && (
          <Button
            size="xs"
            variant="outline"
            onClick={addAssignee}
            className="h-7"
          >
            <Plus className="h-3 w-3" />
            Tambah Assignee
          </Button>
        )}
      </div>
    </div>
  )
}

// ─── AssigneeRow: typed selector (ROLE/USER) + searchable dropdown ────────

function AssigneeRow({
  assignee,
  readonly,
  onChange,
  onRemove,
}: {
  assignee: ApprovalFlowAssignee
  readonly: boolean
  onChange: (next: Partial<ApprovalFlowAssignee>) => void
  onRemove: () => void
}) {
  const rolesQ = useRoles({ page: 1, page_size: 200 })
  const usersQ = useUsers({ page: 1, page_size: 200 })

  const roleOptions = useMemo(() => {
    const rows = rolesQ.data?.data ?? []
    return rows
      .filter((r) => r.is_active)
      .map((r) => ({
        value: r.code,
        label: r.name,
        sublabel: r.code,
        searchTokens: [r.code, r.name, r.description ?? ""],
      }))
  }, [rolesQ.data])

  const userOptions = useMemo(() => {
    const rows = usersQ.data?.data ?? []
    return rows.map((u) => ({
      value: u.id,
      label: u.full_name || u.username,
      sublabel: `@${u.username}${u.email ? " · " + u.email : ""}`,
      searchTokens: [u.username, u.email, u.full_name],
    }))
  }, [usersQ.data])

  const options = assignee.type === "ROLE" ? roleOptions : userOptions
  const loading = assignee.type === "ROLE" ? rolesQ.isLoading : usersQ.isLoading

  return (
    <div className="flex items-center gap-1.5">
      <select
        value={assignee.type}
        onChange={(e) =>
          onChange({ type: e.target.value as "ROLE" | "USER", value: "" })
        }
        disabled={readonly}
        className="h-7 w-20 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-[11px] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
      >
        <option value="ROLE">ROLE</option>
        <option value="USER">USER</option>
      </select>
      <div className="flex-1">
        <SearchableSelect
          value={assignee.value || undefined}
          onChange={(v) => onChange({ value: v ?? "" })}
          options={options}
          loading={loading}
          disabled={readonly}
          placeholder={
            assignee.type === "ROLE"
              ? "Cari role (ketik nama atau kode)…"
              : "Cari user (nama / username / email)…"
          }
        />
      </div>
      {!readonly && (
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={onRemove}
          title="Hapus assignee"
          className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
        >
          <Trash2 className="h-3 w-3" />
        </Button>
      )}
    </div>
  )
}

export function ApprovalFlowEditor({
  value: steps,
  onChange,
  readonly = false,
}: ApprovalFlowEditorProps) {
  const updateStep = (index: number, next: ApprovalFlowStep) => {
    onChange(steps.map((s, i) => (i === index ? next : s)))
  }

  const removeStep = (index: number) => {
    const next = steps
      .filter((_, i) => i !== index)
      .map((s, i) => ({ ...s, step: i + 1 }))
    onChange(next)
  }

  const moveStep = (index: number, dir: -1 | 1) => {
    const target = index + dir
    if (target < 0 || target >= steps.length) return
    const next = [...steps]
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next.map((s, i) => ({ ...s, step: i + 1 })))
  }

  const addStep = () => {
    onChange([...steps, emptyStep(steps.length + 1)])
  }

  return (
    <div className="space-y-2">
      {steps.length === 0 && (
        <p className="text-xs text-zinc-400 italic py-2">
          Belum ada langkah approval. Tambahkan langkah di bawah.
        </p>
      )}

      <div className="space-y-2">
        {steps.map((s, idx) => (
          <StepRow
            key={`step-${idx}`}
            step={s}
            index={idx}
            total={steps.length}
            readonly={readonly}
            onChange={(next) => updateStep(idx, next)}
            onRemove={() => removeStep(idx)}
            onMove={(d) => moveStep(idx, d)}
          />
        ))}
      </div>

      {!readonly && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addStep}
          className="w-full"
        >
          <Plus className="h-3.5 w-3.5 mr-1" />
          Tambah Langkah
        </Button>
      )}

      {steps.length > 0 && (
        <p className="text-[10px] text-zinc-400 pt-1">
          Mode ANY: salah satu assignee menyetujui cukup. Mode ALL: semua
          assignee harus menyetujui.
        </p>
      )}
    </div>
  )
}

export type { ApprovalFlowStep, ApprovalFlowAssignee }
