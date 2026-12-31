import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Loader2, Plus, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import {
  usePublicAssetItems,
  usePublicIdentityLookup,
  usePublicPracticumCourses,
  usePublicPracticumModules,
  usePublicPracticumPrograms,
  usePublicPracticumSubjects,
  usePublicRooms,
  usePublicStudyPrograms,
  usePublicVerifiers,
} from "@/features/service-requests/api/usePublicCatalog"
import {
  usePublicServiceTypes,
  useSubmitPublicServiceRequest,
  type MemberInput,
  type PublicPrefillResult,
  type RequestItemInput,
  type ServiceCategory,
} from "@/features/service-requests/api/useServiceRequests"
import { CustomQuestionField } from "@/features/service-requests/components/CustomQuestionField"
import { RichText } from "@/features/service-requests/components/RichText"
import {
  DEFAULT_FIELD_ORDER,
  effectiveFieldOrder,
  resolveFieldMeta,
  visibleCustomKeys,
  type FieldMeta,
  type FormFieldKey,
} from "@/features/service-requests/data/formFields"
import {
  validateAnswer,
  type CustomAnswer,
} from "@/features/service-requests/utils/answerValidation"
import { useServiceProfile } from "@/features/service-requests/hooks/useServiceProfile"
import { apiClient } from "@/core/api/client"
import { cn } from "cn"

interface MemberDraft {
  name: string
  member_id: string
}

interface ItemDraft {
  asset_item_id: string
  item_name: string
  item_code: string | null
  pool: string | null
  quantity: string
}

const CATEGORY_OPTIONS: { value: ServiceCategory; label: string }[] = [
  { value: "internal", label: "Internal (Mahasiswa / Dosen FST)" },
  { value: "external", label: "Eksternal (Mitra / Instansi Luar)" },
]

/** Keperluan surat bebas tanggungan — disimpan pada ``form_data``. */
const CLEARANCE_PURPOSE_OPTIONS: { value: string; label: string }[] = [
  { value: "praktikum", label: "Praktikum" },
  { value: "penelitian", label: "Penelitian" },
  { value: "pengujian", label: "Pengujian" },
]

const YEAR = new Date().getFullYear()

/** Tanggal hari ini dalam format input `type="date"`. */
function toDateInputValue(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

/** Tanggal geser sejumlah hari — dipakai untuk batas pengajuan. */
function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

/** Selisih hari antara hari ini (jam 00.00) dan tanggal kegiatan. */
function daysUntil(dateValue: string): number {
  const target = new Date(`${dateValue}T00:00:00`)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

/**
 * Kontrol form publik sengaja dibuat lebih besar dari form admin —
 * pemohon mengisi dari HP tanpa login, jadi target sentuh harus lega.
 */
const FIELD = "h-11 text-base md:text-base"
/** Label field form publik. */
const LABEL = "text-sm font-medium"

/** Penanda field yang terisi otomatis dari lookup NIM. */
function AutoFilledBadge() {
  return (
    <Badge variant="secondary" className="shrink-0 bg-teal-100 text-teal-800">
      Terisi otomatis
    </Badge>
  )
}

/**
 * Baris label form: label di kiri, penanda "Terisi otomatis" di sampingnya
 * — bukan di bawah field, supaya isian otomatis langsung terlihat.
 */
function FieldLabel({
  htmlFor,
  autoFilled,
  children,
}: {
  htmlFor: string
  autoFilled?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <Label htmlFor={htmlFor} className={LABEL}>
        {children}
      </Label>
      {autoFilled && <AutoFilledBadge />}
    </div>
  )
}

/**
 * Satu kartu pertanyaan: kalimat pertanyaan, deskripsi, isian, panduan
 * menjawab, lalu pesan galat — masing-masing di dalam kotak sendiri agar
 * mudah dipindai.
 */
function QuestionCard({
  id,
  meta,
  error,
  autoFilled,
  children,
}: {
  id: string
  meta: FieldMeta
  error?: string
  autoFilled?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="space-y-2 rounded-xl border bg-card p-4 shadow-xs">
      <div className="space-y-1">
        <FieldLabel htmlFor={id} autoFilled={autoFilled}>
          <RichText html={meta.label} />
          {meta.required ? " *" : ""}
        </FieldLabel>
        <FieldDescription meta={meta} />
      </div>
      {children}
      <FieldHint meta={meta} />
      <FieldError id={id} message={error} />
    </div>
  )
}

/** Deskripsi pertanyaan — tepat di bawah kalimat pertanyaan, di atas isian. */
function FieldDescription({ meta }: { meta: FieldMeta }) {
  if (!meta.description) return null
  return (
    <p className="text-[11px] text-muted-foreground">
      <RichText html={meta.description} />
    </p>
  )
}

/** Panduan menjawab — catatan cara mengisi, tetap terlihat setelah mengetik. */
function FieldHint({ meta }: { meta: FieldMeta }) {
  if (!meta.hint) return null
  return <p className="text-xs text-muted-foreground">{meta.hint}</p>
}

/** Pesan galat yang muncul tepat di bawah isiannya. */
function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={`field-error-${id}`} className="text-xs font-medium text-destructive">
      {message}
    </p>
  )
}

/** Field yang terisi otomatis diberi sorotan tipis agar jelas berbeda. */
const FIELD_AUTO = "border-teal-300 bg-teal-50/50"

/** Outline hijau — penanda isian yang jawabannya sudah benar. */
const FIELD_VALID = "border-emerald-500 ring-2 ring-emerald-500/20"

/**
 * Form pengajuan layanan tanpa login.
 *
 * Nomor surat yang akan terbit ditampilkan sebagai pratinjau (endpoint
 * `/public/lettering/preview`) sebelum pengajuan dikirim.
 *
 * Seluruh katalog (ruang, alat/bahan, verifikator) diambil dari endpoint
 * publik supaya form tetap bisa dipakai pemohon anonim.
 */
export function PublicServiceRequestForm({
  onSuccess,
  prefill,
  lockedService,
}: {
  onSuccess?: (result: { ticket_code: string; letter_no: string }) => void
  /** Data tiket lama untuk mode "Ajukan Ulang". */
  prefill?: PublicPrefillResult | null
  /**
   * Jenis layanan yang terkunci — dipakai pada halaman per layanan
   * (`/forms/:slug`) supaya kategori & jenis layanan tidak
   * perlu dipilih lagi.
   */
  lockedService?: {
    category: ServiceCategory
    code: string
    subType: string | null
  } | null
}) {
  const [category, setCategory] = useState<ServiceCategory>(
    lockedService?.category ?? "internal",
  )
  const [serviceTypeId, setServiceTypeId] = useState("")
  const [applicantId, setApplicantId] = useState("")
  const [applicantOrg, setApplicantOrg] = useState("")
  /**
   * Isian manual pemohon pada blok identitas. Field yang belum disentuh
   * (`undefined`) memakai nilai dari lookup NIM; kalau sudah diisi manual,
   * nilai pemohon yang dipakai.
   */
  const [manualName, setManualName] = useState<string | undefined>(undefined)
  const [manualEmail, setManualEmail] = useState<string | undefined>(undefined)
  const [manualPhone, setManualPhone] = useState<string | undefined>(undefined)
  const [manualBatch, setManualBatch] = useState<string | undefined>(undefined)
  const [manualProgramValue, setManualProgramValue] = useState<string | undefined>(undefined)
  const [manualProgramName, setManualProgramName] = useState<string | undefined>(undefined)
  const [manualProgramId, setManualProgramId] = useState<string | null | undefined>(undefined)
  /** NIM yang sudah dinormalisasi untuk lookup (didebounce). */
  const [lookupIdentifier, setLookupIdentifier] = useState("")
  const [title, setTitle] = useState("")
  const [verifierId, setVerifierId] = useState("")
  const [verifierName, setVerifierName] = useState("")
  const [verifierEmail, setVerifierEmail] = useState("")
  const [scheduledDate, setScheduledDate] = useState("")
  /** Program studi pemilik acara — menyaring dropdown judul praktikum. */
  const [practicumProgramId, setPracticumProgramId] = useState("")
  /** Judul acara praktikum yang dipilih pemohon. */
  const [practicumCourseId, setPracticumCourseId] = useState("")
  /** Mata kuliah praktikum yang dipilih pemohon. */
  const [practicumSubjectId, setPracticumSubjectId] = useState("")
  /**
   * Pilihan yang diubah pemohon sendiri. `null` berarti ikut bawaan dari
   * acara katalog yang dipilih.
   */
  const [practicumClassChoice, setPracticumClassChoice] = useState<string | null>(null)
  const [practicumStartChoice, setPracticumStartChoice] = useState<string | null>(null)
  const [practicumRoomChoice, setPracticumRoomChoice] = useState<string | null>(null)
  /** Id asprak yang dipilih pemohon — boleh lebih dari satu. */
  const [practicumAsprakChoice, setPracticumAsprakChoice] = useState<string[]>([])
  const [scheduledEnd, setScheduledEnd] = useState("12:00")
  const [members, setMembers] = useState<MemberDraft[]>([])
  const [items, setItems] = useState<ItemDraft[]>([])
  const [website, setWebsite] = useState("")
  /** Keperluan surat bebas tanggungan (jenis layanan BL). */
  const [clearancePurpose, setClearancePurpose] = useState("")
  /** Jawaban pertanyaan tambahan yang dibuat admin untuk layanan ini. */
  const [customAnswers, setCustomAnswers] = useState<Record<string, CustomAnswer>>({})
  /** Pesan galat per isian — kunci bawaan atau kunci pertanyaan tambahan. */
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  /** Isian yang sudah pernah diperiksa pemohon. */
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  /** Isian yang jawabannya sudah dinyatakan benar. */
  const [fieldValid, setFieldValid] = useState<Record<string, boolean>>({})
  /** Timer penundaan validasi per isian. */
  const validateTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  /** Pesan error batas waktu pengajuan. */
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  /** Pratinjau nomor surat, diikat ke kode layanan agar tidak tertinggal. */
  const [letterPreview, setLetterPreview] = useState<{
    code: string
    value: string | null
  } | null>(null)

  const serviceTypesQ = usePublicServiceTypes(category)
  const roomsQ = usePublicRooms()
  const verifiersQ = usePublicVerifiers()
  const submit = useSubmitPublicServiceRequest()

  const practicumProgramsQ = usePublicPracticumPrograms()
  const practicumSubjectsQ = usePublicPracticumSubjects(practicumProgramId)
  const practicumCoursesQ = usePublicPracticumCourses(practicumProgramId)
  const practicumModulesQ = usePublicPracticumModules(practicumCourseId)

  /** Acara praktikum yang sedang dipilih pemohon. */
  const selectedPracticumCourse = useMemo(
    () =>
      (practicumCoursesQ.data ?? []).find((c) => c.id === practicumCourseId) ?? null,
    [practicumCoursesQ.data, practicumCourseId],
  )

  /** Kelas yang bisa dipilih pemohon — satu kelas dari kelas acara. */
  const practicumClassOptions = useMemo(
    () => selectedPracticumCourse?.class_names ?? [],
    [selectedPracticumCourse],
  )

  /** Ruangan milik acara terpilih — jadi pilihan utama di form pengajuan. */
  const practicumRoomOptions = useMemo(
    () => selectedPracticumCourse?.rooms ?? [],
    [selectedPracticumCourse],
  )

  /** Asisten praktikum yang sudah terdaftar di acara terpilih. */
  const practicumAsprakOptions = useMemo(
    () => selectedPracticumCourse?.asprak ?? [],
    [selectedPracticumCourse],
  )

  /** Nama asprak yang dipilih pemohon — dipakai untuk surat. */
  const practicumAsprakNames = useMemo(
    () =>
      practicumAsprakOptions
        .filter((asprak) => practicumAsprakChoice.includes(asprak.id))
        .map((asprak) => asprak.full_name),
    [practicumAsprakOptions, practicumAsprakChoice],
  )

  /** Bawaan dari acara katalog — dipakai selama pemohon belum mengubahnya. */
  const defaultPracticumClass = selectedPracticumCourse?.class_names[0] ?? ""
  const defaultPracticumStart = selectedPracticumCourse?.start_time ?? "08:00"
  const defaultPracticumRoom = selectedPracticumCourse?.rooms[0]?.id ?? ""

  /** Nilai akhir isian — pilihan pemohon bila ada, selain itu bawaan katalog. */
  const practicumClass = practicumClassChoice ?? defaultPracticumClass
  const scheduledStart = practicumStartChoice ?? defaultPracticumStart
  const roomId = practicumRoomChoice ?? defaultPracticumRoom

  /** Program studi asal mahasiswa — dipakai dropdown identitas pemohon. */
  const studyProgramsQ = usePublicStudyPrograms()
  const studyProgramOptions = useMemo(
    () =>
      (studyProgramsQ.data ?? []).map((program) => ({
        value: program.id,
        label: program.name,
      })),
    [studyProgramsQ.data],
  )

  const serviceTypes = useMemo(() => serviceTypesQ.data ?? [], [serviceTypesQ.data])
  const selectedType = serviceTypes.find((t) => t.id === serviceTypeId)
  /** Profil layanan terpilih — menentukan alur dan isian form yang berlaku. */
  const profile = useServiceProfile(selectedType)

  /**
   * Urutan blok isian mengikuti pengaturan jenis layanan (field_order);
   * bila jenis layanan belum dipilih, memakai urutan bawaan.
   */
  const orderedKeys = useMemo<FormFieldKey[]>(
    () => (selectedType ? effectiveFieldOrder(selectedType) : DEFAULT_FIELD_ORDER),
    [selectedType],
  )
  /** Metadata pertanyaan — kalimat, contoh, panduan, dan aturan wajib. */
  const fieldMeta = useMemo(() => resolveFieldMeta(selectedType ?? null), [selectedType])
  /** Ambil metadata satu pertanyaan. */
  const meta = (key: string): FieldMeta =>
    fieldMeta[key] ?? {
      key,
      block: "identity",
      label: key,
      placeholder: "",
      hint: "",
      description: "",
      required: false,
      requiredLocked: false,
    }

  /** Apakah sebuah pertanyaan ditampilkan pada layanan terpilih. */
  const show = (key: string): boolean => meta(key).visible !== false

  /**
   * Pertanyaan tambahan milik layanan terpilih.
   *
   * Pertanyaan bersyarat hanya tampil bila syarat kemunculannya sudah
   * terpenuhi, jadi daftarnya ikut berubah mengikuti jawaban pemohon.
   */
  const customQuestions = useMemo(() => {
    const visible = visibleCustomKeys(fieldMeta, customAnswers)
    return Object.values(fieldMeta).filter(
      (item) => item.custom && item.visible && visible.has(item.key),
    )
  }, [fieldMeta, customAnswers])

  /**
   * Buang jawaban pertanyaan yang syarat kemunculannya tidak terpenuhi lagi
   * — termasuk isian dan pesan galatnya.
   */
  const pruneHiddenAnswers = (answers: Record<string, CustomAnswer>) => {
    const visible = visibleCustomKeys(fieldMeta, answers)
    const kept: Record<string, CustomAnswer> = {}
    for (const [key, value] of Object.entries(answers)) {
      if (visible.has(key)) kept[key] = value
    }
    return kept
  }

  /** Hapus pesan galat & penanda benar untuk isian yang sudah tidak tampil. */
  const forgetFieldState = (keys: string[]) => {
    if (keys.length === 0) return
    setFieldErrors((prev) => {
      const next = { ...prev }
      for (const key of keys) delete next[key]
      return next
    })
    setTouched((prev) => {
      const next = { ...prev }
      for (const key of keys) delete next[key]
      return next
    })
    setFieldValid((prev) => {
      const next = { ...prev }
      for (const key of keys) delete next[key]
      return next
    })
  }
  /** Pesan galat sebuah isian — hanya tampil setelah isian diperiksa. */
  const errorOf = (key: string): string | undefined =>
    touched[key] ? fieldErrors[key] : undefined

  /** Apakah isian sudah dinyatakan benar — dipakai untuk outline hijau. */
  const validOf = (key: string): boolean => fieldValid[key] === true


  /** Jeda sebelum validasi dijalankan ulang saat pemohon masih mengetik. */
  const VALIDATE_DELAY = 400

  /** Simpan atau hapus pesan galat sebuah isian. */
  const setFieldError = (key: string, message: string | null) => {
    setFieldErrors((prev) => {
      const next = { ...prev }
      if (message) next[key] = message
      else delete next[key]
      return next
    })
  }

  /**
   * Periksa satu pertanyaan lalu perbarui pesan galatnya.
   *
   * Validasi dijalankan saat isian selesai diisi (blur), bukan hanya saat
   * tombol kirim ditekan, dan pesannya ditampilkan di bawah isian itu
   * sendiri.
   */
  const validateField = (
    key: string,
    question: FieldMeta,
    value: string | CustomAnswer | undefined,
  ) => {
    const message = validateAnswer(question, value)
    setTouched((prev) => ({ ...prev, [key]: true }))
    setFieldError(key, message)
    const filled =
      value !== undefined &&
      value !== null &&
      !(typeof value === "string" && value.trim() === "") &&
      (!Array.isArray(value) || value.length > 0)
    setFieldValid((prev) => ({ ...prev, [key]: message === null && filled }))
    return message
  }

  /**
   * Validasi dengan penundaan — dipakai saat pemohon masih mengetik agar
   * pemeriksaan tidak dijalankan pada setiap ketikan.
   */
  const validateFieldDebounced = (
    key: string,
    question: FieldMeta,
    value: string | CustomAnswer | undefined,
  ) => {
    const pending = validateTimers.current[key]
    if (pending) clearTimeout(pending)
    validateTimers.current[key] = setTimeout(() => {
      delete validateTimers.current[key]
      validateField(key, question, value)
    }, VALIDATE_DELAY)
  }

  /**
   * Periksa isian bawaan yang punya aturan validasi dari admin. Isian
   * bawaan tanpa aturan khusus tidak diganggu — syarat wajibnya sudah
   * ditangani modul.
   */
  const validateBuiltin = (
    key: string,
    value?: string,
    immediate = false,
  ) => {
    const question = meta(key)
    if (!show(key)) return
    if (Object.keys(question.validation ?? {}).length === 0) return
    // Syarat wajib isian bawaan sudah ditangani atribut `required` bawaan
    // browser dan modul server — yang diperiksa di sini aturan tambahan
    // yang ditetapkan admin (panjang, pola, nilai min/max).
    const target = { ...question, type: "text", required: false } as FieldMeta
    if (immediate) {
      const pending = validateTimers.current[key]
      if (pending) {
        clearTimeout(pending)
        delete validateTimers.current[key]
      }
      validateField(key, target, value ?? "")
      return
    }
    validateFieldDebounced(key, target, value ?? "")
  }

  // Ganti jenis layanan → jawaban pertanyaan tambahan direset karena
  // setiap layanan punya pertanyaannya sendiri.
  const previousTypeId = useRef(serviceTypeId)
  useEffect(() => {
    if (previousTypeId.current === serviceTypeId) return
    previousTypeId.current = serviceTypeId
    setCustomAnswers({})
  }, [serviceTypeId])

  /** Alokasi stok alat aktif — mengikuti jenis layanan terpilih. */
  const pool = selectedType?.pool ?? null
  const assetsQ = usePublicAssetItems(pool)

  // Mode "Ajukan Ulang": isi form dengan data tiket lama. Ditandai dengan
  // ticket code agar tidak ditulis ulang setiap render.
  const appliedPrefill = useRef<string | null>(null)
  useEffect(() => {
    if (!prefill) return
    if (appliedPrefill.current === prefill.ticket_code) return
    appliedPrefill.current = prefill.ticket_code

    setCategory(prefill.category)
    setServiceTypeId(prefill.service_type_id)
    setManualName(prefill.applicant_name)
    setApplicantId(prefill.applicant_id)
    setManualBatch(prefill.applicant_batch ?? "")
    setApplicantOrg(prefill.applicant_org ?? "")
    setTitle(prefill.title)
    setVerifierId(prefill.verifier_user_id ?? "")
    setVerifierName(prefill.verifier_name ?? "")
    setVerifierEmail(prefill.verifier_email ?? "")
    setPracticumRoomChoice(prefill.room_id ?? "")
    setScheduledDate(prefill.scheduled_date ?? "")
    setPracticumStartChoice(prefill.scheduled_start ?? "09:00")
    setScheduledEnd(prefill.scheduled_end ?? "12:00")
    const purpose = prefill.form_data?.keperluan
    setClearancePurpose(typeof purpose === "string" ? purpose : "")
    const savedProgram = prefill.form_data?.program_studi
    const savedProgramId = prefill.form_data?.program_studi_id
    setManualProgramName(typeof savedProgram === "string" ? savedProgram : undefined)
    setManualProgramId(typeof savedProgramId === "string" ? savedProgramId : null)
    setManualProgramValue(
      typeof savedProgramId === "string"
        ? savedProgramId
        : typeof savedProgram === "string"
          ? `nim:${savedProgram}`
          : undefined,
    )
    setMembers(
      prefill.members.map((m) => ({ name: m.name, member_id: m.member_id ?? "" })),
    )
    setItems(
      prefill.items.map((i) => ({
        asset_item_id: i.asset_item_id ?? "",
        item_name: i.item_name,
        item_code: i.item_code,
        pool: i.pool,
        quantity: String(i.quantity),
      })),
    )
  }, [prefill])

  // Lookup identitas: NIM diketik lebih dulu → blok identitas terisi otomatis.
  useEffect(() => {
    const value = applicantId.trim()
    const ready = value.length >= 6
    const timer = setTimeout(
      () => setLookupIdentifier(ready ? value : ""),
      ready ? 600 : 0,
    )
    return () => clearTimeout(timer)
  }, [applicantId])

  const identityQ = usePublicIdentityLookup(lookupIdentifier)
  const lookup = identityQ.data

  /** Prodi dari NIM yang belum terdaftar di tenant → tetap ditampilkan. */
  const extraProgram = useMemo(() => {
    const program = lookup?.study_program
    if (!program?.nim_code) return null
    const known = (studyProgramsQ.data ?? []).some(
      (row) => row.id === program.id || row.nim_code === program.nim_code,
    )
    if (known) return null
    return {
      value: `nim:${program.nim_code}`,
      label: program.name || `Prodi ${program.nim_code}`,
    }
  }, [lookup, studyProgramsQ.data])

  /** Program studi terpilih — dari lookup NIM, atau pilihan manual pemohon. */
  const programStudi = useMemo(() => {
    if (manualProgramValue !== undefined) {
      return {
        value: manualProgramValue,
        name: manualProgramName ?? "",
        id: manualProgramId ?? null,
      }
    }
    const program = lookup?.study_program
    if (!program) return undefined
    const known = (studyProgramsQ.data ?? []).find(
      (row) => row.id === program.id || row.nim_code === program.nim_code,
    )
    if (known) return { value: known.id, name: known.name, id: known.id }
    if (program.nim_code) {
      return { value: `nim:${program.nim_code}`, name: program.name ?? "", id: null }
    }
    return undefined
  }, [manualProgramValue, manualProgramName, manualProgramId, lookup, studyProgramsQ.data])

  const programStudiOptions = useMemo(() => {
    const options = studyProgramOptions
    if (extraProgram && !options.some((o) => o.value === extraProgram.value)) {
      return [...options, extraProgram]
    }
    return options
  }, [studyProgramOptions, extraProgram])

  // Nilai yang tampil di form: isian manual kalau ada, kalau tidak dari lookup.
  const applicantName = manualName ?? lookup?.full_name ?? ""
  const applicantEmail = manualEmail ?? lookup?.email ?? ""
  const applicantPhone = manualPhone ?? lookup?.phone ?? ""
  const applicantBatch =
    manualBatch ?? (lookup?.cohort_year ? String(lookup.cohort_year) : "")

  /** Field yang terisi otomatis — pemohon tetap boleh mengeditnya. */
  const autoFilled = useMemo(() => {
    const filled: Record<string, boolean> = {}
    if (manualName === undefined && lookup?.full_name) filled.name = true
    if (manualEmail === undefined && lookup?.email) filled.email = true
    if (manualPhone === undefined && lookup?.phone) filled.phone = true
    if (manualBatch === undefined && lookup?.cohort_year) filled.batch = true
    if (manualProgramValue === undefined && lookup?.study_program) filled.program = true
    return filled
  }, [
    manualName,
    manualEmail,
    manualPhone,
    manualBatch,
    manualProgramValue,
    lookup,
  ])

  /**
   * Isian bawaan yang nilainya berupa teks bebas — aturan validasi admin
   * (panjang, pola) bisa diterapkan pada isian ini.
   */
  const builtinTextValues = useMemo<Record<string, string>>(
    () => ({
      applicant_name: applicantName,
      applicant_batch: applicantBatch,
      applicant_org: applicantOrg,
      applicant_email: applicantEmail,
      applicant_phone: applicantPhone,
      member_name: members.map((m) => m.name).join(", "),
      clearance_purpose: clearancePurpose,
      title,
      tool_item: items.map((i) => i.item_name).join(", "),
    }),
    [
      applicantName,
      applicantBatch,
      applicantOrg,
      applicantEmail,
      applicantPhone,
      members,
      clearancePurpose,
      title,
      items,
    ],
  )

  /**
   * Isian bawaan yang isinya sudah terisi dan tidak melanggar aturan
   * admin — outline hijau sebagai konfirmasi.
   */
  const filledBuiltin = (key: string): boolean => {
    const value = builtinTextValues[key]
    return typeof value === "string" && value.trim() !== ""
  }

  /** Outline hijau untuk isian bawaan: benar bila sudah lolos pemeriksaan. */
  const builtinValid = (key: string): boolean => {
    const rules = meta(key).validation
    if (rules && Object.keys(rules).length > 0) return validOf(key)
    return filledBuiltin(key)
  }

  /** Ganti kategori → jenis layanan & anggota kolektif direset. */
  const handleCategoryChange = (next: ServiceCategory) => {
    setCategory(next)
    setServiceTypeId("")
    setMembers([])
    setCustomAnswers({})
  }

  // Halaman per layanan: jenis layanan dipilih otomatis dari slug.
  useEffect(() => {
    if (!lockedService) return
    const match = serviceTypes.find(
      (t) =>
        t.code === lockedService.code &&
        (t.sub_type ?? null) === (lockedService.subType ?? null),
    )
    if (match) setServiceTypeId(match.id)
  }, [lockedService, serviceTypes])

  useEffect(() => {
    const code = selectedType?.code
    if (!code) return
    let active = true
    void apiClient
      .get("/public/lettering/preview", {
        params: { segment: code, year: YEAR },
      })
      .then((resp) => {
        if (!active) return
        const data = resp.data?.data as { next_letter_no?: string } | undefined
        setLetterPreview({ code, value: data?.next_letter_no ?? null })
      })
      .catch(() => {
        if (active) setLetterPreview({ code, value: null })
      })
    return () => {
      active = false
    }
  }, [selectedType?.code])

  const serviceOptions = useMemo(
    () =>
      serviceTypes.map((t) => ({
        value: t.id,
        label: `[${t.code}] ${t.label}`,
        description: t.sub_type ? `Sub-type: ${t.sub_type}` : undefined,
      })),
    [serviceTypes],
  )

  const isFieldActivity = profile.isFieldActivity

  /** Jenis layanan tanpa jadwal (mis. surat bebas tanggungan). */
  const requiresSchedule = selectedType?.requires_schedule ?? true
  /** Minimal jarak hari pengajuan terhadap tanggal kegiatan (1 = minimal H-1). */
  const minLeadDays = selectedType?.min_days_before ?? 0
  /** Maksimal jarak hari pengajuan terhadap tanggal kegiatan (null = tanpa batas). */
  const maxLeadDays = selectedType?.max_days_before ?? null
  /** Tanggal paling awal yang boleh dipilih pemohon. */
  const minScheduledDate = useMemo(
    () => toDateInputValue(addDays(new Date(), minLeadDays)),
    [minLeadDays],
  )
  /** Tanggal paling akhir yang boleh dipilih pemohon. */
  const maxScheduledDate = useMemo(
    () =>
      maxLeadDays === null ? undefined : toDateInputValue(addDays(new Date(), maxLeadDays)),
    [maxLeadDays],
  )
  /** Ketentuan waktu pengajuan layanan ini. */
  const scheduleWindowHint = useMemo(() => {
    if (!requiresSchedule) return ""
    const parts: string[] = []
    if (minLeadDays > 0) {
      parts.push(
        minLeadDays === 1
          ? "minimal H-1 (satu hari sebelum kegiatan)"
          : `minimal H-${minLeadDays} (${minLeadDays} hari sebelum kegiatan)`,
      )
    }
    if (maxLeadDays !== null) {
      parts.push(`paling jauh ${maxLeadDays} hari sebelum kegiatan`)
    }
    if (parts.length === 0) return ""
    return `Ketentuan pengajuan: ${parts.join(", ")}.`
  }, [requiresSchedule, minLeadDays, maxLeadDays])
  /** Jenis layanan yang memakai alokasi stok alat. */
  const showsTools = !selectedType || pool !== null
  const isPracticum = profile.isPracticum
  const isClearance = profile.isClearance

  const roomOptions = useMemo(() => {
    // Ruangan milik acara praktikum terpilih didahulukan supaya jadi
    // pilihan default; pemohon tetap boleh memilih ruang lain.
    const preferred = practicumRoomOptions.map((r) => ({
      value: r.id,
      label: r.name,
      description: `${r.code} • ${r.room_type}`,
    }))
    const rest = (roomsQ.data ?? [])
      .filter((r) => !practicumRoomOptions.some((pr) => pr.id === r.id))
      .map((r) => ({
        value: r.id,
        label: r.name,
        description: `${r.code} • ${r.room_type}`,
      }))
    return [
      {
        value: "",
        label: isFieldActivity ? "Lapangan / Outdoor" : "Tanpa ruang",
      },
      ...preferred,
      ...rest,
    ]
  }, [roomsQ.data, isFieldActivity, practicumRoomOptions])

  const assetOptions = useMemo(
    () =>
      (assetsQ.data ?? [])
        .filter((a) => a.available_qty > 0)
        .map((a) => ({
          value: a.id,
          label: a.name,
          description: `Stok tersedia: ${a.available_qty} ${a.unit_name ?? "unit"} • ${a.pool}`,
        })),
    [assetsQ.data],
  )

  const verifierOptions = useMemo(
    () => [
      { value: "", label: "Belum ditentukan" },
      ...(verifiersQ.data ?? []).map((v) => ({
        value: v.id,
        label: v.name,
        description: [
          v.role_codes.join(", ") || v.role_code || "Dosen",
          v.nip ? `NIP ${v.nip}` : null,
        ]
          .filter(Boolean)
          .join(" • "),
      })),
    ],
    [verifiersQ.data],
  )

  // Verifikator dari pratinjau tiket lama dicocokkan lewat nama/email
  // setelah daftar verifikator selesai dimuat.
  useEffect(() => {
    if (verifierId || !verifiersQ.data) return
    const match = verifiersQ.data.find(
      (v) => v.email === verifierEmail || v.name === verifierName,
    )
    if (match) setVerifierId(match.id)
  }, [verifierId, verifierEmail, verifierName, verifiersQ.data])

  /** Detail pembimbing terpilih — diambil dari daftar, bukan diketik manual. */
  const selectedVerifier = useMemo(
    () => (verifiersQ.data ?? []).find((v) => v.id === verifierId) ?? null,
    [verifiersQ.data, verifierId],
  )

  const practicumProgramOptions = useMemo(
    () =>
      (practicumProgramsQ.data ?? []).map((p) => ({
        value: p.id,
        label: p.name,
        description: p.code,
      })),
    [practicumProgramsQ.data],
  )

  const practicumSubjectOptions = useMemo(
    () =>
      (practicumSubjectsQ.data ?? []).map((s) => ({
        value: s.id,
        label: s.name,
        description: s.code,
      })),
    [practicumSubjectsQ.data],
  )

  const practicumCourseOptions = useMemo(
    () =>
      (practicumCoursesQ.data ?? [])
        .filter(
          (c) => !practicumSubjectId || c.subject_id === practicumSubjectId,
        )
        .map((c) => ({
          value: c.id,
          label: c.title,
          description: c.code,
        })),
    [practicumCoursesQ.data, practicumSubjectId],
  )

  const handleVerifierPick = (id: string) => {
    const verifier = (verifiersQ.data ?? []).find((v) => v.id === id)
    setVerifierId(id)
    setVerifierName(verifier?.name ?? "")
    setVerifierEmail(verifier?.email ?? "")
  }

  const handleAssetPick = (assetId: string, index: number) => {
    const asset = (assetsQ.data ?? []).find((a) => a.id === assetId)
    setItems((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row
        // Memilih ulang nilai yang sama berarti mempertahankan pilihan lama.
        if (!asset && assetId === (row.asset_item_id || row.item_name)) return row
        return {
          ...row,
          asset_item_id: asset?.id ?? "",
          item_name: asset?.name ?? row.item_name,
          item_code: asset?.code ?? row.item_code,
          pool: asset?.pool ?? row.pool,
          quantity: asset ? "1" : row.quantity,
        }
      }),
    )
  }

  // Judul acara yang dipilih → alat/bahan dari modul praktikum terisi
  // otomatis. Nilai tetap bisa diubah pemohon. Dibatasi satu kali per judul
  // acara agar perubahan manual pemohon tidak tertimpa.
  const appliedPracticumCourse = useRef<string | null>(null)
  useEffect(() => {
    if (!practicumCourseId) {
      appliedPracticumCourse.current = null
      return
    }
    if (!practicumModulesQ.data) return
    if (appliedPracticumCourse.current === practicumCourseId) return
    appliedPracticumCourse.current = practicumCourseId

    const course = (practicumCoursesQ.data ?? []).find(
      (c) => c.id === practicumCourseId,
    )
    if (course) {
      setTitle((prev) => (prev.trim() ? prev : course.title))
    }

    const presets: ItemDraft[] = []
    for (const module of practicumModulesQ.data) {
      for (const item of module.items) {
        if (!item.item_name?.trim()) continue
        presets.push({
          asset_item_id: item.asset_item_id ?? "",
          item_name: item.item_name,
          item_code: item.item_code ?? null,
          pool: item.pool ?? null,
          quantity: item.quantity && item.quantity > 0 ? String(item.quantity) : "1",
        })
      }
    }
    if (presets.length === 0) return
    setItems(presets)
  }, [practicumCourseId, practicumModulesQ.data, practicumCoursesQ.data])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!serviceTypeId) return

    // Batas waktu pengajuan sesuai ketentuan jenis layanan.
    if (requiresSchedule && scheduledDate) {
      const distance = daysUntil(scheduledDate)
      if (minLeadDays > 0 && distance < minLeadDays) {
        setScheduleError(
          minLeadDays === 1
            ? "Pengajuan layanan ini harus dibuat minimal H-1 (satu hari sebelum kegiatan)."
            : `Pengajuan layanan ini harus dibuat minimal H-${minLeadDays} (${minLeadDays} hari sebelum kegiatan).`,
        )
        return
      }
      if (maxLeadDays !== null && distance > maxLeadDays) {
        setScheduleError(
          `Pengajuan layanan ini hanya bisa dibuat paling jauh ${maxLeadDays} hari sebelum kegiatan.`,
        )
        return
      }
    }
    setScheduleError(null)

    // Periksa semua isian lalu fokus ke galat pertama yang ditemukan.
    // Pesan galat ditampilkan di bawah isiannya masing-masing.
    const nextErrors: Record<string, string> = {}
    const nextTouched: Record<string, boolean> = {}

    for (const [key, value] of Object.entries(builtinTextValues)) {
      const rules = meta(key).validation
      if (!rules || Object.keys(rules).length === 0) continue
      if (!show(key)) continue
      const message = validateAnswer(
        { ...meta(key), type: "text", required: false },
        value,
      )
      if (message) nextErrors[key] = message
      nextTouched[key] = true
    }

    for (const question of customQuestions) {
      const message = validateAnswer(question, customAnswers[question.key])
      if (message) nextErrors[question.key] = message
      nextTouched[question.key] = true
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      setTouched((prev) => ({ ...prev, ...nextTouched }))
      setFieldValid((prev) => {
        const updated = { ...prev }
        for (const key of Object.keys(nextErrors)) updated[key] = false
        return updated
      })
      const first = document.getElementById(`field-error-${Object.keys(nextErrors)[0]}`)
      first?.scrollIntoView({ behavior: "smooth", block: "center" })
      return
    }

    const payloadItems: RequestItemInput[] = items
      .filter((row) => row.item_name.trim().length > 0)
      .map((row) => ({
        asset_item_id: row.asset_item_id || null,
        item_code: row.item_code,
        item_name: row.item_name.trim(),
        item_type: "Alat",
        pool: row.pool,
        quantity: Number(row.quantity) > 0 ? Number(row.quantity) : 1,
        unit: "unit",
        condition_required: "good",
      }))

    const payloadMembers: MemberInput[] = members
      .filter((m) => m.name.trim().length > 0)
      .map((m) => ({ name: m.name.trim(), member_id: m.member_id.trim() || null }))

    const result = await submit.mutateAsync({
      service_type_id: serviceTypeId,
      title: title.trim(),
      applicant_name: applicantName.trim(),
      applicant_id: applicantId.trim(),
      applicant_batch: applicantBatch.trim() || null,
      applicant_email: applicantEmail.trim() || null,
      applicant_phone: applicantPhone.trim() || null,
      applicant_org:
        category === "internal"
          ? programStudi?.name.trim() || applicantOrg.trim() || null
          : applicantOrg.trim() || null,
      room_id: roomId || null,
      scheduled_date: requiresSchedule ? scheduledDate : null,
      scheduled_start: requiresSchedule ? scheduledStart || null : null,
      scheduled_end: requiresSchedule ? scheduledEnd || null : null,
      form_data: {
        ...(clearancePurpose ? { keperluan: clearancePurpose } : {}),
        ...(programStudi?.name ? { program_studi: programStudi.name } : {}),
        ...(programStudi?.id ? { program_studi_id: programStudi.id } : {}),
        ...(practicumCourseId ? { praktikum_acara_id: practicumCourseId } : {}),
        ...(practicumSubjectId ? { matakuliah_praktikum_id: practicumSubjectId } : {}),
        ...(practicumClass ? { kelas_praktikum: practicumClass } : {}),
        ...(practicumAsprakNames.length > 0
          ? { asprak_praktikum: practicumAsprakNames }
          : {}),
        ...(Object.keys(customAnswers).length > 0
          ? { custom_answers: customAnswers }
          : {}),
      },
      verifier_user_id: verifierId || null,
      verifier_name: verifierName.trim() || null,
      verifier_email: verifierEmail.trim() || null,
      items: payloadItems,
      members: payloadMembers,
      website: website || null,
    })

    onSuccess?.({ ticket_code: result.ticket_code, letter_no: result.letter_no })
  }

  const requiresMembers = selectedType?.requires_members ?? false

  /**
   * Render blok isian form sesuai kunci. Blok yang tidak berlaku untuk
   * jenis layanan terpilih dilewati.
   */
  const renderBlock = (key: FormFieldKey): ReactNode => {
    switch (key) {
      case "service":
        return (
          <>
            {!lockedService && (
              <div className="grid grid-cols-1 gap-4">
                <QuestionCard id="form-category" meta={meta("service_category")}>
                  <OptionSelect
                    id="form-category"
                    size="lg"
                    value={category}
                    onChange={(v) => handleCategoryChange(v as ServiceCategory)}
                    options={CATEGORY_OPTIONS}
                  />
                </QuestionCard>
                <QuestionCard id="form-service-type" meta={meta("service_type")}>
                  <OptionSelect
                    id="form-service-type"
                    size="lg"
                    value={serviceTypeId}
                    onChange={setServiceTypeId}
                    options={serviceOptions}
                    placeholder={
                      serviceTypesQ.isLoading ? "Memuat jenis layanan..." : "Pilih jenis layanan"
                    }
                  />
                </QuestionCard>
              </div>
            )}


            <div className="flex items-center justify-between gap-3 rounded-lg border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 text-xs">
              <span className="font-medium text-teal-900">Preview Format Surat Otomatis:</span>
              <span className="font-mono font-bold text-teal-900">
                {letterPreview && letterPreview.code === selectedType?.code && letterPreview.value
                  ? `Nomor Surat: ${letterPreview.value}`
                  : "Nomor Surat: -"}
              </span>
            </div>

          </>
        )
      case "identity":
        // Identitas pemohon — NIM didahulukan karena seluruh isian lain
        // terisi otomatis dari hasil lookup NIM.
        return (
          <div className="space-y-4">
{show("applicant_id") && (
              <QuestionCard id="form-applicant-id" meta={meta("applicant_id")}>
                <Input
                  id="form-applicant-id"
                  value={applicantId}
                  onChange={(e) => setApplicantId(e.target.value)}
                  placeholder={meta("applicant_id").placeholder}
                  required={meta("applicant_id").required}
                  className={FIELD}
                />
                {identityQ.isFetching && (
                  <p className="text-[11px] text-muted-foreground">Mencari data pemohon...</p>
                )}
                {identityQ.isSuccess && !identityQ.data && lookupIdentifier && (
                  <p className="text-[11px] text-amber-700">
                    Data tidak ditemukan. Mohon isi manual atau verifikasi ke admin lab.
                  </p>
                )}
              </QuestionCard>

)}
{show("applicant_name") && (
              <QuestionCard
                id="form-applicant-name"
                meta={meta("applicant_name")}
                error={errorOf("applicant_name")}
                autoFilled={autoFilled.name}
              >
                <Input
                  id="form-applicant-name"
                  value={applicantName}
                  onChange={(e) => {
                    setManualName(e.target.value)
                    validateBuiltin("applicant_name", e.target.value)
                  }}
                  onBlur={() => validateBuiltin("applicant_name", applicantName, true)}
                  placeholder={meta("applicant_name").placeholder}
                  required={meta("applicant_name").required}
                  className={cn(
                    FIELD,
                    autoFilled.name && FIELD_AUTO,
                    builtinValid("applicant_name") && FIELD_VALID,
                  )}
                />
              </QuestionCard>

)}
{show("applicant_batch") && (
              <QuestionCard
                id="form-applicant-batch"
                meta={meta("applicant_batch")}
                error={errorOf("applicant_batch")}
                autoFilled={autoFilled.batch}
              >
                <Input
                  id="form-applicant-batch"
                  value={applicantBatch}
                  onChange={(e) => {
                    setManualBatch(e.target.value)
                    validateBuiltin("applicant_batch", e.target.value)
                  }}
                  onBlur={() => validateBuiltin("applicant_batch", applicantBatch, true)}
                  placeholder={meta("applicant_batch").placeholder}
                  required={meta("applicant_batch").required}
                  className={cn(
                    FIELD,
                    autoFilled.batch && FIELD_AUTO,
                    builtinValid("applicant_batch") && FIELD_VALID,
                  )}
                />
              </QuestionCard>

)}
{category === "internal" ? (
                show("applicant_program") && (
                  <QuestionCard
                    id="form-applicant-program"
                    meta={meta("applicant_program")}
                    autoFilled={autoFilled.program}
                  >
                    <OptionSelect
                      id="form-applicant-program"
                      size="lg"
                      className={cn(autoFilled.program && FIELD_AUTO)}
                      value={programStudi?.value ?? ""}
                      onChange={(v) => {
                        const known = studyProgramOptions.find((o) => o.value === v)
                        setManualProgramValue(known?.value ?? v)
                        setManualProgramName(known?.label ?? extraProgram?.label ?? "")
                        setManualProgramId(known?.value ?? null)
                      }}
                      options={programStudiOptions}
                      placeholder={
                        studyProgramsQ.isLoading ? "Memuat program studi..." : "Pilih program studi"
                      }
                    />
                  </QuestionCard>
                )
              ) : (
                show("applicant_org") && (
                  <QuestionCard
                    id="form-applicant-org"
                    meta={meta("applicant_org")}
                    error={errorOf("applicant_org")}
                  >
                    <Input
                      id="form-applicant-org"
                      value={applicantOrg}
                      onChange={(e) => {
                        setApplicantOrg(e.target.value)
                        validateBuiltin("applicant_org", e.target.value)
                      }}
                      onBlur={() => validateBuiltin("applicant_org", applicantOrg, true)}
                      placeholder={meta("applicant_org").placeholder}
                      required={meta("applicant_org").required}
                      className={cn(
                        FIELD,
                        builtinValid("applicant_org") && FIELD_VALID,
                      )}
                    />
                  </QuestionCard>
                )
              )}

{show("applicant_email") && (
              <QuestionCard
                id="form-applicant-email"
                meta={meta("applicant_email")}
                error={errorOf("applicant_email")}
                autoFilled={autoFilled.email}
              >
                <Input
                  id="form-applicant-email"
                  type="email"
                  value={applicantEmail}
                  onChange={(e) => {
                    setManualEmail(e.target.value)
                    validateBuiltin("applicant_email", e.target.value)
                  }}
                  onBlur={() => validateBuiltin("applicant_email", applicantEmail, true)}
                  placeholder={meta("applicant_email").placeholder}
                  className={cn(
                    FIELD,
                    autoFilled.email && FIELD_AUTO,
                    builtinValid("applicant_email") && FIELD_VALID,
                  )}
                />
              </QuestionCard>

)}
{show("applicant_phone") && (
              <QuestionCard
                id="form-applicant-phone"
                meta={meta("applicant_phone")}
                error={errorOf("applicant_phone")}
                autoFilled={autoFilled.phone}
              >
                <Input
                  id="form-applicant-phone"
                  value={applicantPhone}
                  onChange={(e) => {
                    setManualPhone(e.target.value)
                    validateBuiltin("applicant_phone", e.target.value)
                  }}
                  onBlur={() => validateBuiltin("applicant_phone", applicantPhone, true)}
                  placeholder={meta("applicant_phone").placeholder}
                  className={cn(
                    FIELD,
                    autoFilled.phone && FIELD_AUTO,
                    builtinValid("applicant_phone") && FIELD_VALID,
                  )}
                />
              </QuestionCard>
)}
          </div>

        )
      case "members": {
        if (!requiresMembers) return null
        return (
          <div className="space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/50 p-3.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-teal-950">
                Daftar Anggota Tim Lembur Kolektif
                {meta("member_name").required ? " *" : ""}
              </Label>
              <Button
                type="button"
                size="lg"
                onClick={() => setMembers((prev) => [...prev, { name: "", member_id: "" }])}
              >
                <Plus className="h-4 w-4" />
                Tambah Anggota
              </Button>
            </div>
            <FieldDescription meta={meta("member_name")} />
            <FieldHint meta={meta("member_name")} />
            <FieldDescription meta={meta("member_id")} />
            <FieldHint meta={meta("member_id")} />
            {members.map((member, index) => (
              <div key={index} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                {show("member_name") && (
                <div className="flex-1 space-y-1.5">
                  <Input
                    className={FIELD}
                    value={member.name}
                    onChange={(e) =>
                      setMembers((prev) =>
                        prev.map((m, i) => (i === index ? { ...m, name: e.target.value } : m)),
                      )
                    }
                    placeholder={meta("member_name").placeholder}
                  />
                </div>
                )}
                {show("member_id") && (
                  <div className="flex-1 space-y-1.5">
                    <Input
                      className={FIELD}
                      value={member.member_id}
                      onChange={(e) =>
                        setMembers((prev) =>
                          prev.map((m, i) =>
                            i === index ? { ...m, member_id: e.target.value } : m,
                          ),
                        )
                      }
                      placeholder={meta("member_id").placeholder}
                    />
                  </div>
                )}
                <Button
                  type="button"
                  size="icon-lg"
                  className="size-11"
                  variant="ghost"
                  onClick={() =>
                    setMembers((prev) => prev.filter((_, i) => i !== index))
                  }
                  aria-label="Hapus anggota"
                >
                  <Trash2 className="h-5 w-5" />
                </Button>
              </div>
            ))}
          </div>
        )
      }
      case "practicum": {
        if (!isPracticum) return null
        return (
          <div className="grid grid-cols-1 gap-4">
{show("practicum_program") && (
              <QuestionCard id="form-practicum-program" meta={meta("practicum_program")}>
                <OptionSelect
                  id="form-practicum-program"
                  size="lg"
                  value={practicumProgramId}
                  onChange={(v) => {
                    setPracticumProgramId(v)
                    setPracticumSubjectId("")
                    setPracticumCourseId("")
                    setPracticumClassChoice(null)
                    setPracticumStartChoice(null)
                    setPracticumRoomChoice(null)
                    setPracticumAsprakChoice([])
                  }}
                  options={practicumProgramOptions}
                  placeholder={
                    practicumProgramsQ.isLoading
                      ? "Memuat program studi..."
                      : "Pilih program studi"
                  }
                />
              </QuestionCard>)}

{show("practicum_subject") && (
              <QuestionCard id="form-practicum-subject" meta={meta("practicum_subject")}>
                <OptionSelect
                  id="form-practicum-subject"
                  size="lg"
                  value={practicumSubjectId}
                  onChange={(v) => {
                    setPracticumSubjectId(v)
                    setPracticumCourseId("")
                    setPracticumClassChoice(null)
                    setPracticumStartChoice(null)
                    setPracticumRoomChoice(null)
                    setPracticumAsprakChoice([])
                  }}
                  options={practicumSubjectOptions}
                  disabled={!practicumProgramId}
                  placeholder={
                    !practicumProgramId
                      ? "Pilih program studi terlebih dahulu"
                      : practicumSubjectsQ.isLoading
                        ? "Memuat mata kuliah..."
                        : "Pilih mata kuliah"
                  }
                />
              </QuestionCard>)}

{show("practicum_course") && (
              <QuestionCard id="form-practicum-course" meta={meta("practicum_course")}>
                <OptionSelect
                  id="form-practicum-course"
                  size="lg"
                  value={practicumCourseId}
                  onChange={(v) => {
                    setPracticumCourseId(v)
                    // Bawaan katalog ikut berganti; pilihan manual lama
                    // dibuang supaya pemohon memakai nilai bawaan yang baru.
                    setPracticumClassChoice(null)
                    setPracticumStartChoice(null)
                    setPracticumRoomChoice(null)
                    setPracticumAsprakChoice([])
                  }}
                  options={practicumCourseOptions}
                  disabled={!practicumSubjectId}
                  placeholder={
                    !practicumSubjectId
                      ? "Pilih mata kuliah terlebih dahulu"
                      : practicumCoursesQ.isLoading
                        ? "Memuat judul acara..."
                        : "Pilih judul acara"
                  }
                />
              </QuestionCard>)}

{show("practicum_class") && (
              <QuestionCard id="form-practicum-class" meta={meta("practicum_class")}>
                {practicumClassOptions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Pilih judul acara praktikum dahulu untuk melihat kelas yang
                    tersedia.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {practicumClassOptions.map((cls) => (
                      <label
                        key={cls}
                        className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm has-checked:border-teal-600 has-checked:bg-teal-50"
                      >
                        <input
                          type="radio"
                          name="form-practicum-class"
                          className="accent-teal-600"
                          value={cls}
                          checked={practicumClass === cls}
                          onChange={() => setPracticumClassChoice(cls)}
                        />
                        <span className="font-medium">{cls}</span>
                      </label>
                    ))}
                  </div>
                )}
              </QuestionCard>)}

{show("practicum_asprak") && (
              <QuestionCard id="form-practicum-asprak" meta={meta("practicum_asprak")}>
                {practicumAsprakOptions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Belum ada asisten praktikum yang terdaftar pada acara ini.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {practicumAsprakOptions.map((asprak) => (
                      <label
                        key={asprak.id}
                        className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm has-checked:border-teal-600 has-checked:bg-teal-50"
                      >
                        <input
                          type="checkbox"
                          className="accent-teal-600"
                          checked={practicumAsprakChoice.includes(asprak.id)}
                          onChange={(e) =>
                            setPracticumAsprakChoice((prev) =>
                              e.target.checked
                                ? [...prev, asprak.id]
                                : prev.filter((id) => id !== asprak.id),
                            )
                          }
                        />
                        <span className="font-medium">{asprak.full_name}</span>
                      </label>
                    ))}
                  </div>
                )}
              </QuestionCard>)}

          </div>
        )
      }
      case "clearance": {
        if (!isClearance) return null
        if (!show("clearance_purpose")) return null
        return (
          <QuestionCard
            id="form-clearance-purpose"
            meta={meta("clearance_purpose")}
            error={errorOf("clearance_purpose")}
          >
            <OptionSelect
              id="form-clearance-purpose"
              size="lg"
              value={clearancePurpose}
              onChange={(v) => {
                setClearancePurpose(v)
                validateBuiltin("clearance_purpose", v, true)
              }}
              options={CLEARANCE_PURPOSE_OPTIONS}
              placeholder="Pilih keperluan..."
              className={builtinValid("clearance_purpose") ? FIELD_VALID : undefined}
            />
          </QuestionCard>
        )
      }
      case "activity":
        return (
          <div className="grid grid-cols-1 gap-4">
{show("title") && !isPracticum && (
              <QuestionCard id="form-title" meta={meta("title")} error={errorOf("title")}>
                <Input
                  id="form-title"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value)
                    validateBuiltin("title", e.target.value)
                  }}
                  onBlur={() => validateBuiltin("title", title, true)}
                  placeholder={meta("title").placeholder}
                  required={meta("title").required}
                  className={cn(FIELD, builtinValid("title") && FIELD_VALID)}
                />
              </QuestionCard>)}

{show("verifier") && (
              <QuestionCard id="form-verifier" meta={meta("verifier")}>
                <OptionSelect
                  id="form-verifier"
                  size="lg"
                  value={verifierId}
                  onChange={handleVerifierPick}
                  options={verifierOptions}
                  placeholder={verifiersQ.isLoading ? "Memuat verifikator..." : "Pilih verifikator"}
                />
                {selectedVerifier && (
                  <p className="text-xs text-muted-foreground">
                    {[selectedVerifier.nip ? `NIP ${selectedVerifier.nip}` : null, selectedVerifier.email]
                      .filter(Boolean)
                      .join(" • ")}
                  </p>
                )}
              </QuestionCard>)}

          </div>

        )
      case "schedule": {
        if (!requiresSchedule) return null
        return (
          <div className="grid grid-cols-1 gap-4">
{show("room") && (
              <QuestionCard id="form-room" meta={meta("room")}>
                <OptionSelect
                  id="form-room"
                  size="lg"
                  value={roomId}
                  onChange={setPracticumRoomChoice}
                  options={roomOptions}
                />
              </QuestionCard>)}

{show("date") && (
              <QuestionCard id="form-date" meta={meta("date")}>
                <Input
                  id="form-date"
                  type="date"
                  value={scheduledDate}
                  min={minScheduledDate}
                  max={maxScheduledDate}
                  onChange={(e) => {
                    setScheduledDate(e.target.value)
                    setScheduleError(null)
                  }}
                  required={meta("date").required}
                  className={FIELD}
                />
                {scheduleWindowHint && (
                  <p className="text-xs text-muted-foreground">{scheduleWindowHint}</p>
                )}
                {scheduleError && (
                  <p className="text-xs font-medium text-red-600">{scheduleError}</p>
                )}
              </QuestionCard>)}

{show("time_start") && (
              <QuestionCard id="form-time-start" meta={meta("time_start")}>
                <div className="flex items-center gap-2">
                  <Input
                    id="form-time-start"
                    type="time"
                    value={scheduledStart}
                    onChange={(e) => setPracticumStartChoice(e.target.value)}
                    min={isPracticum ? "07:00" : undefined}
                    max={isPracticum ? "16:00" : undefined}
                    aria-label={meta("time_start").label}
                    required={meta("time_start").required}
                    className={FIELD}
                  />
                  <span className="text-sm text-muted-foreground">—</span>
                  <Input
                    id="form-time-end"
                    type="time"
                    value={scheduledEnd}
                    onChange={(e) => setScheduledEnd(e.target.value)}
                    min={isPracticum ? "07:00" : undefined}
                    max={isPracticum ? "16:00" : undefined}
                    aria-label={meta("time_end").label}
                    required={meta("time_end").required}
                    className={FIELD}
                  />
                </div>
              </QuestionCard>)}

          </div>
        )
      }
      case "tools": {
        if (!showsTools) return null
        return (
          <div className="space-y-2.5 rounded-xl border bg-muted/30 p-3.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold">
                Pilih Alat &amp; Bahan (opsional untuk praktikum)
              </Label>
              <Badge variant="secondary" className="text-[11px]">
                Alokasi Stok: {pool === "penelitian" ? "Penelitian" : "Praktikum"}
              </Badge>
            </div>
            <FieldDescription meta={meta("tool_item")} />
            <FieldHint meta={meta("tool_item")} />
            <FieldDescription meta={meta("tool_quantity")} />
            <FieldHint meta={meta("tool_quantity")} />
            {items.length === 0 && (
              <p className="text-[11px] text-muted-foreground">
                Belum ada alat/bahan dipilih. Klik "Tambah" bila pengajuan memakai alat.
              </p>
            )}
            {items.map((row, index) => {
              // Alat dari modul praktikum belum tentu ada di inventaris, jadi
              // nama barang tetap ditampilkan walau id inventaris-nya kosong.
              const known = assetOptions.some(
                (option) => option.value === row.asset_item_id,
              )
              const presetOption =
                row.item_name && !known
                  ? [
                      {
                        value: row.asset_item_id || row.item_name,
                        label: row.item_name,
                        description: row.item_code
                          ? `Kode ${row.item_code}`
                          : "Dari modul praktikum",
                      },
                    ]
                  : []
              const rowOptions = [...assetOptions, ...presetOption]
              const rowValue = row.asset_item_id || row.item_name
              return (
              <div key={index} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                {show("tool_item") && (
                <div className="flex-1">
                  <OptionSelect
                    size="lg"
                    value={rowValue}
                    onChange={(v) => handleAssetPick(v, index)}
                    options={rowOptions}
                    placeholder="Pilih alat dari inventaris"
                  />
                </div>
                )}
                {show("tool_quantity") && (
                <div className="w-full space-y-1.5 sm:w-32">
                  <Input
                    type="number"
                    min={1}
                    className={FIELD}
                    value={row.quantity}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((r, i) => (i === index ? { ...r, quantity: e.target.value } : r)),
                      )
                    }
                    aria-label="Jumlah"
                  />
                </div>
                )}
                <Button
                  type="button"
                  size="icon-lg"
                  className="size-11"
                  variant="ghost"
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}
                  aria-label="Hapus alat"
                >
                  <Trash2 className="h-5 w-5" />
                </Button>
              </div>
              )
            })}
            <Button
              type="button"
              size="lg"
              variant="outline"
              onClick={() =>
                setItems((prev) => [
                  ...prev,
                  { asset_item_id: "", item_name: "", item_code: null, pool, quantity: "1" },
                ])
              }
            >
              <Plus className="h-4 w-4" />
              Tambah Alat / Bahan
            </Button>
          </div>
        )
      }
      case "custom": {
        if (customQuestions.length === 0) return null
        return (
          <div className="space-y-4">
            {customQuestions.map((item) => (
              <CustomQuestionField
                key={item.key}
                question={item}
                value={customAnswers[item.key]}
                error={errorOf(item.key)}
                valid={validOf(item.key)}
                onChange={(next) => {
                  const updated = { ...customAnswers }
                  if (next === undefined) delete updated[item.key]
                  else updated[item.key] = next
                  const kept = pruneHiddenAnswers(updated)
                  forgetFieldState(
                    Object.keys(updated).filter((key) => !(key in kept)),
                  )
                  setCustomAnswers(kept)
                }}
                onValidate={(value) => {
                  // Diperiksa dengan penundaan saat pemohon masih mengetik,
                  // lalu langsung diperiksa begitu isian ditinggalkan.
                  validateFieldDebounced(item.key, item, value)
                }}
                onCommit={(value) => {
                  validateField(item.key, item, value)
                }}
              />
            ))}
          </div>
        )
      }
      default:
        return null
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Honeypot — disembunyikan dari pengguna, menangkap bot yang mengisinya. */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="website">Website</label>
        <input
          id="website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>


      {orderedKeys.map((key) => (
        <Fragment key={key}>{renderBlock(key)}</Fragment>
      ))}

      <div className="flex items-center justify-end gap-2.5 border-t pt-4">
        <Button type="submit" size="lg" className="h-11 px-6 text-base" disabled={submit.isPending || !serviceTypeId}>
          {submit.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Kirim Pengajuan &amp; Terbitkan Bukti
        </Button>
      </div>
    </form>
  )
}
