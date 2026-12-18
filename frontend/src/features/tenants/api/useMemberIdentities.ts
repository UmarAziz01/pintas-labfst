import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"

export type MemberGroup = "external" | "internal_staff" | "internal_student"

export const MEMBER_GROUP_LABEL: Record<MemberGroup, string> = {
  external: "Orang Luar (KTP)",
  internal_staff: "Dosen / Kalab / Staff Lab (NIP)",
  internal_student: "Mahasiswa / Asisten Lab / Laboran (NIM)",
}

export const IDENTITY_TYPE_LABEL: Record<string, string> = {
  ktp: "KTP",
  sim: "SIM",
  npwp: "NPWP",
  paspor: "Paspor",
  kia: "KIA",
}

export const PHONE_LABEL_LABEL: Record<string, string> = {
  utama: "Utama",
  hp: "HP",
  rumah: "Rumah",
  kantor: "Kantor",
  whatsapp: "WhatsApp",
}

export const EMAIL_LABEL_LABEL: Record<string, string> = {
  utama: "Utama",
  pribadi: "Pribadi",
  institusi: "Institusi",
  lainnya: "Lainnya",
}

export const IDENTITY_TYPES = Object.keys(IDENTITY_TYPE_LABEL)
export const PHONE_LABELS = Object.keys(PHONE_LABEL_LABEL)
export const EMAIL_LABELS = Object.keys(EMAIL_LABEL_LABEL)

export interface MemberIdentity {
  id: string
  identity_type: string
  identity_number: string
  is_primary: boolean
}

export interface MemberPhone {
  id: string
  phone_number: string
  label: string
  is_primary: boolean
}

/** Alamat email tambahan anggota (selain email akun). */
export interface MemberEmail {
  id: string
  email_address: string
  label: string
  /** Alamat ini ditandai sebagai "email utama" (dipakai di form layanan). */
  is_primary: boolean
  /** Alamat ini dipakai sebagai tujuan notifikasi. */
  use_for_notification: boolean
}

/** Alamat email yang bisa dipilih sebagai tujuan pengiriman email. */
export interface MemberEmailOption {
  email_address: string
  label: string
  is_primary: boolean
  /** Alamat ini dipakai sebagai tujuan notifikasi. */
  use_for_notification: boolean
  /** "account" = email akun, "member" = alamat email tambahan. */
  source: "account" | "member"
}

export interface MemberProfile {
  member_id: string
  user_id: string
  tenant_id: string
  full_name: string
  member_type: string
  member_group: MemberGroup
  external_id: string | null
  nip: string | null
  nim: string | null
  address_line: string | null
  village: string | null
  district: string | null
  city: string | null
  province: string | null
  postal_code: string | null
  /** Email akun anggota — dipakai untuk login dan tujuan notifikasi. */
  email: string
  notes: string | null
  /** Nomor telepon yang ditandai "utama" oleh anggota. */
  primary_phone: string | null
  /** Alamat email tambahan yang ditandai "utama" oleh anggota. */
  primary_email: string | null
  /** Apakah email akun ikut dipakai sebagai tujuan notifikasi. */
  notify_account_email: boolean
  /** Semua alamat email yang dipakai sebagai tujuan notifikasi. */
  notification_emails: string[]
  has_profile: boolean
  identities: MemberIdentity[]
  phones: MemberPhone[]
  emails: MemberEmail[]
}

export interface MemberProfileInput {
  member_group: MemberGroup
  external_id: string | null
  nip: string | null
  nim: string | null
  address_line: string | null
  village: string | null
  district: string | null
  city: string | null
  province: string | null
  postal_code: string | null
  notes: string | null
  identities: Array<{
    identity_type: string
    identity_number: string
    is_primary: boolean
  }>
  phones: Array<{
    phone_number: string
    label: string
    is_primary: boolean
  }>
  /** Kosongkan agar daftar email tidak ikut diubah. */
  emails?: Array<{
    email_address: string
    label: string
    is_primary: boolean
    use_for_notification: boolean
  }>
  /** Apakah email akun ikut dipakai sebagai tujuan notifikasi. */
  notify_account_email?: boolean
}

export function useMemberProfiles(enabled = true) {
  return useQuery({
    queryKey: ["members"],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: MemberProfile[] }>("/members")
      return resp.data.data
    },
    enabled,
  })
}

/** Data pengenal milik user yang sedang login (halaman "Identitas Saya"). */
export function useMyMemberProfile(enabled = true) {
  return useQuery({
    queryKey: ["members", "me"],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: MemberProfile }>("/members/me")
      return resp.data.data
    },
    enabled,
  })
}

export function useUpdateMemberProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      userId,
      payload,
    }: {
      userId: string
      payload: MemberProfileInput
    }) => {
      const resp = await apiClient.put<{ data: MemberProfile }>(
        `/members/${userId}/profile`,
        payload,
      )
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members"] })
      queryClient.invalidateQueries({ queryKey: ["managed-users"] })
    },
  })
}

/** Simpan data pengenal milik user yang sedang login (halaman "Identitas Saya"). */
export function useUpdateMyMemberProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: MemberProfileInput) => {
      const resp = await apiClient.put<{ data: MemberProfile }>(
        "/members/me/profile",
        payload,
      )
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members"] })
      queryClient.invalidateQueries({ queryKey: ["managed-users"] })
    },
  })
}

/** Hapus data pengenal (profil + identitas + telepon) seorang anggota. */
export function useDeleteMemberProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (userId: string) => {
      const resp = await apiClient.delete<{ data: { deleted: boolean } }>(
        `/members/${userId}/profile`,
      )
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members"] })
      queryClient.invalidateQueries({ queryKey: ["managed-users"] })
    },
  })
}

// ------------------------------------------------------------------ email

/**
 * Basis URL daftar email tambahan. Tanpa `userId` yang dituju adalah user
 * yang sedang login (halaman profil).
 */
function emailsPath(userId?: string) {
  return userId ? `/members/${userId}/emails` : "/members/me/emails"
}

export interface MemberEmailInput {
  email_address: string
  label: string
  is_primary: boolean
  /** Alamat ini dipakai sebagai tujuan notifikasi. */
  use_for_notification?: boolean
}

/** Tambah satu alamat email tambahan. */
export function useAddMemberEmail() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      userId,
      payload,
    }: {
      userId?: string
      payload: MemberEmailInput
    }) => {
      const resp = await apiClient.post<{ data: MemberEmail }>(
        emailsPath(userId),
        payload,
      )
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members"] })
      queryClient.invalidateQueries({ queryKey: ["member-email-options"] })
    },
  })
}

/** Ubah satu alamat email tambahan. */
export function useUpdateMemberEmail() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      userId,
      emailId,
      payload,
    }: {
      userId?: string
      emailId: string
      payload: Partial<MemberEmailInput>
    }) => {
      const resp = await apiClient.patch<{ data: MemberEmail }>(
        `${emailsPath(userId)}/${emailId}`,
        payload,
      )
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members"] })
      queryClient.invalidateQueries({ queryKey: ["member-email-options"] })
    },
  })
}

/** Hapus satu alamat email tambahan. */
export function useDeleteMemberEmail() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      userId,
      emailId,
    }: {
      userId?: string
      emailId: string
    }) => {
      const resp = await apiClient.delete<{ data: { deleted: boolean } }>(
        `${emailsPath(userId)}/${emailId}`,
      )
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members"] })
      queryClient.invalidateQueries({ queryKey: ["member-email-options"] })
    },
  })
}

/** Alamat email yang bisa dipilih sebagai tujuan pengiriman email. */
export function useMemberEmailOptions(userId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["member-email-options", userId],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: MemberEmailOption[] }>(
        `/members/${userId}/email-options`,
      )
      return resp.data.data
    },
    enabled: enabled && Boolean(userId),
  })
}

/**
 * Pilih alamat email yang dipakai sebagai tujuan notifikasi.
 *
 * `emailIds` berisi id alamat email tambahan yang dicentang; `includeAccount`
 * menentukan apakah email akun ikut dipakai.
 */
export function useSetMemberNotificationEmails() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      userId,
      emailIds,
      includeAccount,
    }: {
      userId?: string
      emailIds: string[]
      includeAccount: boolean
    }) => {
      const resp = await apiClient.put<{
        data: { notify_account_email: boolean; notification_emails: string[] }
      }>(`${emailsPath(userId)}/notification`, {
        email_ids: emailIds,
        include_account: includeAccount,
      })
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members"] })
      queryClient.invalidateQueries({ queryKey: ["member-email-options"] })
    },
  })
}
