import { useEffect } from "react"
import { useParams } from "react-router-dom"
import { Loader2 } from "lucide-react"
import { API_BASE_URL } from "@/core/api/client"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

/**
 * Halaman penerima tautan berbagi.
 *
 * Backend membuat tautan berbagi dalam bentuk `{FRONTEND_BASE_URL}/s/{token}`.
 * Halaman ini meneruskan pengguna ke endpoint publik yang memverifikasi token
 * lalu mengarahkan (302) ke URL unduhan berumur pendek.
 */
export default function StorageShareLinkPage() {
  useDocumentTitle("Tautan Berbagi")
  const { token } = useParams<{ token: string }>()

  useEffect(() => {
    if (!token) return
    window.location.replace(`${API_BASE_URL}/public/storage/shares/${token}`)
  }, [token])

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      <p className="text-sm text-muted-foreground">
        Memverifikasi tautan dan menyiapkan berkas…
      </p>
      <p className="max-w-sm text-xs text-muted-foreground">
        Jika tautan sudah kedaluwarsa atau dicabut, halaman ini tidak dapat
        mengunduh berkas.
      </p>
    </div>
  )
}
