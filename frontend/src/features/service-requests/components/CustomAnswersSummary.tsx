import { Download, Paperclip } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useServiceTypes } from "@/features/service-requests/api/useServiceRequests"
import { stripHtml } from "@/features/service-requests/utils/richText"
import type { CustomAnswer, UploadedFileAnswer } from "@/features/service-requests/utils/answerValidation"
import { useStorageDownloadUrl } from "@/features/storage/api/useStorage"

interface CustomAnswersSummaryProps {
  serviceTypeId: string | null
  answers: Record<string, CustomAnswer> | undefined
}

/** Ringkasan jawaban pertanyaan tambahan pada detail tiket admin. */
export function CustomAnswersSummary({
  serviceTypeId,
  answers,
}: CustomAnswersSummaryProps) {
  const typesQ = useServiceTypes()
  const download = useStorageDownloadUrl()

  const entries = Object.entries(answers ?? {})
  if (entries.length === 0) return null

  const serviceType = (typesQ.data ?? []).find((item) => item.id === serviceTypeId)
  const labelOf = (key: string): string => {
    const entry = (serviceType?.field_settings ?? []).find((item) => item.key === key)
    return entry?.label ? stripHtml(entry.label) : key
  }

  return (
    <div className="sm:col-span-2 space-y-2">
      <span className="block text-muted-foreground">Jawaban Pertanyaan Tambahan</span>
      <ul className="space-y-1.5">
        {entries.map(([key, value]) => {
          const files = Array.isArray(value)
            ? (value as UploadedFileAnswer[]).filter(
                (item) => item && typeof item === "object" && "object_id" in item,
              )
            : []
          const list = Array.isArray(value)
            ? (value as string[]).filter((item) => typeof item === "string")
            : []
          return (
            <li key={key} className="text-sm">
              <span className="text-muted-foreground">{labelOf(key)}: </span>
              {files.length > 0 ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  {files.map((file) => (
                    <Button
                      key={file.object_id}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7"
                      disabled={download.isPending}
                      onClick={() => {
                        void download
                          .mutateAsync({
                            objectId: file.object_id,
                            disposition: "attachment",
                          })
                          .then((result) => {
                            if (result?.url) window.open(result.url, "_blank")
                          })
                          .catch(() => {
                            // Toast dari interceptor axios.
                          })
                      }}
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                      {file.filename}
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                  ))}
                </span>
              ) : list.length > 0 ? (
                <span className="font-medium">{list.join(", ")}</span>
              ) : (
                <span className="font-medium">{String(value)}</span>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
