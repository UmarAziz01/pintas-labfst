/**
 * @features/public-verify/api/useSignatureInvitation
 *
 * Undangan tanda tangan digital tanpa login.
 *
 * Approver yang belum punya tanda tangan menerima tautan dari email. Halaman
 * publik memuat ringkasan undangan, lalu coretan yang digambar pengguna
 * dikirim sebagai multipart untuk disimpan sebagai profil tanda tangannya.
 */

import { useMutation, useQuery } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { uploadClient } from "@/core/api/uploadClient"

/** Ringkasan undangan tanda tangan. */
export interface SignatureInvitation {
  id: string
  tenant_id: string
  owner_user_id: string
  token: string
  label: string
  signer_name: string | null
  signer_identifier: string | null
  /** `pending` (belum dipakai), `accepted`, atau `expired`. */
  status: string
  context: Record<string, unknown>
  expires_at: string | null
  used_at: string | null
  created_at: string | null
  /** Undangan masih bisa dipakai untuk mengisi tanda tangan. */
  usable: boolean
}

export interface SignatureInvitationResult {
  profile: { id: string; label: string; source: string }
  invitation: SignatureInvitation
}

export function useSignatureInvitation(token: string, enabled = true) {
  return useQuery({
    queryKey: ["public", "signature-invitation", token || "none"],
    queryFn: async () => {
      const resp = await apiClient.get<{ data: SignatureInvitation }>(
        `/public/signatures/invitations/${encodeURIComponent(token)}`,
      )
      return resp.data.data
    },
    enabled: enabled && Boolean(token),
    retry: false,
  })
}

export function useAcceptSignatureInvitation() {
  return useMutation({
    mutationFn: async ({
      token,
      file,
      signerName,
      signerIdentifier,
    }: {
      token: string
      file: File
      signerName?: string | null
      signerIdentifier?: string | null
    }) => {
      const form = new FormData()
      form.append("file", file)
      form.append("source", "drawn")
      if (signerName) form.append("signer_name", signerName)
      if (signerIdentifier) form.append("signer_identifier", signerIdentifier)
      const resp = await uploadClient.post<{ data: SignatureInvitationResult }>(
        `/public/signatures/invitations/${encodeURIComponent(token)}`,
        form,
        // Pesan error ditampilkan di dalam halaman, jadi toast interceptor
        // dimatikan agar tidak muncul dua kali.
        { headers: { "X-Silent-Feedback": "true" } },
      )
      return resp.data.data
    },
  })
}
