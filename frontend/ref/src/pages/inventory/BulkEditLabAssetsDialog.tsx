import { useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useBulkUpdateLabAssets, useLaboratories, useAssetCategories } from "@/api/hooks"
import type { AssetCategory, Laboratory } from "@/api/endpoints/api.service"

interface BulkEditLabAssetsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  selectedIds: string[]
  onSuccess?: (updated: number) => void
}

interface BulkForm {
  category_id: string
  condition_status: string
  location_detail: string
  laboratory_id: string
  is_pc: "yes" | "no" | ""
}

const EMPTY: BulkForm = {
  category_id: "",
  condition_status: "",
  location_detail: "",
  laboratory_id: "",
  is_pc: "",
}

// asset_type TIDAK lagi editable di bulk form. Kolom itu cache denormalized
// dari category.name — service backend otomatis sinkronkan ketika category_id
// berubah (lihat asset/service.go: syncAssetTypeForBulk).

/**
 * Modal untuk edit banyak lab_asset sekaligus. Field yang dibiarkan kosong
 * akan di-skip di server (COALESCE pattern). Tombol "Reset" mengosongkan form.
 */
export function BulkEditLabAssetsDialog({
  open,
  onOpenChange,
  selectedIds,
  onSuccess,
}: BulkEditLabAssetsDialogProps) {
  const [form, setForm] = useState<BulkForm>(EMPTY)
  const [error, setError] = useState<string | null>(null)

  const labsQ = useLaboratories({ page: 1, page_size: 200 })
  const catsQ = useAssetCategories({ page: 1, page_size: 200 })

  const mut = useBulkUpdateLabAssets()
  const qc = useQueryClient()

  const labs = useMemo<Laboratory[]>(
    () => (labsQ.data?.data ?? []) as Laboratory[],
    [labsQ.data],
  )
  const cats = useMemo<AssetCategory[]>(
    () => (catsQ.data?.data ?? []) as AssetCategory[],
    [catsQ.data],
  )

  const submit = async () => {
    setError(null)
    if (selectedIds.length === 0) return
    if (selectedIds.length > 200) {
      setError(`Maksimal 200 item per batch (saat ini: ${selectedIds.length})`)
      return
    }
    const payload = {
      ids: selectedIds,
      ...(form.category_id && { category_id: form.category_id }),
      // asset_type di-drop — auto-sync dari category.name di service.
      ...(form.condition_status && { condition_status: form.condition_status }),
      ...(form.location_detail.trim() && { location_detail: form.location_detail.trim() }),
      ...(form.laboratory_id && { laboratory_id: form.laboratory_id }),
      ...(form.is_pc === "yes" && { is_pc: true }),
      ...(form.is_pc === "no" && { is_pc: false }),
    }
    try {
      const res = await mut.mutateAsync(payload)
      onSuccess?.(res.updated)
      // Invalidate supaya tabel refresh dari server
      qc.invalidateQueries({ queryKey: ["assets", "lab-assets"] })
      setForm(EMPTY)
      onOpenChange(false)
    } catch (e) {
      const reason = e instanceof Error ? e.message : "Gagal bulk update"
      setError(reason)
    }
  }

  const onCancel = () => {
    setError(null)
    setForm(EMPTY)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit {selectedIds.length} Aset Massal</DialogTitle>
          <DialogDescription>
            Field yang dikosongkan tidak akan diubah di server. Hanya field yang
            Anda isi yang akan diterapkan ke semua {selectedIds.length} baris.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          <div>
            <label className="text-xs font-medium">Kategori</label>
            <select
              value={form.category_id}
              onChange={(e) => setForm({ ...form, category_id: e.target.value })}
              className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
            >
              <option value="">— Tidak diubah —</option>
              {cats
                .filter((c) => c.type === "HARDWARE" || c.type === "SOFTWARE")
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    [{c.type}] {c.name} ({c.code})
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium">Laboratorium</label>
            <select
              value={form.laboratory_id}
              onChange={(e) => setForm({ ...form, laboratory_id: e.target.value })}
              className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
            >
              <option value="">— Tidak diubah —</option>
              {labs.map((l) => (
                <option key={l.id} value={l.id}>
                  [{l.code}] {l.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium">Kondisi</label>
              <select
                value={form.condition_status}
                onChange={(e) => setForm({ ...form, condition_status: e.target.value })}
                className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
              >
                <option value="">— Tidak diubah —</option>
                <option value="good">Baik</option>
                <option value="rusak_ringan">Rusak Ringan</option>
                <option value="rusak_berat">Rusak Berat</option>
                <option value="decommissioned">Tidak Aktif</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium">Lokasi Detail</label>
              <Input
                value={form.location_detail}
                onChange={(e) => setForm({ ...form, location_detail: e.target.value })}
                placeholder="(kosongkan = tidak diubah)"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium">Tandai sebagai PC</label>
            <select
              value={form.is_pc}
              onChange={(e) => setForm({ ...form, is_pc: e.target.value as BulkForm["is_pc"] })}
              className="mt-1 h-9 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm"
            >
              <option value="">— Tidak diubah —</option>
              <option value="yes">Ya (muncul di monitoring)</option>
              <option value="no">Tidak</option>
            </select>
          </div>

          {error && (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={mut.isPending}>
            Batal
          </Button>
          <Button onClick={submit} disabled={mut.isPending || selectedIds.length === 0}>
            {mut.isPending ? "Menyimpan…" : `Simpan (${selectedIds.length})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}