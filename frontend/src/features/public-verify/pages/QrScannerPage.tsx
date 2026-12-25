import { useCallback, useEffect, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import jsQR from "jsqr"
import { Camera, CameraOff, Keyboard, ShieldCheck, ArrowLeft } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { extractQrToken } from "@/features/public-verify/api/usePublicVerify"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

type CameraState = "idle" | "starting" | "scanning" | "denied" | "unsupported"

export default function QrScannerPage() {
  useDocumentTitle("Cek Surat QR")
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [manualToken, setManualToken] = useState("")
  const [cameraState, setCameraState] = useState<CameraState>("idle")
  const [cameraError, setCameraError] = useState("")

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const frameRef = useRef<number | null>(null)
  const handledRef = useRef(false)

  const goToResult = useCallback(
    (raw: string) => {
      const token = extractQrToken(raw)
      if (!token) return
      handledRef.current = true
      navigate(`/verify/${encodeURIComponent(token)}`)
    },
    [navigate],
  )

  // URL `?token=...` langsung membuka hasil verifikasi tanpa perlu memindai.
  useEffect(() => {
    const token = searchParams.get("token")
    if (token) goToResult(token)
  }, [searchParams, goToResult])

  const stopCamera = useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current)
      frameRef.current = null
    }
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  useEffect(() => stopCamera, [stopCamera])

  const startCamera = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraState("unsupported")
      setCameraError("Browser ini tidak mendukung akses kamera. Gunakan input token manual.")
      return
    }
    setCameraState("starting")
    setCameraError("")
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      })
      streamRef.current = stream
      const video = videoRef.current
      if (!video) return
      video.srcObject = stream
      await video.play()
      setCameraState("scanning")

      const canvas = canvasRef.current
      const context = canvas?.getContext("2d", { willReadFrequently: true })
      if (!canvas || !context) return

      const tick = () => {
        if (handledRef.current) return
        if (video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          context.drawImage(video, 0, 0, canvas.width, canvas.height)
          const image = context.getImageData(0, 0, canvas.width, canvas.height)
          const result = jsQR(image.data, image.width, image.height, {
            inversionAttempts: "attemptBoth",
          })
          if (result?.data) {
            goToResult(result.data)
            return
          }
        }
        frameRef.current = requestAnimationFrame(tick)
      }
      frameRef.current = requestAnimationFrame(tick)
    } catch (error) {
      const name = error instanceof Error ? error.name : ""
      if (name === "NotAllowedError" || name === "SecurityError") {
        setCameraState("denied")
        setCameraError("Izin kamera ditolak. Izinkan akses kamera atau gunakan input token manual.")
      } else {
        setCameraState("idle")
        setCameraError("Kamera tidak dapat dibuka. Gunakan input token manual di bawah.")
      }
    }
  }, [goToResult])

  const handleManualSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    goToResult(manualToken)
  }

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 p-6 md:p-10 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2 text-primary">
          <ShieldCheck className="h-5 w-5" />
          <span className="text-xs font-semibold uppercase tracking-wider">
            Pintas QR Verification
          </span>
        </div>
        <Button variant="outline" size="sm" render={<a href="/" />}>
          <ArrowLeft className="h-4 w-4 mr-1.5" /> Kembali ke Halaman Utama
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pindai QR pada Surat</CardTitle>
          <CardDescription>
            Arahkan kamera ke kode QR yang tercetak pada surat. Kamera hanya dipakai di
            perangkat ini dan tidak diunggah ke server.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative overflow-hidden rounded-lg border bg-zinc-950">
            <video
              ref={videoRef}
              className="aspect-video w-full object-cover"
              muted
              playsInline
            />
            {cameraState !== "scanning" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-zinc-950/90 p-6 text-center">
                {cameraState === "starting" ? (
                  <p className="text-sm text-zinc-300">Menyiapkan kamera...</p>
                ) : (
                  <>
                    <CameraOff className="h-8 w-8 text-zinc-400" />
                    <p className="text-sm text-zinc-300">
                      {cameraError || "Kamera belum aktif."}
                    </p>
                    <Button size="sm" onClick={() => void startCamera()}>
                      <Camera className="h-4 w-4 mr-1.5" /> Aktifkan Kamera
                    </Button>
                  </>
                )}
              </div>
            )}
            {cameraState === "scanning" && (
              <div className="pointer-events-none absolute inset-8 rounded-lg border-2 border-white/80" />
            )}
          </div>
          <canvas ref={canvasRef} className="hidden" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Masukkan Token Manual</CardTitle>
          <CardDescription>
            Token tercetak pada QR surat, contoh: GyvgCVPZr3Pg5yqFx5GWZOz25dCxW4M8
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-3" onSubmit={handleManualSubmit}>
            <div className="space-y-1.5">
              <Label htmlFor="qr-token">Token QR</Label>
              <div className="flex gap-2">
                <Input
                  id="qr-token"
                  value={manualToken}
                  onChange={(e) => setManualToken(e.target.value)}
                  placeholder="Tempel token atau URL verify di sini"
                  autoComplete="off"
                  spellCheck={false}
                />
                <Button type="submit" disabled={!manualToken.trim()}>
                  <Keyboard className="h-4 w-4 mr-1.5" /> Verifikasi
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
