/**
 * @features/letters/components/LetterTemplateDialog
 *
 * Dialog pengelolaan template satu versi jenis surat.
 *
 * Jalur utama adalah **editor HTML**: admin mengedit template Jinja2,
 * menyisipkan variabel, lalu melihat hasil PDF-nya sebelum disimpan.
 *
 * Jalur konversi DOCX (desainer drag-and-drop dan unggah berkas Word)
 * sengaja disembunyikan dari antarmuka supaya pengelolaan template tetap
 * sederhana. Kode dan endpointnya tetap utuh di backend, jadi jalur itu
 * bisa dimunculkan kembali kapan saja.
 */
import { useEffect, useMemo, useState } from "react"
import {
  Download,
  Eye,
  FileUp,
  LayoutTemplate,
  Loader2,
  WandSparkles,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { normalizeApiError } from "@/core/api/errorHandler"
import {
  useDocxTemplate,
  useDownloadDocxTemplate,
  useImportLetterLayout,
  useLetterLayout,
  useLetterTypeVersion,
  usePreviewDocxTemplatePdf,
  usePreviewLetterLayout,
  useUploadDocxTemplate,
  type LetterLayout,
} from "@/features/letters/api/useLetters"
import { HtmlTemplateEditor } from "@/features/letters/components/HtmlTemplateEditor"
import { SaveLayoutButton, TemplateDesigner } from "@/features/letters/components/TemplateDesigner"

/**
 * Menampilkan jalur konversi DOCX di antarmuka.
 *
 * Jalur ini sudah supplant oleh editor HTML, jadi disembunyikan agar
 * admin tidak masuk ke alur yang panjang. Ubah ke `true` untuk
 * mengaktifkan kembali desainer dan unggah DOCX.
 */
const SHOW_DOCX_WORKFLOW = false

interface LetterTemplateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  versionId: string | null
  versionLabel?: string
}

const EMPTY_LAYOUT: LetterLayout = {
  page: {
    size: "A4",
    orientation: "portrait",
    marginTop: 56.7,
    marginRight: 56.7,
    marginBottom: 56.7,
    marginLeft: 56.7,
  },
  elements: [],
  pageWidth: 595.28,
  pageHeight: 841.89,
}

export function LetterTemplateDialog({
  open,
  onOpenChange,
  versionId,
  versionLabel,
}: LetterTemplateDialogProps) {
  const layoutQ = useLetterLayout(versionId)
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
          layoutQ.isLoading || versionQ.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Memuat template...
            </div>
          ) : (
            <TemplateDialogBody
              key={`${versionId}:${layoutQ.data?.layout ? "loaded" : "empty"}`}
              versionId={versionId}
              initialLayout={layoutQ.data?.layout ?? EMPTY_LAYOUT}
              initialHtml={versionQ.data?.html_template ?? ""}
            />
          )
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/**
 * Isi dialog. Sengaja dipisah supaya draf layout bisa diinisialisasi sekali
 * dari data server: perubahan versi atau pergantian data akan me-remount
 * komponen ini lewat `key`, jadi draf admin tidak tertimpa tanpa sengaja.
 */
function TemplateDialogBody({
  versionId,
  initialLayout,
  initialHtml,
}: {
  versionId: string
  initialLayout: LetterLayout
  initialHtml: string
}) {
  const docxQ = useDocxTemplate(versionId)
  const uploadDocx = useUploadDocxTemplate()
  const previewLayout = usePreviewLetterLayout()
  const previewDocx = usePreviewDocxTemplatePdf()
  const downloadDocx = useDownloadDocxTemplate()
  const importLayout = useImportLetterLayout()
  const pushToast = useFeedbackStore((state) => state.pushToast)

  const [draft, setDraft] = useState<LetterLayout>(initialLayout)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const placeholderNames = useMemo(() => {
    const names = new Set<string>()
    for (const element of draft.elements) {
      if (element.type === "placeholder" && element.placeholder) {
        names.add(element.placeholder)
      }
      const matches = element.text?.matchAll(/<<\s*([^<>]{1,120}?)\s*>>/g)
      if (matches) {
        for (const match of matches) names.add(match[1].trim())
      }
    }
    return Array.from(names)
  }, [draft.elements])

  const showPdf = (blob: Blob) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(URL.createObjectURL(blob))
  }

  const handleUpload = async (file: File) => {
    try {
      const result = await uploadDocx.mutateAsync({ versionId, file })
      pushToast({
        severity: "success",
        title: "Template DOCX diunggah",
        message: `${result.placeholders?.length ?? 0} placeholder terdeteksi dari berkas.`,
      })
    } catch (error) {
      pushToast({
        severity: "error",
        title: "Gagal mengunggah template",
        message: normalizeApiError(error).message,
      })
    }
  }

  const handleImportLayout = async () => {
    try {
      const result = await importLayout.mutateAsync(versionId)
      if (result.layout) setDraft(result.layout)
      pushToast({
        severity: "success",
        title: "Template dikonversi",
        message: `${result.layout?.elements.length ?? 0} elemen dimuat ke desainer. Tekan "Simpan Layout" untuk menerapkannya ke template.`,
      })
    } catch (error) {
      pushToast({
        severity: "error",
        title: "Gagal mengonversi template",
        message: normalizeApiError(error).message,
      })
    }
  }

  const handlePreviewLayout = async () => {
    try {
      const blob = await previewLayout.mutateAsync({ versionId, layout: draft })
      showPdf(blob)
    } catch (error) {
      pushToast({
        severity: "error",
        title: "Gagal membuat pratinjau",
        message: normalizeApiError(error).message,
      })
    }
  }

  const handlePreviewDocx = async () => {
    try {
      const blob = await previewDocx.mutateAsync({ versionId })
      showPdf(blob)
    } catch (error) {
      pushToast({
        severity: "error",
        title: "Gagal membuat pratinjau",
        message: normalizeApiError(error).message,
      })
    }
  }

  const handleDownload = async () => {
    try {
      const blob = await downloadDocx.mutateAsync(versionId)
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = "template-surat.docx"
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      pushToast({
        severity: "error",
        title: "Gagal mengunduh template",
        message: normalizeApiError(error).message,
      })
    }
  }

  return (
    <>
      <Tabs defaultValue="html" className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="html">Editor HTML</TabsTrigger>
            {SHOW_DOCX_WORKFLOW ? (
              <>
                <TabsTrigger value="designer">
                  <LayoutTemplate className="h-4 w-4" />
                  Desainer
                </TabsTrigger>
                <TabsTrigger value="docx">
                  <FileUp className="h-4 w-4" />
                  Unggah DOCX
                </TabsTrigger>
              </>
            ) : null}
          </TabsList>
          {SHOW_DOCX_WORKFLOW ? (
            <div className="flex flex-wrap items-center gap-2">
              {docxQ.data ? (
                <>
                  <Badge variant="outline">{docxQ.data.source_label}</Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={importLayout.isPending}
                    onClick={handleImportLayout}
                  >
                    {importLayout.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <WandSparkles className="h-4 w-4" />
                    )}
                    Konversi ke Desainer
                  </Button>
                </>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                disabled={previewLayout.isPending}
                onClick={handlePreviewLayout}
              >
                {previewLayout.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
                Pratinjau PDF
              </Button>
              <SaveLayoutButton versionId={versionId} layout={draft} />
            </div>
          ) : null}
        </div>

        <TabsContent value="html" className="min-h-0 flex-1 overflow-auto pt-3">
          <HtmlTemplateEditor versionId={versionId} initialHtml={initialHtml} />
        </TabsContent>

        {SHOW_DOCX_WORKFLOW ? (
          <>
            <TabsContent value="designer" className="min-h-0 flex-1 overflow-auto pt-3">
              <TemplateDesigner layout={draft} onLayoutChange={setDraft} />

              {placeholderNames.length > 0 ? (
                <div className="mt-3 rounded-lg border p-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Placeholder Terdeteksi
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {placeholderNames.map((name) => (
                      <Badge
                        key={name}
                        variant="secondary"
                        className="font-mono text-[11px]"
                      >
                        {name}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}
            </TabsContent>

            <TabsContent value="docx" className="space-y-3 pt-3">
              <div className="rounded-lg border p-4">
                <p className="text-sm font-medium">Unggah Template Word</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Berkas DOCX maksimal 10 MB. Teks berformat{" "}
                  <code className="font-mono">&lt;&lt;Nama Field&gt;&gt;</code>{" "}
                  dipindai otomatis dan dijadikan isian formulir.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Input
                    type="file"
                    accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    disabled={uploadDocx.isPending}
                    className="max-w-sm"
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) void handleUpload(file)
                      event.target.value = ""
                    }}
                  />
                  {uploadDocx.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  ) : null}
                </div>
              </div>

              {docxQ.isLoading ? (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Memuat informasi template...
                </div>
              ) : docxQ.data ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={handlePreviewDocx}>
                      <Eye className="h-4 w-4" />
                      Pratinjau Template
                    </Button>
                    <Button size="sm" variant="outline" onClick={handleDownload}>
                      <Download className="h-4 w-4" />
                      Unduh DOCX
                    </Button>
                  </div>

                  <div className="rounded-lg border p-4">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Placeholder Isian
                    </p>
                    {docxQ.data.placeholders.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Tidak ada placeholder yang terdeteksi.
                      </p>
                    ) : (
                      <ul className="space-y-1 text-sm">
                        {docxQ.data.placeholders.map((field) => (
                          <li
                            key={field.key}
                            className="flex items-center justify-between gap-2"
                          >
                            <span>
                              {field.label}{" "}
                              <code className="font-mono text-[11px] text-muted-foreground">
                                &lt;&lt;{field.placeholder}&gt;&gt;
                              </code>
                            </span>
                            {field.required ? (
                              <Badge variant="outline" className="text-[10px]">
                                Wajib
                              </Badge>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {Object.keys(docxQ.data.signature_placeholders).length > 0 ? (
                    <div className="rounded-lg border p-4">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Slot Tanda Tangan
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(docxQ.data.signature_placeholders).map(
                          ([placeholder, slot]) => (
                            <Badge
                              key={placeholder}
                              variant="secondary"
                              className="font-mono text-[11px]"
                            >
                              {placeholder} → {slot}
                            </Badge>
                          ),
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Belum ada template DOCX pada versi ini.
                </p>
              )}
            </TabsContent>
          </>
        ) : null}
      </Tabs>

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
