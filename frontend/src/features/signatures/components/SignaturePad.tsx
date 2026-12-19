/**
 * @features/signatures/components/SignaturePad
 *
 * Pad gores tanda tangan. Pengguna menandatangani dengan tetikus atau
 * sentuhan layar; hasilnya diekspor sebagai PNG transparan lalu diunggah
 * sebagai profil tanda tangan dengan `source="drawn"`.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { Eraser, PenLine } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"

/** Warna dan lebar goresan, dalam piksel CSS. */
const STROKE_COLOR = "#0f172a"
const STROKE_WIDTH = 2.4
/** Rasio tinggi terhadap lebar area gores. */
const PAD_ASPECT = 0.38

export interface SignaturePadProps {
  /** Dipanggil saat pengguna menekan "Simpan Coretan". */
  onSave: (blob: Blob) => void
  /** Menonaktifkan kontrol saat sedang menyimpan. */
  disabled?: boolean
  className?: string
}

/**
 * Pad gores tanda tangan.
 *
 * Kanvas disimpan dalam piksel perangkat (device pixel ratio) lalu konteks
 * diskalakan, sehingga coretan tetap setebal sama di layar beresolusi
 * tinggi. Event pointer datang dalam koordinat CSS, jadi tidak perlu
 * dikonversi lagi setelah skala konteks diterapkan.
 */
export function SignaturePad({
  onSave,
  disabled = false,
  className,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawingRef = useRef(false)
  const lastPointRef = useRef<{ x: number; y: number } | null>(null)
  const [hasInk, setHasInk] = useState(false)

  /**
   * Samakan ukuran kanvas dengan ukuran elemennya.
   *
   * Mengubah `width`/`height` wipes isi kanvas, jadi coretan yang sudah ada
   * disalin ke kanvas bantu lebih dulu lalu dipaint ulang.
   */
  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ratio = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const width = Math.round(rect.width * ratio)
    const height = Math.round(rect.height * ratio)
    if (canvas.width === width && canvas.height === height) return

    let snapshot: HTMLCanvasElement | null = null
    if (canvas.width > 0 && canvas.height > 0) {
      snapshot = document.createElement("canvas")
      snapshot.width = canvas.width
      snapshot.height = canvas.height
      snapshot.getContext("2d")?.drawImage(canvas, 0, 0)
    }

    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.scale(ratio, ratio)
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    ctx.strokeStyle = STROKE_COLOR
    ctx.fillStyle = STROKE_COLOR
    ctx.lineWidth = STROKE_WIDTH
    if (snapshot) ctx.drawImage(snapshot, 0, 0, rect.width, rect.height)
  }, [])

  useEffect(() => {
    resizeCanvas()
    const canvas = canvasRef.current
    if (!canvas || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => resizeCanvas())
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [resizeCanvas])

  const toCanvasPoint = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current
      if (!canvas) return null
      const rect = canvas.getBoundingClientRect()
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    },
    [],
  )

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (disabled) return
      const canvas = canvasRef.current
      const ctx = canvas?.getContext("2d")
      const point = toCanvasPoint(event)
      if (!ctx || !point) return
      event.currentTarget.setPointerCapture(event.pointerId)
      drawingRef.current = true
      lastPointRef.current = point
      // Sentuhan singkat menghasilkan satu titik, bukan garis; titik itu
      // tetap harus meninggalkan jejak.
      ctx.beginPath()
      ctx.arc(point.x, point.y, STROKE_WIDTH / 2, 0, Math.PI * 2)
      ctx.fill()
      setHasInk(true)
    },
    [disabled, toCanvasPoint],
  )

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (!drawingRef.current || disabled) return
      const ctx = canvasRef.current?.getContext("2d")
      const point = toCanvasPoint(event)
      const last = lastPointRef.current
      if (!ctx || !point || !last) return
      ctx.beginPath()
      ctx.moveTo(last.x, last.y)
      ctx.lineTo(point.x, point.y)
      ctx.stroke()
      lastPointRef.current = point
      setHasInk(true)
    },
    [disabled, toCanvasPoint],
  )

  const endStroke = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return
    drawingRef.current = false
    lastPointRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }, [])

  const clear = useCallback(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setHasInk(false)
  }, [])

  const save = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.toBlob((blob) => {
      if (blob) onSave(blob)
    }, "image/png")
  }, [onSave])

  return (
    <div className={cn("space-y-3", className)}>
      <div className="relative rounded-lg border border-dashed bg-white">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
          style={{ aspectRatio: `1 / ${PAD_ASPECT}`, touchAction: "none" }}
          className="block w-full cursor-crosshair rounded-lg"
          aria-label="Area gores tanda tangan"
        />
        {!hasInk && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <PenLine className="h-4 w-4" />
              Tanda tangani di sini dengan tetikus atau sentuhan
            </p>
          </div>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={clear}
          disabled={disabled || !hasInk}
        >
          <Eraser className="h-4 w-4" />
          Bersihkan
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={save}
          disabled={disabled || !hasInk}
        >
          <PenLine className="h-4 w-4" />
          Simpan Coretan
        </Button>
      </div>
    </div>
  )
}
