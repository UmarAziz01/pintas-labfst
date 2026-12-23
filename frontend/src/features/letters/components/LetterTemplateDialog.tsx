/**
 * @features/letters/components/LetterTemplateDialog
 *
 * Dialog pengelolaan template satu versi jenis surat.
 *
 * Jalur satu-satunya adalah **editor visual**: admin menyusun surat di
 * kanvas GrapeJS — kop surat dan blok kendali dokumen tampil terkunci,
 * sisanya bebas disunting — lalu melihat hasil PDF-nya sebelum disimpan.
 * Konversi dari DOCX dan desainer drag-and-drop sudah dihapus; seluruh
 * persuratan memakai jalur HTML → PDF.
 */
import { useMemo } from "react"
import { Loader2 } from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  useLetterType,
  useLetterTypeVersion,
  useLetterheads,
  type TemplateMappings,
} from "@/features/letters/api/useLetters"
import { GrapeTemplateEditor } from "@/features/letters/components/GrapeTemplateEditor"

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
            Susun isi surat di kanvas, atur blok tanda tangan dan kendali
            dokumen, lalu cek hasil PDF-nya sebelum disimpan.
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
              initialMappings={versionQ.data?.template_mappings ?? {}}
            />
          )
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/**
 * Isi dialog. Sengaja dipisah supaya draf template bisa diinisialisasi
 * sekali dari data server: pergantian versi akan me-remount komponen ini
 * lewat `key`, jadi draf admin tidak tertimpa tanpa sengaja.
 */
function TemplateDialogBody({
  versionId,
  initialHtml,
  initialMappings,
}: {
  versionId: string
  initialHtml: string
  initialMappings: TemplateMappings
}) {
  const versionQ = useLetterTypeVersion(versionId)
  const typeQ = useLetterType(versionQ.data?.letter_type_id ?? null)
  const letterheadsQ = useLetterheads()

  // Kop surat ikut ditampilkan di kanvas sebagai bagian terkunci.
  const letterhead = useMemo(() => {
    const letterheadId = typeQ.data?.letterhead_id
    if (!letterheadId) return null
    return (
      (letterheadsQ.data ?? []).find((item) => item.id === letterheadId) ?? null
    )
  }, [typeQ.data?.letterhead_id, letterheadsQ.data])

  return (
    <div className="min-h-0 flex-1 overflow-auto pt-3">
      <GrapeTemplateEditor
        versionId={versionId}
        initialHtml={initialHtml}
        initialMappings={initialMappings}
        letterhead={letterhead}
      />
    </div>
  )
}
