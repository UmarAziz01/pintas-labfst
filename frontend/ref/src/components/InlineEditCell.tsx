import { useState } from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

interface InlineEditCellProps {
  value: string
  onSave: (next: string) => Promise<void> | void
  validator?: (next: string) => string | null
  disabled?: boolean
  className?: string
  placeholder?: string
}

/**
 * Klik cell → input → Enter (save) / Esc (cancel) / blur (save).
 * Optimistic update via onSave promise. Generic inline-edit pattern.
 */
export function InlineEditCell({
  value,
  onSave,
  validator,
  disabled,
  className,
  placeholder,
}: InlineEditCellProps) {
  const [editing, setEditing] = useState(false)
  // draft di-init dari value saat mount; caller bisa cancel dengan reset.
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const startEdit = () => {
    setDraft(value)
    setError(null)
    setEditing(true)
  }

  const cancel = () => {
    setDraft(value)
    setError(null)
    setEditing(false)
  }

  const commit = async () => {
    const next = draft.trim()
    if (next === value) {
      setEditing(false)
      setError(null)
      return
    }
    const msg = validator?.(next)
    if (msg) {
      setError(msg)
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onSave(next)
      setEditing(false)
    } catch (e) {
      const reason = e instanceof Error ? e.message : "Gagal menyimpan"
      setError(reason)
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <div className={cn("flex flex-col gap-1", className)}>
        <Input
          autoFocus
          value={draft}
          placeholder={placeholder}
          disabled={saving}
          onChange={(e) => {
            setDraft(e.target.value)
            if (error) setError(null)
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              void commit()
            } else if (e.key === "Escape") {
              e.preventDefault()
              cancel()
            }
          }}
          onBlur={() => void commit()}
          aria-invalid={!!error}
          className="h-7 min-w-[8rem]"
        />
        {error && <span className="text-xs text-destructive">{error}</span>}
      </div>
    )
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={startEdit}
      className={cn(
        "block w-full cursor-text rounded px-1 text-left text-sm hover:bg-muted/40 disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
      title="Klik untuk edit"
    >
      {value || <span className="text-muted-foreground">{placeholder ?? "—"}</span>}
    </button>
  )
}