/**
 * @features/public-verify/pages/SignatureInvitationPage
 *
 * Halaman publik pengisian tanda tangan digital.
 *
 * Approver membuka tautan dari email, menggambar tanda tangannya di layar,
 * lalu menekan "Simpan". Tidak ada login di halaman ini: tautan undangan
 * yang memuat token sekali-pakai.
 */

import { useState } from "react"
import { useParams } from "react-router-dom"
import { CheckCircle2, PenLine, ShieldCheck } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SignaturePad } from "@/features/signatures/components/SignaturePad"
import {
  useAcceptSignatureInvitation,
  useSignatureInvitation,
} from "@/features/public-verify/api/useSignatureInvitation"
import { normalizeApiError } from "@/core/api/errorHandler"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export default function SignatureInvitationPage() {
  useDocumentTitle("Tanda Tangan Digital")
  const { token = "" } = useParams<{ token: string }>()
  const invitationQ = useSignatureInvitation(token)
  const accept = useAcceptSignatureInvitation()
  const [signerName, setSignerName] = useState("")
  const [signerIdentifier, setSignerIdentifier] = useState("")
  const [errMsg, setErrMsg] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const invitation = invitationQ.data
  const usable = Boolean(invitation?.usable)

  const handleSave = async (blob: Blob) => {
    setErrMsg(null)
    try {
      await accept.mutateAsync({
        token,
        file: new File([blob], "signature.png", { type: "image/png" }),
        signerName: signerName.trim() || invitation?.signer_name || null,
        signerIdentifier: signerIdentifier.trim() || invitation?.signer_identifier || null,
      })
      setDone(true)
    } catch (err) {
      setErrMsg(normalizeApiError(err).message)
    }
  }

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 flex items-center justify-center p-6">
      <Card className="w-full max-w-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5" />
            Tanda Tangan Digital
          </CardTitle>
          <CardDescription>
            Selamat datang. Pengajuan laboratorium menunggu persetujuan Anda, dan
            tanda tangan digital diperlukan lebih dulu. Halaman ini tidak
            memerlukan login.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {invitationQ.isLoading && (
            <p className="text-sm text-muted-foreground">Memuat undangan...</p>
          )}

          {invitationQ.isError && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              Tautan undangan tidak dikenal atau sudah tidak berlaku.
            </div>
          )}

          {done && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                Tanda tangan tersimpan. Email berikutnya memuat tautan persetujuan.
              </span>
            </div>
          )}

          {!done && invitation && (
            <>
              {!usable && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                  Undangan ini sudah dipakai atau kedaluwarsa. Minta admin
                  mengirim ulang tautan baru bila masih diperlukan.
                </div>
              )}

              {usable && (
                <>
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="signer-name">Nama penanda tangan</Label>
                      <Input
                        id="signer-name"
                        value={signerName}
                        onChange={(event) => setSignerName(event.target.value)}
                        placeholder={invitation.signer_name ?? "Nama lengkap"}
                        disabled={accept.isPending}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="signer-id">NIP / NIM (opsional)</Label>
                      <Input
                        id="signer-id"
                        value={signerIdentifier}
                        onChange={(event) => setSignerIdentifier(event.target.value)}
                        placeholder={invitation.signer_identifier ?? "Nomor identitas"}
                        disabled={accept.isPending}
                      />
                    </div>
                  </div>

                  <SignaturePad onSave={handleSave} disabled={accept.isPending} />

                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <PenLine className="h-3.5 w-3.5" />
                    Tanda tangan disimpan pada akun approver dan dipakai pada
                    surat pengajuan.
                  </p>
                </>
              )}
            </>
          )}

          {errMsg && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {errMsg}
            </div>
          )}

          {!invitation && !invitationQ.isLoading && (
            <Button variant="ghost" className="w-full" disabled>
              Tautan tidak ditemukan
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
