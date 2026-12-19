/**
 * @features/signatures/components/SignatureDrawDialog
 *
 * Popup untuk menggores tanda tangan. Pad dipindah ke dialog supaya area
 * gores bisa jauh lebih lebar daripada kolom profil di halaman.
 */

import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { normalizeApiError } from "@/core/api/errorHandler"
import { SignaturePad } from "./SignaturePad"

export interface SignatureDrawDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Dipanggil saat coretan siap disimpan sebagai berkas PNG. */
  onSave: (blob: Blob) => void | Promise<void>
  /** Label yang akan dipakai untuk profil baru. */
  label: string
  pending?: boolean
}

export function SignatureDrawDialog({
  open,
  onOpenChange,
  onSave,
  label,
  pending = false,
}: SignatureDrawDialogProps) {
  // Pad dikosongkan tiap kali dialog dibuka, jadi coretan lama tidak ikut
  // tersimpan tanpa sengaja.
  const [padKey, setPadKey] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setPadKey((k) => k + 1)
      setError(null)
    }
    onOpenChange(next)
  }

  const handleSave = async (blob: Blob) => {
    try {
      await onSave(blob)
      handleOpenChange(false)
    } catch (err) {
      // Simpanan gagal: coretan tetap ditampilkan agar bisa dicoba lagi.
      const { message } = normalizeApiError(err)
      setError(message)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Gores Tanda Tangan</DialogTitle>
          <DialogDescription>
            Tanda tangani di area bawah memakai tetikus atau sentuhan layar.
            {label ? ` Disimpan sebagai "${label}".` : ""}
          </DialogDescription>
        </DialogHeader>
        <SignaturePad
          key={padKey}
          disabled={pending}
          onSave={(blob) => void handleSave(blob)}
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" onClick={() => handleOpenChange(false)}>
            Batal
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
