import { useState, useMemo } from "react"
import { useParams, useNavigate } from "react-router-dom"
import { FileText, Eye, EyeOff, ArrowLeft, CheckCircle, Lock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { usePublicTemplate } from "@/api/hooks"
import { useCreateSurat } from "@/api/hooks"
import type { LetterTemplate } from "@/api/endpoints/api.service"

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

export default function PublicLetterFormPage() {
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()

  const templateQ = usePublicTemplate(slug)
  const template: LetterTemplate | undefined = templateQ.data

  const [formData, setFormData] = useState<Record<string, string>>({})
  const [laboratoryId, setLaboratoryId] = useState("")
  const [purpose, setPurpose] = useState("")
  const [startTime, setStartTime] = useState("")
  const [endTime, setEndTime] = useState("")
  const [showPreview, setShowPreview] = useState(false)
  const [submittedId, setSubmittedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const formFields = useMemo(
    () => parseFormSchema(template?.form_schema),
    [template],
  )

  const approvalSteps = useMemo<Step[]>(
    () => parseApprovalSchema(template?.approval_flow_schema).steps,
    [template],
  )

  const createMut = useCreateSurat()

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

  const previewHtml = useMemo(() => {
    if (!template?.template_html) return ""
    const html = template.template_html
    const vars = buildDynamicData()
    return html.replace(/\{\{([^}]+)\}\}/g, (_, key) => {
      const trimmed = key.trim()
      return vars[trimmed]
        ? `<span class="bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 px-1 rounded border border-amber-300 dark:border-amber-700 font-mono text-sm">${vars[trimmed]}</span>`
        : `<span class="bg-zinc-100 dark:bg-zinc-800 text-zinc-400 px-1 rounded border border-dashed border-zinc-300 dark:border-zinc-700 font-mono text-sm">{{${key}}}</span>`
    })
  }, [template, formData, laboratoryId, purpose, startTime, endTime])

  const canSubmit = () => {
    if (!template || !laboratoryId || !purpose) return false
    return formFields
      .filter((f) => f.required)
      .every((f) => formData[f.key]?.trim())
  }

  const handleSubmit = async () => {
    if (!canSubmit() || !template) return
    setError(null)

    const startUnix = startTime ? Math.floor(new Date(startTime).getTime() / 1000) : 0
    const endUnix = endTime ? Math.floor(new Date(endTime).getTime() / 1000) : 0

    const payload = {
      template_id: template.id,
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
    } catch (e: any) {
      setError(e?.response?.data?.message ?? e?.message ?? "Gagal mengirim surat.")
    }
  }

  // ── Not found ────────────────────────────────────────────────
  if (!templateQ.isLoading && !template) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="p-8 text-center flex flex-col items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
              <FileText className="h-7 w-7 text-red-600" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Template Tidak Ditemukan
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Template dengan slug <code className="font-mono text-xs bg-zinc-100 dark:bg-zinc-800 px-1 rounded">{slug}</code> tidak ditemukan atau tidak aktif.
              </p>
            </div>
            <Button variant="outline" onClick={() => navigate("/")}>
              Kembali ke Beranda
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  // ── Loading ───────────────────────────────────────────────────
  if (templateQ.isLoading) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <p className="text-sm text-zinc-500">Memuat formulir...</p>
        </div>
      </div>
    )
  }

  // ── Success ───────────────────────────────────────────────────
  if (submittedId) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="p-8 text-center flex flex-col items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
              <CheckCircle className="h-7 w-7 text-green-600" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Surat Berhasil Diajukan!
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Pengajuan <strong>{template?.name}</strong> telah dikirim dan sedang menunggu persetujuan.
              </p>
            </div>
            <p className="text-xs text-zinc-400 font-mono">
              ID: {submittedId}
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!template) return null

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      {/* Minimal header */}
      <header className="bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 bg-primary/10 rounded-md flex items-center justify-center">
            <FileText className="h-4 w-4 text-primary" />
          </div>
          <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
            {template.name}
          </span>
          {template.category && (
            <Badge variant="outline" className="text-[10px]">{template.category}</Badge>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate("/")}
        >
          <ArrowLeft className="h-3.5 w-3.5 mr-1" />
          Beranda
        </Button>
      </header>

      <div className="max-w-2xl mx-auto px-4 py-8 flex flex-col gap-6">
        {/* Title */}
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            {template.name}
          </h1>
          {template.description && (
            <p className="mt-1 text-sm text-zinc-500">{template.description}</p>
          )}
          <p className="mt-1 text-xs text-zinc-400 font-mono">
            /letter/{slug}
          </p>
        </div>

        {/* Auth required notice */}
        <div className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/20 p-4 flex items-start gap-3">
          <Lock className="h-4 w-4 mt-0.5 text-amber-600 shrink-0" />
          <div className="text-sm text-amber-700 dark:text-amber-300">
            <strong>Pengajuan memerlukan login.</strong>{" "}
            {createMut.isError
              ? "Sesi Anda mungkin telah habis. Silakan login kembali."
              : "Anda harus login untuk mengajukan surat ini."}
          </div>
        </div>

        {/* Lab & Purpose */}
        <Card>
          <CardContent className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Informasi Peminjaman
            </h2>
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
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Waktu Mulai</label>
                <input
                  type="datetime-local"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Waktu Selesai</label>
                <input
                  type="datetime-local"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Form fields */}
        {formFields.length > 0 && (
          <Card>
            <CardContent className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Detail Tambahan
              </h2>
              {formFields.map((f) => (
                <div key={f.key}>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    {f.label}
                    {f.required && <span className="text-red-500 ml-0.5">*</span>}
                  </label>
                  {f.type === "textarea" ? (
                    <textarea
                      value={formData[f.key] ?? ""}
                      onChange={(e) => setFormData((p) => ({ ...p, [f.key]: e.target.value }))}
                      rows={3}
                      placeholder={f.placeholder}
                      className="mt-1 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                    />
                  ) : f.type === "select" ? (
                    <select
                      value={formData[f.key] ?? ""}
                      onChange={(e) => setFormData((p) => ({ ...p, [f.key]: e.target.value }))}
                      className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option value="">— Pilih —</option>
                      {(f.options ?? []).map((opt) => {
                        const [val, label] = opt.includes(":")
                          ? opt.split(":")
                          : [opt, opt]
                        return <option key={val} value={val}>{label}</option>
                      })}
                    </select>
                  ) : (
                    <Input
                      type={f.type === "datetime" ? "datetime-local" : f.type === "date" ? "date" : "text"}
                      value={formData[f.key] ?? ""}
                      onChange={(e) => setFormData((p) => ({ ...p, [f.key]: e.target.value }))}
                      placeholder={f.placeholder}
                      className="mt-1"
                    />
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Approval steps */}
        {approvalSteps.length > 0 && (
          <Card>
            <CardContent className="p-5">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-3">
                Alur Approval
              </h2>
              <div className="space-y-2">
                {approvalSteps.map((s) => (
                  <div key={s.step} className="flex items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                      {s.step}
                    </span>
                    <Badge variant="outline" className="font-mono text-[10px]">{s.role}</Badge>
                    <span className="text-xs text-zinc-600 dark:text-zinc-400">{s.label}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Preview toggle */}
        <div className="flex justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowPreview(!showPreview)}
          >
            {showPreview ? <EyeOff className="h-3.5 w-3.5 mr-1" /> : <Eye className="h-3.5 w-3.5 mr-1" />}
            {showPreview ? "Sembunyikan Preview" : "Preview Surat"}
          </Button>
        </div>

        {/* Preview */}
        {showPreview && (
          <Card>
            <CardContent className="p-5">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-3">
                Preview Surat
              </h2>
              <div
                className="prose prose-sm dark:prose-invert max-w-none"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            </CardContent>
          </Card>
        )}

        {/* Error */}
        {error && (
          <div className="rounded-md border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 p-4 text-sm text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        {/* Submit */}
        <div className="flex justify-end gap-3 pb-4">
          <Button variant="outline" onClick={() => navigate("/")}>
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
    </div>
  )
}
