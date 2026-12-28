import { useEffect, useRef, useState } from "react"
import { cn } from "cn"
import { useStorageDownloadUrl, type StorageObject } from "@/features/storage/api/useStorage"

/**
 * Thumbnail gambar untuk berkas privat/restricted.
 * URL diminta hanya saat thumbnail masuk layar (lazy), agar daftar panjang tidak
 * memicu banyak request sekaligus.
 */
export function StorageThumb({ obj, className }: { obj: StorageObject; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [src, setSrc] = useState<string | null>(obj.public_url ?? null)
  const [failed, setFailed] = useState(false)
  const downloadUrl = useStorageDownloadUrl()

  // Tandai visible saat masuk viewport.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true)
          io.disconnect()
        }
      },
      { rootMargin: "120px" },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Minta URL inline saat terlihat. Tidak dimasukkan ke dependency agar tidak loop.
  useEffect(() => {
    if (!visible || src || failed) return
    downloadUrl
      .mutateAsync({ objectId: obj.id, disposition: "inline" })
      .then((r) => setSrc(r.url))
      .catch(() => setFailed(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, src, failed, obj.id])

  return (
    <div
      ref={ref}
      className={cn(
        "overflow-hidden rounded bg-muted",
        className ?? "h-9 w-9 shrink-0",
      )}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={obj.filename}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-[10px] font-medium uppercase text-muted-foreground">
          {obj.filename.split(".").pop()?.slice(0, 4) ?? "?"}
        </div>
      )}
    </div>
  )
}