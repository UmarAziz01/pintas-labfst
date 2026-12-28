import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { AppConfigItemField } from "@/features/settings/api/useAppConfig"

/**
 * Editor daftar tanpa JSON.
 *
 * Dua flavour:
 * - `string_list` → daftar string biasa (mis. origin CORS),
 * - `list`        → daftar object dengan kolom yang didefinisikan backend
 *                   (mis. slide galeri: src / alt / caption).
 *
 * Tambah, hapus, dan urutan digeser lewat tombol — pengguna tidak pernah
 * perlu menyentuh JSON.
 */

interface StringListEditorProps {
  values: string[]
  onChange: (next: string[]) => void
}

export function StringListEditor({ values, onChange }: StringListEditorProps) {
  const update = (index: number, next: string) => {
    const copy = [...values]
    copy[index] = next
    onChange(copy)
  }

  return (
    <div className="space-y-2">
      {values.length === 0 && (
        <p className="text-xs text-muted-foreground">Belum ada entri.</p>
      )}
      {values.map((value, index) => (
        <div key={index} className="flex items-center gap-2">
          <Input
            value={value}
            placeholder="https://contoh.domain"
            onChange={(e) => update(index, e.target.value)}
            className="h-9"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Hapus baris ${index + 1}`}
            onClick={() => onChange(values.filter((_, i) => i !== index))}
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...values, ""])}
      >
        <Plus className="h-3.5 w-3.5" />
        Tambah baris
      </Button>
    </div>
  )
}

interface ObjectListEditorProps {
  items: Array<Record<string, string>>
  itemFields: AppConfigItemField[]
  onChange: (next: Array<Record<string, string>>) => void
  /** Callback untuk memilih gambar dari pustaka Aset Web. */
  onPickImage?: (index: number, fieldKey: string) => void
}

export function ObjectListEditor({
  items,
  itemFields,
  onChange,
  onPickImage,
}: ObjectListEditorProps) {
  const updateField = (index: number, fieldKey: string, next: string) => {
    const copy = items.map((item) => ({ ...item }))
    copy[index] = { ...copy[index], [fieldKey]: next }
    onChange(copy)
  }

  const move = (index: number, delta: number) => {
    const target = index + delta
    if (target < 0 || target >= items.length) return
    const copy = [...items]
    const [moved] = copy.splice(index, 1)
    copy.splice(target, 0, moved)
    onChange(copy)
  }

  const addItem = () => {
    const blank: Record<string, string> = {}
    for (const field of itemFields) blank[field.key] = ""
    onChange([...items, blank])
  }

  return (
    <div className="space-y-3">
      {items.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Belum ada item. Tambahkan minimal satu agar halaman ini tidak kosong.
        </p>
      )}
      {items.map((item, index) => (
        <div key={index} className="rounded-lg border border-border/70 bg-muted/20 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Item {index + 1}
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Naikkan item ${index + 1}`}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Turunkan item ${index + 1}`}
                disabled={index === items.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Hapus item ${index + 1}`}
                onClick={() => onChange(items.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-3.5 w-3.5 text-destructive" />
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {itemFields.map((field) => (
              <div key={field.key} className="space-y-1.5">
                <Label htmlFor={`${field.key}-${index}`} className="text-xs">
                  {field.label}
                  {field.required && <span className="text-destructive"> *</span>}
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id={`${field.key}-${index}`}
                    value={item[field.key] ?? ""}
                    placeholder={field.placeholder}
                    required={field.required}
                    onChange={(e) => updateField(index, field.key, e.target.value)}
                    className="h-9"
                  />
                  {onPickImage && field.type === "asset" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={`Pilih aset untuk ${field.label} item ${index + 1}`}
                      onClick={() => onPickImage(index, field.key)}
                    >
                      <ImagePlus className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={addItem}>
        <Plus className="h-3.5 w-3.5" />
        Tambah item
      </Button>
    </div>
  )
}
