import { useState, useEffect, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import { FileText, Eye, ArrowLeft, CheckCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import {
  useLetterTemplates,
  useCreateSurat,
  useMe,
} from "@/api/hooks"
import type { LetterTemplate, SuratPeminjaman } from "@/api/endpoints/api.service"

interface FormField {
  key: string
  label: string
  type: "text" | "textarea" | "datetime" | "date" | "select" | "checkbox"
  required?: boolean
  source?: string
  options?: string[]
  placeholder?: string
}

function parseFormSchema(raw?: string | null): FormField[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return parsed.fields ?? []
  } catch {
    return []
  }
}

function parseApprovalSchema(raw?: string | null): { steps: { step: number; role: string; label: string }[] } {
  if (!raw) return { steps: [] }
  try {
    return JSON.parse(raw)
  } catch {
    return { steps: [] }
  }
}

interface Step {
  step: number
  role: string
  label: string
}

// Render template HTML with variable placeholders replaced
function renderPreview(html: string | undefined | null, dynamicData: Record<string, string>, sampleData: Record<string, string> = {}): string {
  if (!html) return ""
  const merged = { ...sampleData, ...dynamicData }
  return html.replace(/\{\{([^}]+)\}\}/g, (_, key) => {
    const trimmed = key.trim()
    return merged[trimmed]
      ? `<span class="bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 px-1 rounded border border-amber-300 dark:border-amber-700 font-mono text-sm">${merged[trimmed]}</span>`
      : `<span class="bg-zinc-100 dark:bg-zinc-800 text-zinc-400 px-1 rounded border border-dashed border-zinc-300 dark:border-zinc-700 font-mono text-sm">{{${key}}}</span>`
  })
}

export default function CreateSuratPage() {
  const navigate = useNavigate()
  const { data: meData } = useMe()

  // Step 1: select template
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null)
  // Step 2: fill form
  const [formData, setFormData] = useState<Record<string, string>>({})
  // Step 3: fill lab/purpose
  const [laboratoryId, setLaboratoryId] = useState("")
  const [purpose, setPurpose] = useState("")
  const [startTime, setStartTime] = useState("")
  const [endTime, setEndTime] = useState("")
  const [showPreview, setShowPreview] = useState(false)
  const [submittedId, setSubmittedId] = useState<string | null>(null)

  const templatesQ = useLetterTemplates({ page: 1, page_size: 50, is_active: "true" })
  const templates: LetterTemplate[] = templatesQ.data?.data ?? []

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId],
  )

  const formFields = useMemo(
    () => parseFormSchema(selectedTemplate?.form_schema),
    [selectedTemplate],
  )

  const approvalSteps = useMemo<Step[]>(
    () => parseApprovalSchema(selectedTemplate?.approval_flow_schema).steps,
    [selectedTemplate],
  )

  const createMut = useCreateSurat()

  // Reset form when template changes
  useEffect(() => {
    setFormData({})
    setLaboratoryId("")
    setPurpose("")
    setStartTime("")
    setEndTime("")
    setShowPreview(false)
  }, [selectedTemplateId])

  const buildDynamicData = (): Record<string, string> => {
    const result: Record<string, string> = {}
    for (const [key, value] of Object.entries(formData)) {
      if (value) result[key] = value
    }
    result["laboratory_id"] = laboratoryId
    result["purpose"] = purpose
    if (startTime) result["start_time"] = startTime
    if (endTime) result["end_time"] = endTime
    return result
  }

  const getSampleData = (): Record<string, string> => ({
    "user.full_name": meData?.user.full_name ?? "[Nama User]",
    "user.email": meData?.user.email ?? "[Email]",
    "surat.purpose": purpose || "[Keperluan]",
    "surat.start_time": startTime
      ? new Date(startTime).toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short" })
      : "[Waktu Mulai]",
    "surat.end_time": endTime
      ? new Date(endTime).toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short" })
      : "[Waktu Selesai]",
    "surat.created_at": new Date().toLocaleDateString("id-ID", { dateStyle: "long" }),
  })

  const previewHtml = useMemo(() => {
    if (!selectedTemplate) return ""
    return renderPreview(
      selectedTemplate.template_html,
      buildDynamicData(),
      getSampleData(),
    )
  }, [selectedTemplate, formData, laboratoryId, purpose, startTime, endTime, meData])

  const canSubmit = () => {
    if (!selectedTemplate || !laboratoryId || !purpose) return false
    return formFields
      .filter((f) => f.required)
      .every((f) => formData[f.key]?.trim())
  }

  const handleSubmit = async () => {
    if (!canSubmit() || !selectedTemplateId) return
    const userId = meData?.user.id
    if (!userId) {
      alert("Tidak dapat mendapatkan informasi user. Silakan login ulang.")
      return
    }

    const startUnix = startTime ? Math.floor(new Date(startTime).getTime() / 1000) : 0
    const endUnix = endTime ? Math.floor(new Date(endTime).getTime() / 1000) : 0

    const payload: Omit<SuratPeminjaman, "id"> = {
      user_id: userId,
      template_id: selectedTemplateId,
      laboratory_id: laboratoryId,
      purpose,
      start_time: startUnix,
      end_time: endUnix,
      dynamic_data: JSON.stringify(buildDynamicData()),
      status: "PENDING",
    }

    try {
      const result = await createMut.mutateAsync(payload)
      setSubmittedId(result.id)
    } catch (e) {
      console.error("Failed to create surat:", e)
    }
  }

  // ── Submitted success screen ───────────────────────────────
  if (submittedId) {
    return (
      <div className="flex flex-col items-center justify-center min-h-96 gap-6 py-12">
        <div className="flex flex-col items-center gap-4 text-center max-w-sm">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
            <CheckCircle className="h-8 w-8 text-green-600" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
              Surat Berhasil Diajukan
            </h2>
            <p className="mt-2 text-sm text-zinc-500">
              Pengajuan surat <strong>{selectedTemplate?.name}</strong> berhasil
              dikirim. Surat akan diproses sesuai alur approval.
            </p>
          </div>
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => navigate("/surat")}>
              Lihat Daftar Surat
            </Button>
            <Button onClick={() => navigate(0)}>
              Ajukan Surat Lagi
            </Button>
          </div>
        </div>
      </div>
    )
  }

  // ── Template selection ─────────────────────────────────────
  if (!selectedTemplateId) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          breadcrumbs={[
            { label: "One Gate", href: "/dashboard" },
            { label: "Surat", href: "/surat" },
            { label: "Ajukan Surat" },
          ]}
          title="Ajukan Surat"
          description="Pilih jenis surat yang ingin diajukan. Setiap surat memiliki alur approval yang berbeda."
        />

        {templatesQ.isLoading && (
          <p className="text-sm text-zinc-500">Memuat template...</p>
        )}

        {!templatesQ.isLoading && templates.length === 0 && (
          <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-8 text-center">
            <p className="text-sm text-zinc-500">
              Belum ada template surat aktif.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((t) => {
            const steps = parseApprovalSchema(t.approval_flow_schema).steps
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTemplateId(t.id)}
                className="flex flex-col gap-3 p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 hover:border-primary/50 hover:bg-primary/5 transition-all text-left group"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <FileText className="h-5 w-5" />
                  </div>
                  {t.category && (
                    <Badge variant="outline" className="text-[10px]">
                      {t.category}
                    </Badge>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-primary transition-colors">
                    {t.name}
                  </p>
                  <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                    /letter/{t.slug}
                  </p>
                </div>
                {steps.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {steps.slice(0, 3).map((s) => (
                      <Badge key={s.step} variant="secondary" className="text-[10px] font-normal">
                        {s.role}
                      </Badge>
                    ))}
                    {steps.length > 3 && (
                      <Badge variant="secondary" className="text-[10px] font-normal">
                        +{steps.length - 3}
                      </Badge>
                    )}
                  </div>
                )}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  // ── Form filling ──────────────────────────────────────────
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Surat", href: "/surat" },
          { label: "Ajukan Surat" },
          { label: selectedTemplate?.name ?? "—" },
        ]}
        title={selectedTemplate?.name ?? "Formulir Surat"}
        description={selectedTemplate?.category ? `Kategori: ${selectedTemplate.category}` : undefined}
      />

      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setSelectedTemplateId(null)}
        >
          <ArrowLeft className="h-3.5 w-3.5 mr-1" />
          Ganti Template
        </Button>
        <Button
          variant={showPreview ? "default" : "outline"}
          size="sm"
          onClick={() => setShowPreview(!showPreview)}
        >
          <Eye className="h-3.5 w-3.5 mr-1" />
          {showPreview ? "Sembunyikan Preview" : "Preview Surat"}
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Form */}
        <div className="flex flex-col gap-5">
          {/* Lab & Purpose */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Informasi Peminjaman
            </h3>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Laboratorium *
              </label>
              <select
                value={laboratoryId}
                onChange={(e) => setLaboratoryId(e.target.value)}
                required
                className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="">— Pilih Laboratorium —</option>
                <option value="placeholder-lab">Lab Komputer 1 (Demo)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Keperluan *
              </label>
              <textarea
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                rows={3}
                required
                placeholder="Jelaskan keperluan peminjaman..."
                className="mt-1 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-primary resize-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Waktu Mulai
                </label>
                <input
                  type="datetime-local"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Waktu Selesai
                </label>
                <input
                  type="datetime-local"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>
          </div>

          {/* Form fields from template */}
          {formFields.length > 0 && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-5 space-y-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Detail Tambahan
              </h3>
              {formFields.map((f) => (
                <div key={f.key}>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    {f.label}
                    {f.required && <span className="text-red-500 ml-0.5">*</span>}
                  </label>
                  {f.type === "textarea" ? (
                    <textarea
                      value={formData[f.key] ?? ""}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, [f.key]: e.target.value }))
                      }
                      rows={3}
                      placeholder={f.placeholder}
                      className="mt-1 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                    />
                  ) : f.type === "select" ? (
                    <select
                      value={formData[f.key] ?? ""}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, [f.key]: e.target.value }))
                      }
                      className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option value="">— Pilih —</option>
                      {(f.options ?? []).map((opt) => {
                        const [val, label] = opt.includes(":")
                          ? opt.split(":")
                          : [opt, opt]
                        return (
                          <option key={val} value={val}>
                            {label}
                          </option>
                        )
                      })}
                    </select>
                  ) : (
                    <Input
                      type={f.type === "datetime" ? "datetime-local" : f.type === "date" ? "date" : "text"}
                      value={formData[f.key] ?? ""}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, [f.key]: e.target.value }))
                      }
                      placeholder={f.placeholder}
                      className="mt-1"
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Approval steps info */}
          {approvalSteps.length > 0 && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/20 p-5">
              <h3 className="text-sm font-semibold text-blue-700 dark:text-blue-400 mb-3">
                Alur Approval
              </h3>
              <div className="space-y-2">
                {approvalSteps.map((s, i) => (
                  <div key={s.step} className="flex items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white text-[10px] font-bold">
                      {s.step}
                    </span>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {s.role}
                    </Badge>
                    <span className="text-xs text-zinc-600 dark:text-zinc-400">
                      {s.label}
                    </span>
                    {i < approvalSteps.length - 1 && (
                      <div className="absolute left-5 top-full h-2 w-px bg-blue-300 dark:bg-blue-700" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Submit */}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setSelectedTemplateId(null)}>
              Batal
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={!canSubmit() || createMut.isPending}
            >
              {createMut.isPending ? "Mengirim..." : "Ajukan Surat"}
            </Button>
          </div>
        </div>

        {/* Right: Preview */}
        {showPreview && selectedTemplate && (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-5">
            <div className="flex items-center gap-2 mb-4">
              <Eye className="h-4 w-4 text-zinc-400" />
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Preview Surat
              </h3>
            </div>
            <div
              className="prose prose-sm dark:prose-invert max-w-none"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </div>
        )}
      </div>
    </div>
  )
}
