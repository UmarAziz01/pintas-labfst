import { useMemo, useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
} from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { hasPermission } from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import {
  useServiceTypes,
  useUpdateServiceType,
  type ServiceType,
  type ServiceTypeFieldSetting,
} from "@/features/service-requests/api/useServiceRequests"
import { QuestionEditor } from "@/features/service-requests/components/QuestionEditor"
import {
  DEFAULT_FIELD_ORDER,
  FIELD_LABELS,
  applicableFieldKeys,
  effectiveFieldOrder,
  questionDraftOf,
  resolveFieldMeta,
  type FormFieldKey,
  type QuestionDraft,
} from "@/features/service-requests/data/formFields"
import { stripHtml } from "@/features/service-requests/utils/richText"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

/** Draft per jenis layanan — isian yang belum disimpan. */
interface Draft {
  min: string
  max: string
  order: FormFieldKey[]
  questions: Record<string, QuestionDraft>
}

/** Slug untuk kunci pertanyaan tambahan — huruf kecil, angka, dan hubung. */
function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
}

/** Kunci pertanyaan tambahan yang belum dipakai. */
function nextCustomKey(questions: Record<string, QuestionDraft>, label: string): string {
  const base = slugify(label) || "pertanyaan"
  let key = `custom:${base}`
  let suffix = 2
  while (key in questions) {
    key = `custom:${base}-${suffix}`
    suffix += 1
  }
  return key
}

export default function ServiceTypesSettingsPage() {
  useDocumentTitle("Pengaturan Jenis Layanan")
  const permissions = useEffectivePermissions()
  const canManage = hasPermission(permissions, ["request:admin"])

  const typesQ = useServiceTypes()
  const update = useUpdateServiceType()
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  /** Pertanyaan yang sedang diedit, per jenis layanan. */
  const [selected, setSelected] = useState<Record<string, string>>({})

  const types = useMemo(() => typesQ.data ?? [], [typesQ.data])

  const toast = (
    severity: "success" | "error" | "info",
    title: string,
    message: string,
  ) => useFeedbackStore.getState().pushToast({ severity, title, message })

  /** Draft awal sebuah jenis layanan — dari data server yang tersimpan. */
  const freshDraft = (type: ServiceType): Draft => {
    const meta = resolveFieldMeta(type)
    const questions: Record<string, QuestionDraft> = {}
    for (const [key, value] of Object.entries(meta)) {
      questions[key] = questionDraftOf(value)
    }
    return {
      min: String(type.min_days_before ?? 0),
      max: type.max_days_before === null ? "" : String(type.max_days_before),
      order: effectiveFieldOrder(type),
      questions,
    }
  }

  const draftOf = (type: ServiceType): Draft => drafts[type.id] ?? freshDraft(type)

  /**
   * Semua perubahan memakai pembaruan fungsional supaya perubahan beberapa
   * field sekaligus tidak saling menimpa.
   */
  const patchDraft = (type: ServiceType, patch: Partial<Draft>) => {
    setDrafts((prev) => {
      const base = prev[type.id] ?? freshDraft(type)
      return { ...prev, [type.id]: { ...base, ...patch } }
    })
  }

  const patchQuestion = (
    type: ServiceType,
    key: string,
    patch: Partial<QuestionDraft>,
  ) => {
    setDrafts((prev) => {
      const base = prev[type.id] ?? freshDraft(type)
      const current = base.questions[key] ?? questionDraftOf(resolveFieldMeta(type)[key])
      return {
        ...prev,
        [type.id]: {
          ...base,
          questions: { ...base.questions, [key]: { ...current, ...patch } },
        },
      }
    })
  }

  /** Tambah pertanyaan khusus untuk layanan ini. */
  const addCustomQuestion = (type: ServiceType) => {
    const draft = draftOf(type)
    const label = `Pertanyaan ${Object.values(draft.questions).filter((q) => q.custom).length + 1}`
    const key = nextCustomKey(draft.questions, label)
    patchDraft(type, {
      questions: {
        ...draft.questions,
        [key]: {
          label,
          placeholder: "",
          hint: "",
          description: "",
          required: false,
          visible: true,
          custom: true,
          type: "text",
          options: [],
          validation: {},
          condition: null,
        },
      },
    })
    setSelected((prev) => ({ ...prev, [type.id]: key }))
  }

  /** Hapus pertanyaan khusus dari layanan ini. */
  const removeCustomQuestion = (type: ServiceType, key: string) => {
    setDrafts((prev) => {
      const base = prev[type.id] ?? freshDraft(type)
      const questions = { ...base.questions }
      delete questions[key]
      // Syarat kemunculan yang menunjuk pertanyaan ini ikut dilepas.
      for (const [questionKey, question] of Object.entries(questions)) {
        if (question.condition?.source !== key) continue
        questions[questionKey] = { ...question, condition: null }
      }
      return { ...prev, [type.id]: { ...base, questions } }
    })
    setSelected((prev) => {
      const next = { ...prev }
      if (next[type.id] === key) delete next[type.id]
      return next
    })
  }

  const moveBlock = (type: ServiceType, index: number, delta: number) => {
    const draft = draftOf(type)
    const next = [...draft.order]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    patchDraft(type, { order: next })
  }

  /**
   * Susun payload ``field_settings``.
   *
   * Seluruh pertanyaan ikut dikirim — bukan hanya yang berubah — supaya
   * menyimpan satu pertanyaan tidak menghapus pengaturan pertanyaan lain.
   * Backend tetap menyimpan nilai yang berbeda dari bawaan saja.
   */
  const buildFieldSettings = (type: ServiceType, draft: Draft): ServiceTypeFieldSetting[] => {
    const settings: ServiceTypeFieldSetting[] = []
    for (const [key, question] of Object.entries(draft.questions)) {
      // Pertanyaan tambahan milik layanan ini — disimpan utuh.
      if (question.custom) {
        settings.push({
          key,
          label: question.label.trim(),
          placeholder: question.placeholder.trim(),
          hint: question.hint.trim(),
          description: question.description.trim(),
          required: question.required,
          visible: question.visible,
          type: question.type,
          options: question.options.map((option) => option.trim()).filter(Boolean),
          validation: question.validation,
          condition: question.condition ?? null,
        })
        continue
      }

      // Pertanyaan bawaan — nilai efektifnya ikut dikirim semua supaya
      // pengaturan lama tidak hilang saat pertanyaan lain diubah.
      // Backend yang menyimpan hanya nilai yang berbeda dari bawaan modul.
      const item: ServiceTypeFieldSetting = {
        key,
        label: question.label.trim(),
        placeholder: question.placeholder.trim(),
        hint: question.hint.trim(),
        description: question.description.trim(),
        required: question.required,
        visible: question.visible,
      }
      if (question.options.length > 0) item.options = [...question.options]
      if (Object.keys(question.validation).length > 0) {
        item.validation = { ...question.validation }
      }
      settings.push(item)
    }
    return settings
  }

  const handleSave = async (
    type: ServiceType,
    payload: { min?: number; max?: number | null; order?: FormFieldKey[] } = {},
  ) => {
    const draft = draftOf(type)
    const min = payload.min ?? Number(draft.min)
    const max = payload.max !== undefined ? payload.max : draft.max.trim() === "" ? null : Number(draft.max)
    if (!Number.isFinite(min) || min < 0) {
      toast("error", "Gagal menyimpan", "Minimal hari pengajuan harus berupa angka nol atau lebih.")
      return
    }
    if (max !== null && (!Number.isFinite(max) || max < 0)) {
      toast("error", "Gagal menyimpan", "Maksimal hari pengajuan harus berupa angka nol atau lebih.")
      return
    }
    if (max !== null && max < min) {
      toast(
        "error",
        "Gagal menyimpan",
        "Maksimal hari pengajuan tidak boleh lebih kecil dari minimal hari pengajuan.",
      )
      return
    }
    const order = payload.order ?? draft.order
    try {
      await update.mutateAsync({
        id: type.id,
        payload: {
          min_days_before: min,
          max_days_before: max,
          // Blok yang tidak berlaku tetap dikirim pada posisi bawaan supaya
          // urutannya tidak berubah saat admin mengaktifkan blok tersebut.
          field_order: [
            ...order,
            ...DEFAULT_FIELD_ORDER.filter((key) => !order.includes(key)),
          ],
          field_settings: buildFieldSettings(type, draft),
        },
      })
      setDrafts((prev) => {
        const next = { ...prev }
        delete next[type.id]
        return next
      })
      toast("success", "Pengaturan disimpan", `Pengaturan ${type.code} tersimpan.`)
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const resetDraft = (type: ServiceType) => {
    setDrafts((prev) => {
      const next = { ...prev }
      delete next[type.id]
      return next
    })
  }

  if (!canManage) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Pengaturan Jenis Layanan"
          subtitle="Atur batas waktu pengajuan, urutan isian form, dan konfigurasi tiap pertanyaan."
          icon={SlidersHorizontal}
        />
        <Card>
          <CardContent className="py-6 text-center text-sm text-muted-foreground">
            Anda tidak memiliki izin untuk mengelola jenis layanan.
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Jenis Layanan"
        subtitle="Atur batas waktu pengajuan, urutan blok isian, lalu bangun pertanyaan tiap layanan seperti pada Google Forms."
        icon={SlidersHorizontal}
      />

      {typesQ.isLoading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Memuat jenis layanan...
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {types.map((type) => {
            const draft = draftOf(type)
            const applicable = applicableFieldKeys(type)
            const hidden = DEFAULT_FIELD_ORDER.filter((key) => !applicable.includes(key))
            const meta = resolveFieldMeta(type)
            const customCount = Object.values(draft.questions).filter(
              (question) => question.custom,
            ).length
            const activeKey = selected[type.id]
            const activeQuestion = activeKey ? draft.questions[activeKey] : undefined
            const activeBase = activeKey ? meta[activeKey] : undefined

            /** Kandidat sumber syarat kemunculan — pertanyaan tambahan lain. */
            const conditionSources = Object.entries(draft.questions)
              .filter(
                ([key, question]) =>
                  question.custom && key !== activeKey,
              )
              .map(([key, question]) => ({
                key,
                label: stripHtml(question.label) || key,
                options: question.options,
              }))

            /** Kunci pertanyaan per blok, sesuai urutan blok layanan ini. */
            const keysOfBlock = (block: FormFieldKey): string[] => {
              if (block === "custom") {
                return Object.keys(draft.questions).filter(
                  (key) => draft.questions[key].custom,
                )
              }
              return Object.keys(meta).filter((key) => meta[key].block === block)
            }

            return (
              <Card key={type.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">
                        <span className="font-mono">{type.code}</span> — {type.label}
                      </CardTitle>
                      <CardDescription>
                        {type.category === "internal" ? "Internal" : "Eksternal"}
                        {type.sub_type ? ` · ${type.sub_type}` : ""}
                        {type.is_active ? "" : " · Nonaktif"}
                        {customCount > 0 ? ` · ${customCount} pertanyaan tambahan` : ""}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="outline">Min {type.min_days_before} hari</Badge>
                      <Badge variant="outline">
                        {type.max_days_before === null
                          ? "Tanpa batas atas"
                          : `Maks ${type.max_days_before} hari`}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <Tabs defaultValue="window">
                    <TabsList>
                      <TabsTrigger value="window">Batas Waktu &amp; Blok</TabsTrigger>
                      <TabsTrigger value="questions">Konfigurasi Pertanyaan</TabsTrigger>
                    </TabsList>

                    <TabsContent value="window" className="space-y-5 pt-4">
                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="space-y-3">
                          <div className="text-sm font-semibold">Batas Waktu Pengajuan</div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                              <Label htmlFor={`min-${type.id}`}>Minimal (hari)</Label>
                              <Input
                                id={`min-${type.id}`}
                                type="number"
                                min={0}
                                value={draft.min}
                                onChange={(e) => patchDraft(type, { min: e.target.value })}
                                className="h-9"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor={`max-${type.id}`}>Maksimal (hari)</Label>
                              <Input
                                id={`max-${type.id}`}
                                type="number"
                                min={0}
                                value={draft.max}
                                placeholder="Kosong = tanpa batas"
                                onChange={(e) => patchDraft(type, { max: e.target.value })}
                                className="h-9"
                              />
                            </div>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Minimal 1 berarti pengajuan harus dilakukan H-1. Maksimal
                            kosong berarti boleh diajukan berapa pun hari sebelumnya
                            (mis. 30 = paling jauh H-30).
                          </p>
                        </div>

                        <div className="space-y-3">
                          <div className="text-sm font-semibold">Urutan Blok Isian Form</div>
                          <ul className="space-y-1.5">
                            {draft.order.map((key, index) => (
                              <li
                                key={key}
                                className="flex items-center gap-2 rounded-lg border bg-muted/30 px-2.5 py-1.5"
                              >
                                <span className="w-5 text-center font-mono text-xs text-muted-foreground">
                                  {index + 1}
                                </span>
                                <span className="flex-1 text-sm">{FIELD_LABELS[key]}</span>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="size-7"
                                  disabled={index === 0}
                                  onClick={() => moveBlock(type, index, -1)}
                                  aria-label={`Naikkan blok ${FIELD_LABELS[key]}`}
                                >
                                  <ArrowUp className="h-4 w-4" />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="size-7"
                                  disabled={index === draft.order.length - 1}
                                  onClick={() => moveBlock(type, index, 1)}
                                  aria-label={`Turunkan blok ${FIELD_LABELS[key]}`}
                                >
                                  <ArrowDown className="h-4 w-4" />
                                </Button>
                              </li>
                            ))}
                          </ul>
                          {hidden.length > 0 && (
                            <p className="text-xs text-muted-foreground">
                              Blok {hidden.map((key) => FIELD_LABELS[key]).join(", ")} tidak
                              berlaku untuk layanan ini, jadi tidak ditampilkan di form.
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 border-t pt-4">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => resetDraft(type)}
                          disabled={update.isPending}
                        >
                          <RotateCcw className="h-4 w-4" />
                          Batalkan Perubahan
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => void handleSave(type)}
                          disabled={update.isPending}
                        >
                          {update.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Save className="h-4 w-4" />
                          )}
                          Simpan Pengaturan
                        </Button>
                      </div>
                    </TabsContent>

                    <TabsContent value="questions" className="space-y-4 pt-4">
                      <p className="text-xs text-muted-foreground">
                        Pilih pertanyaan di kiri untuk mengubah kalimat, deskripsi
                        berformat, daftar nilai yang tersedia, aturan validasi, dan
                        status wajibnya. Pertanyaan yang terkunci wajib ditandai
                        <Badge variant="outline" className="mx-1">Terkunci</Badge>
                        dan tidak bisa diubah statusnya.
                      </p>

                      <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
                        {/* Daftar pertanyaan */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold">Daftar pertanyaan</span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => addCustomQuestion(type)}
                            >
                              <Plus className="h-4 w-4" />
                              Tambah
                            </Button>
                          </div>
                          <div className="max-h-[34rem] space-y-3 overflow-y-auto rounded-lg border bg-muted/20 p-2">
                            {applicable.map((block) => {
                              const keys = keysOfBlock(block)
                              if (keys.length === 0 && block !== "custom") return null
                              return (
                                <div key={block} className="space-y-1">
                                  <div className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                    {FIELD_LABELS[block]}
                                  </div>
                                  {keys.map((key) => {
                                    const question = draft.questions[key]
                                    if (!question) return null
                                    const base = meta[key]
                                    const isActive = activeKey === key
                                    return (
                                      <button
                                        key={key}
                                        type="button"
                                        onClick={() =>
                                          setSelected((prev) => ({
                                            ...prev,
                                            [type.id]: key,
                                          }))
                                        }
                                        className={`flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-sm transition-colors ${
                                          isActive
                                            ? "border-primary bg-primary/10"
                                            : "bg-background hover:bg-muted"
                                        }`}
                                      >
                                        <span className="flex-1 truncate">
                                          {stripHtml(question.label) || "Tanpa kalimat"}
                                          {question.required && (
                                            <span className="ml-0.5 text-destructive">*</span>
                                          )}
                                        </span>
                                        {question.condition && (
                                          <Badge
                                            variant="outline"
                                            className="shrink-0 text-[10px]"
                                            title="Hanya muncul bila syaratnya terpenuhi"
                                          >
                                            Bersyarat
                                          </Badge>
                                        )}
                                        {base?.requiredLocked && (
                                          <Badge variant="outline" className="shrink-0 text-[10px]">
                                            Terkunci
                                          </Badge>
                                        )}
                                        {!question.visible && (
                                          <EyeOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                        )}
                                      </button>
                                    )
                                  })}
                                </div>
                              )
                            })}
                          </div>
                        </div>

                        {/* Editor pertanyaan terpilih */}
                        <div className="rounded-lg border bg-card p-4">
                          {activeQuestion && activeKey ? (
                            <QuestionEditor
                              idPrefix={`${type.id}-${activeKey}`}
                              question={activeQuestion}
                              locked={activeBase?.requiredLocked ?? false}
                              sources={conditionSources}
                              onChange={(patch) =>
                                patchQuestion(type, activeKey, patch)
                              }
                              onDelete={
                                activeQuestion.custom
                                  ? () => removeCustomQuestion(type, activeKey)
                                  : undefined
                              }
                            />
                          ) : (
                            <div className="py-12 text-center text-sm text-muted-foreground">
                              Pilih pertanyaan di daftar untuk mulai mengedit.
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 border-t pt-4">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => resetDraft(type)}
                          disabled={update.isPending}
                        >
                          <RotateCcw className="h-4 w-4" />
                          Batalkan Perubahan
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => void handleSave(type)}
                          disabled={update.isPending}
                        >
                          {update.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Save className="h-4 w-4" />
                          )}
                          Simpan Pengaturan
                        </Button>
                      </div>
                    </TabsContent>
                  </Tabs>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
