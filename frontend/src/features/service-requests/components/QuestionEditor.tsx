import { useState } from "react"
import { GripVertical, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { RichText } from "@/features/service-requests/components/RichText"
import { RichTextEditor } from "@/features/service-requests/components/RichTextEditor"
import {
  ANSWER_TYPE_LABELS,
  CHOICE_TYPES,
  CONDITION_OPERATORS,
  CONDITION_OPERATOR_LABELS,
  UPLOAD_EXTENSIONS,
  type ConditionOperator,
  type CustomFieldType,
  type QuestionDraft,
  type ValidationRules,
} from "@/features/service-requests/data/formFields"

/** Kandidat pertanyaan sumber untuk syarat kemunculan. */
export interface ConditionSource {
  key: string
  label: string
  /** Daftar nilai yang tersedia — dipakai untuk menyediakan pilihan nilai. */
  options: string[]
}

interface QuestionEditorProps {
  /** Prefix id agar tetap unik ketika beberapa layanan ditampilkan. */
  idPrefix: string
  question: QuestionDraft
  /** Pertanyaan terkunci — status wajib/tampil tidak bisa diubah. */
  locked: boolean
  /** Pertanyaan lain yang bisa jadi sumber syarat kemunculan. */
  sources?: ConditionSource[]
  onChange: (patch: Partial<QuestionDraft>) => void
  onDelete?: () => void
}

/** Panel editor satu pertanyaan — kolom kanan ala Google Forms. */
export function QuestionEditor({
  idPrefix,
  question,
  locked,
  sources = [],
  onChange,
  onDelete,
}: QuestionEditorProps) {
  const [newOption, setNewOption] = useState("")

  const rules = question.validation
  const isChoice = CHOICE_TYPES.includes(question.type)
  const isFile = question.type === "file"
  const isText = question.type === "text" || question.type === "longtext"
  const isNumber = question.type === "number"

  /** Nilai yang bisa dipilih untuk pertanyaan sumber syarat. */
  const sourceOptions =
    sources.find((source) => source.key === question.condition?.source)?.options ??
    []

  const setRule = (key: keyof ValidationRules, value: string) => {
    const trimmed = value.trim()
    if (!trimmed) {
      const next = { ...rules }
      delete next[key]
      onChange({ validation: next })
      return
    }
    const numeric =
      key === "min_length" ||
      key === "max_length" ||
      key === "min" ||
      key === "max" ||
      key === "max_files" ||
      key === "max_choices"
    const parsed = numeric ? Number(trimmed) : trimmed
    if (numeric && !Number.isFinite(parsed)) return
    onChange({ validation: { ...rules, [key]: parsed } })
  }

  const addOption = () => {
    const value = newOption.trim()
    if (!value) return
    if (question.options.includes(value)) {
      setNewOption("")
      return
    }
    onChange({ options: [...question.options, value] })
    setNewOption("")
  }

  const toggleExtension = (extension: string) => {
    const current = rules.allowed_mime ?? []
    const next = current.includes(extension)
      ? current.filter((item) => item !== extension)
      : [...current, extension]
    onChange({ validation: { ...rules, allowed_mime: next } })
  }

  return (
    <div className="space-y-5">
      {/* Pratinjau singkat — persis seperti yang dilihat pemohon. */}
      <div className="rounded-lg border border-dashed bg-muted/20 p-3">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Pratinjau
        </p>
        <p className="text-sm font-medium">
          <RichText html={question.label} />
          {question.required && <span className="ml-0.5 text-destructive">*</span>}
        </p>
        {question.description && (
          <div className="mt-1 text-xs text-muted-foreground">
            <RichText html={question.description} />
          </div>
        )}
        {question.hint && (
          <p className="mt-1 text-xs text-muted-foreground">{question.hint}</p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          {question.type === "longtext"
            ? "Isian teks panjang"
            : question.type === "number"
              ? "Isian angka"
              : question.type === "date"
                ? "Isian tanggal"
                : question.type === "choice"
                  ? "Pilihan tunggal"
                  : question.type === "multi"
                    ? "Pilihan ganda"
                    : question.type === "file"
                      ? "Unggah berkas"
                      : "Isian teks pendek"}
          {question.options.length > 0 &&
            ` — ${question.options.length} nilai tersedia`}
        </p>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-medium text-muted-foreground">
          Kalimat pertanyaan
        </Label>
        <RichTextEditor
          value={question.label}
          onChange={(value) => onChange({ label: value })}
          placeholder="Tulis pertanyaan…"
          aria-label="Kalimat pertanyaan"
        />
        <p className="text-xs text-muted-foreground">
          Tekan <b>Tebal</b>, <b>Miring</b>, atau <b>Garis bawah</b> untuk menyorot
          bagian penting.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-medium text-muted-foreground">
          Deskripsi pertanyaan
        </Label>
        <RichTextEditor
          value={question.description}
          onChange={(value) => onChange({ description: value })}
          placeholder="Penjelasan singkat untuk pemohon (opsional)…"
          aria-label="Deskripsi pertanyaan"
        />
        <p className="text-[11px] text-muted-foreground">
          Ditampilkan tepat di bawah kalimat pertanyaan, di atas kolom isian.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-muted-foreground">
            Tipe jawaban
          </Label>
          {question.custom ? (
            <select
              value={question.type}
              onChange={(event) =>
                onChange({ type: event.target.value as CustomFieldType })
              }
              className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {Object.entries(ANSWER_TYPE_LABELS).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          ) : (
            <div className="flex h-9 items-center rounded-lg border border-dashed bg-muted/30 px-2.5 text-sm text-muted-foreground">
              Tipe bawaan modul
            </div>
          )}
        </div>

        {!isChoice && !isFile && (
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-muted-foreground">
              Contoh jawaban (placeholder)
            </Label>
            <Input
              value={question.placeholder}
              onChange={(event) => onChange({ placeholder: event.target.value })}
              placeholder="Contoh: 09010623014"
              className="h-9"
            />
            <p className="text-[11px] text-muted-foreground">
              Teks contoh di dalam kolom isian — hilang saat pemohon mengetik.
            </p>
          </div>
        )}
      </div>

      {isChoice && (
        <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-medium text-muted-foreground">
              Daftar nilai yang tersedia
            </Label>
            <span className="text-xs text-muted-foreground">
              {question.options.length} pilihan
            </span>
          </div>
          {question.options.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Belum ada pilihan. Tambahkan minimal satu nilai yang boleh dipilih
              pemohon.
            </p>
          )}
          <ul className="space-y-1.5">
            {question.options.map((option, index) => (
              <li key={`${option}-${index}`} className="flex items-center gap-2">
                <GripVertical className="h-4 w-4 shrink-0 text-muted-foreground" />
                <Input
                  value={option}
                  onChange={(event) => {
                    const next = [...question.options]
                    next[index] = event.target.value
                    onChange({ options: next })
                  }}
                  className="h-9"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-8 shrink-0 text-destructive"
                  aria-label={`Hapus pilihan ${option}`}
                  onClick={() =>
                    onChange({
                      options: question.options.filter((_, i) => i !== index),
                    })
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2">
            <Input
              value={newOption}
              onChange={(event) => setNewOption(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  addOption()
                }
              }}
              placeholder="Tambah nilai baru…"
              className="h-9"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={addOption}
              className="shrink-0"
            >
              <Plus className="h-4 w-4" />
              Tambah
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label className="text-xs font-medium text-muted-foreground">
          Panduan menjawab
        </Label>
        <Input
          value={question.hint}
          onChange={(event) => onChange({ hint: event.target.value })}
          placeholder="Contoh: Isi NIM/NIP lebih dulu…"
          className="h-9"
        />
        <p className="text-[11px] text-muted-foreground">
          Petunjuk singkat cara mengisi — tetap terlihat setelah pemohon mengetik.
        </p>
      </div>

      {question.custom && (
        <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
          <Label className="text-xs font-medium text-muted-foreground">
            Syarat kemunculan
          </Label>
          {sources.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Belum ada pertanyaan lain yang bisa dijadikan sumber syarat.
            </p>
          )}
          {sources.length > 0 && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Tampil bila jawaban</Label>
                <select
                  value={question.condition?.source ?? ""}
                  onChange={(event) => {
                    const source = event.target.value
                    if (!source) {
                      onChange({ condition: null })
                      return
                    }
                    const fallback =
                      question.condition?.operator ?? "equals"
                    onChange({
                      condition: {
                        source,
                        operator: fallback,
                        value:
                          fallback === "answered"
                            ? undefined
                            : (question.condition?.value ?? ""),
                      },
                    })
                  }}
                  className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <option value="">Selalu tampil</option>
                  {sources.map((source) => (
                    <option key={source.key} value={source.key}>
                      {source.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Operator</Label>
                <select
                  value={question.condition?.operator ?? "equals"}
                  disabled={!question.condition?.source}
                  onChange={(event) => {
                    const operator = event.target.value as ConditionOperator
                    onChange({
                      condition: {
                        source: question.condition?.source ?? "",
                        operator,
                        value:
                          operator === "answered"
                            ? undefined
                            : (question.condition?.value ?? ""),
                      },
                    })
                  }}
                  className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
                >
                  {CONDITION_OPERATORS.map((operator) => (
                    <option key={operator} value={operator}>
                      {CONDITION_OPERATOR_LABELS[operator]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {question.condition?.source &&
              question.condition.operator !== "answered" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Nilainya</Label>
                  {sourceOptions.length > 0 ? (
                    <select
                      value={question.condition?.value ?? ""}
                      onChange={(event) =>
                        onChange({
                          condition: {
                            source: question.condition?.source ?? "",
                            operator: question.condition?.operator ?? "equals",
                            value: event.target.value,
                          },
                        })
                      }
                      className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <option value="">Pilih nilai…</option>
                      {sourceOptions.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      value={question.condition?.value ?? ""}
                      onChange={(event) =>
                        onChange({
                          condition: {
                            source: question.condition?.source ?? "",
                            operator: question.condition?.operator ?? "equals",
                            value: event.target.value,
                          },
                        })
                      }
                      placeholder="Nilai yang dibandingkan…"
                      className="h-9"
                    />
                  )}
                </div>
              )}
            <p className="text-[11px] text-muted-foreground">
              Pertanyaan ini hanya muncul bila syaratnya terpenuhi. Kalau
              sumbernya berubah, isiian pertanyaan ini ikut dikosongkan.
            </p>
          </>
          )}
        </div>
      )}

      <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
        <Label className="text-xs font-medium text-muted-foreground">
          Validasi jawaban
        </Label>
        {isText && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Panjang minimal (karakter)</Label>
              <Input
                type="number"
                min={0}
                value={rules.min_length ?? ""}
                onChange={(event) => setRule("min_length", event.target.value)}
                placeholder="0"
                className="h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Panjang maksimal (karakter)</Label>
              <Input
                type="number"
                min={0}
                value={rules.max_length ?? ""}
                onChange={(event) => setRule("max_length", event.target.value)}
                placeholder="Tanpa batas"
                className="h-9"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">Pola jawaban (regex)</Label>
              <Input
                value={rules.pattern ?? ""}
                onChange={(event) => setRule("pattern", event.target.value)}
                placeholder="Contoh: ^\\d{10}$"
                className="h-9 font-mono text-xs"
              />
            </div>
          </div>
        )}
        {isNumber && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Nilai minimal</Label>
              <Input
                type="number"
                value={rules.min ?? ""}
                onChange={(event) => setRule("min", event.target.value)}
                placeholder="Tanpa batas"
                className="h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Nilai maksimal</Label>
              <Input
                type="number"
                value={rules.max ?? ""}
                onChange={(event) => setRule("max", event.target.value)}
                placeholder="Tanpa batas"
                className="h-9"
              />
            </div>
          </div>
        )}
        {question.type === "multi" && (
          <div className="space-y-1.5">
            <Label className="text-xs">Maksimal jumlah pilihan</Label>
            <Input
              type="number"
              min={1}
              value={rules.max_choices ?? ""}
              onChange={(event) => setRule("max_choices", event.target.value)}
              placeholder="Tanpa batas"
              className="h-9"
            />
          </div>
        )}
        {isFile && (
          <>
            <div className="space-y-1.5">
              <Label className="text-xs">Maksimal jumlah berkas</Label>
              <Input
                type="number"
                min={1}
                max={10}
                value={rules.max_files ?? ""}
                onChange={(event) => setRule("max_files", event.target.value)}
                placeholder="1"
                className="h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Format berkas yang diizinkan</Label>
              <div className="flex flex-wrap gap-1.5">
                {UPLOAD_EXTENSIONS.map((extension) => {
                  const active = (rules.allowed_mime ?? []).includes(extension)
                  return (
                    <button
                      key={extension}
                      type="button"
                      onClick={() => toggleExtension(extension)}
                      className={`rounded-md border px-2 py-1 text-xs transition-colors ${
                        active
                          ? "border-primary bg-primary/10 text-primary"
                          : "bg-background text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      .{extension}
                    </button>
                  )
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                Kosongkan pilihan berarti semua format yang didukung sistem
                diizinkan.
              </p>
            </div>
          </>
        )}
        {!isText && !isNumber && question.type !== "multi" && !isFile && (
          <p className="text-xs text-muted-foreground">
            Aturan validasi berlaku untuk pertanyaan bertipe teks dan angka.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Label
              htmlFor={`${idPrefix}-required`}
              className="text-xs text-muted-foreground"
            >
              Wajib diisi
            </Label>
            <Switch
              id={`${idPrefix}-required`}
              checked={question.required}
              disabled={locked}
              onCheckedChange={(checked) => onChange({ required: checked })}
            />
          </div>
          <div className="flex items-center gap-2">
            <Label
              htmlFor={`${idPrefix}-visible`}
              className="text-xs text-muted-foreground"
            >
              Tampilkan di form
            </Label>
            <Switch
              id={`${idPrefix}-visible`}
              checked={question.visible}
              disabled={locked}
              onCheckedChange={(checked) => onChange({ visible: checked })}
            />
          </div>
        </div>
        {onDelete && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="text-destructive"
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" />
            Hapus pertanyaan
          </Button>
        )}
      </div>
    </div>
  )
}
