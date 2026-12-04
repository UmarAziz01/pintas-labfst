import { useMemo } from "react"
import { useNavigate } from "react-router-dom"
import { Shapes, ArrowRight, Cpu, Boxes } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/PageHeader"
import { useLabAssets, useAssetCategories } from "@/api/hooks"
import type { AssetCategory, LabAsset } from "@/api/endpoints/api.service"

// Top-level type (3 nilai) — label display untuk konsistensi. Backend
// memvalidasi nilainya via oneof=HARDWARE SOFTWARE CONSUMABLE di
// asset_categories.type. asset_type di lab_assets sekarang adalah cache
// denormalized dari category.name sehingga tidak perlu didaftar manual lagi.
const TOP_TYPE_LABEL: Record<string, string> = {
  HARDWARE: "Hardware",
  SOFTWARE: "Software",
  CONSUMABLE: "Habis Pakai",
}

export default function AssetTypesPage() {
  const navigate = useNavigate()

  const assetsQ = useLabAssets({ page: 1, page_size: 200 })
  const categoriesQ = useAssetCategories({ page: 1, page_size: 200 })

  const assets: LabAsset[] = assetsQ.data?.data ?? []
  const categories: AssetCategory[] = categoriesQ.data?.data ?? []

  // Index kategori by id untuk lookup cepat saat loop.
  const catById = useMemo(() => {
    const m: Record<string, AssetCategory> = {}
    for (const c of categories) m[c.id] = c
    return m
  }, [categories])

  // Kelompokkan aset per Top Type (3 nilai). Di dalam tiap top-type,
  // list kategori yang dipakai + jumlah aset di dalamnya. Kategori tanpa
  // aset dikecualikan supaya tidak ada section kosong.
  const groupedByTopType = useMemo(() => {
    const map: Record<string, {
      label: string
      categories: { id: string; name: string; code: string; count: number }[]
    }> = {}
    for (const t of Object.keys(TOP_TYPE_LABEL)) {
      map[t] = { label: TOP_TYPE_LABEL[t], categories: [] }
    }
    const counts: Record<string, Record<string, number>> = {}
    for (const a of assets) {
      const cat = catById[a.category_id]
      if (!cat) continue
      const top = cat.type || ""
      if (!map[top]) continue
      counts[top] = counts[top] ?? {}
      counts[top][cat.id] = (counts[top][cat.id] ?? 0) + 1
    }
    for (const t of Object.keys(map)) {
      const c = counts[t] ?? {}
      map[t].categories = Object.entries(c).map(([catId, n]) => {
        const cat = catById[catId]
        return {
          id: catId,
          name: cat?.name ?? "Tanpa Kategori",
          code: cat?.code ?? "",
          count: n,
        }
      })
    }
    return map
  }, [assets, catById])

  const totalCategories = categories.length
  // Kategori yang punya minimal 1 aset terdaftar.
  const usedCategoryCount = useMemo(() => {
    const set = new Set<string>()
    for (const a of assets) if (a.category_id) set.add(a.category_id)
    return set.size
  }, [assets])

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Inventaris Lab", href: "/inventory/asset-types" },
          { label: "Tipe Aset" },
        ]}
        title="Tipe & Kategori Aset"
        description="Klasifikasi atas aset (Hardware / Software / Habis Pakai) dan kategori turunan yang dipakai di laboratorium. Kategori dapat dikelola di halaman Aset Kategori."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatBox
          icon={<Boxes className="h-4 w-4" />}
          label="Kategori"
          value={String(totalCategories)}
          hint={`${usedCategoryCount} dipakai · ${totalCategories - usedCategoryCount} idle`}
        />
        <StatBox
          icon={<Shapes className="h-4 w-4" />}
          label="Top Type"
          value={String(Object.keys(TOP_TYPE_LABEL).length)}
          hint="HARDWARE / SOFTWARE / CONSUMABLE"
        />
        <StatBox
          icon={<Cpu className="h-4 w-4" />}
          label="Total Aset"
          value={String(assets.length)}
          hint="long-term assets"
        />
      </div>

      <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Pengelompokan Aset per Top Type × Kategori
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Data dihitung dari <code className="font-mono">/api/v1/assets/lab-assets</code> (halaman
            pertama, sampai 200 item). Klik "Lihat Daftar" untuk membuka halaman Aset
            dengan filter top-type.
          </p>
        </div>

        {assetsQ.isLoading && (
          <p className="text-xs text-zinc-500 italic">Memuat data…</p>
        )}

        {!assetsQ.isLoading && assets.length === 0 && (
          <p className="text-xs text-zinc-500 italic">
            Belum ada Aset terdaftar. Tambahkan melalui menu{" "}
            <strong>Aset </strong>.
          </p>
        )}

        <div className="space-y-6">
          {Object.entries(groupedByTopType).map(([topKey, grp]) => (
            <div key={topKey} className="space-y-2">
              <div className="flex items-center gap-2 border-b border-zinc-100 dark:border-zinc-800 pb-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                  {grp.label}
                </h3>
                <Badge variant="outline" className="font-mono text-[9px]">
                  {topKey}
                </Badge>
                <span className="text-[10px] text-zinc-400">
                  · {grp.categories.length} kategori
                </span>
              </div>

              {grp.categories.length === 0 ? (
                <p className="text-[11px] text-zinc-400 italic">
                  Belum ada kategori {grp.label.toLowerCase()} yang dipakai.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {grp.categories.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {c.name}
                        </p>
                        <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                          {c.code}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge variant="secondary">{c.count} aset</Badge>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          title="Lihat daftar aset"
                          onClick={() =>
                            navigate(
                              `/inventory/asset-lists?category_type=${encodeURIComponent(topKey)}&category_id=${encodeURIComponent(c.id)}`,
                            )
                          }
                        >
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function StatBox({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode
  label: string
  value: string
  hint: string
}) {
  return (
    <div className="p-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50">
      <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <span className="text-primary">{icon}</span>
        {label}
      </div>
      <p className="mt-1 text-2xl font-bold text-zinc-900 dark:text-zinc-100">{value}</p>
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{hint}</p>
    </div>
  )
}