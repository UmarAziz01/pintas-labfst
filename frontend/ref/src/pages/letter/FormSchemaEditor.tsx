import { useState } from "react"
import { Plus, Trash2, Settings2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"

export interface FormField {
  key: string
  label: string
  type: "text" | "textarea" | "datetime" | "date" | "select" | "checkbox"
  required?: boolean
  /** For select fields: source table */
  source?: string
  /** For select fields: custom options as "value:label" pairs */
  options?: string[]
  placeholder?: string
}

export interface FormSchema {
  fields: FormField[]
}

const FIELD_TYPES: { value: FormField["type"]; label: string; description: string }[] = [
  { value: "text", label: "Text", description: "Input teks satu baris" },
  { value: "textarea", label: "Textarea", description: "Input teks banyak baris" },
  { value: "date", label: "Tanggal", description: "Input tanggal" },
  { value: "datetime", label: "Tanggal & Waktu", description: "Input tanggal dan waktu" },
  { value: "select", label: "Dropdown", description: "Pilihan dari daftar" },
  { value: "checkbox", label: "Checkbox", description: "Kotak centang ya/tidak" },
]

const SOURCES = [
  { value: "", label: "— Tidak ada —" },
  { value: "lab_assets", label: "Lab Assets", description: "Ambil dari daftar aset lab" },
  { value: "laboratories", label: "Laboratorium", description: "Ambil dari daftar lab" },
  { value: "users", label: "Users", description: "Ambil dari daftar user" },
  { value: "custom", label: "Opsi Manual", description: "Ketik opsi sendiri" },
]

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s_]/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .trim()
}

interface FormSchemaEditorProps {
  value: FormField[]
  onChange: (fields: FormField[]) => void
  readonly?: boolean
}

interface FieldEditorProps {
  field: FormField
  onChange: (f: FormField) => void
  onDelete: () => void
  readonly?: boolean
}

function FieldEditor({ field, onChange, onDelete, readonly }: FieldEditorProps) {
  const [expanded, setExpanded] = useState(false)
  const isSelect = field.type === "select"

  return (
    <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50">
      {/* Compact row */}
      <div className="flex items-center gap-2 px-3 py-2">
        <Badge
          variant="secondary"
          className="font-mono text-[10px] shrink-0 w-16 justify-center"
        >
          {field.type}
        </Badge>

        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200 truncate">
            {field.label}
          </p>
          <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
            {field.key}
          </p>
        </div>

        {field.required && (
          <Badge variant="destructive" className="text-[9px] shrink-0">
            Wajib
          </Badge>
        )}

        {!readonly && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              className="p-1.5 rounded text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              title={expanded ? "Sembunyikan" : "Konfigurasi"}
            >
              <Settings2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="p-1.5 rounded text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
              title="Hapus field"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Expanded config */}
      {expanded && !readonly && (
        <div className="px-3 pb-3 pt-1 border-t border-zinc-100 dark:border-zinc-800 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Label *</label>
              <input
                type="text"
                value={field.label}
                onChange={(e) => {
                  const label = e.target.value
                  onChange({
                    ...field,
                    label,
                    key: field.key || slugify(label),
                  })
                }}
                className="mt-0.5 w-full h-8 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="Label field"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Key *</label>
              <input
                type="text"
                value={field.key}
                onChange={(e) => onChange({ ...field, key: e.target.value })}
                className="mt-0.5 w-full h-8 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="field_key"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Tipe</label>
              <select
                value={field.type}
                onChange={(e) =>
                  onChange({ ...field, type: e.target.value as FormField["type"] })
                }
                className="mt-0.5 w-full h-8 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {FIELD_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Placeholder</label>
              <input
                type="text"
                value={field.placeholder ?? ""}
                onChange={(e) => onChange({ ...field, placeholder: e.target.value })}
                className="mt-0.5 w-full h-8 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="Placeholder..."
              />
            </div>
          </div>

          {/* Select-specific options */}
          {isSelect && (
            <div className="space-y-1.5">
              <div>
                <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Sumber Pilihan</label>
                <select
                  value={field.source ?? ""}
                  onChange={(e) => onChange({ ...field, source: e.target.value, options: undefined })}
                  className="mt-0.5 w-full h-8 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {SOURCES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              {field.source === "custom" && (
                <div>
                  <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                    Opsi (satu per baris, format: value:Label)
                  </label>
                  <textarea
                    value={(field.options ?? []).join("\n")}
                    onChange={(e) =>
                      onChange({
                        ...field,
                        options: e.target.value
                          .split("\n")
                          .map((l) => l.trim())
                          .filter(Boolean),
                      })
                    }
                    rows={3}
                    className="mt-0.5 w-full rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                    placeholder={"option_a:Opsi A\nexample:Opsi Contoh"}
                  />
                </div>
              )}
            </div>
          )}

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={field.required ?? false}
              onChange={(e) => onChange({ ...field, required: e.target.checked })}
              className="h-4 w-4 rounded border-zinc-300 text-primary focus:ring-primary"
            />
            <span className="text-xs text-zinc-700 dark:text-zinc-300">Wajib diisi</span>
          </label>
        </div>
      )}
    </div>
  )
}

export function FormSchemaEditor({ value: fields, onChange, readonly = false }: FormSchemaEditorProps) {
  const [showAdd, setShowAdd] = useState(false)
  const [newField, setNewField] = useState<Partial<FormField>>({
    type: "text",
    label: "",
    key: "",
    required: false,
  })

  const addField = () => {
    if (!newField.label?.trim()) return
    const key = newField.key?.trim() || slugify(newField.label)
    const field: FormField = {
      key,
      label: newField.label.trim(),
      type: newField.type ?? "text",
      required: newField.required ?? false,
      source: newField.source,
      options: newField.options,
      placeholder: newField.placeholder,
    }
    onChange([...fields, field])
    setNewField({ type: "text", label: "", key: "", required: false })
    setShowAdd(false)
  }

  const updateField = (index: number, f: FormField) => {
    const updated = [...fields]
    updated[index] = f
    onChange(updated)
  }

  const removeField = (index: number) => {
    onChange(fields.filter((_, i) => i !== index))
  }

  return (
    <div className="space-y-2">
      {fields.length === 0 && !showAdd && (
        <p className="text-xs text-zinc-400 italic py-2">
          Belum ada field form. Field form adalah data yang diisi oleh pengaju surat.
        </p>
      )}

      <div className="space-y-1.5">
        {fields.map((f, idx) => (
          <FieldEditor
            key={`${f.key}-${idx}`}
            field={f}
            onChange={(updated) => updateField(idx, updated)}
            onDelete={() => removeField(idx)}
            readonly={readonly}
          />
        ))}
      </div>

      {!readonly && (
        <div className="pt-1">
          {showAdd ? (
            <div className="space-y-2 p-3 rounded-md border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/50 dark:bg-zinc-900/30">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Label *</label>
                  <input
                    type="text"
                    value={newField.label ?? ""}
                    onChange={(e) =>
                      setNewField({
                        ...newField,
                        label: e.target.value,
                        key: newField.key || slugify(e.target.value),
                      })
                    }
                    className="mt-0.5 w-full h-8 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-primary"
                    placeholder="Nama field"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Tipe</label>
                  <select
                    value={newField.type ?? "text"}
                    onChange={(e) =>
                      setNewField({ ...newField, type: e.target.value as FormField["type"] })
                    }
                    className="mt-0.5 w-full h-8 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    {FIELD_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">Key</label>
                  <input
                    type="text"
                    value={newField.key ?? ""}
                    onChange={(e) => setNewField({ ...newField, key: e.target.value })}
                    className="mt-0.5 w-full h-8 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-primary"
                    placeholder="auto"
                  />
                </div>
                <div className="flex items-end pb-0.5">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newField.required ?? false}
                      onChange={(e) => setNewField({ ...newField, required: e.target.checked })}
                      className="h-4 w-4 rounded border-zinc-300 text-primary focus:ring-primary"
                    />
                    <span className="text-xs text-zinc-700 dark:text-zinc-300">Wajib</span>
                  </label>
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={addField} disabled={!newField.label?.trim()}>
                  Tambah Field
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setShowAdd(false)
                    setNewField({ type: "text", label: "", key: "", required: false })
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
              Tambah Field Form
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
