// ============================================================================
// Persuratan Laboratorium
//
// Susunan berkas (dibaca dari atas ke bawah):
//   1. Utilitas & komponen bersama      kartu, tabel, status memuat/kosong
//   2. Formulir dinamis & pengisian     field template, tanda tangan, pengajuan
//   3. Daftar surat                     tab Surat, Luaran Penelitian, Sampel
//   4. Ajukan surat baru                formulir surat & Bebas Tanggungan Lab
//   5. Edit surat draf                  ubah isi, pratinjau, terbitkan, template
//   6. Konfigurasi                      kop surat, format nomor, jenis surat
// ============================================================================

import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react"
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

// ------------------------------------------------------------ tipe turunan
// Tipe data dari respons API, diturunkan dari hook agar tidak perlu
// mengimpor nama tipe yang tidak terekspor.

type LetterOverview = NonNullable<ReturnType<typeof useLetterTypeOverview>["data"]>
type LetterTypeOverviewItem = NonNullable<LetterOverview["letter_types"]>[number]
type LetterheadItem = NonNullable<ReturnType<typeof useLetterheads>["data"]>[number]
type NumberFormatItem = NonNullable<ReturnType<typeof useNumberFormats>["data"]>[number]
type ResearchOutputItem = NonNullable<
  ReturnType<typeof useResearchOutputs>["data"]
>["items"][number]
type SampleItem = NonNullable<
  ReturnType<typeof useSampleSubmissions>["data"]
>["items"][number]

const DEFAULT_NUMBER_PATTERN = "{{SEQ}}/Lab-FST/{{DOC_CODE}}/{{ROMAN_MONTH}}/{{YEAR}}"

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

function statusBadgeVariant(
  status: LetterStatus,
): "default" | "secondary" | "destructive" | "outline" {
  if (status === "issued") return "default"
  if (status === "revoked") return "destructive"
  if (status === "draft") return "outline"
  return "secondary"
}

function formatTimestamp(value: string | null): string {
  if (!value) return "—"
  return formatDateTime(value)
}

// ------------------------------------------------ komponen bersama

/** Kartu bagian: judul, keterangan singkat, aksi opsional, lalu isi. */
function SectionCard({
  title,
  description,
  action,
  contentClassName,
  children,
}: {
  title: string
  description?: ReactNode
  action?: ReactNode
  contentClassName?: string
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {action ? <div className="pt-2">{action}</div> : null}
      </CardHeader>
      <CardContent className={contentClassName}>{children}</CardContent>
    </Card>
  )
}

/** Indikator memuat data di dalam kartu atau panel. */
function LoadingRow({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" />
      {children}
    </div>
  )
}

/** Pesan ketika daftar kosong atau tidak ada yang cocok. */
function EmptyRow({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>
}

/** Tabel dengan bingkai dan gulir horizontal di layar kecil. */
function DataTable({ minWidth, children }: { minWidth?: string; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className={cn("w-full text-sm", minWidth)}>{children}</table>
    </div>
  )
}

/** Sel header tabel standar. */
function Th({ children, right }: { children?: ReactNode; right?: boolean }) {
  return (
    <th className={cn("px-3 py-2 font-medium", right && "text-right")}>{children}</th>
  )
}

/** Label kecil di atas blok detail, dipakai pada panel samping. */
function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </p>
  )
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
function signatureSlotsOf(
  version?: {
    docx_mappings?: { signatures?: Record<string, string> } | null
  } | null,
): Record<string, string> {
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
 * Pencocokan dibuat per-field dan cukup spesifik: nama field pada template
 * DOCX bisa berbeda-beda, misalnya "Nama Pemohon" atau "Applicant Name".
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

// ------------------------------------------ pemilih & pratinjau bersama

/**
 * Pemilih pengajuan layanan asal surat.
 *
 * Surat yang berasal dari pengajuan otomatis disimpan ke folder layanan
 * terkait, jadi pilihan di sini menentukan ke mana arsipnya berakhir.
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

// ============================================================================
// 3. DAFTAR SURAT
// ============================================================================

type ListTab = "letters" | "research" | "samples"

/** Tab berlogo garis bawah dengan jumlah data di sebelahnya. */
function TabBar<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { key: T; label: string; count: number }[]
  value: T
  onChange: (key: T) => void
}) {
  return (
    <div className="overflow-x-auto border-b">
      <div className="flex min-w-max items-center gap-1 pb-px">
        {tabs.map((t) => {
          const active = value === t.key
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => onChange(t.key)}
              className={cn(
                "flex cursor-pointer items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors",
                active
                  ? "border-emerald-700 text-emerald-900"
                  : "border-transparent text-muted-foreground hover:border-zinc-300 hover:text-foreground",
              )}
            >
              <span>{t.label}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px] font-semibold",
                  active ? "bg-emerald-700 text-white" : "bg-muted text-muted-foreground",
                )}
              >
                {t.count}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function LettersListPage() {
  useDocumentTitle("Daftar Persuratan")

  const [tab, setTab] = useState<ListTab>("letters")
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState<LetterStatus | "">("")
  const [letterTypeId, setLetterTypeId] = useState("")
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

  const letters = lettersQ.data?.items ?? []
  const researchOutputs = researchQ.data?.items ?? []
  const samples = samplesQ.data?.items ?? []
  const letterTypes = useMemo(() => typesQ.data ?? [], [typesQ.data])

  const tabs: { key: ListTab; label: string; count: number }[] = [
    {
      key: "letters",
      label: "Surat",
      count: lettersQ.data?.meta?.total ?? letters.length,
    },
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
        />
        <Button render={<Link to="/letters/new" />}>
          <Plus className="h-4 w-4" />
          Ajukan Surat Baru
        </Button>
      </div>

      <TabBar tabs={tabs} value={tab} onChange={setTab} />

      {tab === "letters" && (
        <LettersPanel
          letters={letters}
          letterTypes={letterTypes}
          isLoading={lettersQ.isLoading}
          search={search}
          onSearchChange={setSearch}
          status={status}
          onStatusChange={setStatus}
          letterTypeId={letterTypeId}
          onLetterTypeChange={setLetterTypeId}
          onResetFilters={() => {
            setSearch("")
            setStatus("")
            setLetterTypeId("")
          }}
        />
      )}

      {tab === "research" && (
        <ResearchPanel
          outputs={researchOutputs}
          isLoading={researchQ.isLoading}
        />
      )}

      {tab === "samples" && (
        <SamplesPanel samples={samples} isLoading={samplesQ.isLoading} />
      )}
    </div>
  )
}

// -------------------------------------------------- tab: Surat

interface LettersPanelProps {
  letters: Letter[]
  letterTypes: LetterType[]
  isLoading: boolean
  search: string
  onSearchChange: (value: string) => void
  status: LetterStatus | ""
  onStatusChange: (value: LetterStatus | "") => void
  letterTypeId: string
  onLetterTypeChange: (value: string) => void
  onResetFilters: () => void
}

function LettersPanel({
  letters,
  letterTypes,
  isLoading,
  search,
  onSearchChange,
  status,
  onStatusChange,
  letterTypeId,
  onLetterTypeChange,
  onResetFilters,
}: LettersPanelProps) {
  const [activeLetterId, setActiveLetterId] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  const issueLetter = useIssueLetter()
  const revokeLetter = useRevokeLetter()
  const deleteLetter = useDeleteLetter()
  const downloadUrl = useLetterDownloadUrl()
  const deleteAttachment = useDeleteLetterAttachment()
  const previewPdf = usePreviewLetterPdf()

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

  return (
    <>
      <LetterFilterBar
        search={search}
        onSearchChange={onSearchChange}
        status={status}
        onStatusChange={onStatusChange}
        statusOptions={statusOptions}
        letterTypeId={letterTypeId}
        onLetterTypeChange={onLetterTypeChange}
        typeOptions={typeOptions}
        onReset={onResetFilters}
      />

      <div className="overflow-hidden rounded-xl border bg-card">
        {isLoading ? (
          <LoadingRow>Memuat daftar surat...</LoadingRow>
        ) : letters.length === 0 ? (
          <EmptyRow>Belum ada surat yang cocok dengan filter.</EmptyRow>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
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

      {activeLetterId ? (
        <LetterDetailDrawer
          key={activeLetterId}
          letterId={activeLetterId}
          onClose={() => setActiveLetterId(null)}
          onIssue={(id) => issueLetter.mutate({ id })}
          onRevoke={(id, reason) => revokeLetter.mutate({ id, reason })}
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
      ) : null}

      <LetterPreviewDialog url={previewUrl} onClose={closePreview} />
    </>
  )
}

/** Baris filter di atas tabel surat: cari, status, jenis, dan reset. */
function LetterFilterBar({
  search,
  onSearchChange,
  status,
  onStatusChange,
  statusOptions,
  letterTypeId,
  onLetterTypeChange,
  typeOptions,
  onReset,
}: {
  search: string
  onSearchChange: (value: string) => void
  status: LetterStatus | ""
  onStatusChange: (value: LetterStatus | "") => void
  statusOptions: { value: string; label: string }[]
  letterTypeId: string
  onLetterTypeChange: (value: string) => void
  typeOptions: { value: string; label: string }[]
  onReset: () => void
}) {
  return (
    <div className="rounded-xl border bg-card p-3.5">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="relative lg:col-span-6">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari nomor surat, subjek, atau isi surat..."
            className="pl-9"
            aria-label="Cari surat"
          />
        </div>
        <div className="lg:col-span-3">
          <OptionSelect
            value={status}
            onChange={(v) => onStatusChange(v as LetterStatus | "")}
            options={statusOptions}
            aria-label="Filter status surat"
          />
        </div>
        <div className="lg:col-span-2">
          <OptionSelect
            value={letterTypeId}
            onChange={onLetterTypeChange}
            options={typeOptions}
            aria-label="Filter jenis surat"
          />
        </div>
        <div className="flex items-center lg:col-span-1">
          <Button
            variant="outline"
            size="icon-sm"
            onClick={onReset}
            title="Reset filter"
            aria-label="Reset filter"
          >
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  )
}

// -------------------------------------------- panel detail surat (drawer)

interface LetterDetailDrawerProps {
  letterId: string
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

/**
 * Detail satu surat dalam drawer. Dirender ulang (lewat `key`) setiap kali
 * surat lain dibuka, sehingga isian form selalu kosong di awal.
 */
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
  const letter = letterQ.data
  const previewPdfQ = useLetterPreviewPdfUrl(letter?.id ?? null, Boolean(letter?.id))
  const [revokeMode, setRevokeMode] = useState(false)
  const [reason, setReason] = useState("")

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <DrawerContent className="max-w-2xl">
        <DrawerHeader>
          <DrawerTitle>Detail Surat</DrawerTitle>
          <DrawerDescription>
            {letter?.letter_no ?? "Surat draf (belum memiliki nomor)"}
          </DrawerDescription>
        </DrawerHeader>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {letterQ.isLoading ? (
            <LoadingRow>Memuat detail surat...</LoadingRow>
          ) : !letter ? (
            <EmptyRow>Surat tidak ditemukan.</EmptyRow>
          ) : (
            <>
              <LetterSummary letter={letter} />
              <Separator />
              <LetterBodySection letter={letter} />

              <div>
                <SectionLabel>Pratinjau Surat</SectionLabel>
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
              <LetterAttachmentsSection
                letter={letter}
                onDeleteAttachment={onDeleteAttachment}
              />
            </>
          )}
        </div>

        <DrawerFooter>
          <LetterDrawerActions
            letter={letter}
            revokeMode={revokeMode}
            onRevokeModeChange={setRevokeMode}
            reason={reason}
            onReasonChange={setReason}
            revokePending={revokePending}
            deletePending={deletePending}
            issuePending={issuePending}
            previewPending={previewPending}
            onRevoke={onRevoke}
            onDelete={onDelete}
            onIssue={onIssue}
            onPreview={onPreview}
            onDownload={onDownload}
          />
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}

/** Ringkasan atas: status, nomor, subjek, pengirim, dan catatan pencabutan. */
function LetterSummary({ letter }: { letter: Letter }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={statusBadgeVariant(letter.status)}>
          {LETTER_STATUS_LABEL[letter.status] ?? letter.status}
        </Badge>
        {letter.doc_code ? <Badge variant="outline">{letter.doc_code}</Badge> : null}
        <span className="text-xs text-muted-foreground">
          Terbit: {formatTimestamp(letter.issued_at)}
        </span>
      </div>

      <div>
        <SectionLabel>Subjek</SectionLabel>
        <p className="text-sm">{letter.subject ?? "—"}</p>
      </div>

      <div>
        <SectionLabel>Pengirim</SectionLabel>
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
    </div>
  )
}

/** Isi surat (pasangan kunci–nilai dari `body_data`) dan daftar tanda tangan. */
function LetterBodySection({ letter }: { letter: Letter }) {
  const entries = Object.entries(letter.body_data ?? {}).filter(
    ([key]) => key !== "signatures",
  )
  const signatureSlots = Object.entries(initialSignatureSlots(letter.body_data))

  return (
    <div>
      <SectionLabel>Isi Surat</SectionLabel>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">Isi surat kosong.</p>
      ) : (
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {entries.map(([key, value]) => (
            <div key={key} className="rounded-lg border p-2.5">
              <dt className="text-xs text-muted-foreground">{key}</dt>
              <dd className="break-words text-sm">{textValue(value)}</dd>
            </div>
          ))}
        </dl>
      )}

      {signatureSlots.length > 0 ? (
        <div className="mt-2 rounded-lg border p-2.5">
          <p className="text-xs text-muted-foreground">Tanda Tangan</p>
          <ul className="mt-1 space-y-0.5">
            {signatureSlots.map(([slot, value]) => (
              <li key={slot} className="text-sm">
                {slot}: {value.mode === "qr" ? "QR verifikasi" : "gambar"}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/** Lampiran surat: daftar berkas, lalu form untuk melampirkan objek baru. */
function LetterAttachmentsSection({
  letter,
  onDeleteAttachment,
}: {
  letter: Letter
  onDeleteAttachment: (letterId: string, attachmentId: string) => void
}) {
  const addAttachment = useAddLetterAttachment()
  const [storageObjectId, setStorageObjectId] = useState("")
  const [filename, setFilename] = useState("")

  const canAttach =
    Boolean(storageObjectId.trim()) && Boolean(filename.trim()) && !addAttachment.isPending

  return (
    <div>
      <SectionLabel>Lampiran</SectionLabel>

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
              <Button
                size="icon-sm"
                variant="ghost"
                title="Hapus lampiran"
                aria-label="Hapus lampiran"
                onClick={() => onDeleteAttachment(letter.id, attachment.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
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
          disabled={!canAttach}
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
  )
}

/**
 * Tombol aksi di footer drawer. Menyesuaikan status surat:
 * - draf: Edit, Hapus Draf, Terbitkan
 * - terbit: Cabut (membuka isian alasan), Unduh
 * - semua status: Pratinjau
 */
function LetterDrawerActions({
  letter,
  revokeMode,
  onRevokeModeChange,
  reason,
  onReasonChange,
  revokePending,
  deletePending,
  issuePending,
  previewPending,
  onRevoke,
  onDelete,
  onIssue,
  onPreview,
  onDownload,
}: {
  letter: Letter | undefined
  revokeMode: boolean
  onRevokeModeChange: (value: boolean) => void
  reason: string
  onReasonChange: (value: string) => void
  revokePending: boolean
  deletePending: boolean
  issuePending: boolean
  previewPending: boolean
  onRevoke: (id: string, reason: string) => void
  onDelete: (id: string) => void
  onIssue: (id: string) => void
  onPreview: (letter: Letter) => void
  onDownload: (letter: Letter) => void
}) {
  if (revokeMode) {
    return (
      <div className="space-y-2">
        <Label htmlFor="revoke-reason">Alasan pencabutan</Label>
        <Textarea
          id="revoke-reason"
          rows={3}
          value={reason}
          onChange={(e) => onReasonChange(e.target.value)}
          placeholder="Alasan wajib diisi..."
        />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onRevokeModeChange(false)}>
            Batal
          </Button>
          <Button
            variant="destructive"
            disabled={!reason.trim() || revokePending}
            onClick={() => {
              if (letter) onRevoke(letter.id, reason)
              onRevokeModeChange(false)
            }}
          >
            <Ban className="h-4 w-4" />
            Cabut Surat
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap justify-end gap-2">
      {letter ? (
        <Button variant="outline" onClick={() => onPreview(letter)} disabled={previewPending}>
          <Eye className="h-4 w-4" />
          Pratinjau
        </Button>
      ) : null}

      {letter?.status === "draft" ? (
        <>
          <Button variant="outline" render={<Link to={`/letters/${letter.id}/edit`} />}>
            <Pencil className="h-4 w-4" />
            Edit
          </Button>
          <Button
            variant="outline"
            onClick={() => onDelete(letter.id)}
            disabled={deletePending}
          >
            <Trash2 className="h-4 w-4" />
            Hapus Draf
          </Button>
          <Button onClick={() => onIssue(letter.id)} disabled={issuePending}>
            <FileText className="h-4 w-4" />
            Terbitkan
          </Button>
        </>
      ) : null}

      {letter?.status === "issued" ? (
        <>
          <Button variant="outline" onClick={() => onRevokeModeChange(true)}>
            <Ban className="h-4 w-4" />
            Cabut
          </Button>
          <Button onClick={() => onDownload(letter)} disabled={!letter.pdf_object_id}>
            <Download className="h-4 w-4" />
            Unduh
          </Button>
        </>
      ) : null}
    </div>
  )
}

// ----------------------------------------------- tab: Luaran Penelitian

function ResearchPanel({
  outputs,
  isLoading,
}: {
  outputs: ResearchOutputItem[]
  isLoading: boolean
}) {
  const createOutput = useCreateResearchOutput()
  const verifyOutput = useVerifyResearchOutput()
  const deleteOutput = useDeleteResearchOutput()

  return (
    <SectionCard
      title="Luaran Penelitian"
      description="Luaran yang sudah diverifikasi menjadi prasyarat penerbitan Surat Bebas Tanggungan Lab."
    >
      <ResearchOutputForm
        onSubmit={(payload) => createOutput.mutate(payload)}
        pending={createOutput.isPending}
      />
      <Separator className="my-4" />

      {isLoading ? (
        <LoadingRow>Memuat luaran penelitian...</LoadingRow>
      ) : outputs.length === 0 ? (
        <EmptyRow>Belum ada luaran penelitian tercatat.</EmptyRow>
      ) : (
        <DataTable minWidth="min-w-[44rem]">
          <thead className="bg-muted/50">
            <tr className="text-left">
              <Th>Pemohon</Th>
              <Th>Judul</Th>
              <Th>Jenis</Th>
              <Th>Verifikasi</Th>
              <Th right>Aksi</Th>
            </tr>
          </thead>
          <tbody>
            {outputs.map((output) => (
              <tr key={output.id} className="border-t">
                <td className="px-3 py-2">
                  <div>{output.applicant_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {output.applicant_id ?? "—"}
                  </div>
                </td>
                <td className="px-3 py-2">{output.title}</td>
                <td className="px-3 py-2 text-xs">
                  {RESEARCH_OUTPUT_TYPE_LABEL[output.output_type] ?? output.output_type}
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
                        verifyOutput.mutate({ id: output.id, verified: !output.verified })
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
        </DataTable>
      )}
    </SectionCard>
  )
}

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

// ------------------------------------------------ tab: Penerimaan Sampel

function SamplesPanel({
  samples,
  isLoading,
}: {
  samples: SampleItem[]
  isLoading: boolean
}) {
  const createSample = useCreateSampleSubmission()
  const deleteSample = useDeleteSampleSubmission()

  return (
    <SectionCard
      title="Penerimaan Sampel (Form F-06)"
      description="Catat sampel yang diterima laboratorium beserta kondisinya."
    >
      <SampleSubmissionForm
        onSubmit={(payload) => createSample.mutate(payload)}
        pending={createSample.isPending}
      />
      <Separator className="my-4" />

      {isLoading ? (
        <LoadingRow>Memuat penerimaan sampel...</LoadingRow>
      ) : samples.length === 0 ? (
        <EmptyRow>Belum ada penerimaan sampel.</EmptyRow>
      ) : (
        <DataTable minWidth="min-w-[44rem]">
          <thead className="bg-muted/50">
            <tr className="text-left">
              <Th>Pemohon</Th>
              <Th>Deskripsi Sampel</Th>
              <Th>Jumlah</Th>
              <Th>Diterima</Th>
              <Th right>Aksi</Th>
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
        </DataTable>
      )}
    </SectionCard>
  )
}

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

  const canSubmit = !pending && Boolean(applicantName.trim()) && Boolean(description.trim())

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
        <Button type="submit" disabled={!canSubmit}>
          <Plus className="h-4 w-4" />
          Simpan Penerimaan Sampel
        </Button>
      </div>
    </form>
  )
}

// ============================================================================
// 4. AJUKAN SURAT BARU
// ============================================================================

export function LetterCreatePage() {
  useDocumentTitle("Buat Pengajuan Surat")

  const [clearanceMode, setClearanceMode] = useState(false)
  const [issuedLetterId, setIssuedLetterId] = useState<string | null>(null)

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[{ label: "Persuratan" }, { label: "Ajukan Surat Baru" }]}
        title="Ajukan Surat Baru"
        subtitle="Pilih jenis surat dan lengkapi formulir dinamis sesuai template."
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
        <ClearancePanel issuedLetterId={issuedLetterId} onIssued={setIssuedLetterId} />
      ) : (
        <NewLetterForm issuedLetterId={issuedLetterId} onIssued={setIssuedLetterId} />
      )}
    </div>
  )
}

// ----------------------------------- mode: Surat Bebas Tanggungan Lab

function ClearancePanel({
  issuedLetterId,
  onIssued,
}: {
  issuedLetterId: string | null
  onIssued: (id: string | null) => void
}) {
  const checkClearance = useCheckClearance()
  const issueClearance = useIssueClearanceLetter()

  const [applicantId, setApplicantId] = useState("")
  const [applicantName, setApplicantName] = useState("")
  const [result, setResult] = useState<
    Awaited<ReturnType<typeof checkClearance.mutateAsync>> | null
  >(null)

  const hasIdentity = Boolean(applicantId.trim() || applicantName.trim())

  const handleCheck = async () => {
    const checked = await checkClearance.mutateAsync({
      applicant_id: applicantId.trim() || null,
      applicant_name: applicantName.trim() || null,
    })
    setResult(checked)
  }

  const handleIssue = async () => {
    const issued = await issueClearance.mutateAsync({
      applicant_id: applicantId.trim() || null,
      applicant_name: applicantName.trim() || null,
    })
    onIssued(issued.id)
  }

  return (
    <SectionCard
      title="Surat Bebas Tanggungan Lab"
      description="Periksa kelayakan pemohon lebih dulu. Surat hanya dapat terbit bila seluruh pengajuan sudah bebas tanggungan dan luaran penelitiannya terverifikasi."
      contentClassName="space-y-4"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="clearance-nim">NIM / NID</Label>
          <Input
            id="clearance-nim"
            value={applicantId}
            onChange={(e) => setApplicantId(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="clearance-name">Nama Pemohon</Label>
          <Input
            id="clearance-name"
            value={applicantName}
            onChange={(e) => setApplicantName(e.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={checkClearance.isPending || !hasIdentity}
          onClick={() => void handleCheck()}
        >
          <ShieldCheck className="h-4 w-4" />
          Periksa Kelayakan
        </Button>
        <Button
          disabled={!result?.eligible || issueClearance.isPending}
          onClick={() => void handleIssue()}
        >
          <FileText className="h-4 w-4" />
          Terbitkan Surat
        </Button>
      </div>

      {result ? (
        <div
          className={cn(
            "rounded-lg border p-3 text-sm",
            result.eligible
              ? "border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/30"
              : "border-destructive/40 bg-destructive/5",
          )}
        >
          <p className="font-medium">
            {result.eligible
              ? "Pemohon berhak atas Surat Bebas Tanggungan Lab."
              : "Belum berhak — masih ada yang tertunda:"}
          </p>
          <ul className="mt-1 list-disc pl-5 text-muted-foreground">
            {result.outstanding.length === 0 ? (
              <li>Tidak ada tanggungan yang tersisa.</li>
            ) : (
              result.outstanding.map((item) => <li key={item}>{item}</li>)
            )}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            Pengajuan layanan: {result.service_request_count} · Luaran penelitian:{" "}
            {result.research_output_count}
          </p>
        </div>
      ) : null}

      {issuedLetterId ? (
        <Button variant="outline" render={<Link to="/letters" />}>
          <FileText className="h-4 w-4" />
          Lihat di Daftar Surat
        </Button>
      ) : null}
    </SectionCard>
  )
}

// --------------------------------------------- mode: formulir surat

/**
 * Formulir pengajuan surat biasa: pilih jenis & versi template, isi field,
 * pilih tanda tangan, lalu simpan sebagai draf atau langsung terbitkan.
 */
function NewLetterForm({
  issuedLetterId,
  onIssued,
}: {
  issuedLetterId: string | null
  onIssued: (id: string | null) => void
}) {
  const typesQ = useLetterTypes(true)
  const formatsQ = useNumberFormats()
  const createLetter = useCreateLetter()
  const issueLetter = useIssueLetter()

  const [letterTypeId, setLetterTypeId] = useState("")
  const [versionId, setVersionId] = useState("")
  const [subject, setSubject] = useState("")
  const [bodyData, setBodyData] = useState<Record<string, string>>({})
  const [signatures, setSignatures] = useState<Record<string, SignatureSlotValue>>({})
  const [serviceRequestId, setServiceRequestId] = useState("")
  const [selectedRequest, setSelectedRequest] = useState<ServiceRequest | null>(null)
  const [issueNow, setIssueNow] = useState(false)

  // Field yang sudah diubah manual tidak ditimpa otomatis.
  const editedKeys = useRef(new Set<string>())

  const letterTypes = useMemo(() => typesQ.data ?? [], [typesQ.data])
  const formats = formatsQ.data ?? []
  const selectedType: LetterType | undefined = letterTypes.find(
    (t) => t.id === letterTypeId,
  )
  const selectedFormat = formats.find((f) => f.id === selectedType?.number_format_id)

  const versionsQ = useLetterTypeVersions(letterTypeId || null)
  const versions = useMemo(() => versionsQ.data ?? [], [versionsQ.data])
  const publishedVersion = versions.find((v) => v.is_published)
  const activeVersion =
    versions.find((v) => v.id === versionId) ?? publishedVersion ?? versions[0]

  // Ganti jenis surat → kosongkan versi terpilih & isian formulir. Dilakukan
  // saat render (bukan di dalam effect) supaya tidak ada render berantai.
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

  // Isi otomatis: nilai awal template lebih dulu, lalu data pengajuan layanan
  // (yang lebih spesifik) menimpanya.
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

  // Pengajuan layanan terpilih mengisi subjek jika masih kosong.
  const handleSelectRequest = (request: ServiceRequest | null) => {
    setSelectedRequest(request)
    if (request && !subject.trim()) setSubject(request.title)
  }

  const typeOptions = useMemo(
    () => [
      { value: "", label: "Pilih jenis surat..." },
      ...letterTypes.map((t) => ({ value: t.id, label: `${t.code} — ${t.name}` })),
    ],
    [letterTypes],
  )

  const versionOptions = useMemo(
    () => [
      {
        value: "",
        label: publishedVersion ? `Versi ${publishedVersion.version}` : "Pilih versi...",
      },
      ...versions.map((v) => ({
        value: v.id,
        label: `Versi ${v.version}${v.is_published ? " (terbit)" : ""}`,
      })),
    ],
    [versions, publishedVersion],
  )

  const handleSubmit = async (e: FormEvent) => {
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
      onIssued(issued.id)
    } else {
      onIssued(draft.id)
    }
  }

  const canSubmit =
    Boolean(letterTypeId) &&
    Boolean(activeVersion) &&
    !createLetter.isPending &&
    !issueLetter.isPending

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
      {/* 1. Jenis & template */}
      <SectionCard
        title="Jenis & Template Surat"
        description="Template diambil dari versi yang diterbitkan untuk jenis surat terpilih."
        contentClassName="grid grid-cols-1 gap-3 md:grid-cols-2"
      >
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
          <p className="text-xs text-muted-foreground md:col-span-2">
            Jenis surat ini memerlukan persetujuan sebelum terbit.
          </p>
        ) : null}
      </SectionCard>

      {/* 2. Isi formulir */}
      <SectionCard
        title="Isi Formulir"
        description="Field diambil otomatis dari form_schema versi template."
      >
        {versionsQ.isLoading ? (
          <LoadingRow>Memuat template...</LoadingRow>
        ) : !activeVersion ? (
          <EmptyRow>Pilih jenis surat terlebih dahulu.</EmptyRow>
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
      </SectionCard>

      {/* 3. Tanda tangan */}
      {Object.keys(signatureSlotsOf(activeVersion)).length > 0 ? (
        <SectionCard
          title="Tanda Tangan"
          description="Pilih penanda tangan dan profil yang dipakai pada surat ini."
        >
          <SignatureSlotsField
            slots={signatureSlotsOf(activeVersion)}
            value={signatures}
            onChange={setSignatures}
          />
        </SectionCard>
      ) : null}

      {/* 4. Pratinjau nomor */}
      {selectedFormat ? (
        <NumberPreviewCard
          pattern={selectedFormat.pattern}
          resetPolicy={selectedFormat.reset_policy}
          docCode={selectedType?.code ?? null}
          onPreviewed={() => onIssued(null)}
        />
      ) : null}

      {/* 5. Simpan */}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={issueNow}
            onChange={(e) => setIssueNow(e.target.checked)}
          />
          Terbitkan langsung setelah disimpan
        </label>
        <Button type="submit" disabled={!canSubmit}>
          <Save className="h-4 w-4" />
          {issueNow ? "Simpan & Terbitkan" : "Simpan sebagai Draf"}
        </Button>
      </div>

      {issuedLetterId ? (
        <div className="rounded-lg border border-emerald-600/40 bg-emerald-50 p-3 text-sm dark:bg-emerald-950/30">
          <p className="font-medium">Surat berhasil disimpan.</p>
          <Button className="mt-2" variant="outline" render={<Link to="/letters" />}>
            <FileText className="h-4 w-4" />
            Lihat di Daftar Surat
          </Button>
        </div>
      ) : null}
    </form>
  )
}

/**
 * Pratinjau nomor surat berikutnya. Hanya menghitung di peramban; nomor
 * belum dipakai sampai surat diterbitkan.
 */
function NumberPreviewCard({
  pattern,
  resetPolicy,
  docCode,
  onPreviewed,
}: {
  pattern: string
  resetPolicy: ResetPolicy
  docCode: string | null
  onPreviewed: () => void
}) {
  const previewNumber = usePreviewNumberFormat()

  const handlePreview = async () => {
    const result = await previewNumber.mutateAsync({ pattern, doc_code: docCode })
    onPreviewed()
    window.alert(
      `Pratinjau nomor: ${result.letter_no}\n\nPeriod: ${result.period_key}\nScope: ${result.scope_key}`,
    )
  }

  return (
    <SectionCard
      title="Pratinjau Nomor"
      description={
        <>
          Format: <code className="font-mono">{pattern}</code> (
          {RESET_POLICY_LABEL[resetPolicy]})
        </>
      }
    >
      <Button
        type="button"
        variant="outline"
        onClick={() => void handlePreview()}
        disabled={previewNumber.isPending}
      >
        <FileText className="h-4 w-4" />
        Lihat Pratinjau Nomor
      </Button>
    </SectionCard>
  )
}

// ============================================================================
// 5. EDIT SURAT DRAF
// ============================================================================

export function LetterEditPage() {
  useDocumentTitle("Edit Surat")

  const { id = "" } = useParams()
  const navigate = useNavigate()

  const letterQ = useLetter(id || null)
  const updateLetter = useUpdateLetter()
  const issueLetter = useIssueLetter()
  const previewPdf = usePreviewLetterPdf()

  const letter = letterQ.data
  const versionQ = useLetterTypeVersion(letter?.letter_type_version_id ?? null)

  const [subject, setSubject] = useState("")
  const [bodyData, setBodyData] = useState<Record<string, string>>({})
  const [signatures, setSignatures] = useState<Record<string, SignatureSlotValue>>({})
  const [serviceRequestId, setServiceRequestId] = useState("")
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [templateOpen, setTemplateOpen] = useState(false)
  const [savedTemplate, setSavedTemplate] = useState<SavedLetterTemplate | null>(null)
  const editedKeys = useRef(new Set<string>())

  const fields = useMemo(
    () => normalizeLetterFormSchema(versionQ.data?.form_schema),
    [versionQ.data],
  )

  // Muat isian surat sekali saja, saat datanya pertama kali tersedia.
  const [loadedLetterId, setLoadedLetterId] = useState<string | null>(null)
  if (letter && loadedLetterId !== letter.id) {
    setLoadedLetterId(letter.id)
    setSubject(letter.subject ?? "")
    setBodyData(initialBodyData(fields, letter.body_data))
    setSignatures(initialSignatureSlots(letter.body_data))
    setServiceRequestId(letter.source_service_request_id ?? "")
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
      for (const [key, value] of Object.entries(prefillFromRequest(request, fields))) {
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

  if (letterQ.isLoading) {
    return <LoadingRow>Memuat surat...</LoadingRow>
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
        />
        <Button variant="outline" render={<Link to="/letters" />}>
          Kembali ke Daftar Surat
        </Button>
      </div>
    )
  }

  const isDraft = letter.status === "draft"
  const signatureSlots = signatureSlotsOf(versionQ.data)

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
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={statusBadgeVariant(letter.status)}>
          {LETTER_STATUS_LABEL[letter.status] ?? letter.status}
        </Badge>
        {letter.subject ? (
          <span className="text-sm text-muted-foreground">{letter.subject}</span>
        ) : null}
      </div>

      {/* 1. Subjek & pengajuan */}
      <SectionCard
        title="Surat & Pengajuan"
        description="Surat dari pengajuan layanan otomatis diarsipkan ke folder layanan terkait."
        contentClassName="grid grid-cols-1 gap-3 md:grid-cols-2"
      >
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
      </SectionCard>

      {/* 2. Isi surat */}
      <SectionCard
        title="Isi Surat"
        description="Field diambil otomatis dari template versi yang dipakai surat ini."
      >
        {fields.length === 0 ? (
          <EmptyRow>Template surat ini tidak punya field formulir.</EmptyRow>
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
      </SectionCard>

      {/* 3. Tanda tangan */}
      {Object.keys(signatureSlots).length > 0 ? (
        <SectionCard
          title="Tanda Tangan"
          description="Pilih penanda tangan dan profil yang dipakai pada surat ini."
        >
          <SignatureSlotsField
            slots={signatureSlots}
            value={signatures}
            onChange={setSignatures}
          />
        </SectionCard>
      ) : null}

      {savedTemplate ? (
        <div className="rounded-lg border border-emerald-600/40 bg-emerald-50 p-3 text-sm dark:bg-emerald-950/30">
          <p className="font-medium">
            Template tersimpan sebagai {savedTemplate.letter_type.code} —{" "}
            {savedTemplate.letter_type.name} (versi {savedTemplate.version.version},
            belum terbit).
          </p>
          <Button className="mt-2" variant="outline" render={<Link to="/letters/config" />}>
            <Settings2 className="h-4 w-4" />
            Buka Konfigurasi Surat
          </Button>
        </div>
      ) : null}

      {/* 4. Aksi */}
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
          disabled={!isDraft}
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

      <SaveAsTemplateDialog
        open={templateOpen}
        onOpenChange={setTemplateOpen}
        letter={letter}
        onSaved={setSavedTemplate}
      />
    </div>
  )
}

/**
 * Simpan isi surat draf sebagai template baru, untuk jenis surat baru atau
 * sebagai versi baru pada jenis surat asal. Template belum terbit sampai admin
 * memverifikasinya di Konfigurasi Surat.
 */
function SaveAsTemplateDialog({
  open,
  onOpenChange,
  letter,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  letter: Letter
  onSaved: (template: SavedLetterTemplate) => void
}) {
  const saveAsTemplate = useSaveLetterAsTemplate()
  const [name, setName] = useState("")
  const [code, setCode] = useState("")
  const [target, setTarget] = useState<"type" | "version">("type")

  const handleSubmit = async () => {
    const result = await saveAsTemplate.mutateAsync({
      id: letter.id,
      payload: {
        name: name.trim(),
        code: code.trim() || null,
        target,
        letter_type_id: letter.letter_type_id,
      },
    })
    onSaved(result)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="mt-1">Simpan sebagai Template</DialogTitle>
          <DialogDescription>
            Isi surat saat ini disimpan sebagai template baru. Template belum terbit
            sampai admin memverifikasinya di Konfigurasi Surat.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="template-name">Nama Template *</Label>
            <Input
              id="template-name"
              value={name}
              placeholder="Contoh: Surat Izin Penelitian Laboratorium Fisika"
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="template-code">Kode Template</Label>
            <Input
              id="template-code"
              value={code}
              placeholder="Dibuat otomatis bila dikosongkan"
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="template-target">Tujuan</Label>
            <OptionSelect
              id="template-target"
              value={target}
              onChange={(v) => setTarget(v as "type" | "version")}
              options={[
                { value: "type", label: "Jenis surat baru" },
                { value: "version", label: "Versi baru pada jenis surat asal" },
              ]}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            onClick={() => void handleSubmit()}
            disabled={!name.trim() || saveAsTemplate.isPending}
          >
            <Save className="h-4 w-4" />
            Simpan Template
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ============================================================================
// 6. KONFIGURASI SURAT & PENOMORAN (ADMIN)
// ============================================================================

export function LetterAdminConfigPage() {
  useDocumentTitle("Konfigurasi Persuratan")

  const letterheadsQ = useLetterheads()
  const formatsQ = useNumberFormats()
  const typesQ = useLetterTypes()
  const overviewQ = useLetterTypeOverview()

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[{ label: "Persuratan" }, { label: "Konfigurasi" }]}
        title="Konfigurasi Surat & Penomoran"
        subtitle="Atur kop surat, pola nomor otomatis, dan versi template surat lewat editor HTML."
      />

      <LetterheadSection
        letterheads={letterheadsQ.data ?? []}
        isLoading={letterheadsQ.isLoading}
      />

      <NumberFormatSection
        formats={formatsQ.data ?? []}
        isLoading={formatsQ.isLoading}
      />

      <LetterTypeSection
        letterTypes={typesQ.data ?? []}
        isLoading={typesQ.isLoading}
        overview={overviewQ.data}
        letterheads={letterheadsQ.data ?? []}
        formats={formatsQ.data ?? []}
      />
    </div>
  )
}

// ----------------------------------------------------- 6a. kop surat

function LetterheadSection({
  letterheads,
  isLoading,
}: {
  letterheads: LetterheadItem[]
  isLoading: boolean
}) {
  const deleteLetterhead = useDeleteLetterhead()
  // `item: null` berarti mode tambah; dialog hanya dirender saat terbuka.
  const [dialog, setDialog] = useState<{ item: LetterheadItem | null } | null>(null)

  return (
    <SectionCard
      title="Kop Surat"
      description="Kop surat multi-level: platform, fakultas, atau laboratorium."
      action={
        <Button size="sm" onClick={() => setDialog({ item: null })}>
          <Plus className="h-4 w-4" />
          Tambah Kop
        </Button>
      }
    >
      {isLoading ? (
        <LoadingRow>Memuat kop surat...</LoadingRow>
      ) : letterheads.length === 0 ? (
        <EmptyRow>Belum ada kop surat.</EmptyRow>
      ) : (
        <DataTable minWidth="min-w-[40rem]">
          <thead className="bg-muted/50">
            <tr className="text-left">
              <Th>Nama</Th>
              <Th>Tingkat</Th>
              <Th>Logo</Th>
              <Th>Default</Th>
              <Th right>Aksi</Th>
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
                <td className="px-3 py-2 text-xs">{head.is_default ? "Ya" : "—"}</td>
                <td className="px-3 py-2">
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setDialog({ item: head })}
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
        </DataTable>
      )}

      {dialog ? (
        <LetterheadDialog item={dialog.item} onClose={() => setDialog(null)} />
      ) : null}
    </SectionCard>
  )
}

function LetterheadDialog({
  item,
  onClose,
}: {
  item: LetterheadItem | null
  onClose: () => void
}) {
  const createLetterhead = useCreateLetterhead()
  const updateLetterhead = useUpdateLetterhead()

  const [name, setName] = useState(item?.name ?? "")
  const [level, setLevel] = useState<LetterheadLevel>(item?.level ?? "laboratory")
  const [logoLeft, setLogoLeft] = useState(item?.logo_left_url ?? "")
  const [logoRight, setLogoRight] = useState(item?.logo_right_url ?? "")
  const [watermark, setWatermark] = useState(item?.watermark_url ?? "")
  const [template, setTemplate] = useState(item?.html_template ?? "")
  const [isDefault, setIsDefault] = useState(item?.is_default ?? false)

  const handleSubmit = async () => {
    const payload = {
      name: name.trim(),
      level,
      logo_left_url: logoLeft.trim() || null,
      logo_right_url: logoRight.trim() || null,
      watermark_url: watermark.trim() || null,
      html_template: template,
      is_default: isDefault,
    }
    if (item) await updateLetterhead.mutateAsync({ id: item.id, payload })
    else await createLetterhead.mutateAsync(payload)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="mt-1">
            {item ? "Ubah Kop Surat" : "Tambah Kop Surat"}
          </DialogTitle>
          <DialogDescription>
            Kop surat dipakai saat surat diterbitkan (nama, logo, dan template HTML).
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="lh-name">Nama Kop *</Label>
            <Input id="lh-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lh-level">Tingkat</Label>
            <OptionSelect
              id="lh-level"
              value={level}
              onChange={(v) => setLevel(v as LetterheadLevel)}
              options={LETTERHEAD_LEVEL_OPTIONS}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="lh-left">URL Logo Kiri</Label>
              <Input id="lh-left" value={logoLeft} onChange={(e) => setLogoLeft(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lh-right">URL Logo Kanan</Label>
              <Input id="lh-right" value={logoRight} onChange={(e) => setLogoRight(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lh-watermark">URL Watermark / Latar</Label>
            <Input
              id="lh-watermark"
              value={watermark}
              onChange={(e) => setWatermark(e.target.value)}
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
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            Jadikan kop bawaan
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={!name.trim()}>
            <Save className="h-4 w-4" />
            Simpan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// --------------------------------------------- 6b. format penomoran

function NumberFormatSection({
  formats,
  isLoading,
}: {
  formats: NumberFormatItem[]
  isLoading: boolean
}) {
  const deleteFormat = useDeleteNumberFormat()
  const [dialog, setDialog] = useState<{ item: NumberFormatItem | null } | null>(null)

  return (
    <SectionCard
      title="Format Penomoran"
      description={
        <>
          Placeholder tersedia:{" "}
          {NUMBER_PATTERN_VARIABLES.map((v) => (
            <code key={v} className="mr-1 font-mono text-xs">
              {v}
            </code>
          ))}
        </>
      }
      action={
        <Button size="sm" onClick={() => setDialog({ item: null })}>
          <Plus className="h-4 w-4" />
          Tambah Format
        </Button>
      }
    >
      {isLoading ? (
        <LoadingRow>Memuat format nomor...</LoadingRow>
      ) : formats.length === 0 ? (
        <EmptyRow>Belum ada format nomor.</EmptyRow>
      ) : (
        <DataTable minWidth="min-w-[46rem]">
          <thead className="bg-muted/50">
            <tr className="text-left">
              <Th>Nama</Th>
              <Th>Pola</Th>
              <Th>Reset</Th>
              <Th>Aktif</Th>
              <Th right>Aksi</Th>
            </tr>
          </thead>
          <tbody>
            {formats.map((format) => (
              <tr key={format.id} className="border-t">
                <td className="px-3 py-2 font-medium">{format.name}</td>
                <td className="px-3 py-2 font-mono text-xs">{format.pattern}</td>
                <td className="px-3 py-2 text-xs">
                  {RESET_POLICY_LABEL[format.reset_policy] ?? format.reset_policy}
                  {format.reset_at_month_day ? ` (${format.reset_at_month_day})` : ""}
                </td>
                <td className="px-3 py-2 text-xs">{format.is_active ? "Ya" : "—"}</td>
                <td className="px-3 py-2">
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setDialog({ item: format })}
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
        </DataTable>
      )}

      <Separator className="my-4" />
      <NumberPatternPreview />

      {dialog ? (
        <NumberFormatDialog item={dialog.item} onClose={() => setDialog(null)} />
      ) : null}
    </SectionCard>
  )
}

/** Uji coba pola nomor tanpa menyimpan apa pun. */
function NumberPatternPreview() {
  const previewNumber = usePreviewNumberFormat()
  const [pattern, setPattern] = useState(DEFAULT_NUMBER_PATTERN)
  const [docCode, setDocCode] = useState("")
  const [unitCode, setUnitCode] = useState("")
  const [seq, setSeq] = useState("")
  const [result, setResult] = useState<string | null>(null)

  const handlePreview = async () => {
    const preview = await previewNumber.mutateAsync({
      pattern,
      doc_code: docCode.trim() || null,
      unit_code: unitCode.trim() || null,
      seq: seq.trim() ? Number(seq) : null,
    })
    setResult(preview.letter_no)
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">Pratinjau Nomor</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="pv-pattern">Pola</Label>
          <Input
            id="pv-pattern"
            className="font-mono text-xs"
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pv-doc">DOC_CODE</Label>
          <Input id="pv-doc" value={docCode} onChange={(e) => setDocCode(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pv-unit">UNIT_CODE</Label>
          <Input id="pv-unit" value={unitCode} onChange={(e) => setUnitCode(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pv-seq">SEQ</Label>
          <Input
            id="pv-seq"
            type="number"
            value={seq}
            onChange={(e) => setSeq(e.target.value)}
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          disabled={previewNumber.isPending}
          onClick={() => void handlePreview()}
        >
          <FileText className="h-4 w-4" />
          Pratinjau
        </Button>
        {result ? (
          <Badge className="font-mono" variant="outline">
            {result}
          </Badge>
        ) : null}
      </div>
    </div>
  )
}

function NumberFormatDialog({
  item,
  onClose,
}: {
  item: NumberFormatItem | null
  onClose: () => void
}) {
  const createFormat = useCreateNumberFormat()
  const updateFormat = useUpdateNumberFormat()

  const [name, setName] = useState(item?.name ?? "")
  const [pattern, setPattern] = useState(item?.pattern ?? DEFAULT_NUMBER_PATTERN)
  const [policy, setPolicy] = useState<ResetPolicy>(item?.reset_policy ?? "yearly")
  const [resetDay, setResetDay] = useState(item?.reset_at_month_day ?? "")
  const [active, setActive] = useState(item?.is_active ?? true)

  const handleSubmit = async () => {
    const payload = {
      name: name.trim(),
      pattern: pattern.trim(),
      reset_policy: policy,
      reset_at_month_day: resetDay.trim() || null,
      is_active: active,
    }
    if (item) await updateFormat.mutateAsync({ id: item.id, payload })
    else await createFormat.mutateAsync(payload)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="mt-1">
            {item ? "Ubah Format Nomor" : "Tambah Format Nomor"}
          </DialogTitle>
          <DialogDescription>
            Pattern memakai placeholder seperti {`{{SEQ}}`} dan {`{{YEAR}}`}.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="nf-name">Nama Format *</Label>
            <Input id="nf-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nf-pattern">Pattern *</Label>
            <Input
              id="nf-pattern"
              className="font-mono text-xs"
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="nf-policy">Kebijakan Reset</Label>
              <OptionSelect
                id="nf-policy"
                value={policy}
                onChange={(v) => setPolicy(v as ResetPolicy)}
                options={RESET_POLICY_OPTIONS}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nf-day">Tanggal Reset (MM-DD)</Label>
              <Input
                id="nf-day"
                placeholder="01-07"
                value={resetDay}
                onChange={(e) => setResetDay(e.target.value)}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            Aktif
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={!name.trim()}>
            <Save className="h-4 w-4" />
            Simpan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ------------------------------------------- 6c. jenis surat & versi

type LetterOverviewTypeItem = LetterTypeOverviewItem

function LetterTypeSection({
  letterTypes,
  isLoading,
  overview,
  letterheads,
  formats,
}: {
  letterTypes: LetterType[]
  isLoading: boolean
  overview: LetterOverview | undefined
  letterheads: LetterheadItem[]
  formats: NumberFormatItem[]
}) {
  const deleteType = useDeleteLetterType()

  const [expandedTypeId, setExpandedTypeId] = useState<string | null>(null)
  const [typeDialog, setTypeDialog] = useState<{ item: LetterType | null } | null>(null)
  const [versionDialog, setVersionDialog] = useState<{
    letterTypeId: string
    version: LetterTypeVersion | null
  } | null>(null)
  const [templateTarget, setTemplateTarget] = useState<{
    versionId: string
    label: string
  } | null>(null)

  const overviewById = useMemo(
    () => new Map((overview?.letter_types ?? []).map((item) => [item.id, item])),
    [overview],
  )

  return (
    <SectionCard
      title="Jenis Surat"
      description="Katalog jenis surat beserta kop, format nomor, versi template, kode layanan (segmen penomoran), dan alur persetujuan yang dipakai."
      action={
        <Button size="sm" onClick={() => setTypeDialog({ item: null })}>
          <Plus className="h-4 w-4" />
          Tambah Jenis Surat
        </Button>
      }
    >
      {isLoading ? (
        <LoadingRow>Memuat jenis surat...</LoadingRow>
      ) : letterTypes.length === 0 ? (
        <EmptyRow>Belum ada jenis surat.</EmptyRow>
      ) : (
        <DataTable minWidth="min-w-[76rem]">
          <thead className="bg-muted/50">
            <tr className="text-left">
              <th className="w-9 px-3 py-2" />
              <Th>Kode</Th>
              <Th>Nama</Th>
              <Th>Kategori</Th>
              <Th>Kode Layanan</Th>
              <Th>Alur Persetujuan</Th>
              <Th>Nomor Berikutnya</Th>
              <Th>Persetujuan</Th>
              <Th>Aktif</Th>
              <Th right>Aksi</Th>
            </tr>
          </thead>
          <tbody>
            {letterTypes.map((type) => {
              const expanded = expandedTypeId === type.id
              return (
                <Fragment key={type.id}>
                  <LetterTypeRow
                    type={type}
                    overview={overviewById.get(type.id)}
                    expanded={expanded}
                    onToggle={() => setExpandedTypeId(expanded ? null : type.id)}
                    onEdit={() => setTypeDialog({ item: type })}
                    onDelete={() => deleteType.mutate(type.id)}
                  />
                  {expanded ? (
                    <tr className="border-t bg-muted/20">
                      <td colSpan={10} className="px-3 py-3">
                        <LetterTypeVersionsPanel
                          letterTypeId={type.id}
                          letterTypeName={type.name}
                          onAddVersion={() =>
                            setVersionDialog({ letterTypeId: type.id, version: null })
                          }
                          onEditVersion={(version) =>
                            setVersionDialog({ letterTypeId: type.id, version })
                          }
                          onOpenTemplate={(version, name) =>
                            setTemplateTarget({
                              versionId: version.id,
                              label: `${name} — v${version.version}`,
                            })
                          }
                        />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              )
            })}
          </tbody>
        </DataTable>
      )}

      {typeDialog ? (
        <LetterTypeDialog
          item={typeDialog.item}
          overview={overview}
          letterheads={letterheads}
          formats={formats}
          onClose={() => setTypeDialog(null)}
        />
      ) : null}

      {versionDialog ? (
        <LetterVersionDialog
          letterTypeId={versionDialog.letterTypeId}
          version={versionDialog.version}
          onClose={() => setVersionDialog(null)}
        />
      ) : null}

      <LetterTemplateDialog
        open={Boolean(templateTarget)}
        onOpenChange={(open) => !open && setTemplateTarget(null)}
        versionId={templateTarget?.versionId ?? null}
        versionLabel={templateTarget?.label ?? ""}
      />
    </SectionCard>
  )
}

/** Satu baris jenis surat, beserta tombol untuk membuka daftar versinya. */
function LetterTypeRow({
  type,
  overview,
  expanded,
  onToggle,
  onEdit,
  onDelete,
}: {
  type: LetterType
  overview: LetterOverviewTypeItem | undefined
  expanded: boolean
  onToggle: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <tr className="border-t">
      <td className="px-3 py-2">
        <button
          type="button"
          aria-label={expanded ? "Sembunyikan versi template" : "Tampilkan versi template"}
          aria-expanded={expanded}
          className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          onClick={onToggle}
        >
          <ChevronRight
            className={cn("h-4 w-4 transition-transform", expanded && "rotate-90")}
          />
        </button>
      </td>
      <td className="px-3 py-2 font-mono text-xs">{type.code}</td>
      <td className="px-3 py-2 font-medium">{type.name}</td>
      <td className="px-3 py-2 text-xs">{type.category}</td>
      <td className="px-3 py-2 text-xs">
        {overview?.service_code ? (
          <div className="flex flex-col">
            <span className="font-mono">{overview.service_code}</span>
            <span className="text-muted-foreground">{overview.service_label ?? "—"}</span>
          </div>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="px-3 py-2 text-xs">
        {overview?.approval_flow ? (
          <div className="flex flex-col">
            <span>{overview.approval_flow.name}</span>
            <span className="text-muted-foreground">
              {overview.approval_flow.steps.length} tahap
              {overview.approval_flow_source === "service_type"
                ? " (dari jenis layanan)"
                : ""}
            </span>
          </div>
        ) : (
          <span className="text-muted-foreground">Belum ditautkan</span>
        )}
      </td>
      <td className="px-3 py-2 font-mono text-xs">{overview?.next_letter_no ?? "—"}</td>
      <td className="px-3 py-2 text-xs">{type.requires_approval ? "Ya" : "—"}</td>
      <td className="px-3 py-2 text-xs">{type.is_active ? "Ya" : "—"}</td>
      <td className="px-3 py-2">
        <div className="flex items-center justify-end gap-1">
          <Button size="sm" variant="outline" onClick={onToggle}>
            <FileText className="h-4 w-4" />
            Versi
          </Button>
          <Button size="sm" variant="outline" onClick={onEdit}>
            Ubah
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            title="Hapus jenis surat"
            aria-label="Hapus jenis surat"
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </td>
    </tr>
  )
}

function LetterTypeDialog({
  item,
  overview,
  letterheads,
  formats,
  onClose,
}: {
  item: LetterType | null
  overview: LetterOverview | undefined
  letterheads: LetterheadItem[]
  formats: NumberFormatItem[]
  onClose: () => void
}) {
  const createType = useCreateLetterType()
  const updateType = useUpdateLetterType()

  const serviceTypes = overview?.service_types ?? []
  const approvalFlows = overview?.approval_flows ?? []
  const nextLetterNo = item
    ? overview?.letter_types?.find((t) => t.id === item.id)?.next_letter_no
    : null

  const [code, setCode] = useState(item?.code ?? "")
  const [name, setName] = useState(item?.name ?? "")
  const [category, setCategory] = useState(item?.category ?? "umum")
  const [requiresApproval, setRequiresApproval] = useState(item?.requires_approval ?? true)
  const [active, setActive] = useState(item?.is_active ?? true)
  const [letterheadId, setLetterheadId] = useState(item?.letterhead_id ?? "")
  const [numberFormatId, setNumberFormatId] = useState(item?.number_format_id ?? "")
  const [serviceCode, setServiceCode] = useState(item?.service_code ?? "")
  const [approvalFlowId, setApprovalFlowId] = useState(item?.approval_flow_id ?? "")

  const handleSubmit = async () => {
    const payload = {
      code: code.trim().toUpperCase(),
      name: name.trim(),
      category: category.trim() || "umum",
      requires_approval: requiresApproval,
      is_active: active,
      letterhead_id: letterheadId || null,
      number_format_id: numberFormatId || null,
      service_code: serviceCode || null,
      approval_flow_id: approvalFlowId || null,
    }
    if (item) await updateType.mutateAsync({ id: item.id, payload })
    else await createType.mutateAsync(payload)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="mt-1">
            {item ? "Ubah Jenis Surat" : "Tambah Jenis Surat"}
          </DialogTitle>
          <DialogDescription>
            Kode dibuat otomatis menjadi huruf besar oleh backend. Kode layanan
            menentukan segmen penomoran surat, dan alur persetujuan kosong mengikuti
            alur milik jenis layanan terkait.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="lt-code">Kode *</Label>
              <Input
                id="lt-code"
                className="font-mono text-xs"
                value={code}
                disabled={Boolean(item)}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lt-category">Kategori</Label>
              <Input
                id="lt-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lt-name">Nama *</Label>
            <Input id="lt-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="lt-letterhead">Kop Surat</Label>
              <OptionSelect
                id="lt-letterhead"
                value={letterheadId}
                onChange={setLetterheadId}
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
                value={numberFormatId}
                onChange={setNumberFormatId}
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
                value={serviceCode}
                onChange={setServiceCode}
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
                value={approvalFlowId}
                onChange={setApprovalFlowId}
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
          {nextLetterNo ? (
            <p className="text-xs text-muted-foreground">
              Nomor berikutnya: <span className="font-mono">{nextLetterNo}</span>
            </p>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={requiresApproval}
              onChange={(e) => setRequiresApproval(e.target.checked)}
            />
            Memerlukan persetujuan
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            Aktif
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            onClick={() => void handleSubmit()}
            disabled={!name.trim() || (!item && !code.trim())}
          >
            <Save className="h-4 w-4" />
            Simpan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Form versi template: `form_schema` (JSON), template HTML, dan catatan perubahan. */
function LetterVersionDialog({
  letterTypeId,
  version,
  onClose,
}: {
  letterTypeId: string
  version: LetterTypeVersion | null
  onClose: () => void
}) {
  const createVersion = useCreateLetterTypeVersion()
  const updateVersion = useUpdateLetterTypeVersion()

  const [schema, setSchema] = useState(() =>
    JSON.stringify(version?.form_schema ?? {}, null, 2),
  )
  const [html, setHtml] = useState(version?.html_template ?? "")
  const [note, setNote] = useState(version?.change_note ?? "")
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async () => {
    let parsedSchema: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(schema || "{}")
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("JSON harus berupa objek.")
      }
      parsedSchema = parsed as Record<string, unknown>
    } catch (err) {
      setError(
        `form_schema tidak valid sebagai JSON: ${err instanceof Error ? err.message : "galat"}`,
      )
      return
    }

    const payload = {
      form_schema: parsedSchema,
      html_template: html,
      change_note: note.trim() || null,
    }
    if (version) await updateVersion.mutateAsync({ id: version.id, payload })
    else await createVersion.mutateAsync({ letterTypeId, payload })
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="mt-1">
            {version ? "Ubah Versi Template" : "Tambah Versi Template"}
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
              value={schema}
              onChange={(e) => setSchema(e.target.value)}
            />
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ver-html">Template HTML</Label>
            <Textarea
              id="ver-html"
              rows={6}
              className="font-mono text-xs"
              value={html}
              onChange={(e) => setHtml(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ver-note">Catatan Perubahan</Label>
            <Input id="ver-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button onClick={() => void handleSubmit()}>
            <Save className="h-4 w-4" />
            Simpan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Daftar versi template untuk satu jenis surat, tampil di bawah barisnya. */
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
        <LoadingRow>Memuat versi template...</LoadingRow>
      ) : versions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Belum ada versi template untuk jenis surat ini.
        </p>
      ) : (
        <DataTable minWidth="min-w-[42rem]">
          <thead className="bg-muted/50">
            <tr className="text-left">
              <Th>Versi</Th>
              <Th>Catatan Perubahan</Th>
              <Th>Template</Th>
              <Th>Status</Th>
              <Th right>Aksi</Th>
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
                    <Button size="sm" variant="outline" onClick={() => onEditVersion(version)}>
                      Ubah
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </div>
  )
}
