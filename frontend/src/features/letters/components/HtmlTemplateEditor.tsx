/**
 * @features/letters/components/HtmlTemplateEditor
 *
 * Panel editor template surat berbasis HTML.
 *
 * Admin bisa menyusun surat dengan menyeret blok, atau mengedit HTML
 * mentah dengan CSS inline. Dua mode memakai satu sumber data: HTML
 * yang tersimpan. Berpindah ke mode blok akan mengurai HTML saat ini
 * menjadi blok; perubahan blok lalu menulis ulang HTML-nya.
 *
 * Jalur konversi DOCX sengaja disembunyikan di antarmuka, tetapi kodenya
 * tetap utuh.
 */

import { useEffect, useMemo, useRef, useState } from "react"
import { Eye, Loader2, Save } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { normalizeApiError } from "@/core/api/errorHandler"
import {
  usePreviewHtmlTemplatePdf,
  useUpdateLetterTypeVersion,
} from "@/features/letters/api/useLetters"
import { LetterBlockDesigner } from "@/features/letters/components/LetterBlockDesigner"
import {
  LETTER_VARIABLES,
  blocksToHtml,
  htmlToBlocks,
  type LetterBlock,
} from "@/features/letters/lib/letterBlocks"

/**
 * Slot tanda tangan digital sesuai tahap alur persetujuan.
 */
const SIGNATURE_SLOTS = [
  { name: "ttd_pembimbing", label: "Tanda tangan Dosen Pembimbing" },
  { name: "ttd_kalab", label: "Tanda tangan Kepala Laboratorium" },
  { name: "ttd_dekan", label: "Tanda tangan Dekan / Kaprodi" },
]

interface HtmlTemplateEditorProps {
  versionId: string
  initialHtml: string
}

export function HtmlTemplateEditor({
  versionId,
  initialHtml,
}: HtmlTemplateEditorProps) {
  const [html, setHtml] = useState(initialHtml)
  const [mode, setMode] = useState<"blocks" | "html">("blocks")
  const [blocks, setBlocks] = useState<LetterBlock[]>(() => htmlToBlocks(initialHtml))
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const updateVersion = useUpdateLetterTypeVersion()
  const previewPdf = usePreviewHtmlTemplatePdf()
  const pushToast = useFeedbackStore((state) => state.pushToast)

  useEffect(() => {
    setHtml(initialHtml)
    setBlocks(htmlToBlocks(initialHtml))
  }, [initialHtml])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const usedVariables = useMemo(() => {
    const names = new Set<string>()
    for (const match of html.matchAll(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)/g)) {
      names.add(match[1])
    }
    return names
  }, [html])

  const insertVariable = (name: string) => {
    const textarea = textareaRef.current
    const token = `{{ ${name} or '-' }}`
    if (!textarea) {
      setHtml((current) => `${current}${token}`)
      return
    }
    const start = textarea.selectionStart ?? html.length
    const end = textarea.selectionEnd ?? html.length
    const next = `${html.slice(0, start)}${token}${html.slice(end)}`
    setHtml(next)
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(start + token.length, start + token.length)
    })
  }

  const handleBlocksChange = (next: LetterBlock[]) => {
    setBlocks(next)
    setHtml(blocksToHtml(next))
  }

  const handleModeChange = (next: string) => {
    if (next === "blocks") {
      // HTML terakhir mungkin disunting manual — parsing ulang memastikan
      // kanvas blok selalu mencerminkan isian terbaru.
      setBlocks(htmlToBlocks(html))
    }
    setMode(next as "blocks" | "html")
  }

  const handleSave = async () => {
    try {
      await updateVersion.mutateAsync({ id: versionId, payload: { html_template: html } })
      pushToast({
        severity: "success",
        title: "Template tersimpan",
        message: "Template HTML dipakai untuk semua surat dari versi ini.",
      })
    } catch (error) {
      pushToast({
        severity: "error",
        title: "Gagal menyimpan template",
        message: normalizeApiError(error).message,
      })
    }
  }

  const handlePreview = async () => {
    try {
      const blob = await previewPdf.mutateAsync({ versionId, htmlTemplate: html })
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      setPreviewUrl(URL.createObjectURL(blob))
    } catch (error) {
      pushToast({
        severity: "error",
        title: "Gagal membuat pratinjau",
        message: normalizeApiError(error).message,
      })
    }
  }

  return (
    <div className="space-y-3">
      <Tabs value={mode} onValueChange={handleModeChange}>
        <TabsList>
          <TabsTrigger value="blocks">Susun Blok</TabsTrigger>
          <TabsTrigger value="html">Edit HTML</TabsTrigger>
        </TabsList>

        <TabsContent value="blocks" className="pt-3">
          <LetterBlockDesigner
            blocks={blocks}
            onBlocksChange={handleBlocksChange}
          />
        </TabsContent>

        <TabsContent value="html" className="pt-3">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
            <div className="space-y-3">
              <Textarea
                ref={textareaRef}
                value={html}
                onChange={(event) => setHtml(event.target.value)}
                spellCheck={false}
                className="min-h-[52vh] resize-y font-mono text-[12px] leading-relaxed"
                placeholder="<p>Isi surat di sini, mis. {{ applicant_name }}</p>"
              />
            </div>

            <aside className="space-y-4">
              <div className="rounded-lg border p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Isian Surat
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {LETTER_VARIABLES.map((variable) => (
                    <button
                      key={variable.name}
                      type="button"
                      onClick={() => insertVariable(variable.name)}
                    >
                      <Badge
                        variant={
                          usedVariables.has(variable.name) ? "secondary" : "outline"
                        }
                        className="cursor-pointer font-mono text-[11px]"
                      >
                        {variable.name}
                      </Badge>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Slot Tanda Tangan
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SIGNATURE_SLOTS.map((slot) => (
                    <button
                      key={slot.name}
                      type="button"
                      onClick={() => insertVariable(slot.name)}
                    >
                      <Badge
                        variant={
                          usedVariables.has(slot.name) ? "secondary" : "outline"
                        }
                        className="cursor-pointer font-mono text-[11px]"
                      >
                        {slot.name}
                      </Badge>
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Slot diisi otomatis dengan tanda tangan digital approver saat
                  surat diterbitkan.
                </p>
              </div>

              <div className="rounded-lg border p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Tips
                </p>
                <ul className="space-y-1 text-[11px] text-muted-foreground">
                  <li>
                    <code className="font-mono">{"{{ nama or '-' }}"}</code>{" "}
                    menampilkan tanda hubung bila isian kosong.
                  </li>
                  <li>
                    <code className="font-mono">{"{{ nama }}"}</code>{" "}
                    menampilkan isian apa adanya.
                  </li>
                  <li>
                    Gunakan tabel HTML untuk kotak dan baris isian agar tata
                    letaknya sama persis di PDF.
                  </li>
                </ul>
              </div>
            </aside>
          </div>
        </TabsContent>
      </Tabs>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={updateVersion.isPending} onClick={handleSave}>
          {updateVersion.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Simpan Template
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={previewPdf.isPending}
          onClick={handlePreview}
        >
          {previewPdf.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
          Pratinjau PDF
        </Button>
      </div>

      {previewUrl ? (
        <div className="rounded-lg border">
          <div className="flex items-center justify-between border-b px-3 py-2">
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
            className="h-[45vh] w-full rounded-b bg-white"
          />
        </div>
      ) : null}
    </div>
  )
}
