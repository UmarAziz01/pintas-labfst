import { useEffect, useMemo, useRef, useState } from "react"
import { Loader2, Plus, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import {
  usePublicAssetItems,
  usePublicPracticumCourses,
  usePublicPracticumModules,
  usePublicPracticumPrograms,
  usePublicRooms,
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
import { apiClient } from "@/core/api/client"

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
  const [applicantName, setApplicantName] = useState("")
  const [applicantId, setApplicantId] = useState("")
  const [applicantBatch, setApplicantBatch] = useState("")
  const [applicantEmail, setApplicantEmail] = useState("")
  const [applicantPhone, setApplicantPhone] = useState("")
  const [applicantOrg, setApplicantOrg] = useState("")
  const [title, setTitle] = useState("")
  const [verifierId, setVerifierId] = useState("")
  const [verifierName, setVerifierName] = useState("")
  const [verifierEmail, setVerifierEmail] = useState("")
  const [roomId, setRoomId] = useState("")
  const [scheduledDate, setScheduledDate] = useState("")
  /** Program studi pemilik acara — menyaring dropdown judul praktikum. */
  const [practicumProgramId, setPracticumProgramId] = useState("")
  /** Judul acara praktikum yang dipilih pemohon. */
  const [practicumCourseId, setPracticumCourseId] = useState("")
  const [scheduledStart, setScheduledStart] = useState("09:00")
  const [scheduledEnd, setScheduledEnd] = useState("12:00")
  const [members, setMembers] = useState<MemberDraft[]>([])
  const [items, setItems] = useState<ItemDraft[]>([])
  const [website, setWebsite] = useState("")
  /** Keperluan surat bebas tanggungan (jenis layanan BEBAS). */
  const [clearancePurpose, setClearancePurpose] = useState("")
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
  const practicumCoursesQ = usePublicPracticumCourses(practicumProgramId)
  const practicumModulesQ = usePublicPracticumModules(practicumCourseId)

  const serviceTypes = useMemo(() => serviceTypesQ.data ?? [], [serviceTypesQ.data])
  const selectedType = serviceTypes.find((t) => t.id === serviceTypeId)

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
    setApplicantName(prefill.applicant_name)
    setApplicantId(prefill.applicant_id)
    setApplicantBatch(prefill.applicant_batch ?? "")
    setApplicantOrg(prefill.applicant_org ?? "")
    setTitle(prefill.title)
    setVerifierId(prefill.verifier_user_id ?? "")
    setVerifierName(prefill.verifier_name ?? "")
    setVerifierEmail(prefill.verifier_email ?? "")
    setRoomId(prefill.room_id ?? "")
    setScheduledDate(prefill.scheduled_date ?? "")
    setScheduledStart(prefill.scheduled_start ?? "09:00")
    setScheduledEnd(prefill.scheduled_end ?? "12:00")
    const purpose = prefill.form_data?.keperluan
    setClearancePurpose(typeof purpose === "string" ? purpose : "")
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

  /** Ganti kategori → jenis layanan & anggota kolektif direset. */
  const handleCategoryChange = (next: ServiceCategory) => {
    setCategory(next)
    setServiceTypeId("")
    setMembers([])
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

  const isFieldActivity =
    selectedType?.code === "PAL" || selectedType?.code === "PAL-EKS"

  /** Jenis layanan tanpa jadwal (mis. surat bebas tanggungan). */
  const requiresSchedule = selectedType?.requires_schedule ?? true
  /** Jenis layanan yang memakai alokasi stok alat. */
  const showsTools = !selectedType || pool !== null
  const isPracticum = selectedType?.code === "P" || selectedType?.code === "P-EKS"
  const isClearance = selectedType?.code === "BEBAS"

  const roomOptions = useMemo(
    () => [
      {
        value: "",
        label: isFieldActivity ? "Lapangan / Outdoor" : "Tanpa ruang",
      },
      ...(roomsQ.data ?? []).map((r) => ({
        value: r.id,
        label: r.name,
        description: `${r.code} • ${r.room_type}`,
      })),
    ],
    [roomsQ.data, isFieldActivity],
  )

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

  const practicumCourseOptions = useMemo(
    () =>
      (practicumCoursesQ.data ?? []).map((c) => ({
        value: c.id,
        label: c.title,
        description: c.code,
      })),
    [practicumCoursesQ.data],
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
      prev.map((row, i) =>
        i === index
          ? {
              ...row,
              asset_item_id: assetId,
              item_name: asset?.name ?? row.item_name,
              item_code: asset?.code ?? null,
              pool: asset?.pool ?? row.pool,
              quantity: asset ? "1" : row.quantity,
            }
          : row,
      ),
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
    setTitle((prev) => prev.trim() ? prev : (practicumCoursesQ.data ?? []).find((c) => c.id === practicumCourseId)?.title ?? prev)
  }, [practicumCourseId, practicumModulesQ.data, practicumCoursesQ.data])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!serviceTypeId) return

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
      applicant_org: applicantOrg.trim() || null,
      room_id: roomId || null,
      scheduled_date: requiresSchedule ? scheduledDate : null,
      scheduled_start: requiresSchedule ? scheduledStart || null : null,
      scheduled_end: requiresSchedule ? scheduledEnd || null : null,
      form_data: clearancePurpose ? { keperluan: clearancePurpose } : {},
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

      {!lockedService && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="form-category" className="text-xs">
              Kategori Pemohon *
            </Label>
            <OptionSelect
              id="form-category"
              value={category}
              onChange={(v) => handleCategoryChange(v as ServiceCategory)}
              options={CATEGORY_OPTIONS}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="form-service-type" className="text-xs">
              Jenis Layanan &amp; Kode Surat *
            </Label>
            <OptionSelect
              id="form-service-type"
              value={serviceTypeId}
              onChange={setServiceTypeId}
              options={serviceOptions}
              placeholder={
                serviceTypesQ.isLoading ? "Memuat jenis layanan..." : "Pilih jenis layanan"
              }
            />
          </div>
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="form-applicant-name" className="text-xs">
            Nama Pemohon *
          </Label>
          <Input
            id="form-applicant-name"
            value={applicantName}
            onChange={(e) => setApplicantName(e.target.value)}
            placeholder="Nama lengkap..."
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="form-applicant-id" className="text-xs">
            NIM / NIP / ID Mitra *
          </Label>
          <Input
            id="form-applicant-id"
            value={applicantId}
            onChange={(e) => setApplicantId(e.target.value)}
            placeholder="Contoh: 23051204011"
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="form-applicant-batch" className="text-xs">
            Angkatan / Instansi *
          </Label>
          <Input
            id="form-applicant-batch"
            value={applicantBatch}
            onChange={(e) => setApplicantBatch(e.target.value)}
            placeholder="2023 / PT. Mitra"
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="form-applicant-email" className="text-xs">
            Email (opsional)
          </Label>
          <Input
            id="form-applicant-email"
            type="email"
            value={applicantEmail}
            onChange={(e) => setApplicantEmail(e.target.value)}
            placeholder="nama@contoh.id"
          />
          <p className="text-[11px] text-muted-foreground">
            Untuk anggota yang sudah login, yang tampil hanya email utama. Notifikasi
            tetap dikirim ke semua alamat yang dicentang di halaman profil.
          </p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="form-applicant-phone" className="text-xs">
            No. HP / Telepon (opsional)
          </Label>
          <Input
            id="form-applicant-phone"
            value={applicantPhone}
            onChange={(e) => setApplicantPhone(e.target.value)}
            placeholder="08xx-xxxx-xxxx"
          />
        </div>
      </div>

      {requiresMembers && (
        <div className="space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/50 p-3.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold text-teal-950">
              Daftar Anggota Tim Lembur Kolektif *
            </Label>
            <Button
              type="button"
              size="sm"
              onClick={() => setMembers((prev) => [...prev, { name: "", member_id: "" }])}
            >
              <Plus className="h-4 w-4" />
              Tambah Anggota
            </Button>
          </div>
          {members.length === 0 && (
            <p className="text-[11px] text-muted-foreground">
              Pemohon adalah ketua tim. Tambahkan anggota lain bila ada.
            </p>
          )}
          {members.map((member, index) => (
            <div key={index} className="flex items-end gap-2">
              <div className="flex-1 space-y-1">
                <Input
                  value={member.name}
                  onChange={(e) =>
                    setMembers((prev) =>
                      prev.map((m, i) => (i === index ? { ...m, name: e.target.value } : m)),
                    )
                  }
                  placeholder="Nama anggota"
                />
              </div>
              <div className="flex-1 space-y-1">
                <Input
                  value={member.member_id}
                  onChange={(e) =>
                    setMembers((prev) =>
                      prev.map((m, i) =>
                        i === index ? { ...m, member_id: e.target.value } : m,
                      ),
                    )
                  }
                  placeholder="NIM"
                />
              </div>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() =>
                  setMembers((prev) => prev.filter((_, i) => i !== index))
                }
                aria-label="Hapus anggota"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}

      {isPracticum && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="form-practicum-program" className="text-xs">
              Program Studi Praktikum
            </Label>
            <OptionSelect
              id="form-practicum-program"
              value={practicumProgramId}
              onChange={(v) => {
                setPracticumProgramId(v)
                setPracticumCourseId("")
              }}
              options={practicumProgramOptions}
              placeholder={
                practicumProgramsQ.isLoading
                  ? "Memuat program studi..."
                  : "Pilih program studi"
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="form-practicum-course" className="text-xs">
              Judul Acara Praktikum
            </Label>
            <OptionSelect
              id="form-practicum-course"
              value={practicumCourseId}
              onChange={setPracticumCourseId}
              options={practicumCourseOptions}
              disabled={!practicumProgramId}
              placeholder={
                !practicumProgramId
                  ? "Pilih program studi terlebih dahulu"
                  : practicumCoursesQ.isLoading
                    ? "Memuat judul acara..."
                    : "Pilih judul acara"
              }
            />
          </div>
        </div>
      )}

      {isClearance && (
        <div className="space-y-1">
          <Label htmlFor="form-clearance-purpose" className="text-xs">
            Keperluan Surat *
          </Label>
          <OptionSelect
            id="form-clearance-purpose"
            value={clearancePurpose}
            onChange={setClearancePurpose}
            options={CLEARANCE_PURPOSE_OPTIONS}
            placeholder="Pilih keperluan..."
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="form-title" className="text-xs">
            {isClearance ? "Judul Kegiatan *" : "Mata Kuliah / Judul Acara / Penelitian *"}
          </Label>
          <Input
            id="form-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Judul praktikum, riset, atau kegiatan..."
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="form-verifier" className="text-xs">
            Dosen Pengampu / Pembimbing / Kalab
          </Label>
          <OptionSelect
            id="form-verifier"
            value={verifierId}
            onChange={handleVerifierPick}
            options={verifierOptions}
            placeholder={verifiersQ.isLoading ? "Memuat verifikator..." : "Pilih verifikator"}
          />
          {selectedVerifier && (
            <p className="text-[11px] text-muted-foreground">
              {[selectedVerifier.nip ? `NIP ${selectedVerifier.nip}` : null, selectedVerifier.email]
                .filter(Boolean)
                .join(" • ")}
            </p>
          )}
        </div>
      </div>

      {requiresSchedule && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="form-room" className="text-xs">
              Ruang Lab / Lokasi *
            </Label>
            <OptionSelect
              id="form-room"
              value={roomId}
              onChange={setRoomId}
              options={roomOptions}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="form-date" className="text-xs">
              Tanggal Kegiatan *
            </Label>
            <Input
              id="form-date"
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Jam Kegiatan *</Label>
            <div className="flex items-center gap-1">
              <Input
                type="time"
                value={scheduledStart}
                onChange={(e) => setScheduledStart(e.target.value)}
                aria-label="Jam mulai"
              />
              <Input
                type="time"
                value={scheduledEnd}
                onChange={(e) => setScheduledEnd(e.target.value)}
                aria-label="Jam selesai"
              />
            </div>
          </div>
        </div>
      )}

      {showsTools && (
        <div className="space-y-2.5 rounded-xl border bg-muted/30 p-3.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold">
              Pilih Alat &amp; Bahan (opsional untuk praktikum)
            </Label>
            <Badge variant="secondary" className="text-[11px]">
              Alokasi Stok: {pool === "penelitian" ? "Penelitian" : "Praktikum"}
            </Badge>
          </div>
          {items.length === 0 && (
            <p className="text-[11px] text-muted-foreground">
              Belum ada alat/bahan dipilih. Klik "Tambah" bila pengajuan memakai alat.
            </p>
          )}
          {items.map((row, index) => (
            <div key={index} className="flex items-end gap-2">
              <div className="flex-1">
                <OptionSelect
                  value={row.asset_item_id}
                  onChange={(v) => handleAssetPick(v, index)}
                  options={assetOptions}
                  placeholder="Pilih alat dari inventaris"
                />
              </div>
              <div className="w-24 space-y-1">
                <Input
                  type="number"
                  min={1}
                  value={row.quantity}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((r, i) => (i === index ? { ...r, quantity: e.target.value } : r)),
                    )
                  }
                  aria-label="Jumlah"
                />
              </div>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}
                aria-label="Hapus alat"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            size="sm"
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
      )}

      <div className="flex items-center justify-end gap-2.5 border-t pt-2">
        <Button type="submit" disabled={submit.isPending || !serviceTypeId}>
          {submit.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Kirim Pengajuan &amp; Terbitkan Bukti
        </Button>
      </div>
    </form>
  )
}
