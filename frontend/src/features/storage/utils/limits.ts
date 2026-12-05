/**
 * Mirror of the backend upload policy
 * (`backend/app/core/config.py` → `STORAGE_ALLOWED_MIME_TYPES`).
 *
 * The server stays the source of truth; this list only exists so the file
 * picker and the dialog can reject a bad file before uploading it.
 */

export const MAX_FILE_BYTES = 52_428_800

export const ALLOWED_MIME_TYPES: string[] = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/x-icon",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/zip",
  "application/msword",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "video/mp4",
  "video/webm",
  "video/ogg",
  "video/quicktime",
  "video/x-matroska",
  "audio/mpeg",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/aac",
]

export const ACCEPTED_FILE_TYPES = [
  ...ALLOWED_MIME_TYPES,
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".avif",
  ".ico",
  ".pdf",
  ".txt",
  ".csv",
  ".zip",
  ".doc",
  ".xls",
  ".docx",
  ".xlsx",
  ".mp4",
  ".webm",
  ".ogv",
  ".mov",
  ".mkv",
  ".mp3",
  ".m4a",
  ".ogg",
  ".wav",
  ".aac",
].join(",")

export function isAllowedMime(contentType: string | null | undefined): boolean {
  if (!contentType) return false
  const normalized = contentType.split(";")[0].trim().toLowerCase()
  return ALLOWED_MIME_TYPES.includes(normalized)
}
