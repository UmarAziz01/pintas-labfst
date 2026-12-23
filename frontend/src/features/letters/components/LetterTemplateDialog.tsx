/**
 * @features/letters/components/LetterTemplateDialog
 *
 * Dialog pengelolaan template satu versi jenis surat.
 *
 * Jalur satu-satunya adalah **editor HTML**: admin mengedit template
 * Jinja2, menyisipkan variabel, lalu melihat hasil PDF-nya sebelum disimpan.
 * Konversi dari DOCX dan desainer drag-and-drop sudah dihapus — seluruh
 * persuratan memakai jalur HTML → PDF.
 */
import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useLetterTypeVersion } from "@/features/letters/api/useLetters"
import { HtmlTemplateEditor } from "@/features/letters/components/HtmlTemplateEditor"

interface LetterTemplateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  versionId: string | null
  versionLabel?: string
}

export function LetterTemplateDialog({
  open,
  onOpenChange,
  versionId,
  versionLabel,
}: LetterTemplateDialogProps) {
  const versionQ = useLetterTypeVersion(versionId)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle className="mt-1">
            Template Surat {versionLabel ? `— ${versionLabel}` : ""}
          </DialogTitle>
          <DialogDescription>
            Susun isi surat dari template HTML, sisipkan variabel isian, lalu
            cek hasil PDF-nya sebelum disimpan.
          </DialogDescription>
        </DialogHeader>

        {versionId ? (
          versionQ.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat template...
            </div>
          ) : (
            <TemplateDialogBody
              key={versionId}
              versionId={versionId}
              initialHtml={versionQ.data?.html_template ?? ""}
            />
          )
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/**
 * Isi dialog. Sengaja dipisah supaya draf HTML bisa diinisialisasi sekali
 * dari data server: pergantian versi akan me-remount komponen ini lewat
 * `key`, jadi draf admin tidak tertimpa tanpa sengaja.
 */
function TemplateDialogBody({
  versionId,
  initialHtml,
}: {
  versionId: string
  initialHtml: string
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  return (
    <>
      <div className="min-h-0 flex-1 overflow-auto pt-3">
        <HtmlTemplateEditor versionId={versionId} initialHtml={initialHtml} />
      </div>

      {previewUrl ? (
        <div className="flex flex-col gap-2 rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Pratinjau PDF
            </p>
            <Button size="sm" variant="ghost" onClick={() => setPreviewUrl(null)}>
              Tutup
            </Button>
          </div>
          <iframe
            title="Pratinjau template surat"
            src={previewUrl}
            className="h-[45vh] w-full rounded border bg-white"
          />
        </div>
      ) : null}
    </>
  )
}
