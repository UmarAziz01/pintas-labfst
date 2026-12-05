import { useMemo, useState } from "react"
import { Check, Loader2, Search } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useStorageAssets, type StorageAssetCategory } from "@/features/storage/api/useStorage"
import { ASSET_CATEGORY_LABEL } from "@/features/storage/utils/format"

export interface StorageAssetSelection {
  id: string
  filename: string
  url: string | null
}

interface StorageAssetPickerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelect: (asset: StorageAssetSelection) => void
  title?: string
  description?: string
}

/**
 * Dialog中选择 aset dari pustaka Aset Web.
 *
 * Hanya aset yang sudah dipublish ( punya `public_url`) yang bisa dipilih —
 * URL permanen itulah yang dipakai di halaman publik.
 */
export function StorageAssetPicker({
  open,
  onOpenChange,
  onSelect,
  title = "Pilih Aset Web",
  description = "Pilih aset yang sudah dipublikasikan agar bisa dipakai di halaman publik.",
}: StorageAssetPickerProps) {
  const [search, setSearch] = useState("")
  const [category, setCategory] = useState<StorageAssetCategory | "">("")
  const assetsQ = useStorageAssets({
    assetCategory: category || null,
    search: search.trim() || undefined,
    perPage: 60,
  })

  const assets = useMemo(
    () => (assetsQ.data ?? []).filter((a) => Boolean(a.public_url)),
    [assetsQ.data],
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari aset..."
              className="h-8 pl-8"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as StorageAssetCategory | "")}
            className="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
          >
            <option value="">Semua kategori</option>
            {Object.entries(ASSET_CATEGORY_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {assetsQ.isLoading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : assets.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Belum ada aset yang dipublikasikan. Unggah lalu publish dulu di menu
            “Aset Web”.
          </p>
        ) : (
          <ul className="grid max-h-80 gap-3 overflow-y-auto sm:grid-cols-3">
            {assets.map((asset) => (
              <li key={asset.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelect({
                      id: asset.id,
                      filename: asset.filename,
                      url: asset.public_url,
                    })
                    onOpenChange(false)
                  }}
                  className="group w-full overflow-hidden rounded-lg border border-border text-left transition-colors hover:border-primary"
                >
                  <div className="flex h-24 items-center justify-center bg-muted">
                    <img
                      src={asset.public_url ?? ""}
                      alt={asset.filename}
                      className="h-full w-full object-contain p-1.5"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 p-2">
                    <span className="truncate text-xs font-medium">
                      {asset.filename}
                    </span>
                    <Check className="ml-auto hidden h-3.5 w-3.5 text-primary group-hover:block" />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
