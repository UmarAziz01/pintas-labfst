import { useMemo, useRef, useState } from "react"
import { FileUp, Loader2, Upload, X } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  useStorageFolders,
  useUploadStorageObject,
  type StorageAssetCategory,
  type StorageVisibility,
} from "@/features/storage/api/useStorage"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { ASSET_CATEGORY_LABEL, VISIBILITY_DESCRIPTION, VISIBILITY_LABEL } from "@/features/storage/utils/format"
import {
  ACCEPTED_FILE_TYPES,
  isAllowedMime,
  MAX_FILE_BYTES,
} from "@/features/storage/utils/limits"

const VISIBILITY_OPTIONS: StorageVisibility[] = ["private", "restricted"]
const ASSET_CATEGORIES: StorageAssetCategory[] = [
  "logo",
  "favicon",
  "illustration",
  "banner",
  "photo",
  "icon",
  "document",
]

interface StorageUploadDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultFolderId?: string | null
  /** Folder tujuan saat dialog dibuka (dipakai dari halaman Aset Web). */
  fixedFolderId?: string | null
}

export function StorageUploadDialog({
  open,
  onOpenChange,
  defaultFolderId = null,
  fixedFolderId = null,
}: StorageUploadDialogProps) {
  const foldersQ = useStorageFolders()
  const upload = useUploadStorageObject()
  const inputRef = useRef<HTMLInputElement | null>(null)

  const [file, setFile] = useState<File | null>(null)
  const [folderId, setFolderId] = useState<string>(defaultFolderId ?? "")
  const [visibility, setVisibility] = useState<StorageVisibility>("private")
  const [isWebAsset, setIsWebAsset] = useState(false)
  const [assetCategory, setAssetCategory] = useState<StorageAssetCategory>("illustration")
  const [dragging, setDragging] = useState(false)

  const folders = useMemo(() => foldersQ.data ?? [], [foldersQ.data])
  const effectiveFolderId = fixedFolderId ?? folderId

  const reset = () => {
    setFile(null)
    setFolderId(defaultFolderId ?? "")
    setVisibility("private")
    setIsWebAsset(false)
    setAssetCategory("illustration")
    setDragging(false)
    if (inputRef.current) inputRef.current.value = ""
  }

  const handleOpenChange = (next: boolean) => {
    if (!next) reset()
    onOpenChange(next)
  }

  const pickFile = (picked: File | undefined) => {
    if (!picked) return
    const pushToast = useFeedbackStore.getState().pushToast
    if (!isAllowedMime(picked.type)) {
      pushToast({
        severity: "error",
        title: "Tipe Berkas Tidak Didukung",
        message: `Tipe '${picked.type || "tidak dikenal"}' tidak diizinkan.`,
      })
      return
    }
    if (picked.size > MAX_FILE_BYTES) {
      pushToast({
        severity: "error",
        title: "Berkas Terlalu Besar",
        message: `Ukuran maksimum ${Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB per berkas.`,
      })
      return
    }
    setFile(picked)
    if (picked.type.startsWith("image/") && !isWebAsset) {
      setIsWebAsset(true)
    }
  }

  const handleSubmit = async () => {
    if (!file) return
    try {
      await upload.mutateAsync({
        file,
        folderId: effectiveFolderId || null,
        visibility,
        isWebAsset,
        assetCategory: isWebAsset ? assetCategory : null,
      })
      useFeedbackStore.getState().pushToast({
        severity: "success",
        title: "Unggah Berhasil",
        message: `${file.name} tersimpan di Penyimpanan Berkas.`,
      })
      handleOpenChange(false)
    } catch {
      // Error sudah/toast dari interceptor axios.
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Unggah Berkas</DialogTitle>
          <DialogDescription>
            Simpan berkas ke Penyimpanan Berkas tenant. Visibilitas bisa diubah atau
            dipublikasikan setelah unggah.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              pickFile(e.dataTransfer.files?.[0])
            }}
            className={`rounded-lg border border-dashed p-6 text-center transition-colors ${
              dragging ? "border-primary bg-primary/5" : "border-border"
            }`}
          >
            {file ? (
              <div className="flex items-center justify-center gap-3 text-left">
                <FileUp className="h-5 w-5 shrink-0 text-primary" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(file.size / 1024).toFixed(1)} KB · {file.type || "unknown"}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setFile(null)
                    if (inputRef.current) inputRef.current.value = ""
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <Upload className="mx-auto h-6 w-6 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Tarik berkas ke sini atau{" "}
                  <button
                    type="button"
                    className="font-medium text-primary underline-offset-2 hover:underline"
                    onClick={() => inputRef.current?.click()}
                  >
                    pilih berkas
                  </button>
                </p>
              </div>
            )}
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPTED_FILE_TYPES}
              className="hidden"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
          </div>

          <p className="text-xs text-muted-foreground">
            Maksimal {Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB per berkas. Gambar,
            PDF, video, dan audio didukung.
          </p>

          {!fixedFolderId && (
            <div className="space-y-1.5">
              <Label htmlFor="storage-upload-folder">Folder tujuan</Label>
              <select
                id="storage-upload-folder"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="">Folder otomatis (Media)</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                    {f.is_web_asset ? " (aset web)" : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="storage-upload-visibility">Visibilitas</Label>
            <select
              id="storage-upload-visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as StorageVisibility)}
              className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm"
            >
              {VISIBILITY_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {VISIBILITY_LABEL[v]} — {VISIBILITY_DESCRIPTION[v]}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              Berkas publik dibuat lewat tombol “Publish”, bukan saat unggah.
            </p>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={isWebAsset}
                onChange={(e) => setIsWebAsset(e.target.checked)}
                className="h-4 w-4 rounded border-input"
              />
              Jadikan aset web (logo, ilustrasi, banner)
            </label>
            {isWebAsset && (
              <div className="space-y-1.5">
                <Label htmlFor="storage-upload-category">Kategori aset</Label>
                <select
                  id="storage-upload-category"
                  value={assetCategory}
                  onChange={(e) =>
                    setAssetCategory(e.target.value as StorageAssetCategory)
                  }
                  className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                >
                  {ASSET_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {ASSET_CATEGORY_LABEL[c] ?? c}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)}>
            Batal
          </Button>
          <Button onClick={handleSubmit} disabled={!file || upload.isPending}>
            {upload.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Unggah
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
