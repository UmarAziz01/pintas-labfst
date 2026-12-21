/**
 * @features/letters/components/LetterBlockDesigner
 *
 * Desainer template surat berbasis drag-and-drop blok.
 *
 * Admin menyusun surat dari blok — kotak formulir, judul, daftar isian,
 * blok tanda tangan — lalu mengaturnya dengan menyeret. Hasilnya
 * diserialisasi menjadi HTML yang sama dengan format template bawaan
 * sistem, sehingga tampilan PDF identik dengan hasil editor HTML mentah.
 *
 * Posisi absolut sengaja dihindari: konverter HTML ke PDF hanya
 * mempertahankan aliran isi, bukan koordinat piksel.
 */

import { useMemo, useState } from "react"
import { GripVertical, Plus, Trash2 } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import {
  BLOCK_LABELS,
  LETTER_SIGNATURE_SLOTS,
  LETTER_VARIABLES,
  createBlock,
  type FieldEntry,
  type LetterBlock,
} from "@/features/letters/lib/letterBlocks"

const PALETTE: LetterBlock["type"][] = [
  "formBox",
  "heading",
  "letterNo",
  "fields",
  "paragraph",
  "signatures",
]

interface LetterBlockDesignerProps {
  blocks: LetterBlock[]
  onBlocksChange: (blocks: LetterBlock[]) => void
}

export function LetterBlockDesigner({
  blocks,
  onBlocksChange,
}: LetterBlockDesignerProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)

  const selected = useMemo(
    () => blocks.find((block) => block.id === selectedId) ?? null,
    [blocks, selectedId],
  )

  const updateBlock = (id: string, patch: Partial<LetterBlock>) => {
    onBlocksChange(
      blocks.map((block) =>
        block.id === id ? ({ ...block, ...patch } as LetterBlock) : block,
      ),
    )
  }

  const removeBlock = (id: string) => {
    onBlocksChange(blocks.filter((block) => block.id !== id))
    if (selectedId === id) setSelectedId(null)
  }

  const moveBlock = (from: number, to: number) => {
    if (from === to) return
    const next = [...blocks]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    onBlocksChange(next)
  }

  const addBlock = (type: LetterBlock["type"], at: number) => {
    const block = createBlock(type)
    const next = [...blocks]
    next.splice(at, 0, block)
    onBlocksChange(next)
    setSelectedId(block.id)
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[200px_minmax(0,1fr)_280px]">
      {/* ------------------------------------------------ palet blok */}
      <aside className="rounded-lg border p-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Blok Surat
        </p>
        <p className="mb-3 text-[11px] text-muted-foreground">
          Seret blok ke kanvas, atau klik untuk menambahkan di akhir.
        </p>
        <div className="space-y-1.5">
          {PALETTE.map((type) => (
            <div
              key={type}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData("application/x-letter-block", type)
                event.dataTransfer.effectAllowed = "copy"
              }}
              onClick={() => addBlock(type, blocks.length)}
              className="flex cursor-grab items-center gap-2 rounded-md border bg-background px-2 py-1.5 text-sm hover:bg-accent"
            >
              <GripVertical className="h-3.5 w-3.5 text-muted-foreground" />
              {BLOCK_LABELS[type]}
            </div>
          ))}
        </div>
      </aside>

      {/* ------------------------------------------------ kanvas */}
      <div className="min-h-[52vh] rounded-lg border bg-muted/20 p-2">
        {blocks.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            Belum ada blok. Seret blok dari panel kiri untuk mulai menyusun
            surat.
          </p>
        ) : null}
        <div className="space-y-2">
          {blocks.map((block, index) => (
            <div
              key={block.id}
              draggable
              onDragStart={(event) => {
                setDragIndex(index)
                event.dataTransfer.effectAllowed = "move"
              }}
              onDragOver={(event) => {
                event.preventDefault()
                setDropIndex(index)
              }}
              onDragLeave={() => setDropIndex((current) => (current === index ? null : current))}
              onDrop={(event) => {
                event.preventDefault()
                const paletteType = event.dataTransfer.getData(
                  "application/x-letter-block",
                ) as LetterBlock["type"]
                if (paletteType) {
                  addBlock(paletteType, index)
                } else if (dragIndex !== null) {
                  moveBlock(dragIndex, index)
                }
                setDragIndex(null)
                setDropIndex(null)
              }}
              onClick={() => setSelectedId(block.id)}
              className={`cursor-pointer rounded-md border bg-background p-3 transition ${
                selectedId === block.id ? "border-primary ring-1 ring-primary" : ""
              } ${dropIndex === index ? "border-dashed border-primary" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <GripVertical className="h-4 w-4 cursor-grab text-muted-foreground" />
                  <Badge variant="secondary">{BLOCK_LABELS[block.type]}</Badge>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={(event) => {
                    event.stopPropagation()
                    removeBlock(block.id)
                  }}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {describeBlock(block)}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* ------------------------------------------------ panel properti */}
      <aside className="rounded-lg border p-3">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Pengaturan Blok
        </p>
        {!selected ? (
          <p className="text-sm text-muted-foreground">
            Pilih satu blok di kanvas untuk mengubah isinya.
          </p>
        ) : (
          <BlockSettings
            key={selected.id}
            block={selected}
            onChange={(patch) => updateBlock(selected.id, patch)}
          />
        )}
      </aside>
    </div>
  )
}

function describeBlock(block: LetterBlock): string {
  switch (block.type) {
    case "formBox":
      return block.title
    case "heading":
      return block.text
    case "letterNo":
      return "Menampilkan nomor surat otomatis."
    case "fields": {
      const fields = block.entries.filter((entry) => entry.kind === "field").length
      const sections = block.entries.filter((entry) => entry.kind === "section").length
      return `${fields} baris isian, ${sections} judul kelompok.`
    }
    case "paragraph":
      return (block.html.replace(/<[^>]+>/g, "").trim() || "Paragraf kosong").slice(0, 80)
    case "signatures":
      return block.slots
        .map((slot) =>
          LETTER_SIGNATURE_SLOTS.find((item) => item.name === slot)?.label ?? slot,
        )
        .join(", ")
    default:
      return "HTML mentah."
  }
}

function BlockSettings({
  block,
  onChange,
}: {
  block: LetterBlock
  onChange: (patch: Partial<LetterBlock>) => void
}) {
  switch (block.type) {
    case "formBox":
      return (
        <div className="space-y-2">
          <Label htmlFor="block-form-title">Judul Formulir</Label>
          <Input
            id="block-form-title"
            value={block.title}
            onChange={(event) => onChange({ title: event.target.value })}
          />
        </div>
      )
    case "heading":
      return (
        <div className="space-y-2">
          <Label htmlFor="block-heading">Judul Surat</Label>
          <Input
            id="block-heading"
            value={block.text}
            onChange={(event) => onChange({ text: event.target.value })}
          />
        </div>
      )
    case "letterNo":
      return (
        <p className="text-sm text-muted-foreground">
          Nomor surat diisi otomatis dari penomoran yang berlaku.
        </p>
      )
    case "fields":
      return <FieldsSettings entries={block.entries} onChange={(entries) => onChange({ entries })} />
    case "paragraph":
      return (
        <div className="space-y-2">
          <Label htmlFor="block-paragraph">Isi Paragraf</Label>
          <textarea
            id="block-paragraph"
            value={block.html.replace(/<\/?p>/g, "")}
            onChange={(event) =>
              onChange({ html: `<p>${event.target.value}</p>` })
            }
            className="min-h-32 w-full rounded-lg border border-input bg-background px-2.5 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>
      )
    case "signatures":
      return (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Pilih approver yang menandatangani surat ini.
          </p>
          {LETTER_SIGNATURE_SLOTS.map((slot) => {
            const checked = block.slots.includes(slot.name)
            return (
              <label
                key={slot.name}
                className="flex items-center gap-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) =>
                    onChange({
                      slots: event.target.checked
                        ? [...block.slots, slot.name]
                        : block.slots.filter((name) => name !== slot.name),
                    })
                  }
                />
                {slot.label}
              </label>
            )
          })}
        </div>
      )
    default:
      return (
        <div className="space-y-2">
          <Label htmlFor="block-raw">HTML</Label>
          <textarea
            id="block-raw"
            value={block.html}
            onChange={(event) => onChange({ html: event.target.value })}
            className="min-h-40 w-full rounded-lg border border-input bg-background px-2.5 py-2 font-mono text-xs shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>
      )
  }
}

/** Nama variabel yang dipakai ekspresi, mis. `nama or '-'` → `nama`. */
function baseVariable(expr: string): string {
  const match = expr.trim().match(/^([A-Za-z_][A-Za-z0-9_]*)/)
  if (!match) return "custom"
  return LETTER_VARIABLES.some((item) => item.name === match[1])
    ? match[1]
    : "custom"
}

function FieldsSettings({
  entries,
  onChange,
}: {
  entries: FieldEntry[]
  onChange: (entries: FieldEntry[]) => void
}) {
  const replace = (index: number, entry: FieldEntry) => {
    onChange(entries.map((item, i) => (i === index ? entry : item)))
  }

  return (
    <div className="space-y-3">
      {entries.map((entry, index) => (
        <div key={index} className="rounded-md border p-2">
          <div className="mb-1.5 flex items-center justify-between">
            <Badge variant="outline">
              {entry.kind === "section" ? "Judul Kelompok" : "Baris Isian"}
            </Badge>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onChange(entries.filter((_, i) => i !== index))}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>

          {entry.kind === "section" ? (
            <Input
              value={entry.text}
              placeholder="Pengguna Internal"
              onChange={(event) =>
                replace(index, { kind: "section", text: event.target.value })
              }
            />
          ) : (
            <div className="space-y-1.5">
              <Input
                value={entry.label}
                placeholder="Nama"
                onChange={(event) =>
                  replace(index, { ...entry, label: event.target.value })
                }
              />
              <OptionSelect
                value={baseVariable(entry.expr)}
                onChange={(value) =>
                  replace(index, {
                    ...entry,
                    expr:
                      value === "custom"
                        ? entry.expr
                        : `${value} or '-'`,
                  })
                }
                options={[
                  ...LETTER_VARIABLES.map((variable) => ({
                    value: variable.name,
                    label: variable.label,
                  })),
                  { value: "custom", label: "Ekspresi bebas" },
                ]}
                placeholder="Pilih isian"
                aria-label="Pilih variabel isian"
              />
              <Input
                value={entry.expr}
                placeholder="nama or '-'"
                className="font-mono text-xs"
                onChange={(event) =>
                  replace(index, { ...entry, expr: event.target.value })
                }
              />
            </div>
          )}
        </div>
      ))}

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            onChange([
              ...entries,
              { kind: "field", label: "Label baru", expr: "applicant_name or '-'" },
            ])
          }
        >
          <Plus className="h-3.5 w-3.5" />
          Baris Isian
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            onChange([...entries, { kind: "section", text: "Pengguna Internal" }])
          }
        >
          <Plus className="h-3.5 w-3.5" />
          Judul Kelompok
        </Button>
      </div>
    </div>
  )
}
