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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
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
import { SignatureImage } from "./SignatureImage"
import { SignaturePad } from "./SignaturePad"

export function SignatureManager() {
  const profilesQ = useMySignatureProfiles()
  const create = useCreateSignatureProfile()
  const remove = useDeleteSignatureProfile()

  const [label, setLabel] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [fileKey, setFileKey] = useState(0)
  const [padKey, setPadKey] = useState(0)

  const profiles = profilesQ.data ?? []
  const pending = create.isPending

  const handleUpload = async () => {
    if (!file) return
    await create.mutateAsync({
      file,
      payload: { label: label.trim() || "Tanda Tangan", source: "upload" },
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
    setLabel("")
    setPadKey((k) => k + 1)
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
          <Tabs defaultValue="upload">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="upload" className="gap-1.5">
                <Upload className="h-4 w-4" />
                Unggah Berkas
              </TabsTrigger>
              <TabsTrigger value="draw" className="gap-1.5">
                <PenLine className="h-4 w-4" />
                Gores di Layar
              </TabsTrigger>
            </TabsList>
            <TabsContent value="upload" className="mt-4 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="signature-file">Berkas Gambar *</Label>
                <Input
                  key={fileKey}
                  id="signature-file"
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </div>
              <Button
                onClick={() => void handleUpload()}
                disabled={!file || pending}
              >
                {pending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                Simpan Tanda Tangan
              </Button>
            </TabsContent>
            <TabsContent value="draw" className="mt-4">
              <SignaturePad
                key={padKey}
                disabled={pending}
                onSave={(blob) => void handleDrawn(blob)}
              />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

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
