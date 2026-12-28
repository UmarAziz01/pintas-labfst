import { useRef, useState } from "react"
import { Loader2, Paperclip, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import { uploadClient } from "@/core/api/uploadClient"
import { RichText } from "@/features/service-requests/components/RichText"
import type { FieldMeta } from "@/features/service-requests/data/formFields"
import type {
  CustomAnswer,
  UploadedFileAnswer,
} from "@/features/service-requests/utils/answerValidation"

/** Field form publik lebih besar — pemohon mengisi dari HP. */
const FIELD = "h-11 text-base md:text-base"
const LABEL = "text-sm font-medium"

/** Outline hijau — penanda isian yang jawabannya sudah benar. */
const FIELD_VALID = "border-emerald-500 ring-2 ring-emerald-500/20"

interface CustomQuestionFieldProps {
  question: FieldMeta
  value: CustomAnswer | undefined
  onChange: (value: CustomAnswer | undefined) => void
  /** Dipanggil saat isian berubah — untuk validasi dengan penundaan. */
  onValidate?: (value: CustomAnswer | undefined) => void
  /** Dipanggil saat isian ditinggalkan — validasi langsung tanpa jeda. */
  onCommit?: (value: CustomAnswer | undefined) => void
  error?: string | null
  /** Isian sudah dinyatakan benar — tampilkan outline hijau. */
  valid?: boolean
}

/**
 * Satu pertanyaan tambahan pada form pengajuan publik.
 *
 * Mendukung teks pendek/panjang, angka, tanggal, pilihan tunggal, pilihan
 * ganda, dan unggah berkas — mengikuti tipe yang dipilih admin di layar
 * pengaturan jenis layanan.
 */
export function CustomQuestionField({
  question,
  value,
  onChange,
  onValidate,
  onCommit,
  error,
  valid,
}: CustomQuestionFieldProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const options = question.options ?? []
  const rules = question.validation ?? {}
  const textValue = typeof value === "string" ? value : ""
  const multiValue = Array.isArray(value)
    ? (value as string[])
    : []
  const fileValue = Array.isArray(value)
    ? (value as UploadedFileAnswer[])
    : []

  const uploadFile = async (file: File) => {
    setUploadError(null)
    const allowed = rules.allowed_mime ?? []
    const extension = file.name.split(".").pop()?.toLowerCase() ?? ""
    if (allowed.length && !allowed.includes(extension)) {
      setUploadError(
        `Format berkas tidak diizinkan. Gunakan: ${allowed.map((e) => `.${e}`).join(", ")}.`,
      )
      return
    }
    setUploading(true)
    try {
      const form = new FormData()
      form.append("file", file)
      const response = await uploadClient.post("/public/service-requests/uploads", form)
      const uploaded = response.data?.data as {
        object_id: string
        filename: string
        content_type: string
        size_bytes: number
      }
      if (!uploaded?.object_id) throw new Error("Berkas gagal diunggah.")
      const next: UploadedFileAnswer[] = [
        ...fileValue,
        {
          object_id: uploaded.object_id,
          filename: uploaded.filename ?? file.name,
          content_type: uploaded.content_type ?? file.type,
          size_bytes: uploaded.size_bytes ?? file.size,
        },
      ]
      onChange(next)
      onValidate?.(next)
      onCommit?.(next)
    } catch (err) {
      setUploadError(
        err instanceof Error && err.message
          ? err.message
          : "Berkas gagal diunggah. Silakan coba lagi.",
      )
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  return (
    <div className="space-y-2 rounded-xl border bg-card p-4 shadow-xs">
      <div className="space-y-1">
        <Label htmlFor={`form-${question.key}`} className={LABEL}>
          <RichText html={question.label} />
          {question.required ? " *" : ""}
        </Label>
        {question.description && (
          <p className="text-[11px] text-muted-foreground">
            <RichText html={question.description} />
          </p>
        )}
      </div>

      {question.type === "longtext" ? (
        <textarea
          id={`form-${question.key}`}
          value={textValue}
          onChange={(event) => {
            onChange(event.target.value)
            onValidate?.(event.target.value)
          }}
          onBlur={(event) => onCommit?.(event.target.value)}
          placeholder={question.placeholder}
          rows={3}
          className={cn(
            "flex min-h-20 w-full rounded-lg border border-input bg-background px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
            valid && FIELD_VALID,
          )}
        />
      ) : question.type === "choice" ? (
        <OptionSelect
          id={`form-${question.key}`}
          size="lg"
          value={textValue}
          onChange={(next) => {
            onChange(next)
            onValidate?.(next)
            onCommit?.(next)
          }}
          options={options.map((option) => ({ value: option, label: option }))}
          placeholder={question.placeholder || "Pilih..."}
          className={valid ? FIELD_VALID : undefined}
        />
      ) : question.type === "multi" ? (
        <div
          className={cn(
            "space-y-2 rounded-lg border bg-muted/20 p-3",
            valid && FIELD_VALID,
          )}
        >
          {options.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Belum ada pilihan yang tersedia untuk pertanyaan ini.
            </p>
          )}
          {options.map((option) => {
            const checked = multiValue.includes(option)
            return (
              <label
                key={option}
                className="flex items-center gap-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) => {
                    const next = event.target.checked
                      ? [...multiValue, option]
                      : multiValue.filter((item) => item !== option)
                    onChange(next)
                    onValidate?.(next)
                    onCommit?.(next)
                  }}
                  className="size-4 accent-primary"
                />
                {option}
              </label>
            )
          })}
          {rules.max_choices !== undefined && (
            <p className="text-xs text-muted-foreground">
              Maksimal {rules.max_choices} pilihan.
            </p>
          )}
        </div>
      ) : question.type === "file" ? (
        <div className={cn("space-y-2", valid && FIELD_VALID, "rounded-lg p-1 -m-1")}>
          <input
            ref={fileInputRef}
            id={`form-${question.key}`}
            type="file"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void uploadFile(file)
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 w-full"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Paperclip className="h-4 w-4" />
            )}
            {uploading ? "Mengunggah..." : "Pilih berkas"}
          </Button>
          {fileValue.length > 0 && (
            <ul className="space-y-1.5">
              {fileValue.map((file, index) => (
                <li
                  key={file.object_id}
                  className="flex items-center gap-2 rounded-lg border bg-muted/20 px-2.5 py-1.5 text-sm"
                >
                  <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="flex-1 truncate">{file.filename}</span>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7 text-destructive"
                    aria-label={`Hapus berkas ${file.filename}`}
                    onClick={() => {
                      const next = fileValue.filter((_, i) => i !== index)
                      onChange(next)
                      onValidate?.(next)
                      onCommit?.(next)
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {uploadError && (
            <p className="text-xs text-amber-700">{uploadError}</p>
          )}
        </div>
      ) : (
        <Input
          id={`form-${question.key}`}
          type={
            question.type === "number"
              ? "number"
              : question.type === "date"
                ? "date"
                : "text"
          }
          value={textValue}
          onChange={(event) => {
            onChange(event.target.value)
            onValidate?.(event.target.value)
          }}
          onBlur={(event) => onCommit?.(event.target.value)}
          placeholder={question.placeholder}
          className={cn(FIELD, valid && FIELD_VALID)}
        />
      )}

      {question.hint && (
        <p className="text-xs text-muted-foreground">{question.hint}</p>
      )}

      {error && (
        <p id={`field-error-${question.key}`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
