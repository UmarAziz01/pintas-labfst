import { useState } from "react"
import { FolderTree } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  useCreateAssetCategory,
  useUpdateAssetCategory,
  type AssetCategory,
} from "@/features/inventory/api/useAssets"

interface AssetCategoryFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Kategori yang sedang diedit; `null` berarti mode tambah baru. */
  category: AssetCategory | null
  categories: AssetCategory[]
}

export function AssetCategoryFormDialog({
  open,
  onOpenChange,
  category,
  categories,
}: AssetCategoryFormDialogProps) {
  const create = useCreateAssetCategory()
  const update = useUpdateAssetCategory()

  const [code, setCode] = useState(category?.code ?? "")
  const [name, setName] = useState(category?.name ?? "")
  const [parentId, setParentId] = useState(category?.parent_id ?? "")

  const handleSubmit = async () => {
    if (!code.trim() || !name.trim()) return

    const payload = {
      code: code.trim(),
      name: name.trim(),
      parent_id: parentId || null,
    }

    if (category) {
      await update.mutateAsync({ id: category.id, payload })
    } else {
      await create.mutateAsync(payload)
    }
    onOpenChange(false)
  }

  const busy = create.isPending || update.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderTree className="h-4 w-4" />
            {category ? "Ubah Kategori" : "Tambah Kategori"}
          </DialogTitle>
          <DialogDescription>
            Kategori mengelompokkan bahan dan alat agar mudah difilter saat inventaris.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-category-code">Kode</Label>
              <Input
                id="asset-category-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="LAB-KIMIA"
                maxLength={30}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-category-parent">Kategori Induk</Label>
              <select
                id="asset-category-parent"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
              >
                <option value="">— tanpa induk —</option>
                {categories
                  .filter((c) => c.id !== category?.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="asset-category-name">Nama Kategori</Label>
            <Input
              id="asset-category-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Peralatan Laboratorium"
              maxLength={100}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Batal
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={busy || !code.trim() || !name.trim()}
          >
            {busy ? "Menyimpan..." : category ? "Simpan Perubahan" : "Simpan Kategori"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
