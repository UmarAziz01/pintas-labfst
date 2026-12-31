/**
 * @features/service-requests/data/formFields
 *
 * Kanonis isian form pengajuan publik — cermin dari
 * `backend/app/modules/service_requests/form_fields.py`.
 *
 * Setiap jenis layanan punya urutan blok isian sendiri; admin mengubahnya
 * lewat layar pengaturan jenis layanan, dan form publik mengikuti urutan
 * yang tersimpan (blok yang tidak berlaku untuk layanan tersebut dilewati).
 *
 * Selain urutan, tiap pertanyaan punya metadata yang bisa diatur admin:
 * kalimat pertanyaan, contoh jawaban, panduan jawaban, deskripsi singkat,
 * dan penanda wajib/opsional.
 */

import type { ServiceType } from "@/features/service-requests/api/useServiceRequests"
import { resolveServiceProfile } from "@/features/service-requests/data/serviceProfiles"

/** Semua kunci blok yang dikenali — urutannya sama dengan bawaan server. */
export const FORM_FIELD_KEYS = [
  "service",
  "identity",
  "members",
  "practicum",
  "clearance",
  "activity",
  "schedule",
  "tools",
  "custom",
] as const

export type FormFieldKey = (typeof FORM_FIELD_KEYS)[number]

/** Urutan bawaan blok form pengajuan. */
export const DEFAULT_FIELD_ORDER: FormFieldKey[] = [...FORM_FIELD_KEYS]

/** Label blok untuk tampilan admin. */
export const FIELD_LABELS: Record<FormFieldKey, string> = {
  service: "Kategori & Jenis Layanan",
  identity: "Identitas Pemohon",
  members: "Anggota Tim",
  practicum: "Praktikum",
  clearance: "Keperluan Surat",
  activity: "Kegiatan & Verifikator",
  schedule: "Ruang & Jadwal",
  tools: "Alat & Bahan",
  custom: "Pertanyaan Tambahan",
}

/** Aturan validasi jawaban per pertanyaan. */
export interface ValidationRules {
  /** Panjang minimal jawaban teks. */
  min_length?: number
  /** Panjang maksimal jawaban teks. */
  max_length?: number
  /** Nilai minimal untuk jawaban angka. */
  min?: number
  /** Nilai maksimal untuk jawaban angka. */
  max?: number
  /** Pola regular expression yang harus dipenuhi jawaban teks. */
  pattern?: string
  /** Maksimal jumlah berkas untuk pertanyaan bertipe berkas. */
  max_files?: number
  /** Maksimal jumlah pilihan untuk pertanyaan pilihan ganda. */
  max_choices?: number
  /** Format berkas yang boleh diunggah (tanpa titik). */
  allowed_mime?: string[]
}

/** Metadata satu pertanyaan pada form pengajuan. */
/** Operator yang bisa dipakai pada syarat kemunculan pertanyaan. */
export const CONDITION_OPERATORS = [
  "equals",
  "not_equals",
  "contains",
  "answered",
] as const

export type ConditionOperator = (typeof CONDITION_OPERATORS)[number]

/** Label ramah untuk tiap operator syarat kemunculan. */
export const CONDITION_OPERATOR_LABELS: Record<ConditionOperator, string> = {
  equals: "sama dengan",
  not_equals: "tidak sama dengan",
  contains: "mengandung",
  answered: "sudah dijawab",
}

/** Syarat kemunculan satu pertanyaan: jawaban pertanyaan sumber. */
export interface FieldCondition {
  /** Kunci pertanyaan sumber. */
  source: string
  /** Cara membandingkan jawaban sumber. */
  operator: ConditionOperator
  /** Nilai yang dibandingkan (kosong untuk operator `answered`). */
  value?: string
}

/** Metadata satu pertanyaan pada form pengajuan. */
export interface FieldMeta {
  key: string
  block: FormFieldKey
  label: string
  placeholder: string
  hint: string
  description: string
  required: boolean
  /** Wajib mutlak — ditopang aturan server, tidak bisa diubah admin. */
  requiredLocked: boolean
  /** Tampilkan di form layanan ini — admin boleh menyembunyikan yang tak relevan. */
  visible: boolean
  /** Pertanyaan tambahan milik layanan ini (bukan bawaan sistem). */
  custom?: boolean
  /** Tipe jawaban untuk pertanyaan tambahan. */
  type?: CustomFieldType
  /** Daftar nilai yang tersedia untuk jawaban pertanyaan. */
  options?: string[]
  /** Aturan validasi jawaban. */
  validation?: ValidationRules
  /** Syarat kemunculan — pertanyaan hanya tampil bila syaratnya terpenuhi. */
  condition?: FieldCondition | null
}

/** Tipe jawaban yang boleh dipakai pertanyaan tambahan. */
export type CustomFieldType =
  | "text"
  | "longtext"
  | "number"
  | "date"
  | "choice"
  | "multi"
  | "file"

/** Label ramah untuk tiap tipe jawaban. */
export const ANSWER_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: "Teks pendek",
  longtext: "Teks panjang",
  number: "Angka",
  date: "Tanggal",
  choice: "Pilihan tunggal",
  multi: "Pilihan ganda",
  file: "Unggah berkas",
}

/** Tipe yang memakai daftar nilai yang tersedia. */
export const CHOICE_TYPES: CustomFieldType[] = ["choice", "multi"]

/** Format berkas yang boleh diunggah. */
export const UPLOAD_EXTENSIONS = [
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "txt",
  "csv",
  "zip",
] as const

/** Awalan kunci pertanyaan tambahan. */
export const CUSTOM_KEY_PREFIX = "custom:"

/** Bawaan tiap pertanyaan; diubah admin lewat `field_settings`. */
export const DEFAULT_FIELD_META: Record<
  string,
  Omit<FieldMeta, "block" | "requiredLocked" | "visible"> & { visible?: boolean }
> = {
  service_category: {
    key: "service_category",
    label: "Kategori Pemohon",
    placeholder: "",
    hint: "",
    description: "Menentukan layanan internal (mahasiswa/dosen) atau eksternal (mitra).",
    required: true,
  },
  service_type: {
    key: "service_type",
    label: "Jenis Layanan & Kode Surat",
    placeholder: "",
    hint: "",
    description: "Kode layanan menentukan format nomor surat yang terbit.",
    required: true,
  },
  applicant_id: {
    key: "applicant_id",
    label: "NIM / NIP / ID Mitra",
    placeholder: "Contoh: 09010623014",
    hint: "Isi NIM/NIP lebih dulu — nama, email, no. HP, angkatan, dan program studi terisi otomatis bila data pemohon sudah terdaftar.",
    description: "Nomor identitas pemohon sesuai data resmi.",
    required: true,
  },
  applicant_name: {
    key: "applicant_name",
    label: "Nama Pemohon",
    placeholder: "Nama lengkap...",
    hint: "",
    description: "Nama lengkap sesuai identitas resmi.",
    required: true,
  },
  applicant_batch: {
    key: "applicant_batch",
    label: "Angkatan / Instansi",
    placeholder: "2023 / PT. Mitra",
    hint: "",
    description: "Angkatan bagi pemohon internal, nama instansi bagi pemohon eksternal.",
    required: true,
  },
  applicant_program: {
    key: "applicant_program",
    label: "Program Studi",
    placeholder: "",
    hint: "",
    description: "Program studi pemohon — hanya untuk pemohon internal.",
    required: true,
  },
  applicant_org: {
    key: "applicant_org",
    label: "Asal Instansi / Unit Kerja",
    placeholder: "PT. Mitra / Instansi Luar",
    hint: "",
    description: "Asal instansi pemohon — hanya untuk pemohon eksternal.",
    required: true,
  },
  applicant_email: {
    key: "applicant_email",
    label: "Email",
    placeholder: "nama@contoh.id",
    hint: "Untuk anggota yang sudah login, yang tampil hanya email utama. Notifikasi tetap dikirim ke semua alamat yang dicentang di halaman profil.",
    description: "Alamat email untuk menerima pemberitahuan status pengajuan.",
    required: false,
  },
  applicant_phone: {
    key: "applicant_phone",
    label: "No. HP / Telepon",
    placeholder: "08xx-xxxx-xxxx",
    hint: "",
    description: "Nomor kontak pemohon bila perlu dihubungi.",
    required: false,
  },
  member_name: {
    key: "member_name",
    label: "Nama Anggota Tim",
    placeholder: "Nama anggota",
    hint: "Pemohon adalah ketua tim. Tambahkan anggota lain bila ada.",
    description: "Nama anggota tim lembur kolektif.",
    required: true,
  },
  member_id: {
    key: "member_id",
    label: "NIM Anggota Tim",
    placeholder: "NIM",
    hint: "",
    description: "NIM anggota tim lembur kolektif.",
    required: false,
  },
  practicum_program: {
    key: "practicum_program",
    label: "Program Studi Praktikum",
    placeholder: "",
    hint: "",
    description: "Program studi yang dipakai untuk praktikum.",
    required: true,
  },
  practicum_subject: {
    key: "practicum_subject",
    label: "Mata Kuliah Praktikum",
    placeholder: "",
    hint: "",
    description: "Mata kuliah yang dipakai acara praktikum.",
    required: true,
  },
  practicum_course: {
    key: "practicum_course",
    label: "Judul Acara Praktikum",
    placeholder: "",
    hint: "",
    description: "Judul acara yang memuat modul dan alat/bahan praktikum.",
    required: true,
  },
  practicum_class: {
    key: "practicum_class",
    label: "Kelas Praktikum",
    placeholder: "",
    hint: "",
    description:
      "Kelas yang diampu acara tersebut. Pemohon hanya memilih satu kelas dari kelas yang tersedia di acara itu.",
    required: true,
  },
  practicum_asprak: {
    key: "practicum_asprak",
    label: "Asisten Praktikum (Asprak)",
    placeholder: "",
    hint: "",
    description:
      "Asisten praktikum yang mendampingi acara ini. Pemohon boleh memilih lebih dari satu asprak dari daftar yang sudah terdaftar di katalog.",
    required: false,
  },
  clearance_purpose: {
    key: "clearance_purpose",
    label: "Keperluan Surat",
    placeholder: "",
    hint: "",
    description: "Keperluan surat bebas tanggungan yang dimohon.",
    required: true,
  },
  title: {
    key: "title",
    label: "Mata Kuliah / Judul Acara / Penelitian",
    placeholder: "Judul praktikum, riset, atau kegiatan...",
    hint: "",
    description: "Judul kegiatan yang dimohon.",
    required: true,
  },
  verifier: {
    key: "verifier",
    label: "Dosen Pengampu / Pembimbing / Kalab",
    placeholder: "",
    hint: "",
    description: "Verifikator yang akan memproses pengajuan.",
    required: false,
  },
  room: {
    key: "room",
    label: "Ruang Lab / Lokasi",
    placeholder: "",
    hint: "",
    description: "Ruang yang dipakai untuk kegiatan.",
    required: true,
  },
  date: {
    key: "date",
    label: "Tanggal Kegiatan",
    placeholder: "",
    hint: "",
    description: "Tanggal pelaksanaan kegiatan.",
    required: true,
  },
  time_start: {
    key: "time_start",
    label: "Jam Mulai",
    placeholder: "",
    hint: "",
    description: "Jam mulai kegiatan.",
    required: true,
  },
  time_end: {
    key: "time_end",
    label: "Jam Selesai",
    placeholder: "",
    hint: "",
    description: "Jam selesai kegiatan.",
    required: true,
  },
  tool_item: {
    key: "tool_item",
    label: "Alat / Bahan",
    placeholder: "",
    hint: "",
    description: "Alat dan bahan yang dipinjam untuk kegiatan.",
    required: false,
  },
  tool_quantity: {
    key: "tool_quantity",
    label: "Jumlah Alat / Bahan",
    placeholder: "",
    hint: "",
    description: "Jumlah unit per alat yang dipinjam.",
    required: false,
  },
}

/** Pertanyaan yang wajib mutlak — ditopang aturan server. */
export const LOCKED_FIELD_KEYS = new Set([
  "service_category",
  "service_type",
  "applicant_id",
  "applicant_name",
  "applicant_program",
  "applicant_org",
  "title",
  "date",
])

function isFieldKey(value: string): value is FormFieldKey {
  return (FORM_FIELD_KEYS as readonly string[]).includes(value)
}

/**
 * Normalisasi urutan tersimpan: buang kunci asing, hapus duplikat, dan
 * lengkapi blok yang tidak disebut pada posisi bawaannya.
 */
export function normalizeFieldOrder(order: string[] | null | undefined): FormFieldKey[] {
  const seen = new Set<FormFieldKey>()
  const ordered: FormFieldKey[] = []
  for (const key of order ?? []) {
    if (!isFieldKey(key) || seen.has(key)) continue
    seen.add(key)
    ordered.push(key)
  }
  for (const key of DEFAULT_FIELD_ORDER) {
    if (!seen.has(key)) ordered.push(key)
  }
  return ordered
}

/**
 * Blok yang benar-benar tampil untuk sebuah jenis layanan — mengikuti
 * penentuan blok pada form publik.
 */
export function applicableFieldKeys(type: ServiceType): FormFieldKey[] {
  const { isPracticum, isClearance } = resolveServiceProfile(type)
  return normalizeFieldOrder(
    DEFAULT_FIELD_ORDER.filter((key) => {
      switch (key) {
        case "members":
          return type.requires_members
        case "practicum":
          return isPracticum
        case "clearance":
          return isClearance
        case "schedule":
          return type.requires_schedule
        case "tools":
          return type.pool !== null
        case "custom":
          return true
        default:
          return true
      }
    }),
  )
}

/** Kunci pertanyaan tambahan milik sebuah jenis layanan. */
export function customFieldKeys(type: ServiceType | null): string[] {
  return (type?.field_settings ?? [])
    .filter((entry) => entry.key?.startsWith(CUSTOM_KEY_PREFIX))
    .map((entry) => entry.key)
}

/**
 * Urutan blok yang efektif untuk sebuah layanan: blok yang berlaku
 * diurutkan sesuai konfigurasi tersimpan, sisanya mengikuti posisi bawaan.
 */
export function effectiveFieldOrder(type: ServiceType): FormFieldKey[] {
  const applicable = applicableFieldKeys(type)
  const saved = normalizeFieldOrder(type.field_order)
  const kept = saved.filter((key) => applicable.includes(key))
  const rest = applicable.filter((key) => !kept.includes(key))
  return [...kept, ...rest]
}

/**
 * Gabungkan metadata tersimpan (`field_settings`) dengan bawaan, sehingga
 * form publik memakai kalimat, contoh, panduan, dan aturan wajib yang
 * terakhir disimpan admin.
 */
export function resolveFieldMeta(type: ServiceType | null): Record<string, FieldMeta> {
  const resolved: Record<string, FieldMeta> = {}
  for (const [key, meta] of Object.entries(DEFAULT_FIELD_META)) {
    const block = (meta as unknown as { block?: FormFieldKey }).block
    resolved[key] = {
      ...meta,
      block: block ?? inferBlock(key),
      requiredLocked: LOCKED_FIELD_KEYS.has(key),
      visible: meta.visible ?? true,
      options: [],
      validation: {},
    }
  }
  for (const entry of type?.field_settings ?? []) {
    const key = entry.key
    if (!key) continue

    // Pertanyaan tambahan milik layanan ini.
    if (key.startsWith(CUSTOM_KEY_PREFIX)) {
      resolved[key] = {
        key,
        block: "custom",
        label: entry.label ?? key,
        placeholder: entry.placeholder ?? "",
        hint: entry.hint ?? "",
        description: entry.description ?? "",
        required: entry.required === true,
        requiredLocked: false,
        visible: entry.visible !== false,
        custom: true,
        type: entry.type ?? "text",
        options: entry.options ?? [],
        validation: entry.validation ?? {},
        condition: entry.condition ?? null,
      }
      continue
    }

    if (!(key in resolved)) continue
    const current = resolved[key]
    resolved[key] = {
      ...current,
      label: entry.label ?? current.label,
      placeholder: entry.placeholder ?? current.placeholder,
      hint: entry.hint ?? current.hint,
      description: entry.description ?? current.description,
      required: current.requiredLocked
        ? current.required
        : (entry.required ?? current.required),
      visible: entry.visible ?? current.visible,
      options: entry.options ?? current.options,
      validation: entry.validation ?? current.validation,
    }
  }
  return resolved
}

/** Blok tempat sebuah pertanyaan berada (cermin backend). */
function inferBlock(key: string): FormFieldKey {
  if (key.startsWith("service_")) return "service"
  if (key.startsWith("applicant_")) return "identity"
  if (key.startsWith("member_")) return "members"
  if (key.startsWith("practicum_")) return "practicum"
  if (key.startsWith("clearance_")) return "clearance"
  if (key === "title" || key === "verifier") return "activity"
  if (key === "room" || key === "date" || key.startsWith("time_")) return "schedule"
  if (key.startsWith("tool_")) return "tools"
  return "identity"
}

/** Isian satu pertanyaan yang sedang diedit di layar pengaturan. */
export interface QuestionDraft {
  /** Kalimat pertanyaan (HTML sederhana). */
  label: string
  /** Contoh jawaban. */
  placeholder: string
  /** Panduan singkat menjawab. */
  hint: string
  /** Deskripsi panjang (HTML sederhana). */
  description: string
  /** Wajib diisi. */
  required: boolean
  /** Tampilkan di form layanan tersebut. */
  visible: boolean
  /** Pertanyaan tambahan milik layanan ini. */
  custom: boolean
  /** Tipe jawaban. */
  type: CustomFieldType
  /** Daftar nilai yang tersedia untuk jawaban. */
  options: string[]
  /** Aturan validasi jawaban. */
  validation: ValidationRules
  /** Syarat kemunculan pertanyaan. */
  condition: FieldCondition | null
}

/** Ubah metadata pertanyaan menjadi isian yang bisa diedit. */
export function questionDraftOf(meta: FieldMeta): QuestionDraft {
  return {
    label: meta.label,
    placeholder: meta.placeholder,
    hint: meta.hint,
    description: meta.description,
    required: meta.required,
    visible: meta.visible,
    custom: meta.custom === true,
    type: meta.type ?? "text",
    options: [...(meta.options ?? [])],
    validation: { ...(meta.validation ?? {}) },
    condition: meta.condition ? { ...meta.condition } : null,
  }
}

/**
 * Periksa apakah syarat kemunculan sebuah pertanyaan terpenuhi.
 *
 * Tanpa syarat, pertanyaan selalu tampil. Dengan syarat, pertanyaan hanya
 * tampil bila jawaban pertanyaan sumber cocok.
 */
export function conditionMatches(
  condition: FieldCondition | null | undefined,
  answers: Record<string, unknown>,
): boolean {
  if (!condition) return true

  const raw = answers[condition.source]
  const current = Array.isArray(raw)
    ? raw.map((item) => String(item))
    : raw === undefined || raw === null
      ? []
      : [String(raw)]

  const operator = condition.operator
  if (operator === "answered") return current.length > 0
  const expected = condition.value ?? ""
  if (operator === "not_equals") return !current.includes(expected)
  if (operator === "contains") return current.some((item) => item.includes(expected))
  return current.includes(expected)
}

/**
 * Kunci pertanyaan tambahan yang boleh tampil untuk jawaban saat ini.
 *
 * Syarat yang bergantung pada pertanyaan lain ikut dievaluasi, jadi
 * pertanyaannya bisa bertingkat. Jawaban pertanyaan yang tidak tampil
 * ikut dibuang agar tidak membuat syarat lain tetap terpenuhi.
 */
export function visibleCustomKeys(
  meta: Record<string, FieldMeta>,
  answers: Record<string, unknown>,
): Set<string> {
  const customs = Object.values(meta).filter((item) => item.custom)
  const current: Record<string, unknown> = { ...answers }
  const visible = new Set<string>()

  for (let round = 0; round < customs.length + 1; round += 1) {
    const next = new Set<string>()
    for (const item of customs) {
      if (!item.visible) continue
      if (conditionMatches(item.condition, current)) next.add(item.key)
    }
    if (next.size === visible.size && [...next].every((key) => visible.has(key))) {
      return visible
    }
    visible.clear()
    for (const key of next) visible.add(key)
    // Jawaban pertanyaan yang tidak tampil dibuang supaya syarat lain
    // ikut hilang secara berantai.
    for (const key of Object.keys(current)) {
      if (!visible.has(key)) delete current[key]
    }
  }
  return visible
}

/** Daftar pertanyaan yang boleh diedit admin, dikelompokkan per blok. */
export function editableQuestions(
  type: ServiceType,
): { block: FormFieldKey; questions: string[] }[] {
  const applicable = applicableFieldKeys(type)
  const meta = resolveFieldMeta(type)
  return applicable.map((block) => ({
    block,
    questions: Object.keys(meta).filter((key) => meta[key].block === block),
  }))
}
