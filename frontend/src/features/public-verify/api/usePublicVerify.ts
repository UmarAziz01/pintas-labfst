import { useMutation, useQuery } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"

export interface HealthServiceEntry {
  status: string
  latency_ms?: number
  error?: string
  [key: string]: unknown
}

export interface HealthResult {
  status: string
  services: Record<string, HealthServiceEntry>
}

export function useSystemHealth() {
  return useQuery({
    queryKey: queryKeys.health(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: HealthResult }>("/health")
      return resp.data.data
    },
    refetchInterval: 60_000,
  })
}

/** Satu event okupansi ruang di kalender publik. */
export interface PublicCalendarEvent {
  id: string
  /** `booking` = pemakaian ruang, `blocked` = ruang diblokir (libur/perawatan/ujian). */
  kind: "booking" | "blocked"
  title: string
  room_id: string
  room_code: string
  room_name: string
  org_unit_id: string
  org_unit_name: string | null
  org_unit_type: string | null
  /** Warna unit organiser untuk kode warna per prodi. */
  color_hex: string | null
  start: string
  end: string
  date: string
  status: string
  notes?: string | null
  /** Nama pemohon/peminjam ruang. `null` untuk event blokir. */
  applicant_name?: string | null
  /** NIM pemohon. */
  applicant_id?: string | null
  applicant_email?: string | null
  applicant_phone?: string | null
  /** Unit asal pemohon, mis. "Teknik Informatika". */
  applicant_org?: string | null
  /** Jenis peminjaman ruang, mis. "Praktikum", "Izin Lembur Individu". */
  service_label?: string | null
  /** Kode jenis layanan, mis. "P", "L", "PM". */
  service_code?: string | null
}

export interface PublicCalendarFilters {
  room_id?: string
  prodi_id?: string
  start?: string
  end?: string
  [key: string]: unknown
}

export function usePublicCalendar(
  filters?: PublicCalendarFilters,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: queryKeys.public.calendar(undefined, filters),
    queryFn: async () => {
      const resp = await apiClient.get<{
        data: { events: PublicCalendarEvent[]; filters: Record<string, unknown> }
      }>("/public/calendar", { params: filters })
      return resp.data.data
    },
    enabled: options?.enabled,
  })
}

/** Hasil verifikasi keaslian surat dari token QR. */
export interface LetterVerification {
  verified: boolean
  found: boolean
  revoked: boolean
  status: string | null
  qr_token: string
  letter_no: string | null
  doc_code: string | null
  letter_type_code: string | null
  subject: string | null
  issued_at: string | null
  issued_date: string | null
  issuing_organisation: string | null
  revoked_at: string | null
  revocation_reason: string | null
  verify_url: string | null
  /** Sidik jari SHA-256 berkas PDF yang terbit. */
  file_hash: string | null
  /** Riwayat penandatangan elektronik pada surat. */
  tte_signatures: LetterTteSignature[]
  /** Riwayat keputusan persetujuan (approval_logs). */
  approval_logs: LetterApprovalLog[]
  /** Lampiran surat beserta sidik jari SHA-256-nya. */
  attachments: LetterAttachmentSummary[]
  message: string
}

/** Satu entitas tanda tangan elektronik pada surat. */
export interface LetterTteSignature {
  slot: string
  anchor: string
  name: string
  identifier: string
  verify_url: string
}

/** Satu keputusan persetujuan yang menghasilkan surat. */
export interface LetterApprovalLog {
  approver_id: string | null
  role_level: string
  action: "APPROVED" | "REJECTED" | string
  catatan: string
  approved_at: string | null
  signature_hash: string | null
}

/** Ringkasan satu lampiran surat. */
export interface LetterAttachmentSummary {
  filename: string
  file_hash: string | null
  size_bytes: number | null
}

export function useVerifyLetterQr(qrToken: string) {
  return useQuery({
    queryKey: queryKeys.public.verifyLetter(qrToken),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: LetterVerification }>(
        `/public/letters/verify/${encodeURIComponent(qrToken)}`,
      )
      return resp.data.data
    },
    enabled: Boolean(qrToken),
  })
}

/**
 * Ambil token QR dari hasil pemindaian.
 *
 * Hasil pindai bisa berupa token mentah (`GyvgCVPZr3Pg...`) maupun URL penuh
 * yang memuat token di path atau query string. Semua bentuk itu diterjemahkan
 * menjadi token yang bisa langsung diverifikasi.
 */
export function extractQrToken(raw: string): string {
  const value = raw.trim()
  if (!value) return ""

  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value)
      const fromQuery = url.searchParams.get("token") ?? url.searchParams.get("qr_token")
      if (fromQuery) return fromQuery.trim()
      const segments = url.pathname.split("/").filter(Boolean)
      const last = segments[segments.length - 1] ?? ""
      if (last.startsWith("token=")) return last.slice("token=".length).trim()
      return decodeURIComponent(last).trim()
    } catch {
      return value
    }
  }

  if (value.startsWith("token=")) return value.slice("token=".length).trim()
  return value
}

export function useOneClickApproval() {
  return useMutation({
    mutationFn: async (payload: { token: string; action: "approve" | "reject"; note?: string }) => {
      const resp = await apiClient.post<{ data: Record<string, unknown> }>(
        "/public/approvals/one-click",
        payload,
      )
      return resp.data.data
    },
  })
}

/** Ringkasan pengajuan pada token persetujuan modul approvals. */
export interface ApprovalTokenInfo {
  token: string
  action: "approve" | "reject" | string
  expires_at: string | null
  used_at: string | null
  is_expired: boolean
  request: {
    id: string
    entity_type: string
    entity_id: string
    status: string
    current_step_order: number | null
    due_at: string | null
    context: Record<string, unknown>
  }
  task: {
    id: string
    step_order: number
    assignee_user_id: string | null
    assignee_role_code: string | null
    status: string
    due_at: string | null
  } | null
}

/** Ambil ringkasan pengajuan dari token persetujuan (tanpa login). */
export function useApprovalTokenInfo(token: string | null) {
  return useQuery({
    queryKey: queryKeys.public.approvalDecisionInfo(token),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: ApprovalTokenInfo }>(
        `/public/approvals/token-info/${encodeURIComponent(token ?? "")}`,
      )
      return resp.data.data
    },
    enabled: Boolean(token),
    retry: false,
  })
}

/** Terapkan keputusan persetujuan dari tautan email (tanpa login). */
export function useApprovalDecision() {
  return useMutation({
    mutationFn: async (payload: {
      token: string
      decision: "approve" | "reject" | "return"
      note?: string
    }) => {
      const resp = await apiClient.post<{ data: Record<string, unknown> }>(
        "/public/approvals/decision",
        payload,
      )
      return resp.data.data
    },
  })
}
