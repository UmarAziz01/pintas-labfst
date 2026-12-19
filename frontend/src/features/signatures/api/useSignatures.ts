/**
 * @features/signatures/api/useSignatures
 *
 * Hook React Query untuk modul tanda tangan digital (`/api/v1/signatures`).
 *
 * Setiap profil tanda tangan dimiliki satu pengguna. Admin surat memakai
 * profil milik orang yang akan menandatangani (dosen pembimbing, kalab)
 * saat menyunting surat; pembacaan profil milik pengguna lain butuh
 * permission `signature:list`.
 */

import { useEffect, useMemo } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { uploadClient } from "@/core/api/uploadClient"

/** Profil tanda tangan beserta token publiknya. */
export interface SignatureProfile {
  id: string
  tenant_id: string
  owner_user_id: string
  label: string
  /** "upload" (berkas) atau "drawn" (gambar di layar). */
  source: string
  image_object_id: string | null
  signer_name: string | null
  signer_identifier: string | null
  status: string
  is_default: boolean
  token: string | null
  watermark_token: string | null
  created_at: string | null
  updated_at: string | null
}

/** Cara tanda tangan ditampilkan pada surat. */
export type SignatureMode = "image" | "qr"

export interface SignatureProfileInput {
  label?: string
  source?: string
  signer_name?: string | null
  signer_identifier?: string | null
}

/** Profil tanda tangan milik pengguna yang sedang login. */
export function useMySignatureProfiles(enabled = true) {
  return useQuery({
    queryKey: ["signatures", "me"],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: SignatureProfile[] }>("/signatures")
      return resp.data.data
    },
    enabled,
  })
}

/**
 * Profil tanda tangan milik seorang anggota.
 *
 * Butuh permission `signature:list` bila pemilik profil bukan pengguna yang
 * sedang login.
 */
export function useSignatureProfilesOf(ownerUserId: string | null, enabled = true) {
  return useQuery({
    queryKey: ["signatures", "owner", ownerUserId ?? "none"],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: SignatureProfile[] }>("/signatures", {
        params: { owner_user_id: ownerUserId },
      })
      return resp.data.data
    },
    enabled: enabled && Boolean(ownerUserId),
  })
}

/** Unggah profil tanda tangan baru (gambar PNG/JPEG). */
export function useCreateSignatureProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      file,
      payload,
    }: {
      file: File
      payload?: SignatureProfileInput
    }) => {
      const form = new FormData()
      form.append("file", file)
      form.append("label", payload?.label?.trim() || "Tanda Tangan")
      form.append("source", payload?.source ?? "upload")
      if (payload?.signer_name) form.append("signer_name", payload.signer_name)
      if (payload?.signer_identifier) {
        form.append("signer_identifier", payload.signer_identifier)
      }
      const resp = await uploadClient.post<{ data: SignatureProfile }>(
        "/signatures",
        form,
        // Pesan error ditangani pemanggil supaya tidak muncul dua kali
        // (toast interceptor + pesan di dalam dialog).
        { headers: { "X-Silent-Feedback": "true" } },
      )
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["signatures"] })
    },
  })
}

/** Hapus profil tanda tangan milik sendiri. */
export function useDeleteSignatureProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (profileId: string) => {
      const resp = await apiClient.delete<{
        data: { deleted: boolean }
      }>(`/signatures/${profileId}`)
      return resp.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["signatures"] })
    },
  })
}

/**
 * Gambar tanda tangan (PNG berwatermark) sebagai object URL.
 *
 * Dipakai untuk menampilkan pratinjau coretan tanda tangan.
 */
export function useSignatureImageUrl(profileId: string | null) {
  const blobQ = useQuery({
    queryKey: ["signatures", "image", profileId ?? "none"],
    queryFn: async () => {
      const resp = await apiClient.get(`/signatures/${profileId}/image`, {
        responseType: "blob",
      })
      return resp.data as Blob
    },
    enabled: Boolean(profileId),
    staleTime: 5 * 60_000,
  })

  // Object URL harus dilepas saat profil berganti atau komponen dilepas.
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
