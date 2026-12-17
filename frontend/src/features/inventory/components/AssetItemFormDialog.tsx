import { useMemo, useState } from "react"
import { Package, Sparkles } from "lucide-react"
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
import { Switch } from "@/components/ui/switch"
import {
  POOL_LABEL,
  TRACKING_MODE_LABEL,
  useCreateAssetItem,
  useGenerateItemCode,
  useUpdateAssetItem,
  type AssetCategory,
  type AssetItem,
  type StockPool,
  type TrackingMode,
} from "@/features/inventory/api/useAssets"

interface AssetItemFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Item yang sedang diedit; `null` berarti mode tambah baru. */
  item: AssetItem | null
  categories: AssetCategory[]
}

const TRACKING_MODES = Object.keys(TRACKING_MODE_LABEL) as TrackingMode[]
const POOLS = Object.keys(POOL_LABEL) as StockPool[]

/** Prefix default kode barang dari nama kategori, mis. "Peralatan Lab" → "PERALATAN-LAB". */
function defaultPrefix(categoryName: string | undefined): string {
  if (!categoryName) return "ALT"
  return (
    categoryName
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 20) || "ALT"
  )
}

export function AssetItemFormDialog({
  open,
  onOpenChange,
  item,
  categories,
}: AssetItemFormDialogProps) {
  const create = useCreateAssetItem()
  const update = useUpdateAssetItem()
  const generateCode = useGenerateItemCode()

  const [categoryId, setCategoryId] = useState(item?.category_id ?? categories[0]?.id ?? "")
  const [code, setCode] = useState(item?.code ?? "")
  const [codePrefix, setCodePrefix] = useState(
    defaultPrefix(
      categories.find((c) => c.id === (item?.category_id ?? categories[0]?.id))?.name,
    ),
  )
  const [name, setName] = useState(item?.name ?? "")
  const [brand, setBrand] = useState(item?.brand ?? "")
  const [model, setModel] = useState(item?.model ?? "")
  const [description, setDescription] = useState(item?.description ?? "")
  const [trackingMode, setTrackingMode] = useState<TrackingMode>(
    item?.tracking_mode ?? "individual",
  )
  const [pool, setPool] = useState<StockPool>(item?.pool ?? "penelitian")
  const [unitName, setUnitName] = useState(item?.unit_name ?? "")
  const [minStock, setMinStock] = useState(
    item?.min_stock_threshold != null ? String(item.min_stock_threshold) : "",
  )
  const [isLoanable, setIsLoanable] = useState(item?.is_loanable ?? false)
  const [loanRules, setLoanRules] = useState(
    item ? JSON.stringify(item.loan_rules ?? {}, null, 2) : "{}",
  )
  const [isActive, setIsActive] = useState(item?.is_active ?? true)

  const loanRulesError = useMemo(() => {
    if (!loanRules.trim()) return null
    try {
      const parsed = JSON.parse(loanRules)
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return "Aturan peminjaman harus berupa objek JSON."
      }
      return null
    } catch {
      return "Aturan peminjaman harus berupa JSON yang valid."
    }
  }, [loanRules])

  const needsUnitName = trackingMode === "quantity" || trackingMode === "consumable"

  const handleCategoryChange = (value: string) => {
    setCategoryId(value)
    setCodePrefix(defaultPrefix(categories.find((c) => c.id === value)?.name))
  }

  const handleGenerateCode = async () => {
    const result = await generateCode.mutateAsync(codePrefix)
    setCode(result.code)
  }

  const handleSubmit = async () => {
    if (!categoryId || !name.trim()) return
    if (loanRulesError) return
    if (needsUnitName && !unitName.trim()) return

    let parsedRules: Record<string, unknown> = {}
    if (loanRules.trim()) {
      parsedRules = JSON.parse(loanRules) as Record<string, unknown>
    }

    const payload = {
      category_id: categoryId,
      name: name.trim(),
      code: code.trim() ? code.trim().toUpperCase() : null,
      brand: brand.trim() || null,
      model: model.trim() || null,
      description: description.trim() || null,
      tracking_mode: trackingMode,
      pool,
      unit_name: needsUnitName ? unitName.trim() : null,
      min_stock_threshold: minStock.trim() ? Number(minStock) : null,
      is_loanable: isLoanable,
      loan_rules: parsedRules,
      is_active: isActive,
    }

    if (item) {
      await update.mutateAsync({ id: item.id, payload })
    } else {
      await create.mutateAsync(payload)
    }
    onOpenChange(false)
  }

  const busy = create.isPending || update.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="h-4 w-4" />
            {item ? "Ubah Item Katalog" : "Tambah Item Katalog"}
          </DialogTitle>
          <DialogDescription>
            Item katalog adalah template alat atau bahan. Untuk alat individual, buat
            unit fisik terpisah pada tab Unit Fisik.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-item-category">Kategori</Label>
              <select
                id="asset-item-category"
                value={categoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
              >
                <option value="">— pilih kategori —</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-item-pool">Alokasi Stok</Label>
              <select
                id="asset-item-pool"
                value={pool}
                onChange={(e) => setPool(e.target.value as StockPool)}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
              >
                {POOLS.map((p) => (
                  <option key={p} value={p}>
                    {POOL_LABEL[p]}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Pisahkan stok untuk kebutuhan praktikum dan penelitian.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-item-code">Kode Barang</Label>
              <Input
                id="asset-item-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="ALT-MIC-001"
                maxLength={60}
              />
              <p className="text-xs text-muted-foreground">
                Kode unik per tenant, otomatis diubah menjadi huruf besar.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-item-code-prefix">Prefix Kode</Label>
              <div className="flex gap-2">
                <Input
                  id="asset-item-code-prefix"
                  value={codePrefix}
                  onChange={(e) => setCodePrefix(e.target.value)}
                  maxLength={40}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleGenerateCode}
                  disabled={generateCode.isPending || !codePrefix.trim()}
                  title="Generate kode otomatis"
                >
                  <Sparkles className="h-4 w-4" />
                  Generate
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Kode berikutnya dibuat server, mis. {codePrefix || "ALT"}-001.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
              <Label htmlFor="asset-item-tracking">Mode Pelacakan</Label>
              <select
                id="asset-item-tracking"
                value={trackingMode}
                onChange={(e) => setTrackingMode(e.target.value as TrackingMode)}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
              >
                {TRACKING_MODES.map((m) => (
                  <option key={m} value={m}>
                    {TRACKING_MODE_LABEL[m]}
                  </option>
                ))}
              </select>
            </div>

          <div className="space-y-1.5">
            <Label htmlFor="asset-item-name">Nama Item</Label>
            <Input
              id="asset-item-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Mikropipet 1000 µL"
              maxLength={150}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-item-brand">Merek</Label>
              <Input
                id="asset-item-brand"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Eppendorf"
                maxLength={100}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-item-model">Model / Tipe</Label>
              <Input
                id="asset-item-model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="P1000"
                maxLength={100}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="asset-item-description">Deskripsi</Label>
            <textarea
              id="asset-item-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Mikropipet volume 100–1000 µL, akurasi ±1%"
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset-item-unit">Satuan</Label>
              <Input
                id="asset-item-unit"
                value={unitName}
                onChange={(e) => setUnitName(e.target.value)}
                placeholder={needsUnitName ? "botol, box, pcs" : "opsional"}
                maxLength={30}
                disabled={!needsUnitName}
              />
              {needsUnitName && !unitName.trim() ? (
                <p className="text-xs text-destructive">
                  Satuan wajib diisi untuk mode kuantitas atau habis pakai.
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-item-threshold">Batas Minimum Stok</Label>
              <Input
                id="asset-item-threshold"
                type="number"
                min={0}
                step="0.001"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                placeholder="10"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="asset-item-loan-rules">Aturan Peminjaman (JSON)</Label>
            <textarea
              id="asset-item-loan-rules"
              value={loanRules}
              onChange={(e) => setLoanRules(e.target.value)}
              rows={3}
              spellCheck={false}
              placeholder='{"max_days": 3, "require_approval": true}'
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 font-mono text-xs focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 outline-none"
            />
            {loanRulesError ? (
              <p className="text-xs text-destructive">{loanRulesError}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Contoh: {`{"max_days": 3, "max_units": 2}`}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between rounded-lg border px-3 py-2">
            <div>
              <Label htmlFor="asset-item-loanable">Dapat Dipinjam</Label>
              <p className="text-xs text-muted-foreground">
                Aktifkan bila item boleh dipinjam lewat tiket peminjaman.
              </p>
            </div>
            <Switch
              id="asset-item-loanable"
              checked={isLoanable}
              onCheckedChange={setIsLoanable}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border px-3 py-2">
            <div>
              <Label htmlFor="asset-item-active">Aktif</Label>
              <p className="text-xs text-muted-foreground">
                Item nonaktif disembunyikan dari katalog.
              </p>
            </div>
            <Switch id="asset-item-active" checked={isActive} onCheckedChange={setIsActive} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Batal
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={
              busy ||
              !categoryId ||
              !name.trim() ||
              Boolean(loanRulesError) ||
              (needsUnitName && !unitName.trim())
            }
          >
            {busy ? "Menyimpan..." : item ? "Simpan Perubahan" : "Simpan Item"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
