import { Download, ExternalLink, Loader2 } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import {
  useStoragePreviewUrl,
  type StorageObject,
} from "@/features/storage/api/useStorage"
import { formatBytes } from "@/features/storage/utils/format"

interface StoragePreviewDialogProps {
  object: StorageObject | null
  onOpenChange: (open: boolean) => void
  onDownload?: (obj: StorageObject) => void
}

export function StoragePreviewDialog({
  object,
  onOpenChange,
  onDownload,
}: StoragePreviewDialogProps) {
  const needsSignedUrl = Boolean(object) && !object?.public_url
  const previewQ = useStoragePreviewUrl(needsSignedUrl ? object?.id ?? null : null)

  const previewUrl = object?.public_url ?? previewQ.data?.url ?? null
  const loading = needsSignedUrl && previewQ.isLoading
  const failed = needsSignedUrl && previewQ.isError

  const mime = object?.content_type ?? ""
  const isImg = mime.startsWith("image/")
  const isPdf = mime === "application/pdf"
  const isVideo = mime.startsWith("video/")
  const isAudio = mime.startsWith("audio/")

  return (
    <Dialog open={Boolean(object)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader className="flex-row items-center justify-between gap-2 pr-8">
          <div className="min-w-0">
            <DialogTitle className="truncate">{object?.filename}</DialogTitle>
            {object && (
              <p className="text-xs text-muted-foreground">
                {formatBytes(object.size_bytes)} · {object.content_type}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {previewUrl && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.open(previewUrl, "_blank", "noopener")}
              >
                <ExternalLink className="h-4 w-4" />
                Tab Baru
              </Button>
            )}
            {object && onDownload && (
              <Button size="sm" onClick={() => onDownload(object)}>
                <Download className="h-4 w-4" />
                Unduh
              </Button>
            )}
          </div>
        </DialogHeader>

        <div className="flex min-h-[340px] max-h-[75vh] items-center justify-center overflow-auto rounded-md border bg-muted/30 p-3">
          {loading ? (
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          ) : !previewUrl ? (
            <div className="space-y-1 text-center">
              <p className="text-sm text-muted-foreground">
                {failed
                  ? "Pratinjau gagal dimuat. Periksa izin akses berkas ini."
                  : "Pratinjau tidak tersedia."}
              </p>
            </div>
          ) : isImg ? (
            <img
              src={previewUrl}
              alt={object?.filename}
              className="max-h-[70vh] w-auto rounded object-contain"
            />
          ) : isPdf ? (
            <iframe
              src={previewUrl}
              title={object?.filename}
              className="h-[70vh] w-full rounded border-0"
            />
          ) : isVideo ? (
            <video
              src={previewUrl}
              controls
              preload="metadata"
              className="max-h-[70vh] w-full rounded bg-black"
            />
          ) : isAudio ? (
            <audio src={previewUrl} controls preload="metadata" className="w-full max-w-md" />
          ) : (
            <div className="space-y-3 text-center">
              <p className="text-sm text-muted-foreground">
                Tipe berkas ({mime}) tidak mendukung pratinjau langsung di browser.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.open(previewUrl, "_blank", "noopener")}
              >
                <ExternalLink className="h-4 w-4" />
                Buka di Tab Baru
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}