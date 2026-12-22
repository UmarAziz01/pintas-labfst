import { Fragment, useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import {
  BadgeCheck,
  Ban,
  ChevronRight,
  Download,
  Eye,
  FileText,
  LayoutTemplate,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
} from "lucide-react"
import { PageHeader } from "@/components/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import { useDebouncedValue } from "@/hooks/useDebouncedValue"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import { formatDateTime } from "@/lib/format"
import {
  LETTER_STATUS_LABEL,
  LETTER_STATUS_OPTIONS,
  LETTERHEAD_LEVEL_LABEL,
  LETTERHEAD_LEVEL_OPTIONS,
  NUMBER_PATTERN_VARIABLES,
  RESET_POLICY_LABEL,
  RESET_POLICY_OPTIONS,
  RESEARCH_OUTPUT_TYPE_LABEL,
  RESEARCH_OUTPUT_TYPE_OPTIONS,
  normalizeLetterFormSchema,
  useAddLetterAttachment,
  useCheckClearance,
  useCreateLetter,
  useCreateLetterType,
  useCreateLetterTypeVersion,
  useCreateLetterhead,
  useCreateNumberFormat,
  useCreateResearchOutput,
  useCreateSampleSubmission,
  useDeleteLetter,
  useDeleteLetterAttachment,
  useDeleteLetterhead,
  useDeleteLetterType,
  useDeleteNumberFormat,
  useDeleteResearchOutput,
  useDeleteSampleSubmission,
  useIssueClearanceLetter,
  useIssueLetter,
  useLetter,
  useLetterDownloadUrl,
  useLetterPreviewPdfUrl,
  useLetterTypeVersions,
  useLetterTypes,
  useLetterTypeOverview,
  useLetterTypeVersion,
  useLetterheads,
  useLetters,
  useNumberFormats,
  usePreviewLetterPdf,
  usePreviewNumberFormat,
  usePublishLetterTypeVersion,
  useResearchOutputs,
  useRevokeLetter,
  useSampleSubmissions,
  useSaveLetterAsTemplate,
  useUpdateLetter,
  useUpdateLetterType,
  useUpdateLetterhead,
  useUpdateNumberFormat,
  useUpdateLetterTypeVersion,
  useVerifyResearchOutput,
  type Letter,
  type LetterFormField,
  type LetterStatus,
  type LetterType,
  type LetterTypeVersion,
  type LetterheadLevel,
  type ResetPolicy,
  type ResearchOutputType,
  type SavedLetterTemplate,
} from "@/features/letters/api/useLetters"
import {
  useServiceRequests,
  type ServiceRequest,
} from "@/features/service-requests/api/useServiceRequests"
import {
  SignatureSlotsField,
  type SignatureSlotValue,
} from "@/features/letters/components/SignatureSlotsField"
import { LetterTemplateDialog } from "@/features/letters/components/LetterTemplateDialog"
import { cn } from "@/lib/utils"

// ------------------------------------------------------------- utilitas

/** Ubah nilai `body_data` menjadi teks yang aman ditampilkan. */
function textValue(value: unknown): string {
  if (value === null || value === undefined) return "—"
  if (typeof value === "string") return value || "—"
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

/** Pengirim surat — dari `body_data`, penerima, atau penerbit. */
function letterSender(letter: Letter): string {
  const body = letter.body_data ?? {}
  const candidate =
    body.applicant_name ?? body.nama_pemohon ?? body.pengirim ?? body.sender
  if (typeof candidate === "string" && candidate.trim()) return candidate
  const recipient = letter.recipients?.[0]
  if (typeof recipient === "string" && recipient.trim()) return recipient
  if (recipient && typeof recipient === "object") {
    const rec = recipient as Record<string, unknown>
    const name = rec.name ?? rec.nama ?? rec.institution
    if (typeof name === "string" && name.trim()) return name
  }
  return letter.issued_by ? "Penerbit internal" : "—"
}

function statusBadgeVariant(status: LetterStatus): "default" | "secondary" | "destructive" | "outline" {
  if (status === "issued") return "default"
  if (status === "revoked") return "destructive"
  if (status === "draft") return "outline"
  return "secondary"
}

function formatTimestamp(value: string | null): string {
  if (!value) return "—"
  return formatDateTime(value)
}

// ------------------------------------------------------ form dinamis

interface DynamicFormProps {
  fields: LetterFormField[]
  values: Record<string, string>
  onChange: (key: string, value: string) => void
}

/**
 * Render kontrol formulir dinamis dari `form_schema` versi template surat.
 * Tipe kontrol: string/text/number/date/select/textarea.
 */
function DynamicFormFields({ fields, values, onChange }: DynamicFormProps) {
  if (fields.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        Template ini belum memiliki field formulir. Isi subjek saja sudah cukup untuk
        membuat draf.
      </p>
    )
  }
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {fields.map((field) => {
        const value = values[field.key] ?? ""
        const id = `letter-field-${field.key}`
        return (
          <div
            key={field.key}
            className={field.type === "textarea" ? "md:col-span-2" : "space-y-1.5"}
          >
            <Label htmlFor={id}>
              {field.label}
              {field.required ? (
                <span className="ml-0.5 text-destructive">*</span>
              ) : null}
            </Label>
            {field.type === "textarea" ? (
              <Textarea
                id={id}
                value={value}
                rows={4}
                placeholder={field.placeholder}
                onChange={(e) => onChange(field.key, e.target.value)}
              />
            ) : field.type === "select" ? (
              <OptionSelect
                id={id}
                value={value}
                onChange={(v) => onChange(field.key, v)}
                options={[
                  { value: "", label: field.placeholder ?? "Pilih…" },
                  ...field.options,
                ]}
              />
            ) : (
              <Input
                id={id}
                type={
                  field.type === "number"
                    ? "number"
                    : field.type === "date"
                      ? "date"
                      : "text"
                }
                value={value}
                placeholder={field.placeholder}
                onChange={(e) => onChange(field.key, e.target.value)}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * Isi form awal untuk sebuah versi template.
 *
 * Nilai yang tersimpan pada surat dipakai utuh; field yang belum terisi tapi
 * punya nilai awal pada template (hasil "simpan sebagai template") memakai
 * nilai awal itu.
 */
function initialBodyData(
  fields: LetterFormField[],
  existing?: Record<string, unknown>,
): Record<string, string> {
  const values: Record<string, string> = {}
  for (const [key, value] of Object.entries(existing ?? {})) {
    if (key === "signatures") continue
    values[key] = value === null || value === undefined ? "" : String(value)
  }
  for (const field of fields) {
    if (values[field.key] === undefined && field.default !== undefined) {
      values[field.key] = field.default
    }
  }
  return values
}

/**
 * Bentuk payload tanda tangan untuk dikirim ke backend.
 *
 * Hanya slot yang profilnya sudah dipilih yang dikirim. Field `owner_user_id`
 * ikut disimpan supaya pilihan penanda tangan tetap bisa dipulihkan saat surat
 * dibuka lagi untuk disunting.
 */
function buildSignaturePayload(
  signatures: Record<string, SignatureSlotValue>,
): Record<string, SignatureSlotValue> | undefined {
  const result: Record<string, SignatureSlotValue> = {}
  for (const [slot, value] of Object.entries(signatures)) {
    if (!value.profile_id) continue
    result[slot] = {
      profile_id: value.profile_id,
      mode: value.mode ?? "image",
      ...(value.owner_user_id ? { owner_user_id: value.owner_user_id } : {}),
    }
  }
  return Object.keys(result).length > 0 ? result : undefined
}

/** Slot tanda tangan pada versi template: `{"TTD Dosen": "dosen"}`. */
function signatureSlotsOf(version?: {
  docx_mappings?: { signatures?: Record<string, string> } | null
} | null): Record<string, string> {
  return version?.docx_mappings?.signatures ?? {}
}

/**
 * Ambil pilihan tanda tangan yang tersimpan pada `body_data`.
 *
 * Nilai `signatures` berupa objek, jadi tidak bisa ikut diubah `initialBodyData`
 * yang mengubah semua nilai menjadi teks.
 */
function initialSignatureSlots(
  existing?: Record<string, unknown>,
): Record<string, SignatureSlotValue> {
  const raw = existing?.signatures
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  const result: Record<string, SignatureSlotValue> = {}
  for (const [slot, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue
    const entry = value as Record<string, unknown>
    result[slot] = {
      profile_id: typeof entry.profile_id === "string" ? entry.profile_id : undefined,
      mode: entry.mode === "qr" ? "qr" : entry.mode === "image" ? "image" : undefined,
      owner_user_id:
        typeof entry.owner_user_id === "string" ? entry.owner_user_id : undefined,
    }
  }
  return result
}

/** Samakan nama field dengan pola sederhana supaya isian pengajuan cocok. */
function normalizeFieldKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "")
}

/**
 * Isi form surat dari data pengajuan layanan.
 *
 * Pencocokan dibuat per-fields dan cukup spesifik: nama field pada template
 * DOCX venting berbeda-beda, misalnya "Nama Pemohon" atau "Applicant Name".
 * Field yang tidak ada padanan data pengajuan (misalnya dosen pembimbing)
 * sengaja dikosongkan agar tidak terisi nilai yang menyesatkan.
 */
function prefillFromRequest(
  request: ServiceRequest,
  fields: LetterFormField[],
): Record<string, string> {
  const values: Record<string, string> = {}
  for (const field of fields) {
    const key = normalizeFieldKey(field.key)
    let value = ""

    if (key.includes("nim") || key.includes("nid") || key.includes("nomorinduk")) {
      value = request.applicant_id ?? ""
    } else if (key.includes("judul") || key.includes("title")) {
      value = request.title ?? ""
    } else if (
      (key.includes("nama") || key.includes("name") || key.includes("pemohon")) &&
      !key.includes("dosen") &&
      !key.includes("pembimbing") &&
      !key.includes("laboratorium")
    ) {
      value = request.applicant_name ?? ""
    } else if (
      key.includes("laboratorium") ||
      key.includes("lab") ||
      key.includes("ruang") ||
      key.includes("room")
    ) {
      value = request.room_name ?? ""
    } else if (key.includes("email")) {
      value = request.applicant_email ?? ""
    } else if (
      key.includes("telepon") ||
      key.includes("ponsel") ||
      key.includes("handphone") ||
      key.includes("nohp") ||
      key.includes("hp")
    ) {
      value = request.applicant_phone ?? ""
    } else if (
      key.includes("mulai") ||
      key.includes("start") ||
      key.includes("tanggal")
    ) {
      value = request.scheduled_date ?? ""
    } else if (
      key.includes("prodi") ||
      key.includes("programstudi") ||
      key.includes("jurusan")
    ) {
      value = request.applicant_org ?? ""
    }

    if (value) values[field.key] = value
  }
  return values
}

/**
 * Pemilih pengajuan layanan asal surat.
 *
 * Surat yang berasal dari pengajuan otomatis disimpan ke folder layanan
 * terkait, jadi pem Linking di sini menentukan ke mana arsipnya berakhir.
 */
function ServiceRequestPicker({
  value,
  onChange,
  onSelect,
}: {
  value: string
  onChange: (id: string) => void
  onSelect?: (request: ServiceRequest | null) => void
}) {
  const [search, setSearch] = useState("")
  const debouncedSearch = useDebouncedValue(search, 350)
  const requestsQ = useServiceRequests({
    perPage: 50,
    search: debouncedSearch || undefined,
  })
  const requests = useMemo(() => requestsQ.data?.items ?? [], [requestsQ.data])

  const options = useMemo(
    () => [
      { value: "", label: "Tanpa pengajuan layanan" },
      ...requests.map((r) => ({
        value: r.id,
        label: `${r.ticket_code} — ${r.service_label}`,
        description: `${r.applicant_name} · ${r.title}`,
      })),
    ],
    [requests],
  )

  if (requestsQ.isError) return null

  return (
    <div className="space-y-1.5">
      <Label htmlFor="letter-service-request-search">Cari Pengajuan Layanan</Label>
      <Input
        id="letter-service-request-search"
        value={search}
        placeholder="Nomor tiket, nama pemohon, atau judul..."
        onChange={(e) => setSearch(e.target.value)}
      />
      <Label htmlFor="letter-service-request">Pengajuan Layanan</Label>
      <OptionSelect
        id="letter-service-request"
        value={value}
        onChange={(id) => {
          onChange(id)
          onSelect?.(requests.find((r) => r.id === id) ?? null)
        }}
        options={options}
        placeholder="Tanpa pengajuan layanan"
      />
      <p className="text-xs text-muted-foreground">
        Surat dari pengajuan otomatis disimpan ke folder layanan terkait.
      </p>
    </div>
  )
}

/** Dialog pratinjau PDF surat (berkas sementara, tidak disimpan ke storage). */
function LetterPreviewDialog({
  url,
  onClose,
}: {
  url: string | null
  onClose: () => void
}) {
  return (
    <Dialog open={Boolean(url)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Pratinjau Surat</DialogTitle>
          <DialogDescription>
            Pratinjau ini hanya dibuat di peramban dan belum tersimpan di penyimpanan.
          </DialogDescription>
        </DialogHeader>
        {url ? (
          <iframe
            title="Pratinjau surat"
            src={url}
            className="h-[70vh] w-full rounded border"
          />
        ) : null}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => url && window.open(url, "_blank", "noopener")}
          >
            <Download className="h-4 w-4" />
            Buka di Tab Baru
          </Button>
          <Button onClick={onClose}>Tutup</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ============================================================ LIST PAGE

type ListTab = "letters" | "research" | "samples"

export function LettersListPage() {
  useDocumentTitle("Daftar Persuratan")

  const [tab, setTab] = useState<ListTab>("letters")
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState<LetterStatus | "">("")
  const [letterTypeId, setLetterTypeId] = useState("")
  const [activeLetterId, setActiveLetterId] = useState<string | null>(null)
  const [revokeReason, setRevokeReason] = useState("")
  const [revokeOpen, setRevokeOpen] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  const debouncedSearch = useDebouncedValue(search, 350)

  const lettersQ = useLetters({
    status: status || null,
    letterTypeId: letterTypeId || null,
    search: debouncedSearch || undefined,
    perPage: 50,
  })
  const typesQ = useLetterTypes()
  const researchQ = useResearchOutputs({ perPage: 50 })
  const samplesQ = useSampleSubmissions({ perPage: 50 })

  const issueLetter = useIssueLetter()
  const revokeLetter = useRevokeLetter()
  const deleteLetter = useDeleteLetter()
  const downloadUrl = useLetterDownloadUrl()
  const deleteAttachment = useDeleteLetterAttachment()
  const verifyOutput = useVerifyResearchOutput()
  const deleteOutput = useDeleteResearchOutput()
  const createOutput = useCreateResearchOutput()
  const createSample = useCreateSampleSubmission()
  const deleteSample = useDeleteSampleSubmission()
  const previewPdf = usePreviewLetterPdf()

  const letters = lettersQ.data?.items ?? []
  const researchOutputs = researchQ.data?.items ?? []
  const samples = samplesQ.data?.items ?? []
  const letterTypes = useMemo(() => typesQ.data ?? [], [typesQ.data])

  const typeOptions = useMemo(
    () => [
      { value: "", label: "Semua Jenis Surat" },
      ...letterTypes.map((t) => ({ value: t.id, label: `${t.code} — ${t.name}` })),
    ],
    [letterTypes],
  )

  const statusOptions = useMemo(
    () => [
      { value: "", label: "Semua Status" },
      ...LETTER_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
    ],
    [],
  )

  const resetFilters = () => {
    setSearch("")
    setStatus("")
    setLetterTypeId("")
  }

  const handleDownload = async (letter: Letter) => {
    if (!letter.pdf_object_id) return
    const result = await downloadUrl.mutateAsync(letter.pdf_object_id)
    window.open(result.url, "_blank", "noopener,noreferrer")
  }

  const handlePreview = async (letter: Letter) => {
    const blob = await previewPdf.mutateAsync({ id: letter.id })
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(URL.createObjectURL(blob))
  }

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(null)
  }

  const tabs: { key: ListTab; label: string; count: number }[] = [
    { key: "letters", label: "Surat", count: lettersQ.data?.meta?.total ?? letters.length },
    {
      key: "research",
      label: "Luaran Penelitian",
      count: researchQ.data?.meta?.total ?? researchOutputs.length,
    },
    {
      key: "samples",
      label: "Penerimaan Sampel",
      count: samplesQ.data?.meta?.total ?? samples.length,
    },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <PageHeader
          breadcrumbs={[{ label: "Persuratan" }, { label: "Daftar Surat" }]}
          title="Persuratan Laboratorium"
          subtitle="Kelola pengajuan surat izin penelitian, praktikum, lembur, bebas lab, dan Form F-06."
          // icon={FileText}
        />
        <Button render={<Link to="/letters/new" />}>
          <Plus className="h-4 w-4" />
          Ajukan Surat Baru
        </Button>
      </div>

      <div className="overflow-x-auto border-b">
        <div className="flex min-w-max items-center gap-1 pb-px">
          {tabs.map((t) => {
            const active = tab === t.key
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`flex cursor-pointer items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-emerald-700 text-emerald-900"
                    : "border-transparent text-muted-foreground hover:border-zinc-300 hover:text-foreground"
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                    active ? "bg-emerald-700 text-white" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {t.count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {tab === "letters" && (
        <>
          <div className="rounded-xl border bg-card p-3.5">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
              <div className="relative lg:col-span-6">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nomor surat, subjek, atau isi surat..."
                  className="pl-9"
                  aria-label="Cari surat"
                />
              </div>
              <div className="lg:col-span-3">
                <OptionSelect
                  value={status}
                  onChange={(v) => setStatus(v as LetterStatus | "")}
                  options={statusOptions}
                  aria-label="Filter status surat"
                />
              </div>
              <div className="lg:col-span-2">
                <OptionSelect
                  value={letterTypeId}
                  onChange={setLetterTypeId}
                  options={typeOptions}
                  aria-label="Filter jenis surat"
                />
              </div>
              <div className="flex items-center lg:col-span-1">
                <Button
                  variant="outline"
                  size="icon-sm"
                  onClick={resetFilters}
                  title="Reset filter"
                  aria-label="Reset filter"
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border bg-card">
            {lettersQ.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memuat daftar surat...
              </div>
            ) : letters.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Belum ada surat yang cocok dengan filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-3">Nomor Surat</th>
                      <th className="px-4 py-3">Jenis</th>
                      <th className="px-4 py-3">Subjek</th>
                      <th className="px-4 py-3">Pengirim</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Tanggal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {letters.map((letter) => (
                      <tr
                        key={letter.id}
                        className="cursor-pointer border-b last:border-0 hover:bg-muted/40"
                        onClick={() => setActiveLetterId(letter.id)}
                      >
                        <td className="px-4 py-3 font-mono text-xs">
                          {letter.letter_no ?? "— (draf)"}
                        </td>
                        <td className="px-4 py-3">
                          {letterTypes.find((t) => t.id === letter.letter_type_id)?.code ??
                            letter.doc_code ??
                            "—"}
                        </td>
                        <td className="px-4 py-3">{letter.subject ?? "—"}</td>
                        <td className="px-4 py-3">{letterSender(letter)}</td>
                        <td className="px-4 py-3">
                          <Badge variant={statusBadgeVariant(letter.status)}>
                            {LETTER_STATUS_LABEL[letter.status] ?? letter.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {formatTimestamp(letter.issued_at ?? letter.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {tab === "research" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Luaran Penelitian</CardTitle>
            <CardDescription>
              Luaran yang sudah diverifikasi menjadi prasyarat penerbitan Surat Bebas
              Tanggungan Lab.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ResearchOutputForm
              onSubmit={(payload) => createOutput.mutate(payload)}
              pending={createOutput.isPending}
            />
            <Separator className="my-4" />
            {researchQ.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memuat luaran penelitian...
              </div>
            ) : researchOutputs.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Belum ada luaran penelitian tercatat.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[44rem] text-sm">
                  <thead className="bg-muted/50">
                    <tr className="text-left">
                      <th className="px-3 py-2 font-medium">Pemohon</th>
                      <th className="px-3 py-2 font-medium">Judul</th>
                      <th className="px-3 py-2 font-medium">Jenis</th>
                      <th className="px-3 py-2 font-medium">Verifikasi</th>
                      <th className="px-3 py-2 text-right font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {researchOutputs.map((output) => (
                      <tr key={output.id} className="border-t">
                        <td className="px-3 py-2">
                          <div>{output.applicant_name}</div>
                          <div className="text-xs text-muted-foreground">
                            {output.applicant_id ?? "—"}
                          </div>
                        </td>
                        <td className="px-3 py-2">{output.title}</td>
                        <td className="px-3 py-2 text-xs">
                          {RESEARCH_OUTPUT_TYPE_LABEL[output.output_type] ??
                            output.output_type}
                        </td>
                        <td className="px-3 py-2">
                          {output.verified ? (
                            <Badge className="bg-emerald-700 text-white">Terverifikasi</Badge>
                          ) : (
                            <Badge variant="outline">Belum</Badge>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant={output.verified ? "outline" : "default"}
                              onClick={() =>
                                verifyOutput.mutate({
                                  id: output.id,
                                  verified: !output.verified,
                                })
                              }
                              disabled={verifyOutput.isPending}
                            >
                              <BadgeCheck className="h-4 w-4" />
                              {output.verified ? "Batalkan" : "Verifikasi"}
                            </Button>
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              title="Hapus luaran"
                              aria-label="Hapus luaran"
                              onClick={() => deleteOutput.mutate(output.id)}
                              disabled={deleteOutput.isPending}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "samples" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Penerimaan Sampel (Form F-06)</CardTitle>
            <CardDescription>
              Catat sampel yang diterima laboratorium beserta kondisinya.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SampleSubmissionForm
              onSubmit={(payload) => createSample.mutate(payload)}
              pending={createSample.isPending}
            />
            <Separator className="my-4" />
            {samplesQ.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memuat penerimaan sampel...
              </div>
            ) : samples.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Belum ada penerimaan sampel.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[44rem] text-sm">
                  <thead className="bg-muted/50">
                    <tr className="text-left">
                      <th className="px-3 py-2 font-medium">Pemohon</th>
                      <th className="px-3 py-2 font-medium">Deskripsi Sampel</th>
                      <th className="px-3 py-2 font-medium">Jumlah</th>
                      <th className="px-3 py-2 font-medium">Diterima</th>
                      <th className="px-3 py-2 text-right font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {samples.map((sample) => (
                      <tr key={sample.id} className="border-t">
                        <td className="px-3 py-2">
                          <div>{sample.applicant_name}</div>
                          <div className="text-xs text-muted-foreground">
                            {sample.applicant_id ?? "—"}
                          </div>
                        </td>
                        <td className="px-3 py-2">{sample.sample_description}</td>
                        <td className="px-3 py-2 text-xs">
                          {sample.quantity} {sample.unit}
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {formatTimestamp(sample.received_at ?? sample.created_at)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end">
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              title="Hapus penerimaan sampel"
                              aria-label="Hapus penerimaan sampel"
                              onClick={() => deleteSample.mutate(sample.id)}
                              disabled={deleteSample.isPending}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <LetterDetailDrawer
        letterId={activeLetterId}
        onClose={() => setActiveLetterId(null)}
        onIssue={(id) => issueLetter.mutate({ id })}
        onRevoke={(id, reason) =>
          revokeLetter.mutate({ id, reason }, { onSuccess: () => setRevokeOpen(false) })
        }
        onDelete={(id) =>
          deleteLetter.mutate(id, { onSuccess: () => setActiveLetterId(null) })
        }
        onDownload={handleDownload}
        onDeleteAttachment={(letterId, attachmentId) =>
          deleteAttachment.mutate({ letterId, attachmentId })
        }
        onPreview={(letter) => void handlePreview(letter)}
        issuePending={issueLetter.isPending}
        revokePending={revokeLetter.isPending}
        deletePending={deleteLetter.isPending}
        previewPending={previewPdf.isPending}
      />

      <LetterPreviewDialog url={previewUrl} onClose={closePreview} />

      <Dialog open={revokeOpen} onOpenChange={setRevokeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="mt-1">Alasan pencabutan</DialogTitle>
            <DialogDescription>
              Alasan wajib diisi dan akan tersimpan pada riwayat surat.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={4}
            value={revokeReason}
            placeholder="Contoh: Nomor surat salah cetak..."
            onChange={(e) => setRevokeReason(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevokeOpen(false)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={!revokeReason.trim() || revokeLetter.isPending}
              onClick={() => {
                const letter = letters.find((l) => l.id === activeLetterId)
                if (letter) revokeLetter.mutate({ id: letter.id, reason: revokeReason })
              }}
            >
              <Ban className="h-4 w-4" />
              Cabut Surat
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ------------------------------------------------- detail surat (drawer)

interface LetterDetailDrawerProps {
  letterId: string | null
  onClose: () => void
  onIssue: (id: string) => void
  onRevoke: (id: string, reason: string) => void
  onDelete: (id: string) => void
  onDownload: (letter: Letter) => void
  onDeleteAttachment: (letterId: string, attachmentId: string) => void
  onPreview: (letter: Letter) => void
  issuePending: boolean
  revokePending: boolean
  deletePending: boolean
  previewPending: boolean
}

function LetterDetailDrawer({
  letterId,
  onClose,
  onIssue,
  onRevoke,
  onDelete,
  onDownload,
  onDeleteAttachment,
  onPreview,
  issuePending,
  revokePending,
  deletePending,
  previewPending,
}: LetterDetailDrawerProps) {
  const letterQ = useLetter(letterId)
  const addAttachment = useAddLetterAttachment()
  const letter = letterQ.data
  const previewPdfQ = useLetterPreviewPdfUrl(letter?.id ?? null, Boolean(letter?.id))
  const [revokeMode, setRevokeMode] = useState(false)
  const [reason, setReason] = useState("")
  const [storageObjectId, setStorageObjectId] = useState("")
  const [filename, setFilename] = useState("")

  // Tutup drawer → kosongkan isian form. Penyesuaian saat render (bukan di
  // dalam effect) supaya tidak ada render berantai.
  const [prevLetterId, setPrevLetterId] = useState(letterId)
  if (prevLetterId !== letterId) {
    setPrevLetterId(letterId)
    setRevokeMode(false)
    setReason("")
    setStorageObjectId("")
    setFilename("")
  }

  return (
    <Drawer open={Boolean(letterId)} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent className="max-w-2xl">
        <DrawerHeader>
          <DrawerTitle>Detail Surat</DrawerTitle>
          <DrawerDescription>
            {letter?.letter_no ?? "Surat draf (belum memiliki nomor)"}
          </DrawerDescription>
        </DrawerHeader>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {letterQ.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat detail surat...
            </div>
          ) : !letter ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Surat tidak ditemukan.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={statusBadgeVariant(letter.status)}>
                  {LETTER_STATUS_LABEL[letter.status] ?? letter.status}
                </Badge>
                {letter.doc_code ? (
                  <Badge variant="outline">{letter.doc_code}</Badge>
                ) : null}
                <span className="text-xs text-muted-foreground">
                  Terbit: {formatTimestamp(letter.issued_at)}
                </span>
              </div>

              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Subjek
                </p>
                <p className="text-sm">{letter.subject ?? "—"}</p>
              </div>

              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Pengirim
                </p>
                <p className="text-sm">{letterSender(letter)}</p>
              </div>

              {letter.revoked_at ? (
                <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
                  <p className="font-medium text-destructive">
                    Dicabut {formatTimestamp(letter.revoked_at)}
                  </p>
                  <p className="text-muted-foreground">{letter.revocation_reason}</p>
                </div>
              ) : null}

              <Separator />

              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Isi Surat
                </p>
                {Object.keys(letter.body_data ?? {}).length === 0 ? (
                  <p className="text-sm text-muted-foreground">Isi surat kosong.</p>
                ) : (
                  <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {Object.entries(letter.body_data ?? {})
                      .filter(([key]) => key !== "signatures")
                      .map(([key, value]) => (
                        <div key={key} className="rounded-lg border p-2.5">
                          <dt className="text-xs text-muted-foreground">{key}</dt>
                          <dd className="text-sm break-words">{textValue(value)}</dd>
                        </div>
                      ))}
                  </dl>
                )}
                {Object.keys(initialSignatureSlots(letter.body_data)).length > 0 ? (
                  <div className="mt-2 rounded-lg border p-2.5">
                    <p className="text-xs text-muted-foreground">Tanda Tangan</p>
                    <ul className="mt-1 space-y-0.5">
                      {Object.entries(initialSignatureSlots(letter.body_data)).map(
                        ([slot, value]) => (
                          <li key={slot} className="text-sm">
                            {slot}: {value.mode === "qr" ? "QR verifikasi" : "gambar"}
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                ) : null}
              </div>

              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Pratinjau Surat
                </p>
                {previewPdfQ.isLoading ? (
                  <div className="flex items-center justify-center gap-2 rounded-lg border py-10 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Menyusun pratinjau...
                  </div>
                ) : previewPdfQ.isError ? (
                  <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
                    Pratinjau belum dapat dimuat.
                  </p>
                ) : previewPdfQ.data ? (
                  <iframe
                    title="Pratinjau surat"
                    src={previewPdfQ.data}
                    className="h-[32rem] w-full rounded-lg border"
                  />
                ) : null}
              </div>

              <Separator />

              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Lampiran
                </p>
                {letter.attachments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Belum ada lampiran.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {letter.attachments.map((attachment) => (
                      <li
                        key={attachment.id}
                        className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
                      >
                        <span className="truncate">{attachment.filename}</span>
                        <div className="flex items-center gap-1">
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            title="Hapus lampiran"
                            aria-label="Hapus lampiran"
                            onClick={() =>
                              onDeleteAttachment(letter.id, attachment.id)
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <div className="space-y-1.5">
                    <Label htmlFor="attachment-object">ID Object Storage</Label>
                    <Input
                      id="attachment-object"
                      value={storageObjectId}
                      placeholder="UUID objek di storage"
                      onChange={(e) => setStorageObjectId(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="attachment-name">Nama Berkas</Label>
                    <Input
                      id="attachment-name"
                      value={filename}
                      placeholder="nama-berkas.pdf"
                      onChange={(e) => setFilename(e.target.value)}
                    />
                  </div>
                  <Button
                    variant="outline"
                    disabled={
                      !storageObjectId.trim() ||
                      !filename.trim() ||
                      addAttachment.isPending
                    }
                    onClick={() =>
                      addAttachment.mutate({
                        letterId: letter.id,
                        payload: {
                          storage_object_id: storageObjectId.trim(),
                          filename: filename.trim(),
                        },
                      })
                    }
                  >
                    <Plus className="h-4 w-4" />
                    Lampirkan
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>

        <DrawerFooter>
          {revokeMode ? (
            <div className="space-y-2">
              <Label htmlFor="revoke-reason">Alasan pencabutan</Label>
              <Textarea
                id="revoke-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Alasan wajib diisi..."
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setRevokeMode(false)}>
                  Batal
                </Button>
                <Button
                  variant="destructive"
                  disabled={!reason.trim() || revokePending}
                  onClick={() => {
                    if (letter) onRevoke(letter.id, reason)
                    setRevokeMode(false)
                  }}
                >
                  <Ban className="h-4 w-4" />
                  Cabut Surat
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap justify-end gap-2">
              {letter ? (
                <Button
                  variant="outline"
                  onClick={() => onPreview(letter)}
                  disabled={previewPending}
                >
                  <Eye className="h-4 w-4" />
                  Pratinjau
                </Button>
              ) : null}
              {letter?.status === "draft" ? (
                <>
                  <Button
                    variant="outline"
                    render={<Link to={`/letters/${letter.id}/edit`} />}
                  >
                    <Pencil className="h-4 w-4" />
                    Edit
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => letter && onDelete(letter.id)}
                    disabled={deletePending}
                  >
                    <Trash2 className="h-4 w-4" />
                    Hapus Draf
                  </Button>
                  <Button
                    onClick={() => letter && onIssue(letter.id)}
                    disabled={issuePending}
                  >
                    <FileText className="h-4 w-4" />
                    Terbitkan
                  </Button>
                </>
              ) : null}
              {letter?.status === "issued" ? (
                <>
                  <Button variant="outline" onClick={() => setRevokeMode(true)}>
                    <Ban className="h-4 w-4" />
                    Cabut
                  </Button>
                  <Button
                    onClick={() => letter && onDownload(letter)}
                    disabled={!letter.pdf_object_id}
                  >
                    <Download className="h-4 w-4" />
                    Unduh
                  </Button>
                </>
              ) : null}
            </div>
          )}
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}

// -------------------------------------------------- form luaran penelitian

interface ResearchOutputFormProps {
  onSubmit: (payload: {
    applicant_name: string
    applicant_id?: string | null
    output_type: ResearchOutputType
    title: string
    file_ref?: string | null
  }) => void
  pending: boolean
}

function ResearchOutputForm({ onSubmit, pending }: ResearchOutputFormProps) {
  const [applicantName, setApplicantName] = useState("")
  const [applicantId, setApplicantId] = useState("")
  const [outputType, setOutputType] = useState<ResearchOutputType>("logbook")
  const [title, setTitle] = useState("")
  const [fileRef, setFileRef] = useState("")

  return (
    <form
      className="grid grid-cols-1 gap-3 md:grid-cols-4"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit({
          applicant_name: applicantName.trim(),
          applicant_id: applicantId.trim() || null,
          output_type: outputType,
          title: title.trim(),
          file_ref: fileRef.trim() || null,
        })
        setApplicantName("")
        setApplicantId("")
        setTitle("")
        setFileRef("")
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="output-name">Nama Pemohon *</Label>
        <Input
          id="output-name"
          value={applicantName}
          onChange={(e) => setApplicantName(e.target.value)}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="output-nim">NIM / NID</Label>
        <Input
          id="output-nim"
          value={applicantId}
          onChange={(e) => setApplicantId(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="output-type">Jenis Luaran</Label>
        <OptionSelect
          id="output-type"
          value={outputType}
          onChange={(v) => setOutputType(v as ResearchOutputType)}
          options={RESEARCH_OUTPUT_TYPE_OPTIONS}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="output-ref">Referensi File</Label>
        <Input
          id="output-ref"
          value={fileRef}
          onChange={(e) => setFileRef(e.target.value)}
          placeholder="URL / id objek"
        />
      </div>
      <div className="space-y-1.5 md:col-span-4">
        <Label htmlFor="output-title">Judul Luaran *</Label>
        <Input
          id="output-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
      </div>
      <div className="md:col-span-4">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          Catat Luaran
        </Button>
      </div>
    </form>
  )
}

// ---------------------------------------------- form penerimaan sampel

interface SampleFormProps {
  onSubmit: (payload: {
    applicant_name: string
    applicant_id?: string | null
    sample_description: string
    quantity?: number
    unit?: string
    reference_no?: string | null
    condition_on_receipt?: string | null
    notes?: string | null
  }) => void
  pending: boolean
}

function SampleSubmissionForm({ onSubmit, pending }: SampleFormProps) {
  const [applicantName, setApplicantName] = useState("")
  const [applicantId, setApplicantId] = useState("")
  const [description, setDescription] = useState("")
  const [quantity, setQuantity] = useState("1")
  const [unit, setUnit] = useState("sampel")
  const [referenceNo, setReferenceNo] = useState("")
  const [condition, setCondition] = useState("")

  return (
    <form
      className="grid grid-cols-1 gap-3 md:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit({
          applicant_name: applicantName.trim(),
          applicant_id: applicantId.trim() || null,
          sample_description: description.trim(),
          quantity: Number(quantity) > 0 ? Number(quantity) : 1,
          unit: unit.trim() || "sampel",
          reference_no: referenceNo.trim() || null,
          condition_on_receipt: condition.trim() || null,
        })
        setApplicantName("")
        setApplicantId("")
        setDescription("")
        setReferenceNo("")
        setCondition("")
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="sample-name">Nama Pemohon *</Label>
        <Input
          id="sample-name"
          value={applicantName}
          onChange={(e) => setApplicantName(e.target.value)}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sample-nim">NIM / NID</Label>
        <Input
          id="sample-nim"
          value={applicantId}
          onChange={(e) => setApplicantId(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sample-ref">Nomor Referensi</Label>
        <Input
          id="sample-ref"
          value={referenceNo}
          onChange={(e) => setReferenceNo(e.target.value)}
        />
      </div>
      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="sample-desc">Deskripsi Sampel *</Label>
        <Input
          id="sample-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sample-qty">Jumlah</Label>
        <div className="flex gap-2">
          <Input
            id="sample-qty"
            type="number"
            min={0}
            step="0.01"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
          <Input
            aria-label="Satuan"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
          />
        </div>
      </div>
      <div className="space-y-1.5 md:col-span-3">
        <Label htmlFor="sample-condition">Kondisi saat diterima</Label>
        <Input
          id="sample-condition"
          value={condition}
          placeholder="Contoh: Baik / Rusak ringan"
          onChange={(e) => setCondition(e.target.value)}
        />
      </div>
      <div className="md:col-span-3">
        <Button type="submit" disabled={pending || !applicantName.trim() || !description.trim()}>
          <Plus className="h-4 w-4" />
          Simpan Penerimaan Sampel
        </Button>
      </div>
    </form>
  )
}

// ========================================================= CREATE PAGE

export function LetterCreatePage() {
  useDocumentTitle("Buat Pengajuan Surat")

  const typesQ = useLetterTypes(true)
  const formatsQ = useNumberFormats()
  const createLetter = useCreateLetter()
  const issueLetter = useIssueLetter()
  const previewNumber = usePreviewNumberFormat()
  const checkClearance = useCheckClearance()
  const issueClearance = useIssueClearanceLetter()

  const [letterTypeId, setLetterTypeId] = useState("")
  const [versionId, setVersionId] = useState("")
  const [subject, setSubject] = useState("")
  const [bodyData, setBodyData] = useState<Record<string, string>>({})
  const [signatures, setSignatures] = useState<Record<string, SignatureSlotValue>>({})
  const [serviceRequestId, setServiceRequestId] = useState("")
  const [selectedRequest, setSelectedRequest] = useState<ServiceRequest | null>(
    null,
  )
  const [issueNow, setIssueNow] = useState(false)
  const [clearanceMode, setClearanceMode] = useState(false)
  const [clearanceApplicantId, setClearanceApplicantId] = useState("")
  const [clearanceApplicantName, setClearanceApplicantName] = useState("")
  const [clearanceResult, setClearanceResult] = useState<
    Awaited<ReturnType<typeof checkClearance.mutateAsync>> | null
  >(null)
  const [issuedLetterId, setIssuedLetterId] = useState<string | null>(null)

  const letterTypes = useMemo(() => typesQ.data ?? [], [typesQ.data])
  const formats = formatsQ.data ?? []
  const selectedType: LetterType | undefined = letterTypes.find(
    (t) => t.id === letterTypeId,
  )

  const versionsQ = useLetterTypeVersions(letterTypeId || null)
  const versions = useMemo(() => versionsQ.data ?? [], [versionsQ.data])
  const publishedVersion = versions.find((v) => v.is_published)
  const activeVersion =
    versions.find((v) => v.id === versionId) ?? publishedVersion ?? versions[0]

  // Ganti jenis surat → kosongkan versi terpilih & isian formulir. Penyesuaian
  // dilakukan saat render (bukan di dalam effect) supaya tidak ada render
  // berantai.
  const [prevLetterTypeId, setPrevLetterTypeId] = useState(letterTypeId)
  if (prevLetterTypeId !== letterTypeId) {
    setPrevLetterTypeId(letterTypeId)
    setVersionId("")
    setBodyData({})
    setSignatures({})
  }

  const fields = useMemo(
    () => normalizeLetterFormSchema(activeVersion?.form_schema),
    [activeVersion],
  )

  // Field yang sudah diubah manual tidak ditimpa otomatis.
  const editedKeys = useRef(new Set<string>())

  // Isi otomatis: nilai awal template lebih dulu, lalu data pengajuan
  // layanan (yang lebih spesifik) menimpanya.
  useEffect(() => {
    if (fields.length === 0) return
    setBodyData((prev) => {
      const next = { ...prev }
      let changed = false
      const apply = (key: string, value: string | undefined) => {
        if (!value) return
        if (editedKeys.current.has(key)) return
        if (next[key] === value) return
        next[key] = value
        changed = true
      }
      for (const field of fields) apply(field.key, field.default)
      if (selectedRequest) {
        for (const [key, value] of Object.entries(
          prefillFromRequest(selectedRequest, fields),
        )) {
          apply(key, value)
        }
      }
      return changed ? next : prev
    })
  }, [fields, selectedRequest])

  // Pengajuan layanan terpilih mengisi field yang cocok (nama, NIM, judul, …).
  const handleSelectRequest = (request: ServiceRequest | null) => {
    setSelectedRequest(request)
    if (request && !subject.trim()) setSubject(request.title)
  }

  const selectedFormat = formats.find((f) => f.id === selectedType?.number_format_id)

  const typeOptions = useMemo(
    () => [
      { value: "", label: "Pilih jenis surat..." },
      ...letterTypes.map((t) => ({ value: t.id, label: `${t.code} — ${t.name}` })),
    ],
    [letterTypes],
  )

  const versionOptions = useMemo(
    () => [
      { value: "", label: publishedVersion ? `Versi ${publishedVersion.version}` : "Pilih versi..." },
      ...versions.map((v) => ({
        value: v.id,
        label: `Versi ${v.version}${v.is_published ? " (terbit)" : ""}`,
      })),
    ],
    [versions, publishedVersion],
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedType || !activeVersion) return

    const numericBody: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(bodyData)) {
      const field = fields.find((f) => f.key === key)
      numericBody[key] =
        field?.type === "number" && value.trim() !== "" ? Number(value) : value
    }
    const signaturePayload = buildSignaturePayload(signatures)
    if (signaturePayload) numericBody.signatures = signaturePayload

    const draft = await createLetter.mutateAsync({
      letter_type_id: selectedType.id,
      letter_type_version_id: activeVersion.id,
      subject: subject.trim() || null,
      body_data: numericBody,
      source_service_request_id: serviceRequestId || null,
    })

    if (issueNow) {
      const issued = await issueLetter.mutateAsync({ id: draft.id, payload: {} })
      setIssuedLetterId(issued.id)
    } else {
      setIssuedLetterId(draft.id)
    }
  }

  const handlePreview = async () => {
    if (!selectedFormat) return
    const result = await previewNumber.mutateAsync({
      pattern: selectedFormat.pattern,
      doc_code: selectedType?.code ?? null,
    })
    setIssuedLetterId(null)
    window.alert(
      `Pratinjau nomor: ${result.letter_no}\n\nPeriod: ${result.period_key}\nScope: ${result.scope_key}`,
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[{ label: "Persuratan" }, { label: "Ajukan Surat Baru" }]}
        title="Ajukan Surat Baru"
        subtitle="Pilih jenis surat dan lengkapi formulir dinamis sesuai template."
        // icon={FilePlus2}
      />

      <div className="flex gap-2">
        <Button
          variant={clearanceMode ? "default" : "outline"}
          onClick={() => setClearanceMode((v) => !v)}
        >
          <ShieldCheck className="h-4 w-4" />
          Surat Bebas Tanggungan Lab
        </Button>
      </div>

      {clearanceMode ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Surat Bebas Tanggungan Lab</CardTitle>
            <CardDescription>
              Periksa kelayakan pemohon lebih dulu. Surat hanya dapat terbit bila seluruh
              pengajuan sudah bebas tanggungan dan luaran penelitiannya terverifikasi.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="clearance-nim">NIM / NID</Label>
                <Input
                  id="clearance-nim"
                  value={clearanceApplicantId}
                  onChange={(e) => setClearanceApplicantId(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="clearance-name">Nama Pemohon</Label>
                <Input
                  id="clearance-name"
                  value={clearanceApplicantName}
                  onChange={(e) => setClearanceApplicantName(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={
                  checkClearance.isPending ||
                  (!clearanceApplicantId.trim() && !clearanceApplicantName.trim())
                }
                onClick={async () => {
                  const result = await checkClearance.mutateAsync({
                    applicant_id: clearanceApplicantId.trim() || null,
                    applicant_name: clearanceApplicantName.trim() || null,
                  })
                  setClearanceResult(result)
                }}
              >
                <ShieldCheck className="h-4 w-4" />
                Periksa Kelayakan
              </Button>
              <Button
                disabled={!clearanceResult?.eligible || issueClearance.isPending}
                onClick={async () => {
                  const issued = await issueClearance.mutateAsync({
                    applicant_id: clearanceApplicantId.trim() || null,
                    applicant_name: clearanceApplicantName.trim() || null,
                  })
                  setIssuedLetterId(issued.id)
                }}
              >
                <FileText className="h-4 w-4" />
                Terbitkan Surat
              </Button>
            </div>

            {clearanceResult ? (
              <div
                className={`rounded-lg border p-3 text-sm ${
                  clearanceResult.eligible
                    ? "border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/30"
                    : "border-destructive/40 bg-destructive/5"
                }`}
              >
                <p className="font-medium">
                  {clearanceResult.eligible
                    ? "Pemohon berhak atas Surat Bebas Tanggungan Lab."
                    : "Belum berhak — masih ada yang tertunda:"}
                </p>
                <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                  {clearanceResult.outstanding.length === 0 ? (
                    <li>Tidak ada tanggungan yang tersisa.</li>
                  ) : (
                    clearanceResult.outstanding.map((item) => (
                      <li key={item}>{item}</li>
                    ))
                  )}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">
                  Pengajuan layanan: {clearanceResult.service_request_count} · Luaran
                  penelitian: {clearanceResult.research_output_count}
                </p>
              </div>
            ) : null}

            {issuedLetterId ? (
              <Button variant="outline" render={<Link to="/letters" />}>
                <FileText className="h-4 w-4" />
                Lihat di Daftar Surat
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Jenis & Template Surat</CardTitle>
              <CardDescription>
                Template diambil dari versi yang diterbitkan untuk jenis surat terpilih.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="letter-type">Jenis Surat *</Label>
                <OptionSelect
                  id="letter-type"
                  value={letterTypeId}
                  onChange={setLetterTypeId}
                  options={typeOptions}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="letter-version">Versi Template</Label>
                <OptionSelect
                  id="letter-version"
                  value={versionId}
                  onChange={setVersionId}
                  options={versionOptions}
                  disabled={!letterTypeId}
                />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="letter-subject">Subjek</Label>
                <Input
                  id="letter-subject"
                  value={subject}
                  placeholder="Contoh: Permohonan Izin Penelitian"
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>
              <div className="md:col-span-2">
                <ServiceRequestPicker
                  value={serviceRequestId}
                  onChange={setServiceRequestId}
                  onSelect={handleSelectRequest}
                />
              </div>
              {selectedType?.requires_approval ? (
                <p className="md:col-span-2 text-xs text-muted-foreground">
                  Jenis surat ini memerlukan persetujuan sebelum terbit.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Isi Formulir</CardTitle>
              <CardDescription>
                Field diambil otomatis dari `form_schema` versi template.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {versionsQ.isLoading ? (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Memuat template...
                </div>
              ) : !activeVersion ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Pilih jenis surat terlebih dahulu.
                </p>
              ) : (
                <DynamicFormFields
                  fields={fields}
                  values={bodyData}
                  onChange={(key, value) => {
                    editedKeys.current.add(key)
                    setBodyData((prev) => ({ ...prev, [key]: value }))
                  }}
                />
              )}
            </CardContent>
          </Card>

          {Object.keys(signatureSlotsOf(activeVersion)).length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Tanda Tangan</CardTitle>
                <CardDescription>
                  Pilih penanda tangan dan profil yang dipakai pada surat ini.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <SignatureSlotsField
                  slots={signatureSlotsOf(activeVersion)}
                  value={signatures}
                  onChange={setSignatures}
                />
              </CardContent>
            </Card>
          ) : null}

          {selectedFormat ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Pratinjau Nomor</CardTitle>
                <CardDescription>
                  Format: <code className="font-mono">{selectedFormat.pattern}</code> (
                  {RESET_POLICY_LABEL[selectedFormat.reset_policy]})
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handlePreview()}
                  disabled={previewNumber.isPending}
                >
                  <FileText className="h-4 w-4" />
                  Lihat Pratinjau Nomor
                </Button>
              </CardContent>
            </Card>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={issueNow}
                onChange={(e) => setIssueNow(e.target.checked)}
              />
              Terbitkan langsung setelah disimpan
            </label>
            <Button
              type="submit"
              disabled={
                !letterTypeId ||
                !activeVersion ||
                createLetter.isPending ||
                issueLetter.isPending
              }
            >
              <Save className="h-4 w-4" />
              {issueNow ? "Simpan & Terbitkan" : "Simpan sebagai Draf"}
            </Button>
          </div>

          {issuedLetterId ? (
            <div className="rounded-lg border border-emerald-600/40 bg-emerald-50 p-3 text-sm dark:bg-emerald-950/30">
              <p className="font-medium">Surat berhasil disimpan.</p>
              <Button
                className="mt-2"
                variant="outline"
                render={<Link to="/letters" />}
              >
                <FileText className="h-4 w-4" />
                Lihat di Daftar Surat
              </Button>
            </div>
          ) : null}
        </form>
      )}
    </div>
  )
}

// ========================================================= EDIT PAGE

export function LetterEditPage() {
  useDocumentTitle("Edit Surat")

  const { id = "" } = useParams()
  const navigate = useNavigate()

  const letterQ = useLetter(id || null)
  const updateLetter = useUpdateLetter()
  const issueLetter = useIssueLetter()
  const previewPdf = usePreviewLetterPdf()
  const saveAsTemplate = useSaveLetterAsTemplate()

  const letter = letterQ.data
  const versionQ = useLetterTypeVersion(letter?.letter_type_version_id ?? null)

  const [subject, setSubject] = useState("")
  const [bodyData, setBodyData] = useState<Record<string, string>>({})
  const [signatures, setSignatures] = useState<Record<string, SignatureSlotValue>>({})
  const [serviceRequestId, setServiceRequestId] = useState("")
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [templateOpen, setTemplateOpen] = useState(false)
  const [templateName, setTemplateName] = useState("")
  const [templateCode, setTemplateCode] = useState("")
  const [templateTarget, setTemplateTarget] = useState<"type" | "version">("type")
  const [savedTemplate, setSavedTemplate] = useState<SavedLetterTemplate | null>(
    null,
  )
  const editedKeys = useRef(new Set<string>())

  const fields = useMemo(
    () => normalizeLetterFormSchema(versionQ.data?.form_schema),
    [versionQ.data],
  )

  // Muat isian surat sekali saja saat datanya tersedia.
  const [loadedLetterId, setLoadedLetterId] = useState<string | null>(null)
  if (letter && loadedLetterId !== letter.id) {
    setLoadedLetterId(letter.id)
    setSubject(letter.subject ?? "")
    setBodyData(initialBodyData(fields, letter.body_data))
    setSignatures(initialSignatureSlots(letter.body_data))
    setServiceRequestId(letter.source_service_request_id ?? "")
    setTemplateName("")
    setTemplateCode("")
    setSavedTemplate(null)
  }

  // Field template yang belum terisi memakai nilai awal pada template.
  useEffect(() => {
    if (fields.length === 0) return
    setBodyData((prev) => {
      const next = { ...prev }
      let changed = false
      for (const field of fields) {
        if (
          next[field.key] === undefined &&
          field.default !== undefined &&
          !editedKeys.current.has(field.key)
        ) {
          next[field.key] = field.default
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [fields])

  const handleSelectRequest = (request: ServiceRequest | null) => {
    if (!request) return
    setBodyData((prev) => {
      const next = { ...prev }
      for (const [key, value] of Object.entries(
        prefillFromRequest(request, fields),
      )) {
        if (!editedKeys.current.has(key)) next[key] = value
      }
      return next
    })
    if (!subject.trim()) setSubject(request.title)
  }

  const buildBodyData = () => {
    const numericBody: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(bodyData)) {
      const field = fields.find((f) => f.key === key)
      numericBody[key] =
        field?.type === "number" && value.trim() !== "" ? Number(value) : value
    }
    const signaturePayload = buildSignaturePayload(signatures)
    if (signaturePayload) numericBody.signatures = signaturePayload
    return numericBody
  }

  const handleSave = async () => {
    if (!letter) return
    await updateLetter.mutateAsync({
      id: letter.id,
      payload: {
        subject: subject.trim() || null,
        body_data: buildBodyData(),
        source_service_request_id: serviceRequestId || null,
      },
    })
  }

  const handlePreview = async () => {
    if (!letter) return
    const blob = await previewPdf.mutateAsync({
      id: letter.id,
      bodyData: buildBodyData(),
    })
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(URL.createObjectURL(blob))
  }

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(null)
  }

  const handleIssue = async () => {
    if (!letter) return
    await handleSave()
    await issueLetter.mutateAsync({
      id: letter.id,
      payload: { subject: subject.trim() || null, body_data: buildBodyData() },
    })
    navigate("/letters")
  }

  const handleSaveTemplate = async () => {
    if (!letter) return
    const result = await saveAsTemplate.mutateAsync({
      id: letter.id,
      payload: {
        name: templateName.trim(),
        code: templateCode.trim() || null,
        target: templateTarget,
        letter_type_id: letter.letter_type_id,
      },
    })
    setSavedTemplate(result)
    setTemplateOpen(false)
  }

  if (letterQ.isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Memuat surat...
      </div>
    )
  }

  if (!letter) {
    return (
      <div className="space-y-4">
        <PageHeader
          breadcrumbs={[
            { label: "Persuratan" },
            { label: "Daftar Surat", href: "/letters" },
            { label: "Edit Surat" },
          ]}
          title="Surat tidak ditemukan"
          // icon={FileText}
        />
        <Button variant="outline" render={<Link to="/letters" />}>
          Kembali ke Daftar Surat
        </Button>
      </div>
    )
  }

  const isDraft = letter.status === "draft"

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[
          { label: "Persuratan" },
          { label: "Daftar Surat", href: "/letters" },
          { label: letter.letter_no ?? "Surat Draf" },
        ]}
        title={`Edit ${letter.letter_no ?? "Surat Draf"}`}
        subtitle="Ubah isi surat, pratinjau hasilnya, terbitkan, atau simpan sebagai template."
        // icon={Pencil}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={statusBadgeVariant(letter.status)}>
          {LETTER_STATUS_LABEL[letter.status] ?? letter.status}
        </Badge>
        {letter.subject ? (
          <span className="text-sm text-muted-foreground">{letter.subject}</span>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Surat &amp; Pengajuan</CardTitle>
          <CardDescription>
            Surat dari pengajuan layanan otomatis diarsipkan ke folder layanan
            terkait.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="edit-subject">Subjek</Label>
            <Input
              id="edit-subject"
              value={subject}
              placeholder="Contoh: Permohonan Izin Penelitian"
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
          <div className="md:col-span-2">
            <ServiceRequestPicker
              value={serviceRequestId}
              onChange={setServiceRequestId}
              onSelect={handleSelectRequest}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Isi Surat</CardTitle>
          <CardDescription>
            Field diambil otomatis dari template versi {letter.letter_type_version_id ? "" : ""}
            yang dipakai surat ini.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {fields.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Template surat ini tidak punya field formulir.
            </p>
          ) : (
            <DynamicFormFields
              fields={fields}
              values={bodyData}
              onChange={(key, value) => {
                editedKeys.current.add(key)
                setBodyData((prev) => ({ ...prev, [key]: value }))
              }}
            />
          )}
        </CardContent>
      </Card>

      {Object.keys(signatureSlotsOf(versionQ.data)).length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tanda Tangan</CardTitle>
            <CardDescription>
              Pilih penanda tangan dan profil yang dipakai pada surat ini.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SignatureSlotsField
              slots={signatureSlotsOf(versionQ.data)}
              value={signatures}
              onChange={setSignatures}
            />
          </CardContent>
        </Card>
      ) : null}

      {savedTemplate ? (
        <div className="rounded-lg border border-emerald-600/40 bg-emerald-50 p-3 text-sm dark:bg-emerald-950/30">
          <p className="font-medium">
            Template tersimpan sebagai {savedTemplate.letter_type.code} —{" "}
            {savedTemplate.letter_type.name} (versi {savedTemplate.version.version},
            belum terbit).
          </p>
          <Button
            className="mt-2"
            variant="outline"
            render={<Link to="/letters/config" />}
          >
            <Settings2 className="h-4 w-4" />
            Buka Konfigurasi Surat
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button
          variant="outline"
          onClick={() => void handlePreview()}
          disabled={previewPdf.isPending}
        >
          <Eye className="h-4 w-4" />
          Pratinjau
        </Button>
        <Button
          variant="outline"
          onClick={() => setTemplateOpen(true)}
          disabled={!isDraft || saveAsTemplate.isPending}
        >
          <Settings2 className="h-4 w-4" />
          Simpan sebagai Template
        </Button>
        <Button
          variant="outline"
          onClick={() => void handleSave()}
          disabled={updateLetter.isPending || !isDraft}
        >
          <Save className="h-4 w-4" />
          Simpan
        </Button>
        {isDraft ? (
          <Button
            onClick={() => void handleIssue()}
            disabled={issueLetter.isPending || updateLetter.isPending}
          >
            <FileText className="h-4 w-4" />
            Terbitkan
          </Button>
        ) : null}
      </div>

      <LetterPreviewDialog url={previewUrl} onClose={closePreview} />

      <Dialog open={templateOpen} onOpenChange={setTemplateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="mt-1">Simpan sebagai Template</DialogTitle>
            <DialogDescription>
              Isi surat saat ini disimpan sebagai template baru. Template belum
              terbit sampai admin memverifikasinya di Konfigurasi Surat.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="template-name">Nama Template *</Label>
              <Input
                id="template-name"
                value={templateName}
                placeholder="Contoh: Surat Izin Penelitian Laboratorium Fisika"
                onChange={(e) => setTemplateName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="template-code">Kode Template</Label>
              <Input
                id="template-code"
                value={templateCode}
                placeholder="Dibuat otomatis bila dikosongkan"
                onChange={(e) => setTemplateCode(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="template-target">Tujuan</Label>
              <OptionSelect
                id="template-target"
                value={templateTarget}
                onChange={(v) => setTemplateTarget(v as "type" | "version")}
                options={[
                  { value: "type", label: "Jenis surat baru" },
                  { value: "version", label: "Versi baru pada jenis surat asal" },
                ]}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTemplateOpen(false)}>
              Batal
            </Button>
            <Button
              onClick={() => void handleSaveTemplate()}
              disabled={!templateName.trim() || saveAsTemplate.isPending}
            >
              <Save className="h-4 w-4" />
              Simpan Template
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ======================================================= ADMIN CONFIG

export function LetterAdminConfigPage() {
  useDocumentTitle("Konfigurasi Persuratan")

  const letterheadsQ = useLetterheads()
  const formatsQ = useNumberFormats()
  const typesQ = useLetterTypes()
  const overviewQ = useLetterTypeOverview()

  const createLetterhead = useCreateLetterhead()
  const updateLetterhead = useUpdateLetterhead()
  const deleteLetterhead = useDeleteLetterhead()
  const createFormat = useCreateNumberFormat()
  const updateFormat = useUpdateNumberFormat()
  const deleteFormat = useDeleteNumberFormat()
  const previewNumber = usePreviewNumberFormat()
  const createType = useCreateLetterType()
  const updateType = useUpdateLetterType()
  const deleteType = useDeleteLetterType()
  const createVersion = useCreateLetterTypeVersion()
  const updateVersion = useUpdateLetterTypeVersion()

  const letterheads = letterheadsQ.data ?? []
  const formats = formatsQ.data ?? []
  const letterTypes = typesQ.data ?? []
  const overview = overviewQ.data
  const serviceTypes = overview?.service_types ?? []
  const approvalFlows = overview?.approval_flows ?? []
  const overviewById = new Map(
    (overview?.letter_types ?? []).map((item) => [item.id, item]),
  )

  // ---- state kop surat
  const [lhOpen, setLhOpen] = useState(false)
  const [lhId, setLhId] = useState<string | null>(null)
  const [lhName, setLhName] = useState("")
  const [lhLevel, setLhLevel] = useState<LetterheadLevel>("laboratory")
  const [lhLeft, setLhLeft] = useState("")
  const [lhRight, setLhRight] = useState("")
  const [lhWatermark, setLhWatermark] = useState("")
  const [lhTemplate, setLhTemplate] = useState("")
  const [lhDefault, setLhDefault] = useState(false)

  const openLetterheadForm = (id?: string) => {
    const existing = letterheads.find((h) => h.id === id)
    setLhId(existing?.id ?? null)
    setLhName(existing?.name ?? "")
    setLhLevel(existing?.level ?? "laboratory")
    setLhLeft(existing?.logo_left_url ?? "")
    setLhRight(existing?.logo_right_url ?? "")
    setLhWatermark(existing?.watermark_url ?? "")
    setLhTemplate(existing?.html_template ?? "")
    setLhDefault(existing?.is_default ?? false)
    setLhOpen(true)
  }

  const submitLetterhead = async () => {
    const payload = {
      name: lhName.trim(),
      level: lhLevel,
      logo_left_url: lhLeft.trim() || null,
      logo_right_url: lhRight.trim() || null,
      watermark_url: lhWatermark.trim() || null,
      html_template: lhTemplate,
      is_default: lhDefault,
    }
    if (lhId) await updateLetterhead.mutateAsync({ id: lhId, payload })
    else await createLetterhead.mutateAsync(payload)
    setLhOpen(false)
  }

  // ---- state format nomor
  const [nfOpen, setNfOpen] = useState(false)
  const [nfId, setNfId] = useState<string | null>(null)
  const [nfName, setNfName] = useState("")
  const [nfPattern, setNfPattern] = useState("{{SEQ}}/Lab-FST/{{DOC_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}")
  const [nfPolicy, setNfPolicy] = useState<ResetPolicy>("yearly")
  const [nfResetDay, setNfResetDay] = useState("")
  const [nfActive, setNfActive] = useState(true)

  const openNumberFormatForm = (id?: string) => {
    const existing = formats.find((f) => f.id === id)
    setNfId(existing?.id ?? null)
    setNfName(existing?.name ?? "")
    setNfPattern(existing?.pattern ?? "{{SEQ}}/Lab-FST/{{DOC_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}")
    setNfPolicy(existing?.reset_policy ?? "yearly")
    setNfResetDay(existing?.reset_at_month_day ?? "")
    setNfActive(existing?.is_active ?? true)
    setNfOpen(true)
  }

  const submitNumberFormat = async () => {
    const payload = {
      name: nfName.trim(),
      pattern: nfPattern.trim(),
      reset_policy: nfPolicy,
      reset_at_month_day: nfResetDay.trim() || null,
      is_active: nfActive,
    }
    if (nfId) await updateFormat.mutateAsync({ id: nfId, payload })
    else await createFormat.mutateAsync(payload)
    setNfOpen(false)
  }

  // ---- pratinjau nomor
  const [pvPattern, setPvPattern] = useState("{{SEQ}}/Lab-FST/{{DOC_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}")
  const [pvDocCode, setPvDocCode] = useState("")
  const [pvUnitCode, setPvUnitCode] = useState("")
  const [pvSeq, setPvSeq] = useState("")
  const [pvResult, setPvResult] = useState<string | null>(null)

  // ---- state jenis surat
  const [ltOpen, setLtOpen] = useState(false)
  const [ltId, setLtId] = useState<string | null>(null)
  const [ltCode, setLtCode] = useState("")
  const [ltName, setLtName] = useState("")
  const [ltCategory, setLtCategory] = useState("umum")
  const [ltApproval, setLtApproval] = useState(true)
  const [ltActive, setLtActive] = useState(true)
  const [ltLetterhead, setLtLetterhead] = useState("")
  const [ltFormat, setLtFormat] = useState("")
  const [ltService, setLtService] = useState("")
  const [ltFlow, setLtFlow] = useState("")

  const openLetterTypeForm = (id?: string) => {
    const existing = letterTypes.find((t) => t.id === id)
    setLtId(existing?.id ?? null)
    setLtCode(existing?.code ?? "")
    setLtName(existing?.name ?? "")
    setLtCategory(existing?.category ?? "umum")
    setLtApproval(existing?.requires_approval ?? true)
    setLtActive(existing?.is_active ?? true)
    setLtLetterhead(existing?.letterhead_id ?? "")
    setLtFormat(existing?.number_format_id ?? "")
    setLtService(existing?.service_code ?? "")
    setLtFlow(existing?.approval_flow_id ?? "")
    setLtOpen(true)
  }

  const submitLetterType = async () => {
    const payload = {
      code: ltCode.trim().toUpperCase(),
      name: ltName.trim(),
      category: ltCategory.trim() || "umum",
      requires_approval: ltApproval,
      is_active: ltActive,
      letterhead_id: ltLetterhead || null,
      number_format_id: ltFormat || null,
      service_code: ltService || null,
      approval_flow_id: ltFlow || null,
    }
    if (ltId) await updateType.mutateAsync({ id: ltId, payload })
    else await createType.mutateAsync(payload)
    setLtOpen(false)
  }

  // ---- versi template
  const [verTypeId, setVerTypeId] = useState<string | null>(null)
  const [verOpen, setVerOpen] = useState(false)
  const [verId, setVerId] = useState<string | null>(null)
  const [verSchema, setVerSchema] = useState("{}")
  const [verHtml, setVerHtml] = useState("")
  const [verNote, setVerNote] = useState("")
  const [verError, setVerError] = useState<string | null>(null)

  const [expandedTypeId, setExpandedTypeId] = useState<string | null>(null)

  const openVersionForm = (letterTypeId: string, version?: LetterTypeVersion) => {
    setVerTypeId(letterTypeId)
    setVerId(version?.id ?? null)
    setVerSchema(JSON.stringify(version?.form_schema ?? {}, null, 2))
    setVerHtml(version?.html_template ?? "")
    setVerNote(version?.change_note ?? "")
    setVerError(null)
    setVerOpen(true)
  }

  // ---- desainer template
  const [tplOpen, setTplOpen] = useState(false)
  const [tplVersionId, setTplVersionId] = useState<string | null>(null)
  const [tplVersionLabel, setTplVersionLabel] = useState("")

  const openTemplateDesigner = (
    version: LetterTypeVersion,
    letterTypeName?: string,
  ) => {
    setTplVersionId(version.id)
    setTplVersionLabel(
      letterTypeName ? `${letterTypeName} — v${version.version}` : `v${version.version}`,
    )
    setTplOpen(true)
  }

  const submitVersion = async () => {
    if (!verTypeId) return
    let schema: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(verSchema || "{}")
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("JSON harus berupa objek.")
      }
      schema = parsed as Record<string, unknown>
    } catch (err) {
      setVerError(
        `form_schema tidak valid sebagai JSON: ${err instanceof Error ? err.message : "galat"}`,
      )
      return
    }
    const payload = {
      form_schema: schema,
      html_template: verHtml,
      change_note: verNote.trim() || null,
    }
    if (verId) await updateVersion.mutateAsync({ id: verId, payload })
    else await createVersion.mutateAsync({ letterTypeId: verTypeId, payload })
    setVerOpen(false)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[{ label: "Persuratan" }, { label: "Konfigurasi" }]}
        title="Konfigurasi Surat & Penomoran"
        subtitle="Atur kop surat, pola nomor otomatis, dan versi template surat lewat editor HTML."
        // icon={Settings2}
      />

      {/* ------------------------------------------------ kop surat */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Kop Surat</CardTitle>
          <CardDescription>
            Kop surat multi-level: platform, fakultas, atau laboratorium.
          </CardDescription>
          <Button
            className="mt-2"
            size="sm"
            onClick={() => openLetterheadForm()}
          >
            <Plus className="h-4 w-4" />
            Tambah Kop
          </Button>
        </CardHeader>
        <CardContent>
          {letterheadsQ.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat kop surat...
            </div>
          ) : letterheads.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Belum ada kop surat.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[40rem] text-sm">
                <thead className="bg-muted/50">
                  <tr className="text-left">
                    <th className="px-3 py-2 font-medium">Nama</th>
                    <th className="px-3 py-2 font-medium">Tingkat</th>
                    <th className="px-3 py-2 font-medium">Logo</th>
                    <th className="px-3 py-2 font-medium">Default</th>
                    <th className="px-3 py-2 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {letterheads.map((head) => (
                    <tr key={head.id} className="border-t">
                      <td className="px-3 py-2 font-medium">{head.name}</td>
                      <td className="px-3 py-2 text-xs">
                        <Badge variant="outline">
                          {LETTERHEAD_LEVEL_LABEL[head.level] ?? head.level}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {head.logo_left_url || head.logo_right_url
                          ? `${head.logo_left_url ? "Kiri" : "—"} / ${
                              head.logo_right_url ? "Kanan" : "—"
                            }`
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {head.is_default ? "Ya" : "—"}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openLetterheadForm(head.id)}
                          >
                            Ubah
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            title="Hapus kop surat"
                            aria-label="Hapus kop surat"
                            onClick={() => deleteLetterhead.mutate(head.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* -------------------------------------------- format nomor */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Format Penomoran</CardTitle>
          <CardDescription>
            Placeholder tersedia:{" "}
            {NUMBER_PATTERN_VARIABLES.map((v) => (
              <code key={v} className="mr-1 font-mono text-xs">
                {v}
              </code>
            ))}
          </CardDescription>
          <Button className="mt-2" size="sm" onClick={() => openNumberFormatForm()}>
            <Plus className="h-4 w-4" />
            Tambah Format
          </Button>
        </CardHeader>
        <CardContent>
          {formatsQ.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat format nomor...
            </div>
          ) : formats.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Belum ada format nomor.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[46rem] text-sm">
                <thead className="bg-muted/50">
                  <tr className="text-left">
                    <th className="px-3 py-2 font-medium">Nama</th>
                    <th className="px-3 py-2 font-medium">Pola</th>
                    <th className="px-3 py-2 font-medium">Reset</th>
                    <th className="px-3 py-2 font-medium">Aktif</th>
                    <th className="px-3 py-2 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {formats.map((format) => (
                    <tr key={format.id} className="border-t">
                      <td className="px-3 py-2 font-medium">{format.name}</td>
                      <td className="px-3 py-2 font-mono text-xs">{format.pattern}</td>
                      <td className="px-3 py-2 text-xs">
                        {RESET_POLICY_LABEL[format.reset_policy] ?? format.reset_policy}
                        {format.reset_at_month_day
                          ? ` (${format.reset_at_month_day})`
                          : ""}
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {format.is_active ? "Ya" : "—"}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openNumberFormatForm(format.id)}
                          >
                            Ubah
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            title="Hapus format nomor"
                            aria-label="Hapus format nomor"
                            onClick={() => deleteFormat.mutate(format.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Separator className="my-4" />

          <div className="space-y-3">
            <p className="text-sm font-medium">Pratinjau Nomor</p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="pv-pattern">Pola</Label>
                <Input
                  id="pv-pattern"
                  className="font-mono text-xs"
                  value={pvPattern}
                  onChange={(e) => setPvPattern(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pv-doc">DOC_CODE</Label>
                <Input
                  id="pv-doc"
                  value={pvDocCode}
                  onChange={(e) => setPvDocCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pv-unit">UNIT_CODE</Label>
                <Input
                  id="pv-unit"
                  value={pvUnitCode}
                  onChange={(e) => setPvUnitCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pv-seq">SEQ</Label>
                <Input
                  id="pv-seq"
                  type="number"
                  value={pvSeq}
                  onChange={(e) => setPvSeq(e.target.value)}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                disabled={previewNumber.isPending}
                onClick={async () => {
                  const result = await previewNumber.mutateAsync({
                    pattern: pvPattern,
                    doc_code: pvDocCode.trim() || null,
                    unit_code: pvUnitCode.trim() || null,
                    seq: pvSeq.trim() ? Number(pvSeq) : null,
                  })
                  setPvResult(result.letter_no)
                }}
              >
                <FileText className="h-4 w-4" />
                Pratinjau
              </Button>
              {pvResult ? (
                <Badge className="font-mono" variant="outline">
                  {pvResult}
                </Badge>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* -------------------------------------------- jenis surat */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Jenis Surat</CardTitle>
          <CardDescription>
            Katalog jenis surat beserta kop, format nomor, versi template, kode
            layanan (segmen penomoran), dan alur persetujuan yang dipakai.
          </CardDescription>
          <Button className="mt-2" size="sm" onClick={() => openLetterTypeForm()}>
            <Plus className="h-4 w-4" />
            Tambah Jenis Surat
          </Button>
        </CardHeader>
        <CardContent>
          {typesQ.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat jenis surat...
            </div>
          ) : letterTypes.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Belum ada jenis surat.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[76rem] text-sm">
                <thead className="bg-muted/50">
                  <tr className="text-left">
                    <th className="w-9 px-3 py-2" />
                    <th className="px-3 py-2 font-medium">Kode</th>
                    <th className="px-3 py-2 font-medium">Nama</th>
                    <th className="px-3 py-2 font-medium">Kategori</th>
                    <th className="px-3 py-2 font-medium">Kode Layanan</th>
                    <th className="px-3 py-2 font-medium">Alur Persetujuan</th>
                    <th className="px-3 py-2 font-medium">Nomor Berikutnya</th>
                    <th className="px-3 py-2 font-medium">Persetujuan</th>
                    <th className="px-3 py-2 font-medium">Aktif</th>
                    <th className="px-3 py-2 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {letterTypes.map((type) => {
                    const expanded = expandedTypeId === type.id
                    const ov = overviewById.get(type.id)
                    return (
                      <Fragment key={type.id}>
                        <tr className="border-t">
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              aria-label={
                                expanded
                                  ? "Sembunyikan versi template"
                                  : "Tampilkan versi template"
                              }
                              aria-expanded={expanded}
                              className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              onClick={() =>
                                setExpandedTypeId(expanded ? null : type.id)
                              }
                            >
                              <ChevronRight
                                className={cn(
                                  "h-4 w-4 transition-transform",
                                  expanded && "rotate-90",
                                )}
                              />
                            </button>
                          </td>
                          <td className="px-3 py-2 font-mono text-xs">{type.code}</td>
                          <td className="px-3 py-2 font-medium">{type.name}</td>
                          <td className="px-3 py-2 text-xs">{type.category}</td>
                          <td className="px-3 py-2 text-xs">
                            {ov?.service_code ? (
                              <div className="flex flex-col">
                                <span className="font-mono">{ov.service_code}</span>
                                <span className="text-muted-foreground">
                                  {ov.service_label ?? "—"}
                                </span>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-xs">
                            {ov?.approval_flow ? (
                              <div className="flex flex-col">
                                <span>{ov.approval_flow.name}</span>
                                <span className="text-muted-foreground">
                                  {ov.approval_flow.steps.length} tahap
                                  {ov.approval_flow_source === "service_type"
                                    ? " (dari jenis layanan)"
                                    : ""}
                                </span>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">
                                Belum ditautkan
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-xs">
                            {ov?.next_letter_no ?? "—"}
                          </td>
                          <td className="px-3 py-2 text-xs">
                            {type.requires_approval ? "Ya" : "—"}
                          </td>
                          <td className="px-3 py-2 text-xs">
                            {type.is_active ? "Ya" : "—"}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setExpandedTypeId(expanded ? null : type.id)
                                }
                              >
                                <FileText className="h-4 w-4" />
                                Versi
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openLetterTypeForm(type.id)}
                              >
                                Ubah
                              </Button>
                              <Button
                                size="icon-sm"
                                variant="ghost"
                                title="Hapus jenis surat"
                                aria-label="Hapus jenis surat"
                                onClick={() => deleteType.mutate(type.id)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                        {expanded ? (
                          <tr className="border-t bg-muted/20">
                            <td colSpan={10} className="px-3 py-3">
                              <LetterTypeVersionsPanel
                                letterTypeId={type.id}
                                letterTypeName={type.name}
                                onAddVersion={() => openVersionForm(type.id)}
                                onEditVersion={(version) =>
                                  openVersionForm(type.id, version)
                                }
                                onOpenTemplate={openTemplateDesigner}
                              />
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* -------------------------------------------------- dialogs */}
      <Dialog open={lhOpen} onOpenChange={setLhOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="mt-1">
              {lhId ? "Ubah Kop Surat" : "Tambah Kop Surat"}
            </DialogTitle>
            <DialogDescription>
              Kop surat dipakai saat surat diterbitkan (nama, logo, dan template HTML).
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lh-name">Nama Kop *</Label>
              <Input
                id="lh-name"
                value={lhName}
                onChange={(e) => setLhName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lh-level">Tingkat</Label>
              <OptionSelect
                id="lh-level"
                value={lhLevel}
                onChange={(v) => setLhLevel(v as LetterheadLevel)}
                options={LETTERHEAD_LEVEL_OPTIONS}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="lh-left">URL Logo Kiri</Label>
                <Input
                  id="lh-left"
                  value={lhLeft}
                  onChange={(e) => setLhLeft(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lh-right">URL Logo Kanan</Label>
                <Input
                  id="lh-right"
                  value={lhRight}
                  onChange={(e) => setLhRight(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lh-watermark">URL Watermark / Latar</Label>
              <Input
                id="lh-watermark"
                value={lhWatermark}
                onChange={(e) => setLhWatermark(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Kosongkan memakai logo kanan sebagai watermark latar halaman.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lh-template">Template HTML</Label>
              <Textarea
                id="lh-template"
                rows={4}
                className="font-mono text-xs"
                value={lhTemplate}
                onChange={(e) => setLhTemplate(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={lhDefault}
                onChange={(e) => setLhDefault(e.target.checked)}
              />
              Jadikan kop bawaan
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLhOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => void submitLetterhead()} disabled={!lhName.trim()}>
              <Save className="h-4 w-4" />
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={nfOpen} onOpenChange={setNfOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="mt-1">
              {nfId ? "Ubah Format Nomor" : "Tambah Format Nomor"}
            </DialogTitle>
            <DialogDescription>
              Pattern memakai placeholder seperti {`{{SEQ}}`} dan {`{{YEAR}}`}.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="nf-name">Nama Format *</Label>
              <Input
                id="nf-name"
                value={nfName}
                onChange={(e) => setNfName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nf-pattern">Pattern *</Label>
              <Input
                id="nf-pattern"
                className="font-mono text-xs"
                value={nfPattern}
                onChange={(e) => setNfPattern(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="nf-policy">Kebijakan Reset</Label>
                <OptionSelect
                  id="nf-policy"
                  value={nfPolicy}
                  onChange={(v) => setNfPolicy(v as ResetPolicy)}
                  options={RESET_POLICY_OPTIONS}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nf-day">Tanggal Reset (MM-DD)</Label>
                <Input
                  id="nf-day"
                  placeholder="01-07"
                  value={nfResetDay}
                  onChange={(e) => setNfResetDay(e.target.value)}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={nfActive}
                onChange={(e) => setNfActive(e.target.checked)}
              />
              Aktif
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNfOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => void submitNumberFormat()} disabled={!nfName.trim()}>
              <Save className="h-4 w-4" />
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={ltOpen} onOpenChange={setLtOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="mt-1">
              {ltId ? "Ubah Jenis Surat" : "Tambah Jenis Surat"}
            </DialogTitle>
            <DialogDescription>
              Kode dibuat otomatis menjadi huruf besar oleh backend. Kode layanan
              menentukan segmen penomoran surat, dan alur persetujuan kosong
              mengikuti alur milik jenis layanan terkait.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="lt-code">Kode *</Label>
                <Input
                  id="lt-code"
                  className="font-mono text-xs"
                  value={ltCode}
                  disabled={Boolean(ltId)}
                  onChange={(e) => setLtCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lt-category">Kategori</Label>
                <Input
                  id="lt-category"
                  value={ltCategory}
                  onChange={(e) => setLtCategory(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lt-name">Nama *</Label>
              <Input
                id="lt-name"
                value={ltName}
                onChange={(e) => setLtName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="lt-letterhead">Kop Surat</Label>
                <OptionSelect
                  id="lt-letterhead"
                  value={ltLetterhead}
                  onChange={setLtLetterhead}
                  options={[
                    { value: "", label: "Tanpa kop khusus" },
                    ...letterheads.map((h) => ({ value: h.id, label: h.name })),
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lt-format">Format Nomor</Label>
                <OptionSelect
                  id="lt-format"
                  value={ltFormat}
                  onChange={setLtFormat}
                  options={[
                    { value: "", label: "Format bawaan tenant" },
                    ...formats.map((f) => ({ value: f.id, label: f.name })),
                  ]}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="lt-service">Kode Layanan</Label>
                <OptionSelect
                  id="lt-service"
                  value={ltService}
                  onChange={setLtService}
                  options={[
                    { value: "", label: "Tanpa kode layanan" },
                    ...serviceTypes.map((s) => ({
                      value: s.code,
                      label: `${s.code} — ${s.label}`,
                    })),
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lt-flow">Alur Persetujuan</Label>
                <OptionSelect
                  id="lt-flow"
                  value={ltFlow}
                  onChange={setLtFlow}
                  options={[
                    { value: "", label: "Ikuti jenis layanan" },
                    ...approvalFlows.map((f) => ({
                      value: f.id,
                      label: `${f.name} (${f.steps.length} tahap)`,
                    })),
                  ]}
                />
              </div>
            </div>
            {ltId && overviewById.get(ltId)?.next_letter_no ? (
              <p className="text-xs text-muted-foreground">
                Nomor berikutnya:{" "}
                <span className="font-mono">
                  {overviewById.get(ltId)?.next_letter_no}
                </span>
              </p>
            ) : null}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={ltApproval}
                onChange={(e) => setLtApproval(e.target.checked)}
              />
              Memerlukan persetujuan
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={ltActive}
                onChange={(e) => setLtActive(e.target.checked)}
              />
              Aktif
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLtOpen(false)}>
              Batal
            </Button>
            <Button
              onClick={() => void submitLetterType()}
              disabled={!ltName.trim() || (!ltId && !ltCode.trim())}
            >
              <Save className="h-4 w-4" />
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={verOpen} onOpenChange={setVerOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="mt-1">
              {verId ? "Ubah Versi Template" : "Tambah Versi Template"}
            </DialogTitle>
            <DialogDescription>
              `form_schema` berupa JSON: JSON Schema (`properties`) atau daftar `fields`.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="ver-schema">form_schema (JSON) *</Label>
              <Textarea
                id="ver-schema"
                rows={8}
                className="font-mono text-xs"
                value={verSchema}
                onChange={(e) => setVerSchema(e.target.value)}
              />
              {verError ? (
                <p className="text-xs text-destructive">{verError}</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ver-html">Template HTML</Label>
              <Textarea
                id="ver-html"
                rows={6}
                className="font-mono text-xs"
                value={verHtml}
                onChange={(e) => setVerHtml(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ver-note">Catatan Perubahan</Label>
              <Input
                id="ver-note"
                value={verNote}
                onChange={(e) => setVerNote(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVerOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => void submitVersion()}>
              <Save className="h-4 w-4" />
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <LetterTemplateDialog
        open={tplOpen}
        onOpenChange={setTplOpen}
        versionId={tplVersionId}
        versionLabel={tplVersionLabel}
      />
    </div>
  )
}

/**
 * Daftar versi template untuk satu jenis surat.
 *
 * Dipakai di baris tabel "Jenis Surat" yang bisa dibuka-tutup, sehingga
 * katalog dan versi template tampil dalam satu tabel.
 */
function LetterTypeVersionsPanel({
  letterTypeId,
  letterTypeName,
  onAddVersion,
  onEditVersion,
  onOpenTemplate,
}: {
  letterTypeId: string
  letterTypeName: string
  onAddVersion: () => void
  onEditVersion: (version: LetterTypeVersion) => void
  onOpenTemplate: (version: LetterTypeVersion, letterTypeName: string) => void
}) {
  const versionsQ = useLetterTypeVersions(letterTypeId)
  const publishVersion = usePublishLetterTypeVersion()
  const versions = versionsQ.data ?? []

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Versi Template — {letterTypeName}</p>
        <Button size="sm" variant="outline" onClick={onAddVersion}>
          <Plus className="h-4 w-4" />
          Tambah Versi
        </Button>
      </div>

      {versionsQ.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat versi template...
        </div>
      ) : versions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Belum ada versi template untuk jenis surat ini.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-background">
          <table className="w-full min-w-[42rem] text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left">
                <th className="px-3 py-2 font-medium">Versi</th>
                <th className="px-3 py-2 font-medium">Catatan Perubahan</th>
                <th className="px-3 py-2 font-medium">Template</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {versions.map((version) => (
                <tr key={version.id} className="border-t">
                  <td className="px-3 py-2 font-mono text-xs">v{version.version}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {version.change_note ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {version.html_template ? (
                      <Badge variant="outline">HTML</Badge>
                    ) : version.docx_object_id ? (
                      <Badge variant="outline">DOCX</Badge>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {version.is_published ? (
                      <Badge className="bg-emerald-700 text-white">Terbit</Badge>
                    ) : (
                      <Badge variant="outline">Draf</Badge>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onOpenTemplate(version, letterTypeName)}
                      >
                        <LayoutTemplate className="h-4 w-4" />
                        Template
                      </Button>
                      {!version.is_published ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={publishVersion.isPending}
                          onClick={() => publishVersion.mutate(version.id)}
                        >
                          <BadgeCheck className="h-4 w-4" />
                          Terbitkan
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onEditVersion(version)}
                      >
                        Ubah
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
