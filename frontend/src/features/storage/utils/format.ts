import type { StorageVisibility } from "@/features/storage/api/useStorage"

export const VISIBILITY_LABEL: Record<StorageVisibility, string> = {
  private: "Privat",
  restricted: "Restricted",
  public: "Publik",
}

export const VISIBILITY_DESCRIPTION: Record<StorageVisibility, string> = {
  private: "Hanya Anda, pengelola storage, dan penerima share yang bisa mengunduh.",
  restricted: "Hanya penerima share yang dipilih yang bisa mengunduh.",
  public: "Dapat diakses siapa saja lewat link permanen tanpa login.",
}

export const ASSET_CATEGORY_LABEL: Record<string, string> = {
  logo: "Logo",
  favicon: "Favicon",
  illustration: "Ilustrasi",
  banner: "Banner",
  photo: "Foto",
  icon: "Ikon",
  document: "Dokumen",
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes < 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const decimals = unit === 0 ? 0 : value >= 100 ? 0 : 1
  return `${value.toFixed(decimals)} ${units[unit]}`
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "-"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "-"
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function isImage(contentType: string | null | undefined): boolean {
  return Boolean(contentType?.startsWith("image/"))
}
