import { useState } from "react"
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  useAssetCategories,
  useDeleteAssetCategory,
  type AssetCategory,
} from "@/features/inventory/api/useAssets"
import { AssetCategoryFormDialog } from "@/features/inventory/components/AssetCategoryFormDialog"

export function CategoriesPanel({ canManage }: { canManage: boolean }) {
  const categoriesQ = useAssetCategories()
  const deleteCategory = useDeleteAssetCategory()

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AssetCategory | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<AssetCategory | null>(null)
  const [formSession, setFormSession] = useState(0)

  const categories = categoriesQ.data ?? []

  const openCreate = () => {
    setEditing(null)
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  const openEdit = (category: AssetCategory) => {
    setEditing(category)
    setFormSession((n) => n + 1)
    setFormOpen(true)
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    await deleteCategory.mutateAsync(confirmDelete.id)
    setConfirmDelete(null)
  }

  return (
    <div className="space-y-4">
      {canManage && (
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Tambah Kategori
        </Button>
      )}

      {categoriesQ.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat kategori...
        </div>
      ) : categories.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Belum ada kategori. Tambahkan kategori untuk mengelompokkan bahan dan alat.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left">
                <th className="px-3 py-2 font-medium">Kode</th>
                <th className="px-3 py-2 font-medium">Nama</th>
                <th className="px-3 py-2 font-medium">Induk</th>
                <th className="px-3 py-2 text-right font-medium">Jumlah Item</th>
                {canManage && (
                  <th className="px-3 py-2 text-right font-medium">Aksi</th>
                )}
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <tr key={category.id} className="border-t">
                  <td className="px-3 py-2 font-mono text-xs">{category.code}</td>
                  <td className="px-3 py-2">{category.name}</td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {category.parent_name ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Badge variant="outline">{category.item_count}</Badge>
                  </td>
                  {canManage && (
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(category)}
                          title="Ubah kategori"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDelete(category)}
                          title="Hapus kategori"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AssetCategoryFormDialog
        key={formSession}
        open={formOpen}
        onOpenChange={setFormOpen}
        category={editing}
        categories={categories}
      />

      <Dialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Kategori</DialogTitle>
            <DialogDescription>
              Kategori <strong>{confirmDelete?.name}</strong> akan dihapus. Kategori
              yang masih dipakai item tidak bisa dihapus.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDelete(null)}
              disabled={deleteCategory.isPending}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleteCategory.isPending}
            >
              {deleteCategory.isPending ? "Menghapus..." : "Hapus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
