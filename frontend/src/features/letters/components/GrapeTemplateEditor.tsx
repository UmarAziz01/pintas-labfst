/**
 * @features/letters/components/GrapeTemplateEditor
 *
 * Editor template surat berbasis GrapeJS.
 *
 * Kanvas menampilkan dokumen surat apa adanya. Kop surat dan blok kendali
 * dokumen tampil sebagai bagian **terkunci**: isinya berasal dari
 * pengaturannya masing-masing sehingga tidak bisa diubah dari template,
 * tapi tetap terlihat di editor. Isi surat, blok tanda tangan elektronik
 * (TTE), dan footer bebas disunting per template.
 *
 * Template disimpan sebagai satu HTML berpenanda bagian
 * (`<!--letterhead-->`, `<!--doc-control-->`, `<!--tte-->`, `<!--footer-->`)
 * supaya sisi server bisa mengisi bagian terkunci dan menyusun blok tanda
 * tangan sesuai tata letak yang dipilih admin.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import grapesjs, { type Component, type Editor } from "grapesjs"
import "grapesjs/dist/css/grapes.min.css"

import { Eye, Loader2, Save } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { normalizeApiError } from "@/core/api/errorHandler"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import {
  usePreviewHtmlTemplatePdf,
  useUpdateLetterTypeVersion,
  type Letterhead,
  type TemplateMappings,
} from "@/features/letters/api/useLetters"
import {
  LETTER_VARIABLES,
  TTE_SLOT_CATALOG,
  assembleLetterTemplate,
  defaultTteRegion,
  docControlPreviewHtml,
  readDocControlSettings,
  readTteSettings,
  splitLetterTemplate,
  tteToken,
  writeDocControlSettings,
  writeTteSettings,
  type DocControlSettings,
  type LetterTemplateParts,
  type TteSettings,
} from "@/features/letters/lib/letterTemplateRegions"

/** Gaya kanvas: dokumen dengan penanda bagian yang tidak ikut tersimpan. */
const CANVAS_CSS = `
  body { margin: 0; background: #e8ecf1; }
  .gjs-cv-canvas { background: #e8ecf1; }
  .letter-doc {
    max-width: 740px; margin: 24px auto; background: #fff; padding: 30px 34px;
    box-shadow: 0 2px 10px rgba(15, 23, 42, .14); color: #111;
    font-family: "Times New Roman", Times, serif; font-size: 11pt; line-height: 1.2;
  }
  .letter-region { position: relative; }
  .letter-region::before, .letter-locked::before {
    display: block; font-family: system-ui, sans-serif; font-size: 9px;
    letter-spacing: .08em; text-transform: uppercase; color: #64748b;
    background: #f1f5f9; border: 1px dashed #94a3b8; border-bottom: 0;
    padding: 2px 6px;
  }
  .letter-region[data-region-label]::before { content: attr(data-region-label); }
  .letter-locked[data-locked-label]::before { content: attr(data-locked-label); }
  .letter-locked { position: relative; opacity: .96; }
  table { border-collapse: collapse; width: 100%; }
  .box-title, .box-meta, .box-empty { border: 1px solid #111; padding: 4px; }
  .kop-text { text-align: center; }
  .tte-cell { text-align: center; padding: 4px; }
`

/** Bagian yang bisa disunting, berurutan seperti pada dokumen. */
function regionHtml(
  parts: LetterTemplateParts,
): string[] {
  return [
    `<div class="letter-region" data-region="body" data-region-label="Isi surat">${parts.body}</div>`,
    `<div class="letter-region" data-region="tte" data-region-label="Blok tanda tangan">${parts.tte}</div>`,
    `<div class="letter-region" data-region="footer" data-region-label="Footer">${parts.footer}</div>`,
  ]
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

/** Pratinjau kop surat di dalam editor (bagian terkunci). */
function kopPreviewHtml(letterhead: Letterhead | null): string {
  if (!letterhead) {
    return (
      '<p style="font-family:system-ui,sans-serif;font-size:11px;color:#64748b">' +
      "Kop surat belum diatur — disunting di menu Kop Surat." +
      "</p>"
    )
  }
  const text = (letterhead.html_template || "").trim()
  const kopText = text
    ? text.replace(/\{\{\s*tenant_name\s*\}\}/g, letterhead.name)
    : escapeHtml(letterhead.name)
  const logo = (url: string | null): string =>
    url ? `<img src="${escapeHtml(url)}" width="80" height="80" alt="logo" />` : ""
  return (
    '<table class="kop" width="100%" cellspacing="0" cellpadding="0"><tr>' +
    `<td class="kop-logo" width="90" align="left">${logo(letterhead.logo_left_url)}</td>` +
    `<td class="kop-text" align="center">${kopText}</td>` +
    `<td class="kop-logo" width="90" align="right">${logo(letterhead.logo_right_url)}</td>` +
    "</tr></table><hr />"
  )
}

/** Susun HTML kanvas: bagian terkunci lebih dulu, lalu bagian yang disunting. */
function buildCanvasHtml(
  parts: LetterTemplateParts,
  kopHtml: string,
  kendaliHtml: string,
): string {
  return [
    '<div class="letter-doc">',
    `<div class="letter-locked" data-locked="letterhead" data-locked-label="Kop surat (terkunci)">${kopHtml}</div>`,
    `<div class="letter-locked" data-locked="doc-control" data-locked-label="Kendali dokumen (terkunci)">${kendaliHtml}</div>`,
    ...regionHtml(parts),
    "</div>",
  ].join("\n")
}

/** Ambil bagian-bagian template dari HTML kanvas. */
function extractParts(html: string): LetterTemplateParts {
  const doc = new DOMParser().parseFromString(html, "text/html")
  const pick = (name: string): string => {
    const element = doc.querySelector(`[data-region="${name}"]`)
    return element ? element.innerHTML : ""
  }
  const parts = { body: pick("body"), tte: pick("tte"), footer: pick("footer") }
  if (!parts.body && !parts.tte && !parts.footer) {
    return splitLetterTemplate(html)
  }
  return parts
}

/** Cari komponen pada pohon kanvas. */
function findComponent(
  editor: Editor,
  predicate: (component: Component) => boolean,
): Component | undefined {
  const stack: Component[] = [...editor.getComponents().models]
  while (stack.length) {
    const component = stack.shift()
    if (!component) break
    if (predicate(component)) return component
    stack.push(...component.components().models)
  }
  return undefined
}

function attribute(component: Component, name: string): string | undefined {
  const attrs = component.getAttributes() as Record<string, unknown>
  const value = attrs[name]
  return typeof value === "string" ? value : undefined
}

/** Kunci bagian terkunci dan lindungi pembungkus bagian yang disunting. */
function applyLocks(editor: Editor): void {
  const walk = (component: Component): void => {
    if (attribute(component, "data-locked")) {
      component.set({
        locked: true,
        removable: false,
        draggable: false,
        copyable: false,
        droppable: false,
      })
    }
    if (attribute(component, "data-region")) {
      component.set({ removable: false, draggable: false })
    }
    component.components().models.forEach(walk)
  }
  editor.getComponents().models.forEach(walk)
}

/** Ganti isi sebuah bagian pada kanvas. */
function replaceRegionContent(editor: Editor, region: string, html: string): void {
  const component = findComponent(
    editor,
    (candidate) => attribute(candidate, "data-region") === region,
  )
  if (!component) return
  component
    .components()
    .models.slice()
    .forEach((child) => child.remove())
  if (html.trim()) component.append(html)
}

/** Bagian yang memuat sebuah komponen, atau undefined bila di luar bagian. */
function ownerRegion(component: Component): string | undefined {
  let current: Component | undefined = component
  while (current) {
    const region = attribute(current, "data-region")
    if (region) return region
    if (attribute(current, "data-locked")) return undefined
    current = current.parent()
  }
  return undefined
}

/**
 * Komponen tempat sisipan diletakkan.
 *
 * Memakai komponen yang sedang dipilih kalau pilihan itu berada di bagian
 * yang dituju; selain itu sisipan masuk ke bagian yang dituju.
 */
function insertionTarget(editor: Editor, region: string): Component | undefined {
  const selected = editor.getSelected()
  if (selected && ownerRegion(selected) === region) return selected
  return findComponent(
    editor,
    (candidate) => attribute(candidate, "data-region") === region,
  )
}

interface GrapeTemplateEditorProps {
  versionId: string
  initialHtml: string
  initialMappings: TemplateMappings
  letterhead: Letterhead | null
}

export function GrapeTemplateEditor({
  versionId,
  initialHtml,
  initialMappings,
  letterhead,
}: GrapeTemplateEditorProps) {
  const [html, setHtml] = useState(initialHtml)
  const [mappings, setMappings] = useState<TemplateMappings>(initialMappings)
  const [tte, setTte] = useState<TteSettings>(() => readTteSettings(initialMappings))
  const [kendali, setKendali] = useState<DocControlSettings>(() =>
    readDocControlSettings(initialMappings),
  )
  const [tab, setTab] = useState("kanvas")
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  const editorRef = useRef<Editor | null>(null)
  const [canvasHost, setCanvasHost] = useState<HTMLDivElement | null>(null)
  // Sumber kebenaran draf: kanvas atau tab HTML. Menyimpan harus memakai
  // sumber yang terakhir disunting admin.
  const sourceRef = useRef<"canvas" | "html">("canvas")

  const updateVersion = useUpdateLetterTypeVersion()
  const previewPdf = usePreviewHtmlTemplatePdf()
  const pushToast = useFeedbackStore((state) => state.pushToast)

  const parts = useMemo(() => splitLetterTemplate(html), [html])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  // ---------------------------------------------------------------- kanvas

  useEffect(() => {
    if (!canvasHost) return
    // Panel bawaan GrapeJS (blok, gaya, struktur) tidak dipakai — sisipan
    // dan pengaturannya sendiri memakai panel di sisi kanan. Panel-panel itu
    // disembunyikan, bukan dibuang, supaya tidak interfere dengan kanvas.
    const hiddenPanels = document.createElement("div")
    hiddenPanels.style.display = "none"
    canvasHost.appendChild(hiddenPanels)

    const editor = grapesjs.init({
      container: canvasHost,
      height: "100%",
      storageManager: false,
      fromElement: false,
      canvas: { styles: [CANVAS_CSS] },
      styleManager: { appendTo: hiddenPanels },
      layerManager: { appendTo: hiddenPanels },
      blockManager: { appendTo: hiddenPanels },
    })
    editorRef.current = editor

    let initializing = true
    editor.setComponents(
      buildCanvasHtml(
        splitLetterTemplate(initialHtml),
        kopPreviewHtml(letterhead),
        docControlPreviewHtml(readDocControlSettings(initialMappings)),
      ),
    )
    applyLocks(editor)
    editor.on("change", () => {
      if (initializing) return
      sourceRef.current = "canvas"
      setHtml(assembleLetterTemplate(extractParts(editor.getHtml())))
    })
    initializing = false

    return () => {
      editor.destroy()
      editorRef.current = null
    }
  }, [canvasHost, letterhead])

  // Pemuatan ulang kanvas ketika admin menyunting lewat tab HTML.
  const reloadCanvas = useCallback(() => {
    const editor = editorRef.current
    if (!editor) return
    editor.setComponents(
      buildCanvasHtml(
        splitLetterTemplate(html),
        kopPreviewHtml(letterhead),
        docControlPreviewHtml(kendali),
      ),
    )
    applyLocks(editor)
    sourceRef.current = "canvas"
  }, [html, letterhead, kendali])

  const handleTabChange = (next: string) => {
    if (next === "kanvas") reloadCanvas()
    setTab(next)
  }

  // ---------------------------------------------------------------- sisip

  const insert = (markup: string, region = "body") => {
    const editor = editorRef.current
    if (!editor) return
    const target = insertionTarget(editor, region)
    if (!target) return
    target.append(markup)
    editor.runCommand("core:component-exit")
  }

  const insertVariable = (name: string) => insert(`{{ ${name} or '-' }}`)
  const insertSlot = (slot: string) => insert(tteToken(slot), "tte")

  const insertIsianTable = () =>
    insert(
      '<table class="field" width="100%" cellspacing="0" cellpadding="0">' +
        '<tr><td width="32%"><p style="margin:0">Nama</p></td>' +
        "<td><p style=\"margin:0\">: {{ applicant_name or '-' }}</p></td></tr>" +
        "</table>",
    )

  const insertTteBlock = () => {
    const slots = tte.slots.length ? tte.slots : ["pembimbing"]
    const columns = Math.max(1, Math.min(tte.columns, slots.length))
    const cells = slots
      .map(
        (slot) =>
          `<div class="tte-cell" style="padding:4pt">${tteToken(slot)}</div>`,
      )
      .join("")
    insert(
      `<div class="tte-region" style="display:grid;grid-template-columns:repeat(${columns},minmax(0,1fr));gap:12pt">${cells}</div>`,
      "tte",
    )
  }

  // ------------------------------------------------------- pengaturan TTE

  const updateTte = (next: Partial<TteSettings>) => {
    const merged = { ...tte, ...next }
    setTte(merged)
    setMappings((current) => writeTteSettings(current, merged))
  }

  const toggleSlot = (slot: string) => {
    const slots = tte.slots.includes(slot)
      ? tte.slots.filter((item) => item !== slot)
      : [...tte.slots, slot]
    updateTte({ slots })
    const editor = editorRef.current
    // Region yang masih otomatis ikut adjusts; region manual memakai markup
    // admin sendiri sehingga tokennya harus disunting di kanvas.
    const isAuto = /data-layout\s*=\s*["']auto["']/i.test(parts.tte)
    if (editor && isAuto) {
      replaceRegionContent(editor, "tte", defaultTteRegion(slots))
    }
  }

  // ------------------------------------------------- pengaturan kendali

  const updateKendali = (next: Partial<DocControlSettings>) => {
    const merged = { ...kendali, ...next }
    setKendali(merged)
    setMappings((current) => writeDocControlSettings(current, merged))
    const editor = editorRef.current
    if (!editor) return
    const component = findComponent(
      editor,
      (candidate) => attribute(candidate, "data-locked") === "doc-control",
    )
    if (!component) return
    component
      .components()
      .models.slice()
      .forEach((child) => child.remove())
    component.append(docControlPreviewHtml(merged))
    applyLocks(editor)
  }

  // ------------------------------------------------------------------ aksi

  /**
   * Template yang disimpan.
   *
   * Admin bisa menyunting lewat kanvas atau lewat tab HTML. Tab HTML
   * mengubah draf secara langsung, jadi draf itu yang dipakai; kanvas
   * dibaca ulang dari editor GrapeJS.
   */
  const currentTemplate = (): string => {
    if (sourceRef.current === "html") {
      return assembleLetterTemplate(splitLetterTemplate(html))
    }
    const editor = editorRef.current
    if (!editor) return assembleLetterTemplate(splitLetterTemplate(html))
    return assembleLetterTemplate(extractParts(editor.getHtml()))
  }

  const handleSave = async () => {
    try {
      await updateVersion.mutateAsync({
        id: versionId,
        payload: {
          html_template: currentTemplate(),
          template_mappings: mappings,
        },
      })
      pushToast({
        severity: "success",
        title: "Template tersimpan",
        message: "Template dipakai untuk semua surat dari versi ini.",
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
      const blob = await previewPdf.mutateAsync({
        versionId,
        htmlTemplate: currentTemplate(),
        templateMappings: mappings,
      })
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
      <Tabs value={tab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="kanvas">Kanvas</TabsTrigger>
          <TabsTrigger value="html">HTML</TabsTrigger>
        </TabsList>

        <TabsContent value="kanvas" className="pt-3">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div
              ref={setCanvasHost}
              className="letter-gjs-canvas overflow-hidden rounded-lg border"
              style={{
                height: 620,
                position: "relative",
                ["--gjs-left-width" as string]: "0%",
              }}
            />

            <aside className="space-y-4">
              <div className="rounded-lg border p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Sisipkan
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      insert('<h2 style="text-align:center">JUDUL SURAT</h2>')
                    }
                  >
                    Judul
                  </Button>
                  <Button size="sm" variant="outline" onClick={insertIsianTable}>
                    Tabel isian
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => insert("<p>Isi surat di sini.</p>")}
                  >
                    Paragraf
                  </Button>
                  <Button size="sm" variant="outline" onClick={insertTteBlock}>
                    Blok TTD
                  </Button>
                </div>
              </div>

              <div className="rounded-lg border p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Blok Tanda Tangan
                </p>

                <div className="space-y-2">
                  <div className="space-y-1">
                    <Label htmlFor="tte-display">Tata letak</Label>
                    <OptionSelect
                      id="tte-display"
                      value={tte.display}
                      onChange={(value) =>
                        updateTte({ display: value === "flex" ? "flex" : "grid" })
                      }
                      options={[
                        { value: "grid", label: "CSS grid" },
                        { value: "flex", label: "CSS flexbox" },
                      ]}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="tte-columns">Kolom</Label>
                      <Input
                        id="tte-columns"
                        type="number"
                        min={1}
                        max={4}
                        value={tte.columns}
                        onChange={(event) =>
                          updateTte({ columns: Number(event.target.value) || 1 })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="tte-per-row">Per baris</Label>
                      <Input
                        id="tte-per-row"
                        type="number"
                        min={1}
                        max={4}
                        value={tte.per_row}
                        onChange={(event) =>
                          updateTte({ per_row: Number(event.target.value) || 1 })
                        }
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="tte-place">Tempat</Label>
                      <Input
                        id="tte-place"
                        value={tte.place}
                        onChange={(event) =>
                          updateTte({ place: event.target.value })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="tte-date">Tanggal</Label>
                      <Input
                        id="tte-date"
                        placeholder="otomatis"
                        value={tte.date}
                        onChange={(event) => updateTte({ date: event.target.value })}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label>Slot penandatangan</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {TTE_SLOT_CATALOG.map((item) => {
                        const active = tte.slots.includes(item.slot)
                        return (
                          <button
                            key={item.slot}
                            type="button"
                            onClick={() => toggleSlot(item.slot)}
                          >
                            <Badge
                              variant={active ? "default" : "outline"}
                              className="cursor-pointer font-mono text-[11px]"
                            >
                              {item.slot}
                            </Badge>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {tte.slots.map((slot) => (
                    <div key={slot} className="space-y-1">
                      <Label htmlFor={`tte-label-${slot}`}>
                        Label {slot}
                      </Label>
                      <Input
                        id={`tte-label-${slot}`}
                        placeholder="Disetujui / Diajukan"
                        value={tte.labels[slot] ?? ""}
                        onChange={(event) =>
                          updateTte({
                            labels: { ...tte.labels, [slot]: event.target.value },
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Kendali Dokumen
                </p>
                <p className="mb-2 text-[11px] text-muted-foreground">
                  Bagian terkunci di kanvas — disunting lewat pengaturan ini.
                </p>
                <div className="space-y-2">
                  <div className="space-y-1">
                    <Label htmlFor="dc-title">Judul formulir</Label>
                    <Input
                      id="dc-title"
                      value={kendali.title}
                      onChange={(event) =>
                        updateKendali({ title: event.target.value })
                      }
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="dc-code">No. dokumen</Label>
                      <Input
                        id="dc-code"
                        value={kendali.doc_code}
                        onChange={(event) =>
                          updateKendali({ doc_code: event.target.value })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="dc-revision">Revisi</Label>
                      <Input
                        id="dc-revision"
                        value={kendali.revision}
                        onChange={(event) =>
                          updateKendali({ revision: event.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="dc-effective">Berlaku sejak</Label>
                      <Input
                        id="dc-effective"
                        value={kendali.effective_date}
                        onChange={(event) =>
                          updateKendali({ effective_date: event.target.value })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="dc-pages">Halaman</Label>
                      <Input
                        id="dc-pages"
                        value={kendali.pages}
                        onChange={(event) =>
                          updateKendali({ pages: event.target.value })
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>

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
                        variant="outline"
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
                  {TTE_SLOT_CATALOG.map((item) => (
                    <button
                      key={item.slot}
                      type="button"
                      onClick={() => insertSlot(item.slot)}
                    >
                      <Badge
                        variant="outline"
                        className="cursor-pointer font-mono text-[11px]"
                      >
                        {item.slot}
                      </Badge>
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Slot diisi QR, nama, dan NIP approver saat surat diterbitkan.
                </p>
              </div>
            </aside>
          </div>
        </TabsContent>

        <TabsContent value="html" className="pt-3">
          <Textarea
            value={html}
            onChange={(event) => {
              sourceRef.current = "html"
              setHtml(event.target.value)
            }}
            spellCheck={false}
            className="min-h-[52vh] resize-y font-mono text-[12px] leading-relaxed"
          />
          <p className="mt-2 text-[11px] text-muted-foreground">
            Penanda <code className="font-mono">{"<!--letterhead-->"}</code> dan{" "}
            <code className="font-mono">{"<!--doc-control-->"}</code> diisi server dari
            pengaturan — jangan disunting di sini.
          </p>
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
