/**
 * @features/letters/components/TemplateDesigner
 *
 * Desainer template surat berbasis drag-and-drop.
 *
 * Kanvas menampilkan halaman A4 (atau ukuran lain) dengan ukuran asli dalam
 * satuan titik. Setiap elemen adalah *floating frame* pada dokumen Word,
 * sehingga posisi yang digambar di sini sama persis dengan hasil render
 * PDF template tersebut.
 */

import { useCallback, useMemo, useRef, useState } from "react"
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Image as ImageIcon,
  Italic,
  Minus,
  PenLine,
  Plus,
  Save,
  SeparatorVertical,
  Square,
  Trash2,
  Type,
  Underline,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import { Textarea } from "@/components/ui/textarea"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { normalizeApiError } from "@/core/api/errorHandler"
import { useStoragePreviewUrls, useUploadStorageObject } from "@/features/storage/api/useStorage"
import {
  useSaveLetterLayout,
  type LetterLayout,
  type LetterLayoutElement,
  type LetterLayoutElementType,
} from "@/features/letters/api/useLetters"
import { cn } from "@/lib/utils"

const PAGE_SIZES: { value: LetterLayout["page"]["size"]; label: string }[] = [
  { value: "A4", label: "A4" },
  { value: "LETTER", label: "Letter" },
  { value: "LEGAL", label: "Legal" },
  { value: "F4", label: "Folio" },
]

const FONT_OPTIONS = [
  "Times New Roman",
  "Arial",
  "Helvetica",
  "Verdana",
  "Georgia",
  "Tahoma",
  "Calibri",
  "Courier New",
]

const SIGNATURE_SLOTS = [
  { value: "dosen", label: "TTD Dosen" },
  { value: "kalab", label: "TTD Kalab" },
]

const ZOOM_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5]

function elementDefaults(
  type: LetterLayoutElementType,
  page: LetterLayout["page"],
  pageWidth: number,
): LetterLayoutElement {
  const id = `el_${Math.random().toString(36).slice(2, 10)}`
  const base = {
    id,
    type,
    x: 56,
    y: 56,
    width: 240,
    height: 18,
    text: "",
    placeholder: "",
    slot: "",
    objectId: "",
    fontSize: 11,
    bold: false,
    italic: false,
    underline: false,
    align: "left" as const,
    fontFamily: "Times New Roman",
    color: "000000",
  }
  if (type === "text") {
    return { ...base, text: "Teks baru", width: Math.min(320, pageWidth - 112) }
  }
  if (type === "placeholder") {
    return { ...base, placeholder: "Nama Lengkap", height: 18 }
  }
  if (type === "image") {
    return { ...base, width: 90, height: 45, x: 56, y: 20 }
  }
  if (type === "signature") {
    return { ...base, slot: "dosen", width: 180, height: 70, x: pageWidth - 236, y: 620 }
  }
  if (type === "vline") {
    return { ...base, width: 2, height: 120, x: 56, y: 100 }
  }
  return { ...base, width: Math.min(360, pageWidth - 112), height: 4, y: 100, type: "line" }
}

interface TemplateDesignerProps {
  layout: LetterLayout
  onLayoutChange: (layout: LetterLayout) => void
  readOnly?: boolean
}

export function TemplateDesigner({
  layout,
  onLayoutChange,
  readOnly = false,
}: TemplateDesignerProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [zoom, setZoom] = useState(0.75)
  const [snap, setSnap] = useState(true)
  const dragRef = useRef<
    | {
        id: string
        mode: "move" | "resize"
        pointerX: number
        pointerY: number
        originX: number
        originY: number
        originW: number
        originH: number
      }
    | null
  >(null)

  const page = layout.page
  const pageWidth = layout.pageWidth || 595.28
  const pageHeight = layout.pageHeight || 841.89

  const imageIds = useMemo(
    () =>
      layout.elements
        .filter((el) => el.type === "image" && el.objectId)
        .map((el) => el.objectId),
    [layout.elements],
  )
  const previewUrls = useStoragePreviewUrls(imageIds)

  const selected = layout.elements.find((el) => el.id === selectedId) ?? null

  const updateElement = useCallback(
    (id: string, patch: Partial<LetterLayoutElement>) => {
      onLayoutChange({
        ...layout,
        elements: layout.elements.map((el) =>
          el.id === id ? { ...el, ...patch } : el,
        ),
      })
    },
    [layout, onLayoutChange],
  )

  const addElement = useCallback(
    (type: LetterLayoutElementType) => {
      const element = elementDefaults(type, page, pageWidth)
      onLayoutChange({ ...layout, elements: [...layout.elements, element] })
      setSelectedId(element.id)
    },
    [layout, onLayoutChange, page, pageWidth],
  )

  const removeElement = useCallback(
    (id: string) => {
      onLayoutChange({
        ...layout,
        elements: layout.elements.filter((el) => el.id !== id),
      })
      setSelectedId((current) => (current === id ? null : current))
    },
    [layout, onLayoutChange],
  )

  const duplicateElement = useCallback(
    (id: string) => {
      const source = layout.elements.find((el) => el.id === id)
      if (!source) return
      const copy: LetterLayoutElement = {
        ...source,
        id: `el_${Math.random().toString(36).slice(2, 10)}`,
        x: Math.min(source.x + 12, pageWidth - source.width),
        y: Math.min(source.y + 12, pageHeight - source.height),
      }
      onLayoutChange({ ...layout, elements: [...layout.elements, copy] })
      setSelectedId(copy.id)
    },
    [layout, onLayoutChange, pageHeight, pageWidth],
  )

  const onPointerMove = useCallback(
    (event: React.PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return
      const dx = (event.clientX - drag.pointerX) / zoom
      const dy = (event.clientY - drag.pointerY) / zoom
      const step = snap ? 5 : 1
      const round = (value: number) => Math.round(value / step) * step

      if (drag.mode === "move") {
        const x = Math.min(Math.max(0, round(drag.originX + dx)), pageWidth - 8)
        const y = Math.min(Math.max(0, round(drag.originY + dy)), pageHeight - 8)
        updateElement(drag.id, { x, y })
      } else {
        const width = Math.min(
          Math.max(20, round(drag.originW + dx)),
          pageWidth - drag.originX,
        )
        const height = Math.min(
          Math.max(8, round(drag.originH + dy)),
          pageHeight - drag.originY,
        )
        updateElement(drag.id, { width, height })
      }
    },
    [pageHeight, pageWidth, snap, updateElement, zoom],
  )

  const stopDrag = useCallback(() => {
    dragRef.current = null
  }, [])

  const startDrag = useCallback(
    (
      event: React.PointerEvent<HTMLElement>,
      element: LetterLayoutElement,
      mode: "move" | "resize",
    ) => {
      if (readOnly) return
      event.stopPropagation()
      event.currentTarget.setPointerCapture(event.pointerId)
      setSelectedId(element.id)
      dragRef.current = {
        id: element.id,
        mode,
        pointerX: event.clientX,
        pointerY: event.clientY,
        originX: element.x,
        originY: element.y,
        originW: element.width,
        originH: element.height,
      }
    },
    [readOnly],
  )

  const updatePage = useCallback(
    (patch: Partial<LetterLayout["page"]>) => {
      onLayoutChange({ ...layout, page: { ...page, ...patch } })
    },
    [layout, onLayoutChange, page],
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
      {/* ------------------------------------------------ panel kiri */}
      <div className="w-full shrink-0 space-y-4 lg:w-60">
        <div className="rounded-lg border p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Tambah Elemen
          </p>
          <div className="grid grid-cols-2 gap-2">
            <DesignerButton
              icon={<Type className="h-4 w-4" />}
              label="Teks"
              disabled={readOnly}
              onClick={() => addElement("text")}
            />
            <DesignerButton
              icon={<PenLine className="h-4 w-4" />}
              label="Placeholder"
              disabled={readOnly}
              onClick={() => addElement("placeholder")}
            />
            <DesignerButton
              icon={<ImageIcon className="h-4 w-4" />}
              label="Gambar"
              disabled={readOnly}
              onClick={() => addElement("image")}
            />
            <DesignerButton
              icon={<Square className="h-4 w-4" />}
              label="Tanda Tangan"
              disabled={readOnly}
              onClick={() => addElement("signature")}
            />
            <DesignerButton
              icon={<Minus className="h-4 w-4" />}
              label="Garis"
              disabled={readOnly}
              onClick={() => addElement("line")}
            />
            <DesignerButton
              icon={<SeparatorVertical className="h-4 w-4" />}
              label="Garis Vertikal"
              disabled={readOnly}
              onClick={() => addElement("vline")}
            />
          </div>
        </div>

        <div className="rounded-lg border p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Halaman
          </p>
          <div className="space-y-2.5">
            <div className="space-y-1">
              <Label htmlFor="designer-page-size">Ukuran</Label>
              <OptionSelect
                id="designer-page-size"
                value={page.size}
                disabled={readOnly}
                onChange={(value) => {
                  const size = value as LetterLayout["page"]["size"]
                  const landscape = page.orientation === "landscape"
                  const dims: Record<string, [number, number]> = {
                    A4: [595.28, 841.89],
                    LETTER: [612, 792],
                    LEGAL: [612, 1008],
                    F4: [595.28, 935.43],
                  }
                  const [w, h] = dims[size] ?? dims.A4
                  onLayoutChange({
                    ...layout,
                    page: { ...page, size },
                    pageWidth: landscape ? h : w,
                    pageHeight: landscape ? w : h,
                  })
                }}
                options={PAGE_SIZES}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="designer-orientation">Orientasi</Label>
              <OptionSelect
                id="designer-orientation"
                value={page.orientation}
                disabled={readOnly}
                onChange={(value) => {
                  const orientation = value as "portrait" | "landscape"
                  const landscape = orientation === "landscape"
                  onLayoutChange({
                    ...layout,
                    page: { ...page, orientation },
                    pageWidth: landscape ? pageHeight : pageWidth,
                    pageHeight: landscape ? pageWidth : pageHeight,
                  })
                }}
                options={[
                  { value: "portrait", label: "Tegak" },
                  { value: "landscape", label: "Mendatar" },
                ]}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <MarginField
                id="designer-margin-top"
                label="Atas"
                value={page.marginTop}
                disabled={readOnly}
                onChange={(value) => updatePage({ marginTop: value })}
              />
              <MarginField
                id="designer-margin-bottom"
                label="Bawah"
                value={page.marginBottom}
                disabled={readOnly}
                onChange={(value) => updatePage({ marginBottom: value })}
              />
              <MarginField
                id="designer-margin-left"
                label="Kiri"
                value={page.marginLeft}
                disabled={readOnly}
                onChange={(value) => updatePage({ marginLeft: value })}
              />
              <MarginField
                id="designer-margin-right"
                label="Kanan"
                value={page.marginRight}
                disabled={readOnly}
                onChange={(value) => updatePage({ marginRight: value })}
              />
            </div>
          </div>
        </div>

        <div className="rounded-lg border p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Zoom
          </p>
          <div className="flex flex-wrap items-center gap-1">
            {ZOOM_OPTIONS.map((value) => (
              <Button
                key={value}
                size="sm"
                variant={zoom === value ? "default" : "outline"}
                className="h-7 px-2 text-xs"
                onClick={() => setZoom(value)}
              >
                {Math.round(value * 100)}%
              </Button>
            ))}
            <Button
              size="sm"
              variant={snap ? "default" : "outline"}
              className="h-7 px-2 text-xs"
              onClick={() => setSnap((value) => !value)}
            >
              Snap 5pt
            </Button>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------ kanvas */}
      <div className="min-h-0 min-w-0 flex-1 overflow-auto rounded-lg border bg-muted/30 p-4">
        <div
          className="relative mx-auto bg-white shadow-md"
          style={{
            width: pageWidth * zoom,
            height: pageHeight * zoom,
          }}
          onPointerDown={() => setSelectedId(null)}
        >
          {/* area margin */}
          <div
            className="pointer-events-none absolute border border-dashed border-slate-300"
            style={{
              left: page.marginLeft * zoom,
              top: page.marginTop * zoom,
              right: page.marginRight * zoom,
              bottom: page.marginBottom * zoom,
            }}
          />
          {layout.elements.map((element) => (
            <DesignerElement
              key={element.id}
              element={element}
              zoom={zoom}
              selected={element.id === selectedId}
              readOnly={readOnly}
              imageUrl={element.objectId ? previewUrls.get(element.objectId) : undefined}
              onPointerDown={startDrag}
              onPointerMove={onPointerMove}
              onPointerUp={stopDrag}
            />
          ))}
        </div>
      </div>

      {/* ------------------------------------------------ panel kanan */}
      <div className="w-full shrink-0 space-y-3 lg:w-72">
        <ElementProperties
          element={selected}
          readOnly={readOnly}
          onChange={(patch) => selected && updateElement(selected.id, patch)}
          onRemove={() => selected && removeElement(selected.id)}
          onDuplicate={() => selected && duplicateElement(selected.id)}
        />
      </div>
    </div>
  )
}

// ------------------------------------------------------------- sub-komponen

function DesignerButton({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
    >
      {icon}
      {label}
    </button>
  )
}

function MarginField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string
  label: string
  value: number
  onChange: (value: number) => void
  disabled?: boolean
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        min={0}
        max={200}
        step={1}
        disabled={disabled}
        className="h-8 text-xs"
        value={Math.round(value)}
        onChange={(event) => onChange(Number(event.target.value) || 0)}
      />
    </div>
  )
}

function DesignerElement({
  element,
  zoom,
  selected,
  readOnly,
  imageUrl,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: {
  element: LetterLayoutElement
  zoom: number
  selected: boolean
  readOnly: boolean
  imageUrl?: string
  onPointerDown: (
    event: React.PointerEvent<HTMLElement>,
    element: LetterLayoutElement,
    mode: "move" | "resize",
  ) => void
  onPointerMove: (event: React.PointerEvent) => void
  onPointerUp: () => void
}) {
  const style: React.CSSProperties = {
    position: "absolute",
    left: element.x * zoom,
    top: element.y * zoom,
    width: element.width * zoom,
    minHeight: element.height * zoom,
    fontFamily: element.fontFamily,
    fontSize: element.fontSize * zoom,
    fontWeight: element.bold ? 700 : 400,
    fontStyle: element.italic ? "italic" : "normal",
    textDecoration: element.underline ? "underline" : "none",
    color: `#${element.color}`,
    textAlign: element.align,
    lineHeight: 1.15,
  }

  const content = (() => {
    if (element.type === "image") {
      return imageUrl ? (
        <img
          src={imageUrl}
          alt="Gambar template"
          className="h-auto w-full object-contain"
          draggable={false}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center border border-dashed border-slate-400 text-[10px] text-slate-500">
          {element.objectId ? "Gambar" : "Pilih gambar"}
        </div>
      )
    }
    if (element.type === "line") {
      return (
        <div
          className="w-full"
          style={{ borderTop: `1px solid #${element.color}` }}
        />
      )
    }
    if (element.type === "vline") {
      return (
        <div
          className="h-full"
          style={{ borderLeft: `1px solid #${element.color}` }}
        />
      )
    }
    if (element.type === "placeholder") {
      return (
        <span className="rounded bg-sky-100 px-0.5 text-sky-800">
          &lt;&lt;{element.placeholder || "…"}&gt;&gt;
        </span>
      )
    }
    if (element.type === "signature") {
      const label =
        SIGNATURE_SLOTS.find((slot) => slot.value === element.slot)?.label ??
        "TTD Dosen"
      return (
        <span className="rounded bg-amber-100 px-0.5 text-amber-900">
          &lt;&lt;{label}&gt;&gt;
        </span>
      )
    }
    return <span className="whitespace-pre-wrap">{element.text}</span>
  })()

  return (
    <div
      className={cn(
        "group absolute cursor-move touch-none select-none",
        selected && "outline-2 outline-offset-1 outline-sky-600",
      )}
      style={style}
      onPointerDown={(event) => onPointerDown(event, element, "move")}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {content}
      {selected && !readOnly ? (
        <span
          className="absolute -bottom-1.5 -right-1.5 h-3 w-3 cursor-nwse-resize rounded-sm border border-white bg-sky-600"
          onPointerDown={(event) => onPointerDown(event, element, "resize")}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      ) : null}
    </div>
  )
}

function ElementProperties({
  element,
  readOnly,
  onChange,
  onRemove,
  onDuplicate,
}: {
  element: LetterLayoutElement | null
  readOnly: boolean
  onChange: (patch: Partial<LetterLayoutElement>) => void
  onRemove: () => void
  onDuplicate: () => void
}) {
  const uploadObject = useUploadStorageObject()
  const pushToast = useFeedbackStore((state) => state.pushToast)

  if (!element) {
    return (
      <div className="rounded-lg border p-4 text-sm text-muted-foreground">
        Pilih elemen di kanvas untuk mengubah propertinya.
      </div>
    )
  }

  const handleUpload = async (file: File) => {
    try {
      const uploaded = await uploadObject.mutateAsync({
        file,
        assetCategory: "logo",
      })
      onChange({ objectId: uploaded.id })
      pushToast({
        severity: "success",
        title: "Gambar diunggah",
        message: "Gambar berhasil ditambahkan ke template.",
      })
    } catch (error) {
      pushToast({
        severity: "error",
        title: "Gagal mengunggah gambar",
        message: normalizeApiError(error).message,
      })
    }
  }

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Properti Elemen
        </p>
        <div className="flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            title="Duplikat elemen"
            aria-label="Duplikat elemen"
            disabled={readOnly}
            onClick={onDuplicate}
          >
            <Plus className="h-4 w-4" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            title="Hapus elemen"
            aria-label="Hapus elemen"
            disabled={readOnly}
            onClick={onRemove}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <NumberField
          id="el-x"
          label="X (pt)"
          value={element.x}
          disabled={readOnly}
          onChange={(value) => onChange({ x: value })}
        />
        <NumberField
          id="el-y"
          label="Y (pt)"
          value={element.y}
          disabled={readOnly}
          onChange={(value) => onChange({ y: value })}
        />
        <NumberField
          id="el-w"
          label="Lebar (pt)"
          value={element.width}
          disabled={readOnly}
          onChange={(value) => onChange({ width: value })}
        />
        <NumberField
          id="el-h"
          label="Tinggi (pt)"
          value={element.height}
          disabled={readOnly}
          onChange={(value) => onChange({ height: value })}
        />
      </div>

      {element.type === "text" ? (
        <div className="space-y-1.5">
          <Label htmlFor="el-text">Teks</Label>
          <Textarea
            id="el-text"
            rows={4}
            disabled={readOnly}
            value={element.text}
            onChange={(event) => onChange({ text: event.target.value })}
          />
        </div>
      ) : null}

      {element.type === "placeholder" ? (
        <div className="space-y-1.5">
          <Label htmlFor="el-placeholder">Nama Placeholder</Label>
          <Input
            id="el-placeholder"
            disabled={readOnly}
            placeholder="Nama Lengkap"
            value={element.placeholder}
            onChange={(event) => onChange({ placeholder: event.target.value })}
          />
          <p className="text-[11px] text-muted-foreground">
            Dipakai sebagai &lt;&lt;Nama Placeholder&gt;&gt; pada dokumen.
          </p>
        </div>
      ) : null}

      {element.type === "signature" ? (
        <div className="space-y-1.5">
          <Label htmlFor="el-slot">Slot Tanda Tangan</Label>
          <OptionSelect
            id="el-slot"
            value={element.slot || "dosen"}
            disabled={readOnly}
            onChange={(value) => onChange({ slot: value })}
            options={SIGNATURE_SLOTS}
          />
        </div>
      ) : null}

      {element.type === "image" ? (
        <div className="space-y-1.5">
          <Label htmlFor="el-image">Berkas Gambar</Label>
          <Input
            id="el-image"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={readOnly || uploadObject.isPending}
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void handleUpload(file)
              event.target.value = ""
            }}
          />
          {element.objectId ? (
            <p className="truncate text-[11px] text-muted-foreground">
              Objek storage: {element.objectId}
            </p>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Belum ada gambar. Unggah berkas untuk memakai logo atau kop.
            </p>
          )}
        </div>
      ) : null}

      {element.type !== "image" && element.type !== "line" && element.type !== "vline" ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              id="el-font-size"
              label="Ukuran Font (pt)"
              value={element.fontSize}
              disabled={readOnly}
              step={0.5}
              onChange={(value) => onChange({ fontSize: value })}
            />
            <div className="space-y-1">
              <Label htmlFor="el-font">Font</Label>
              <OptionSelect
                id="el-font"
                value={element.fontFamily}
                disabled={readOnly}
                onChange={(value) => onChange({ fontFamily: value })}
                options={FONT_OPTIONS.map((font) => ({ value: font, label: font }))}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <Button
              size="icon-sm"
              variant={element.bold ? "default" : "outline"}
              title="Tebal"
              aria-label="Tebal"
              disabled={readOnly}
              onClick={() => onChange({ bold: !element.bold })}
            >
              <Bold className="h-4 w-4" />
            </Button>
            <Button
              size="icon-sm"
              variant={element.italic ? "default" : "outline"}
              title="Miring"
              aria-label="Miring"
              disabled={readOnly}
              onClick={() => onChange({ italic: !element.italic })}
            >
              <Italic className="h-4 w-4" />
            </Button>
            <Button
              size="icon-sm"
              variant={element.underline ? "default" : "outline"}
              title="Garis bawah"
              aria-label="Garis bawah"
              disabled={readOnly}
              onClick={() => onChange({ underline: !element.underline })}
            >
              <Underline className="h-4 w-4" />
            </Button>
            <div className="mx-1 h-5 w-px bg-border" />
            {[
              { value: "left", icon: <AlignLeft className="h-4 w-4" /> },
              { value: "center", icon: <AlignCenter className="h-4 w-4" /> },
              { value: "right", icon: <AlignRight className="h-4 w-4" /> },
              { value: "justify", icon: <AlignJustify className="h-4 w-4" /> },
            ].map((option) => (
              <Button
                key={option.value}
                size="icon-sm"
                variant={element.align === option.value ? "default" : "outline"}
                title={`Rata ${option.value}`}
                aria-label={`Rata ${option.value}`}
                disabled={readOnly}
                onClick={() =>
                  onChange({ align: option.value as LetterLayoutElement["align"] })
                }
              >
                {option.icon}
              </Button>
            ))}
          </div>

          <div className="space-y-1">
            <Label htmlFor="el-color">Warna Teks</Label>
            <Input
              id="el-color"
              type="color"
              disabled={readOnly}
              className="h-8 w-full cursor-pointer p-1"
              value={`#${element.color}`}
              onChange={(event) =>
                onChange({ color: event.target.value.replace("#", "").toUpperCase() })
              }
            />
          </div>
        </>
      ) : null}
    </div>
  )
}

function NumberField({
  id,
  label,
  value,
  onChange,
  step = 1,
  disabled,
}: {
  id: string
  label: string
  value: number
  onChange: (value: number) => void
  step?: number
  disabled?: boolean
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        step={step}
        disabled={disabled}
        className="h-8 text-xs"
        value={Math.round(value * 100) / 100}
        onChange={(event) => onChange(Number(event.target.value) || 0)}
      />
    </div>
  )
}

/** Tombol simpan layout; dipakai oleh dialog induk. */
export function SaveLayoutButton({
  versionId,
  layout,
  onSaved,
}: {
  versionId: string
  layout: LetterLayout
  onSaved?: () => void
}) {
  const saveLayout = useSaveLetterLayout()
  const pushToast = useFeedbackStore((state) => state.pushToast)

  return (
    <Button
      size="sm"
      disabled={saveLayout.isPending}
      onClick={async () => {
        try {
          await saveLayout.mutateAsync({ versionId, layout })
          pushToast({
            severity: "success",
            title: "Template tersimpan",
            message: "Layout berhasil disimpan dan template DOCX dibuat ulang.",
          })
          onSaved?.()
        } catch (error) {
          pushToast({
            severity: "error",
            title: "Gagal menyimpan template",
            message: normalizeApiError(error).message,
          })
        }
      }}
    >
      <Save className="h-4 w-4" />
      Simpan Template
    </Button>
  )
}
