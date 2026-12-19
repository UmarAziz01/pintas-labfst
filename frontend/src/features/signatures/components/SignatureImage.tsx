/**
 * @features/signatures/components/SignatureImage
 *
 * Menampilkan gambar tanda tangan (PNG berwatermark) dari backend.
 */

import { Loader2 } from "lucide-react"
import { cn } from "cn"
import { useSignatureImageUrl } from "@/features/signatures/api/useSignatures"

export function SignatureImage({
  profileId,
  alt,
  className,
}: {
  profileId: string | null
  alt: string
  className?: string
}) {
  const imageQ = useSignatureImageUrl(profileId)

  if (!profileId) {
    return (
      <div
        className={cn(
          "flex items-center justify-center text-xs text-muted-foreground",
          className,
        )}
      >
        —
      </div>
    )
  }

  if (imageQ.isLoading) {
    return (
      <div className={cn("flex items-center justify-center", className)}>
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!imageQ.data) {
    return (
      <div
        className={cn(
          "flex items-center justify-center text-xs text-muted-foreground",
          className,
        )}
      >
        Gagal memuat
      </div>
    )
  }

  return <img src={imageQ.data} alt={alt} className={className} />
}
