import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { splitEditorStore } from "@/stores/useSplitEditorStore"

const WIDTH_KEY = "onegate_split_panel_width"

export interface FieldDef {
  key: string
  label: string
  type?:
    | "text"
    | "number"
    | "email"
    | "password"
    | "select"
    | "textarea"
    | "date"
    | "checkbox"
  placeholder?: string
  options?: { value: string; label: string }[]
  required?: boolean
  readOnly?: boolean
}

interface SplitEditorProps {
  /** Whether the panel is open. */
  open: boolean
  /** Panel title shown in the header. */
  title: string
  /** Field definitions — when provided, the panel auto-generates the form.
   *  Mutually exclusive with `children`. */
  fields?: FieldDef[]
  /** Custom form content — when provided, takes over the form body.
   *  Mutually exclusive with `fields`.
   *  When using children, add `id="editor-form"` to your `<form>` element
   *  so the footer Save button can call `requestSubmit()`. */
  children?: ReactNode
  /** Initial values to seed the form (used with `fields`). */
  initialData?: Record<string, string | number | boolean | null>
  /** Called when the user submits the form (used with `fields`). */
  onSave?: (data: Record<string, unknown>) => Promise<void> | void
  /** Called when the close button or cancel is clicked. */
  onClose: () => void
  /** Label for the primary save button. */
  saveLabel?: string
  /** Additional actions rendered before the Save/Cancel footer buttons. */
  footerActions?: ReactNode
  /** ClassName forwarded to the aside panel element. */
  className?: string
}

// ── Auto-generated field renderer ───────────────────────────────────────────

function AutoField({
  field,
  value,
  onChange,
}: {
  field: FieldDef
  value: string
  onChange: (v: string) => void
}) {
  if (field.type === "select") {
    return (
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
        required={field.required}
      >
        <option value="">— Pilih —</option>
        {field.options?.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    )
  }
  if (field.type === "textarea") {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={field.placeholder}
        readOnly={field.readOnly}
        required={field.required}
        rows={3}
        className="w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-primary resize-y"
      />
    )
  }
  if (field.type === "checkbox") {
    return (
      <label className="inline-flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={!!value}
          onChange={(e) => onChange(e.target.checked ? "true" : "false")}
          className="h-4 w-4 rounded border-zinc-300 text-primary focus:ring-primary"
        />
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          {field.placeholder ?? "Aktifkan"}
        </span>
      </label>
    )
  }
  return (
    <Input
      type={field.type ?? "text"}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={field.placeholder}
      readOnly={field.readOnly}
      required={field.required}
      className="h-9 bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800"
    />
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export function SplitEditor({
  open,
  title,
  fields,
  children,
  initialData,
  onSave,
  onClose,
  saveLabel = "Simpan",
  footerActions,
  className,
}: SplitEditorProps) {
  const DEFAULT_WIDTH = 480
  const MIN_WIDTH = 320
  const MAX_WIDTH = 720

  const [width, setWidth] = useState<number>(() => {
    try {
      const stored = localStorage.getItem(WIDTH_KEY)
      if (stored) {
        const n = Number(stored)
        if (!isNaN(n) && n >= MIN_WIDTH && n <= MAX_WIDTH) return n
      }
    } catch { /* ignore */ }
    return DEFAULT_WIDTH
  })
  const [formValues, setFormValues] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const dragging = useRef(false)
  const dragStartX = useRef(0)
  const dragStartWidth = useRef(DEFAULT_WIDTH)
  const formRef = useRef<HTMLFormElement>(null)

  // Seed form values when panel opens
  useEffect(() => {
    if (!open || !fields) return
    const init: Record<string, string> = {}
    for (const f of fields) {
      const val = initialData?.[f.key]
      init[f.key] = val != null && val !== null ? String(val) : ""
    }
    setFormValues(init)
    setSaveError(null)
  }, [open, fields, initialData])

  function handleDragMouseDown(e: React.MouseEvent) {
    e.preventDefault()
    dragging.current = true
    dragStartX.current = e.clientX
    dragStartWidth.current = width
    const onMove = (me: MouseEvent) => {
      if (!dragging.current) return
      const delta = dragStartX.current - me.clientX
      const next = Math.min(
        MAX_WIDTH,
        Math.max(MIN_WIDTH, dragStartWidth.current + delta)
      )
      setWidth(next)
    }
    const onUp = () => {
      dragging.current = false
      document.removeEventListener("mousemove", onMove)
      document.removeEventListener("mouseup", onUp)
      document.body.style.removeProperty("cursor")
      document.body.style.removeProperty("user-select")
      try { localStorage.setItem(WIDTH_KEY, String(width)) } catch { /* ignore */ }
    }
    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"
    document.addEventListener("mousemove", onMove)
    document.addEventListener("mouseup", onUp)
  }

  async function handleSave() {
    if (!onSave || !fields) return
    setSaving(true)
    setSaveError(null)
    try {
      const data: Record<string, unknown> = {}
      for (const f of fields) {
        if (f.readOnly) continue
        const val = formValues[f.key]
        if (val !== "") {
          data[f.key] = f.type === "number" ? Number(val) : val
        }
      }
      await onSave(data)
      onClose()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Gagal menyimpan data.")
    } finally {
      setSaving(false)
    }
  }

  // Sync global store whenever panel closes locally
  useEffect(() => {
    if (open) return
    splitEditorStore.closePanel()
  }, [open])

  if (!open) return null

  return (
    <aside
      className={cn(
        "relative flex flex-col flex-shrink-0 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden shadow-xl dark:shadow-2xl dark:shadow-black/50 rounded-xl",
        className
      )}
      style={{
        width,
        minWidth: MIN_WIDTH,
        maxWidth: MAX_WIDTH,
      }}
      aria-label="Panel editor"
    >
      {/* Drag handle */}
      <div
        onMouseDown={handleDragMouseDown}
        title="Seret untuk ubah lebar"
        className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary/40 active:bg-primary/60 transition-colors z-10"
      />

      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex-shrink-0">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate pr-4">
          {title}
        </h2>
        <button
          type="button"
          onClick={() => { splitEditorStore.closePanel(); onClose() }}
          aria-label="Tutup panel"
          title="Tutup"
          className="w-8 h-8 flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors flex-shrink-0"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 6 6 18" /><path d="m6 6 12 12" />
          </svg>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {fields ? (
          /* Auto-generated form from FieldDef[] */
          <form
            ref={formRef}
            onSubmit={(e) => {
              e.preventDefault()
              handleSave()
            }}
            className="px-5 py-5 space-y-4"
          >
            {saveError && (
              <div className="p-3 rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                {saveError}
              </div>
            )}
            {fields.map((f) => (
              <div key={f.key} className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  {f.label}
                  {f.required && (
                    <span className="text-red-500 ml-0.5">*</span>
                  )}
                </label>
                <AutoField
                  field={f}
                  value={formValues[f.key] ?? ""}
                  onChange={(v) =>
                    setFormValues((prev) => ({ ...prev, [f.key]: v }))
                  }
                />
              </div>
            ))}
          </form>
        ) : (
          /* Custom form passed as children */
          <div className="px-5 py-5">{children}</div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 flex-shrink-0 bg-white dark:bg-zinc-900">
        {footerActions}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onClose}
          disabled={saving}
        >
          Batal
        </Button>
        {fields && onSave && (
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? "Menyimpan..." : saveLabel}
          </Button>
        )}
      </div>
    </aside>
  )
}
