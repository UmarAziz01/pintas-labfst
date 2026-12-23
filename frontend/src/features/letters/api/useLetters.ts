/**
 * @features/letters/api/useLetters
 *
 * Hook React Query untuk modul "Persuratan" (dynamic letters) di backend
 * FastAPI pada prefix `/api/v1/letters`.
 *
 * Cakupannya:
 * - master: kop surat, format penomoran, jenis surat + versi template;
 * - operasional: daftar surat, detail surat, lampiran, terbit, cabut;
 * - prickel: luaran penelitian, penerimaan sampel (Form F-06);
 * - jalur khusus: Surat Bebas Tanggungan Lab (clearance check & issue).
 *
 * Semua response backend memakai envelope `{ success, message, data, meta? }`
 * sehingga payload diambil dari `response.data.data` (lihat {@link unwrap}).
 */

import { useEffect, useMemo } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"
import type { ApprovalFlow } from "@/features/approvals/api/useApprovals"

// ------------------------------------------------------------------ types

/** Status surat: draf → terbit → dicabut. */
export type LetterStatus = "draft" | "issued" | "revoked"

/** Tingkat kop surat. */
export type LetterheadLevel = "platform" | "faculty" | "laboratory"

/** Kebijakan reset counter penomoran. */
export type ResetPolicy = "yearly" | "monthly" | "academic_period" | "never"

/** Jenis luaran penelitian. */
export type ResearchOutputType = "logbook" | "artikel" | "sertifikat" | "lainnya"

/** Kop surat (tenant letterhead). */
export interface Letterhead {
  id: string
  tenant_id: string
  name: string
  level: LetterheadLevel
  logo_left_url: string | null
  logo_right_url: string | null
  watermark_url: string | null
  html_template: string
  is_default: boolean
  created_at: string | null
  updated_at: string | null
}

/** Aturan penomoran variabel. */
export interface NumberFormat {
  id: string
  tenant_id: string
  name: string
  pattern: string
  reset_policy: ResetPolicy
  reset_at_month_day: string | null
  is_active: boolean
  created_at: string | null
  updated_at: string | null
}

/** Katalog jenis surat. */
export interface LetterType {
  id: string
  tenant_id: string
  code: string
  category: string
  name: string
  requires_approval: boolean
  is_active: boolean
  letterhead_id: string | null
  number_format_id: string | null
  /** Kode layanan (segmen penomoran surat) yang dipakai jenis surat ini. */
  service_code: string | null
  /** Alur persetujuan yang dipakai jenis surat ini. */
  approval_flow_id: string | null
  created_at: string | null
  updated_at: string | null
}

/** Ringkasan jenis surat untuk halaman konfigurasi admin. */
export interface LetterTypeOverviewItem extends LetterType {
  service_label: string | null
  approval_flow: ApprovalFlow | null
  /** Sumber alur: "letter_type" (diset manual) atau "service_type" (warisan). */
  approval_flow_source: "letter_type" | "service_type" | null
  /** Nomor surat berikutnya sesuai segmen penomoran yang aktif. */
  next_letter_no: string | null
}

/** Pilihan kode layanan yang bisa ditautkan ke jenis surat. */
export interface LetterTypeServiceRef {
  code: string
  label: string
  category: string
  sub_type: string | null
  approval_flow_id: string | null
}

export interface LetterTypeOverview {
  letter_types: LetterTypeOverviewItem[]
  service_types: LetterTypeServiceRef[]
  approval_flows: ApprovalFlow[]
}

/** Cara isi surat dirender: hanya template HTML. */
export type LetterRenderMode = "html"

/** Tata letak blok tanda tangan elektronik sebuah template. */
export interface TteTemplateSettings {
  /** `grid` (CSS grid) atau `flex` (CSS flexbox). */
  display?: "grid" | "flex"
  /** Jumlah kolom per baris untuk `grid`. */
  columns?: number
  /** Jumlah penandatangan per baris untuk `flex`. */
  per_row?: number
  /** Slot approver yang dipakai, berurutan. */
  slots?: string[]
  /** Label pembuka per slot, mis. `{ pembimbing: "Diajukan" }`. */
  labels?: Record<string, string>
  /** Tempat penandatanganan. */
  place?: string
  /** Tanggal penandatanganan. */
  date?: string
}

/** Pengaturan blok kendali dokumen sebuah template. */
export interface DocControlTemplateSettings {
  /** Judul formulir. */
  title?: string
  /** Nomor dokumen. */
  doc_code?: string
  /** Tanggal berlaku. */
  effective_date?: string
  /** Revisi dokumen. */
  revision?: string
  /** Penanda halaman. */
  pages?: string
}

/** Pemetaan template surat ke sumber data isian surat. */
export interface TemplateMappings {
  /** Placeholder tanda tangan, mis. `{"{{tte_pembimbing}}": "pembimbing"}`. */
  signatures?: Record<string, string>
  /** Urutan slot tanda tangan sesuai tahap alur persetujuan. */
  signature_slots?: string[]
  /** Tata letak blok tanda tangan elektronik. */
  tte?: TteTemplateSettings
  /** Pengaturan blok kendali dokumen. */
  doc_control?: DocControlTemplateSettings
  /** Sidik jari isi template bawaan. */
  builtin_sha256?: string
  [key: string]: unknown
}

/** Versi template surat — form schema JSON + HTML placeholder. */
export interface LetterTypeVersion {
  id: string
  tenant_id: string
  letter_type_id: string
  version: number
  form_schema: Record<string, unknown>
  html_template: string
  change_note: string | null
  is_published: boolean
  render_mode: LetterRenderMode | null
  template_mappings: TemplateMappings
  created_at: string | null
  updated_at: string | null
}

/** Lampiran surat (menunjuk objek di object storage). */
export interface LetterAttachment {
  id: string
  letter_id: string
  storage_object_id: string
  filename: string
  content_type: string | null
  size_bytes: number | null
  /** Sidik jari SHA-256 berkas lampiran (TTE). */
  file_hash: string | null
  created_at: string | null
}

/** Surat beserta lampirannya. */
export interface Letter {
  id: string
  tenant_id: string
  letter_type_id: string
  letter_type_version_id: string
  letter_no: string | null
  doc_code: string | null
  subject: string | null
  recipients: unknown[]
  body_data: Record<string, unknown>
  rendered_html: string | null
  status: LetterStatus
  issued_at: string | null
  issued_by: string | null
  qr_token: string
  revoked_at: string | null
  revocation_reason: string | null
  source_service_request_id: string | null
  related_letter_type_id: string | null
  letterhead_id: string | null
  pdf_object_id: string | null
  attachments: LetterAttachment[]
  created_at: string | null
  updated_at: string | null
}

/** Luaran penelitian — prasyarat Surat Bebas Lab. */
export interface ResearchOutput {
  id: string
  tenant_id: string
  requester_user_id: string | null
  applicant_name: string
  applicant_id: string | null
  output_type: ResearchOutputType
  title: string
  source_request_id: string | null
  file_ref: string | null
  verified: boolean
  verified_at: string | null
  verified_by: string | null
  created_at: string | null
  updated_at: string | null
}

/** Penerimaan sampel (Form F-06). */
export interface SampleSubmission {
  id: string
  tenant_id: string
  letter_id: string | null
  reference_no: string | null
  applicant_name: string
  applicant_id: string | null
  sample_description: string
  quantity: number
  unit: string
  received_at: string | null
  received_by: string | null
  condition_on_receipt: string | null
  notes: string | null
  created_at: string | null
  updated_at: string | null
}

/** Hasil pemeriksaan kelayakan Surat Bebas Tanggungan Lab. */
export interface ClearanceCheck {
  eligible: boolean
  outstanding: string[]
  service_request_count: number
  research_output_count: number
}

/** Surat hasil penerbitan melalui jalur clearance (surat + kelayakan). */
export type ClearanceIssuedLetter = Letter & { eligibility: ClearanceCheck }

/** Hasil pratinjau nomor surat. */
export interface NumberPreview {
  pattern: string
  context: Record<string, string>
  letter_no: string
  scope_key: string
  period_key: string
}

/** Metadata paginasi dari backend. */
export interface LetterListMeta {
  page: number
  per_page: number
  total: number
}

/** Filter daftar surat. */
export interface LetterFilters {
  status?: LetterStatus | null
  letterTypeId?: string | null
  letterTypeCode?: string | null
  search?: string
  page?: number
  perPage?: number
  enabled?: boolean
}

/** Filter luaran penelitian. */
export interface ResearchOutputFilters {
  requesterUserId?: string | null
  applicantId?: string | null
  verified?: boolean | null
  page?: number
  perPage?: number
  enabled?: boolean
}

/** Filter penerimaan sampel. */
export interface SampleSubmissionFilters {
  letterId?: string | null
  page?: number
  perPage?: number
  enabled?: boolean
}

// ------------------------------------------------------------------ labels

export const LETTER_STATUS_LABEL: Record<LetterStatus, string> = {
  draft: "Draf",
  issued: "Terbit",
  revoked: "Dicabut",
}

export const LETTER_STATUS_OPTIONS: { value: LetterStatus; label: string }[] = [
  { value: "draft", label: "Draf" },
  { value: "issued", label: "Terbit" },
  { value: "revoked", label: "Dicabut" },
]

export const LETTERHEAD_LEVEL_LABEL: Record<LetterheadLevel, string> = {
  platform: "Platform",
  faculty: "Fakultas",
  laboratory: "Laboratorium",
}

export const LETTERHEAD_LEVEL_OPTIONS: { value: LetterheadLevel; label: string }[] = [
  { value: "platform", label: "Platform" },
  { value: "faculty", label: "Fakultas" },
  { value: "laboratory", label: "Laboratorium" },
]

export const RESET_POLICY_LABEL: Record<ResetPolicy, string> = {
  yearly: "Tahunan",
  monthly: "Bulanan",
  academic_period: "Periode Akademik",
  never: "Tidak Pernah",
}

export const RESET_POLICY_OPTIONS: { value: ResetPolicy; label: string }[] = [
  { value: "yearly", label: "Tahunan" },
  { value: "monthly", label: "Bulanan" },
  { value: "academic_period", label: "Periode Akademik" },
  { value: "never", label: "Tidak Pernah" },
]

export const RESEARCH_OUTPUT_TYPE_LABEL: Record<ResearchOutputType, string> = {
  logbook: "Logbook",
  artikel: "Artikel",
  sertifikat: "Sertifikat",
  lainnya: "Lainnya",
}

export const RESEARCH_OUTPUT_TYPE_OPTIONS: { value: ResearchOutputType; label: string }[] = [
  { value: "logbook", label: "Logbook" },
  { value: "artikel", label: "Artikel" },
  { value: "sertifikat", label: "Sertifikat" },
  { value: "lainnya", label: "Lainnya" },
]

/** Placeholder yang boleh dipakai pada pola nomor surat. */
export const NUMBER_PATTERN_VARIABLES = [
  "{{SEQ}}",
  "{{DOC_CODE}}",
  "{{UNIT_CODE}}",
  "{{TENANT_CODE}}",
  "{{ROMAN_MONTH}}",
  "{{MONTH}}",
  "{{YEAR}}",
] as const

// ---------------------------------------------------------- form schema

/** Tipe kontrol yang bisa dirender dari `form_schema`. */
export type LetterFormFieldType =
  | "string"
  | "text"
  | "number"
  | "date"
  | "select"
  | "textarea"

/** Satu field formulir dinamis hasil normalisasi `form_schema`. */
export interface LetterFormField {
  key: string
  label: string
  type: LetterFormFieldType
  required: boolean
  options: { value: string; label: string }[]
  placeholder?: string
  /** Nilai awal field — dipakai template hasil "simpan sebagai template". */
  default?: string
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null
}

function normalizeFieldType(raw: unknown): LetterFormFieldType {
  const type = String(raw ?? "string").toLowerCase()
  if (type === "text" || type === "textarea") return "textarea"
  if (type === "number" || type === "integer" || type === "float") return "number"
  if (type === "date" || type === "datetime" || type === "date-time") return "date"
  if (type === "select" || type === "enum") return "select"
  return "string"
}

function normalizeOptions(raw: unknown): { value: string; label: string }[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => {
      if (typeof item === "string" || typeof item === "number") {
        const value = String(item)
        return { value, label: value }
      }
      const obj = asRecord(item)
      if (!obj) return null
      const value = asString(obj.value) ?? asString(obj.id) ?? ""
      const label = asString(obj.label) ?? asString(obj.title) ?? value
      return { value, label }
    })
    .filter((item): item is { value: string; label: string } => item !== null)
}

/**
 * Normalisasi `form_schema` menjadi daftar field formulir.
 *
 * Mendukung dua bentuk yang dipakai di repo:
 * 1. JSON Schema baku: `{ type: "object", required: [...], properties: {...} }`;
 * 2. Bentuk sederhana: `{ fields: [{ key, label, type, options, required }] }`.
 */
export function normalizeLetterFormSchema(schema: unknown): LetterFormField[] {
  const root = asRecord(schema)
  if (!root) return []

  const required = Array.isArray(root.required)
    ? root.required.filter((v): v is string => typeof v === "string")
    : []

  // Bentuk 2: array field eksplisit.
  const rawFields = Array.isArray(root.fields) ? root.fields : null
  if (rawFields) {
    return rawFields
      .map((item): LetterFormField | null => {
        const obj = asRecord(item)
        if (!obj) return null
        const key =
          asString(obj.key) ?? asString(obj.name) ?? asString(obj.id) ?? null
        if (!key) return null
        const options = normalizeOptions(obj.options ?? obj.enum)
        const declaredType = asString(obj.type)
        return {
          key,
          label: asString(obj.label) ?? asString(obj.title) ?? key,
          type: options.length > 0 && !declaredType ? "select" : normalizeFieldType(declaredType),
          required: obj.required === true || required.includes(key),
          options,
          placeholder: asString(obj.placeholder) ?? undefined,
          default: asString(obj.default) ?? undefined,
        }
      })
      .filter((f): f is LetterFormField => f !== null)
  }

  // Bentuk 1: JSON Schema `properties`.
  const properties = asRecord(root.properties)
  if (!properties) return []
  return Object.entries(properties).map(([key, value]) => {
    const obj = asRecord(value) ?? {}
    const options = normalizeOptions(obj.enum ?? obj.options)
    const declaredType = asString(obj.type)
    return {
      key,
      label: asString(obj.title) ?? asString(obj.label) ?? key,
      type: options.length > 0 && !declaredType ? "select" : normalizeFieldType(declaredType),
      required: required.includes(key),
      options,
      placeholder: asString(obj.placeholder) ?? undefined,
      default: asString(obj.default) ?? undefined,
    }
  })
}

// ---------------------------------------------------------------- helpers

function unwrap<T>(response: { data: { data: T } }): T {
  return response.data.data
}

const LETTER_ROOT = ["letters"] as const

function letterListKey(filters: LetterFilters) {
  return [...queryKeys.letters.list(), filters] as const
}

function letterDetailKey(id: string) {
  return queryKeys.letters.detail(undefined, id)
}

/** Invalidasi seluruh cache modul surat. */
function useInvalidateLetters() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: LETTER_ROOT })
  }
}

// ----------------------------------------------------------- master data

export function useLetterheads() {
  return useQuery({
    queryKey: [...LETTER_ROOT, "letterheads"] as const,
    queryFn: async () =>
      unwrap<Letterhead[]>(await apiClient.get("/letters/letterheads")),
  })
}

export function useCreateLetterhead() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (payload: {
      name: string
      level?: LetterheadLevel
      logo_left_url?: string | null
      logo_right_url?: string | null
      watermark_url?: string | null
      html_template?: string
      is_default?: boolean
    }) => unwrap<Letterhead>(await apiClient.post("/letters/letterheads", payload)),
    onSuccess: invalidate,
  })
}

export function useUpdateLetterhead() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: {
        name?: string
        level?: LetterheadLevel
        logo_left_url?: string | null
        logo_right_url?: string | null
        watermark_url?: string | null
        html_template?: string
        is_default?: boolean
      }
    }) =>
      unwrap<Letterhead>(
        await apiClient.patch(`/letters/letterheads/${id}`, payload),
      ),
    onSuccess: invalidate,
  })
}

export function useDeleteLetterhead() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/letters/letterheads/${id}`),
      ),
    onSuccess: invalidate,
  })
}

export function useNumberFormats() {
  return useQuery({
    queryKey: [...LETTER_ROOT, "numberFormats"] as const,
    queryFn: async () =>
      unwrap<NumberFormat[]>(await apiClient.get("/letters/number-formats")),
  })
}

export function useCreateNumberFormat() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (payload: {
      name: string
      pattern?: string
      reset_policy?: ResetPolicy
      reset_at_month_day?: string | null
      is_active?: boolean
    }) => unwrap<NumberFormat>(await apiClient.post("/letters/number-formats", payload)),
    onSuccess: invalidate,
  })
}

export function useUpdateNumberFormat() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: {
        name?: string
        pattern?: string
        reset_policy?: ResetPolicy
        reset_at_month_day?: string | null
        is_active?: boolean
      }
    }) =>
      unwrap<NumberFormat>(
        await apiClient.patch(`/letters/number-formats/${id}`, payload),
      ),
    onSuccess: invalidate,
  })
}

export function useDeleteNumberFormat() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/letters/number-formats/${id}`),
      ),
    onSuccess: invalidate,
  })
}

/** Pratinjau nomor surat tanpa mengalokasikan counter. */
export function usePreviewNumberFormat() {
  return useMutation({
    mutationFn: async (payload: {
      pattern?: string
      doc_code?: string | null
      unit_code?: string | null
      tenant_code?: string | null
      seq?: number | null
      date?: string | null
    }) =>
      unwrap<NumberPreview>(
        await apiClient.post("/letters/number-formats/preview", payload),
      ),
  })
}

// ------------------------------------------------------------ jenis surat

export function useLetterTypes(onlyActive = false) {
  return useQuery({
    queryKey: [...LETTER_ROOT, "letterTypes", onlyActive] as const,
    queryFn: async () =>
      unwrap<LetterType[]>(
        await apiClient.get("/letters/letter-types", {
          params: onlyActive ? { only_active: true } : undefined,
        }),
      ),
  })
}

export function useLetterType(id: string | null) {
  return useQuery({
    queryKey: [...LETTER_ROOT, "letterType", id] as const,
    queryFn: async () =>
      unwrap<LetterType>(await apiClient.get(`/letters/letter-types/${id}`)),
    enabled: Boolean(id),
  })
}

/**
 * Ringkasan konfigurasi jenis surat: kode layanan, alur persetujuan, dan
 * nomor surat berikutnya. Dipakai admin untuk memverifikasi tautan tersebut.
 */
export function useLetterTypeOverview() {
  return useQuery({
    queryKey: [...LETTER_ROOT, "letterTypeOverview"] as const,
    queryFn: async () =>
      unwrap<LetterTypeOverview>(
        await apiClient.get("/letters/letter-types/overview"),
      ),
  })
}

export function useCreateLetterType() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (payload: {
      code: string
      name: string
      category?: string
      requires_approval?: boolean
      is_active?: boolean
      letterhead_id?: string | null
      number_format_id?: string | null
      service_code?: string | null
      approval_flow_id?: string | null
    }) => unwrap<LetterType>(await apiClient.post("/letters/letter-types", payload)),
    onSuccess: invalidate,
  })
}

export function useUpdateLetterType() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: {
        name?: string
        category?: string
        requires_approval?: boolean
        is_active?: boolean
        letterhead_id?: string | null
        number_format_id?: string | null
        service_code?: string | null
        approval_flow_id?: string | null
      }
    }) =>
      unwrap<LetterType>(await apiClient.patch(`/letters/letter-types/${id}`, payload)),
    onSuccess: invalidate,
  })
}

export function useDeleteLetterType() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/letters/letter-types/${id}`),
      ),
    onSuccess: invalidate,
  })
}

export function useLetterTypeVersions(letterTypeId: string | null) {
  return useQuery({
    queryKey: [...LETTER_ROOT, "letterTypeVersions", letterTypeId] as const,
    queryFn: async () =>
      unwrap<LetterTypeVersion[]>(
        await apiClient.get(`/letters/letter-types/${letterTypeId}/versions`),
      ),
    enabled: Boolean(letterTypeId),
  })
}

export function useLetterTypeVersion(id: string | null) {
  return useQuery({
    queryKey: [...LETTER_ROOT, "letterTypeVersion", id] as const,
    queryFn: async () =>
      unwrap<LetterTypeVersion>(
        await apiClient.get(`/letters/letter-type-versions/${id}`),
      ),
    enabled: Boolean(id),
  })
}

export function useCreateLetterTypeVersion() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({
      letterTypeId,
      payload,
    }: {
      letterTypeId: string
      payload: {
        form_schema?: Record<string, unknown>
        html_template?: string
        template_mappings?: TemplateMappings
        change_note?: string | null
        is_published?: boolean
      }
    }) =>
      unwrap<LetterTypeVersion>(
        await apiClient.post(`/letters/letter-types/${letterTypeId}/versions`, payload),
      ),
    onSuccess: invalidate,
  })
}

export function useUpdateLetterTypeVersion() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: {
        form_schema?: Record<string, unknown>
        html_template?: string
        template_mappings?: TemplateMappings
        change_note?: string | null
        is_published?: boolean
      }
    }) =>
      unwrap<LetterTypeVersion>(
        await apiClient.patch(`/letters/letter-type-versions/${id}`, payload),
      ),
    onSuccess: invalidate,
  })
}

/** Terbitkan satu versi template; versi lain menjadi draft. */
export function usePublishLetterTypeVersion() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<LetterTypeVersion>(
        await apiClient.post(`/letters/letter-type-versions/${id}/publish`),
      ),
    onSuccess: invalidate,
  })
}

// ------------------------------------------------------------------ surat

export function useLetters(filters: LetterFilters = {}) {
  const params: Record<string, string | number> = {}
  if (filters.status) params.status = filters.status
  if (filters.letterTypeId) params.letter_type_id = filters.letterTypeId
  if (filters.letterTypeCode) params.letter_type_code = filters.letterTypeCode
  if (filters.search) params.search = filters.search
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 20

  return useQuery({
    queryKey: letterListKey(filters),
    queryFn: async () => {
      const resp = await apiClient.get("/letters", { params })
      return {
        items: unwrap<Letter[]>(resp),
        meta: (resp.data.meta ?? null) as LetterListMeta | null,
      }
    },
    enabled: filters.enabled ?? true,
  })
}

export function useLetter(id: string | null) {
  return useQuery({
    queryKey: letterDetailKey(id ?? ""),
    queryFn: async () => unwrap<Letter>(await apiClient.get(`/letters/${id}`)),
    enabled: Boolean(id),
  })
}

export function useCreateLetter() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (payload: {
      letter_type_id: string
      letter_type_version_id?: string | null
      subject?: string | null
      doc_code?: string | null
      recipients?: unknown[]
      body_data?: Record<string, unknown>
      source_service_request_id?: string | null
      related_letter_type_id?: string | null
    }) => unwrap<Letter>(await apiClient.post("/letters", payload)),
    onSuccess: invalidate,
  })
}

export function useUpdateLetter() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: {
        subject?: string | null
        recipients?: unknown[]
        body_data?: Record<string, unknown>
        letter_type_version_id?: string | null
        related_letter_type_id?: string | null
        source_service_request_id?: string | null
      }
    }) => unwrap<Letter>(await apiClient.patch(`/letters/${id}`, payload)),
    onSuccess: invalidate,
  })
}

export function useDeleteLetter() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/letters/${id}`),
      ),
    onSuccess: invalidate,
  })
}

/** Terbitkan surat: alokasikan nomor, render PDF + QR. */
export function useIssueLetter() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload?: {
        subject?: string | null
        recipients?: unknown[]
        body_data?: Record<string, unknown>
        unit_code?: string | null
        issued_at?: string | null
      }
    }) =>
      unwrap<Letter>(await apiClient.post(`/letters/${id}/issue`, payload ?? {})),
    onSuccess: invalidate,
  })
}

/** Cabut surat yang sudah terbit — alasan wajib diisi. */
export function useRevokeLetter() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) =>
      unwrap<Letter>(await apiClient.post(`/letters/${id}/revoke`, { reason })),
    onSuccess: invalidate,
  })
}

/**
 * Pratinjau PDF surat.
 *
 * Backend mengembalikan berkas PDF langsung (bukan envelope JSON), jadi
 * respons diambil sebagai blob.
 */
export function usePreviewLetterPdf() {
  return useMutation({
    mutationFn: async ({
      id,
      bodyData,
    }: {
      id: string
      bodyData?: Record<string, unknown>
    }) => {
      const response = await apiClient.post(`/letters/${id}/preview`, {
        body_data: bodyData ?? null,
      }, {
        responseType: "blob",
        headers: { "X-Silent-Feedback": "true" },
      })
      return response.data as Blob
    },
  })
}

/**
 * Pratinjau PDF surat sebagai object URL.
 *
 * PDF dibuat ulang di server tiap diminta sehingga isian terbaru, tanda
 * tangan, dan QR verifikasi ikut terbaca. Hasilnya tidak disimpan.
 */
export function useLetterPreviewPdfUrl(letterId: string | null, enabled = true) {
  const blobQ = useQuery({
    queryKey: ["letters", "preview-pdf", letterId ?? "none"],
    queryFn: async () => {
      const response = await apiClient.post(
        `/letters/${letterId}/preview`,
        { body_data: null },
        {
          responseType: "blob",
          headers: { "X-Silent-Feedback": "true" },
        },
      )
      return response.data as Blob
    },
    enabled: enabled && Boolean(letterId),
    staleTime: 0,
  })

  // Object URL dibuat dari blob hasil render. URL-nya harus dilepas saat
  // blob berganti atau komponen dilepas, kalau tidak memorinya tertahan.
  const url = useMemo(
    () => (blobQ.data ? URL.createObjectURL(blobQ.data) : null),
    [blobQ.data],
  )
  useEffect(() => {
    if (!url) return
    return () => URL.revokeObjectURL(url)
  }, [url])

  return { ...blobQ, data: url }
}

/** Hasil "simpan sebagai template": jenis surat + versi barunya. */
export interface SavedLetterTemplate {
  letter_type: LetterType
  version: LetterTypeVersion
}

/** Simpan surat (draf atau terbit) sebagai template yang bisa dipakai ulang. */
export function useSaveLetterAsTemplate() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: {
        name: string
        code?: string | null
        category?: string | null
        change_note?: string | null
        target?: "type" | "version"
        letter_type_id?: string | null
      }
    }) =>
      unwrap<SavedLetterTemplate>(
        await apiClient.post(`/letters/${id}/save-as-template`, payload),
      ),
    onSuccess: invalidate,
  })
}

export function useLetterAttachments(letterId: string | null) {
  return useQuery({
    queryKey: [...LETTER_ROOT, "attachments", letterId] as const,
    queryFn: async () =>
      unwrap<LetterAttachment[]>(
        await apiClient.get(`/letters/${letterId}/attachments`),
      ),
    enabled: Boolean(letterId),
  })
}

export function useAddLetterAttachment() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({
      letterId,
      payload,
    }: {
      letterId: string
      payload: {
        storage_object_id: string
        filename: string
        content_type?: string | null
        size_bytes?: number | null
      }
    }) =>
      unwrap<LetterAttachment>(
        await apiClient.post(`/letters/${letterId}/attachments`, payload),
      ),
    onSuccess: invalidate,
  })
}

export function useDeleteLetterAttachment() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({ letterId, attachmentId }: { letterId: string; attachmentId: string }) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/letters/${letterId}/attachments/${attachmentId}`),
      ),
    onSuccess: invalidate,
  })
}

/**
 * Ambil URL unduh PDF surat (objek di object storage).
 *
 * Endpoint-nya milik modul storage karena PDF surat disimpan di sana.
 */
export function useLetterDownloadUrl() {
  return useMutation({
    mutationFn: async (objectId: string) =>
      unwrap<{ id: string; url: string; kind: string; expires_in: number | null }>(
        await apiClient.post(`/storage/objects/${objectId}/download-url`, {
          disposition: "attachment",
        }),
      ),
  })
}

// --------------------------------------------------------------- clearance

/** Periksa kelayakan Surat Bebas Tanggungan Lab. */
export function useCheckClearance() {
  return useMutation({
    mutationFn: async (payload: {
      requester_user_id?: string | null
      applicant_id?: string | null
      applicant_name?: string | null
    }) => unwrap<ClearanceCheck>(await apiClient.post("/letters/clearance/check", payload)),
  })
}

/** Terbitkan Surat Bebas Tanggungan Lab. */
export function useIssueClearanceLetter() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (payload: {
      requester_user_id?: string | null
      applicant_id?: string | null
      applicant_name?: string | null
      letter_type_id?: string | null
      body_data?: Record<string, unknown>
      recipients?: unknown[]
    }) =>
      unwrap<ClearanceIssuedLetter>(
        await apiClient.post("/letters/clearance/issue", payload),
      ),
    onSuccess: invalidate,
  })
}

// ------------------------------------------------------- luaran penelitian

export function useResearchOutputs(filters: ResearchOutputFilters = {}) {
  const params: Record<string, string | number | boolean> = {}
  if (filters.requesterUserId) params.requester_user_id = filters.requesterUserId
  if (filters.applicantId) params.applicant_id = filters.applicantId
  if (filters.verified !== undefined && filters.verified !== null) {
    params.verified = filters.verified
  }
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 20

  return useQuery({
    queryKey: [...LETTER_ROOT, "researchOutputs", filters] as const,
    queryFn: async () => {
      const resp = await apiClient.get("/letters/research-outputs", { params })
      return {
        items: unwrap<ResearchOutput[]>(resp),
        meta: (resp.data.meta ?? null) as LetterListMeta | null,
      }
    },
    enabled: filters.enabled ?? true,
  })
}

export function useResearchOutput(id: string | null) {
  return useQuery({
    queryKey: [...LETTER_ROOT, "researchOutput", id] as const,
    queryFn: async () =>
      unwrap<ResearchOutput>(await apiClient.get(`/letters/research-outputs/${id}`)),
    enabled: Boolean(id),
  })
}

export function useCreateResearchOutput() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (payload: {
      requester_user_id?: string | null
      applicant_name: string
      applicant_id?: string | null
      output_type?: ResearchOutputType
      title: string
      source_request_id?: string | null
      file_ref?: string | null
    }) =>
      unwrap<ResearchOutput>(
        await apiClient.post("/letters/research-outputs", payload),
      ),
    onSuccess: invalidate,
  })
}

export function useUpdateResearchOutput() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: {
        applicant_name?: string
        applicant_id?: string | null
        output_type?: ResearchOutputType
        title?: string
        source_request_id?: string | null
        file_ref?: string | null
      }
    }) =>
      unwrap<ResearchOutput>(
        await apiClient.patch(`/letters/research-outputs/${id}`, payload),
      ),
    onSuccess: invalidate,
  })
}

/** Verifikasi (atau tolak verifikasi) luaran penelitian. */
export function useVerifyResearchOutput() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({
      id,
      verified = true,
      note,
    }: {
      id: string
      verified?: boolean
      note?: string | null
    }) =>
      unwrap<ResearchOutput>(
        await apiClient.post(`/letters/research-outputs/${id}/verify`, {
          verified,
          note: note ?? null,
        }),
      ),
    onSuccess: invalidate,
  })
}

export function useDeleteResearchOutput() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/letters/research-outputs/${id}`),
      ),
    onSuccess: invalidate,
  })
}

// --------------------------------------------------- penerimaan sampel

export function useSampleSubmissions(filters: SampleSubmissionFilters = {}) {
  const params: Record<string, string | number> = {}
  if (filters.letterId) params.letter_id = filters.letterId
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 20

  return useQuery({
    queryKey: [...LETTER_ROOT, "sampleSubmissions", filters] as const,
    queryFn: async () => {
      const resp = await apiClient.get("/letters/sample-submissions", { params })
      return {
        items: unwrap<SampleSubmission[]>(resp),
        meta: (resp.data.meta ?? null) as LetterListMeta | null,
      }
    },
    enabled: filters.enabled ?? true,
  })
}

export function useSampleSubmission(id: string | null) {
  return useQuery({
    queryKey: [...LETTER_ROOT, "sampleSubmission", id] as const,
    queryFn: async () =>
      unwrap<SampleSubmission>(
        await apiClient.get(`/letters/sample-submissions/${id}`),
      ),
    enabled: Boolean(id),
  })
}

export function useCreateSampleSubmission() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (payload: {
      letter_id?: string | null
      reference_no?: string | null
      applicant_name: string
      applicant_id?: string | null
      sample_description: string
      quantity?: number
      unit?: string
      received_at?: string | null
      condition_on_receipt?: string | null
      notes?: string | null
    }) =>
      unwrap<SampleSubmission>(
        await apiClient.post("/letters/sample-submissions", payload),
      ),
    onSuccess: invalidate,
  })
}

export function useUpdateSampleSubmission() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string
      payload: {
        reference_no?: string | null
        applicant_name?: string
        applicant_id?: string | null
        sample_description?: string
        quantity?: number
        unit?: string
        received_at?: string | null
        condition_on_receipt?: string | null
        notes?: string | null
      }
    }) =>
      unwrap<SampleSubmission>(
        await apiClient.patch(`/letters/sample-submissions/${id}`, payload),
      ),
    onSuccess: invalidate,
  })
}

export function useDeleteSampleSubmission() {
  const invalidate = useInvalidateLetters()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/letters/sample-submissions/${id}`),
      ),
    onSuccess: invalidate,
  })
}

// -------------------------------------------------- template

/**
 * Pratinjau PDF template HTML.
 *
 * Template yang belum tersimpan boleh ikut dikirim, sehingga admin melihat
 * hasil karyanya langsung tanpa menyimpan dulu.
 */
export function usePreviewHtmlTemplatePdf() {
  return useMutation({
    mutationFn: async ({
      versionId,
      htmlTemplate,
      bodyData,
      templateMappings,
    }: {
      versionId: string
      htmlTemplate?: string
      bodyData?: Record<string, unknown>
      templateMappings?: TemplateMappings
    }) => {
      const response = await apiClient.post(
        `/letters/letter-type-versions/${versionId}/template-html/preview-pdf`,
        {
          html_template: htmlTemplate,
          body_data: bodyData ?? {},
          template_mappings: templateMappings ?? {},
        },
        { responseType: "blob", headers: { "X-Silent-Feedback": "true" } },
      )
      return response.data as Blob
    },
  })
}
