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

export const IDENTITY_TYPES = Object.keys(IDENTITY_TYPE_LABEL)
export const PHONE_LABELS = Object.keys(PHONE_LABEL_LABEL)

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
  /** Email akun anggota — sumber tunggal email (tidak disimpan di profil). */
  email: string
  notes: string | null
  /** Nomor telepon yang ditandai "utama" oleh anggota. */
  primary_phone: string | null
  has_profile: boolean
  identities: MemberIdentity[]
  phones: MemberPhone[]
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
