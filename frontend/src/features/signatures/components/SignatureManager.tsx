/**
 * @features/signatures/components/SignatureManager
 *
 * Kelola profil tanda tangan milik pengguna sendiri: unggah berkas, gores
 * di layar, lihat pratinjau, dan hapus.
 */

import { useState } from "react"
import { Loader2, PenLine, Trash2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  useCreateSignatureProfile,
  useDeleteSignatureProfile,
  useMySignatureProfiles,
  type SignatureProfile,
} from "@/features/signatures/api/useSignatures"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { normalizeApiError } from "@/core/api/errorHandler"
import { SignatureImage } from "./SignatureImage"
import { SignatureDrawDialog } from "./SignatureDrawDialog"

export function SignatureManager() {
  const profilesQ = useMySignatureProfiles()
  const create = useCreateSignatureProfile()
  const remove = useDeleteSignatureProfile()

  const [label, setLabel] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [fileKey, setFileKey] = useState(0)
  const [drawOpen, setDrawOpen] = useState(false)

  const profiles = profilesQ.data ?? []
  const pending = create.isPending

  const handleUpload = async () => {
    if (!file) return
    try {
      await create.mutateAsync({
        file,
        payload: { label: label.trim() || "Tanda Tangan", source: "upload" },
      })
    } catch (err) {
      const { message } = normalizeApiError(err)
      useFeedbackStore.getState().pushToast({
        severity: "error",
        title: "Gagal menyimpan tanda tangan",
        message,
      })
      return
    }
    useFeedbackStore.getState().pushToast({
      severity: "success",
      title: "Tanda tangan tersimpan",
      message: "Berkas tanda tangan berhasil diunggah.",
    })
    setFile(null)
    setLabel("")
    setFileKey((k) => k + 1)
  }

  const handleDrawn = async (blob: Blob) => {
    await create.mutateAsync({
      file: new File([blob], "tanda-tangan.png", { type: "image/png" }),
      payload: { label: label.trim() || "Tanda Tangan", source: "drawn" },
    })
    useFeedbackStore.getState().pushToast({
      severity: "success",
      title: "Tanda tangan tersimpan",
      message: "Coretan tanda tangan berhasil disimpan.",
    })
    setLabel("")
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tambah Tanda Tangan</CardTitle>
          <CardDescription>
            Unggah gambar tanda tangan transparan (PNG atau JPEG), atau gores
            langsung di layar. Tanda tangan dipakai pada surat yang Anda tanda
            tangani dan dapat diverifikasi lewat QR.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="signature-label">Label</Label>
            <Input
              id="signature-label"
              value={label}
              placeholder="Contoh: Tanda Tangan Dosen"
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="signature-file">Unggah Berkas *</Label>
              <Input
                key={fileKey}
                id="signature-file"
                type="file"
                accept="image/png,image/jpeg"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              <Button
                className="w-full"
                onClick={() => void handleUpload()}
                disabled={!file || pending}
              >
                {pending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                Simpan Berkas
              </Button>
            </div>
            <div className="flex flex-col justify-between gap-2">
              <Label>Gores di Layar</Label>
              <p className="text-xs text-muted-foreground">
                Tanda tangani memakai tetikus atau sentuhan layar. Area gores
                dibuka dalam jendela tersendiri supaya ruangnya lega.
              </p>
              <Button
                variant="outline"
                className="w-full"
                onClick={() => setDrawOpen(true)}
                disabled={pending}
              >
                <PenLine className="h-4 w-4" />
                Buka Pad Gores
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <SignatureDrawDialog
        open={drawOpen}
        onOpenChange={setDrawOpen}
        onSave={handleDrawn}
        label={label.trim() || "Tanda Tangan"}
        pending={pending}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tanda Tangan Saya</CardTitle>
          <CardDescription>
            Profil yang tersimpan dipakai saat Anda menandatangani surat.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {profilesQ.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat tanda tangan...
            </div>
          ) : profiles.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Belum ada tanda tangan tersimpan.
            </p>
          ) : (
            <ul className="space-y-2">
              {profiles.map((profile) => (
                <SignatureRow
                  key={profile.id}
                  profile={profile}
                  pending={remove.isPending}
                  onDelete={() => remove.mutate(profile.id)}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function SignatureRow({
  profile,
  pending,
  onDelete,
}: {
  profile: SignatureProfile
  pending: boolean
  onDelete: () => void
}) {
  return (
    <li className="flex items-center gap-3 rounded-lg border p-3">
      <SignatureImage
        profileId={profile.id}
        alt={profile.label}
        className="h-14 w-40 shrink-0 rounded border bg-white object-contain"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{profile.label}</p>
        <p className="truncate text-xs text-muted-foreground">
          {profile.signer_name || profile.signer_identifier || "Tanpa nama penanda tangan"}
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Hapus tanda tangan"
        disabled={pending}
        onClick={onDelete}
      >
        <Trash2 className="h-4 w-4 text-destructive" />
      </Button>
    </li>
  )
}
