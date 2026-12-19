import { useMemo, useState } from "react"
import { Activity, Boxes, FolderTree, MapPin, Package, ScanLine } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/PageHeader"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import { hasPermission } from "@/core/auth/navigation"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useTenantOverview } from "@/features/auth/api/useAuthMutations"
import { useRooms } from "@/features/rooms/api/useRooms"
import {
  useAssetCategories,
  useAssetItems,
  useStorageLocations,
  type AssetCategory,
} from "@/features/inventory/api/useAssets"
import { ItemsPanel } from "@/features/inventory/components/ItemsPanel"
import { UnitsPanel } from "@/features/inventory/components/UnitsPanel"
import { StocksPanel } from "@/features/inventory/components/StocksPanel"
import { CategoriesPanel } from "@/features/inventory/components/CategoriesPanel"
import { LocationsPanel } from "@/features/inventory/components/LocationsPanel"
import { InventoryStatusPanel } from "@/features/inventory/components/InventoryStatusPanel"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import { cn } from "cn"

type InventoryTab =
  | "items"
  | "status"
  | "units"
  | "stocks"
  | "categories"
  | "locations"

const TABS: { key: InventoryTab; label: string; icon: typeof Package }[] = [
  { key: "items", label: "Katalog Item", icon: Package },
  { key: "status", label: "Status Barang", icon: Activity },
  { key: "units", label: "Unit Fisik", icon: ScanLine },
  { key: "stocks", label: "Stok & Mutasi", icon: Boxes },
  { key: "categories", label: "Kategori", icon: FolderTree },
  { key: "locations", label: "Lokasi Penyimpanan", icon: MapPin },
]

export default function InventoryCatalogPage() {
  useDocumentTitle("Inventaris Bahan & Alat")
  const { tenant } = usePintasAuthStore()
  const permissions = useEffectivePermissions()
  const canRead = hasPermission(permissions, ["asset:read"])
  const canManage = hasPermission(permissions, ["asset:manage"])
  const canAdjust = hasPermission(permissions, ["asset:stock_adjust"])

  const overviewQ = useTenantOverview(tenant?.slug)
  const departments = useMemo(() => overviewQ.data?.departments ?? [], [overviewQ.data])

  const [tab, setTab] = useState<InventoryTab>("items")

  const categoriesQ = useAssetCategories(canRead)
  const locationsQ = useStorageLocations(canRead)
  const itemsQ = useAssetItems({ perPage: 100, enabled: canRead })
  const roomsQ = useRooms({ perPage: 100, enabled: canRead })

  const categories = useMemo<AssetCategory[]>(
    () => categoriesQ.data ?? [],
    [categoriesQ.data],
  )
  const locations = useMemo(() => locationsQ.data ?? [], [locationsQ.data])
  const items = useMemo(() => itemsQ.data?.items ?? [], [itemsQ.data])
  const rooms = useMemo(() => roomsQ.data?.items ?? [], [roomsQ.data])

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Inventaris Bahan & Alat"
          subtitle="Katalog bahan dan alat, unit fisik ber kode aset, serta mutasi stok per lokasi."
          // icon={Boxes}
        />
        <Card>
          <CardContent className="py-6 text-center text-sm text-muted-foreground">
            Anda tidak memiliki izin untuk melihat inventaris.
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventaris Bahan & Alat"
        subtitle="Katalog bahan dan alat, unit fisik berkode aset, serta mutasi stok per lokasi."
        // icon={Boxes}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Inventaris</CardTitle>
          <CardDescription>
            Alur pemakaian: susun kategori dan lokasi penyimpanan, daftarkan item
            katalog, lalu catat unit fisik atau stok bahan per lokasi.
          </CardDescription>
          <div className="flex flex-wrap gap-1 pt-2">
            {TABS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm transition-colors",
                  tab === key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {tab === "items" ? (
            <ItemsPanel categories={categories} canManage={canManage} />
          ) : null}
          {tab === "status" ? <InventoryStatusPanel /> : null}
          {tab === "units" ? (
            <UnitsPanel
              items={items}
              locations={locations}
              canManage={canManage}
            />
          ) : null}
          {tab === "stocks" ? (
            <StocksPanel
              items={items}
              locations={locations}
              canAdjust={canAdjust}
              canManage={canManage}
            />
          ) : null}
          {tab === "categories" ? <CategoriesPanel canManage={canManage} /> : null}
          {tab === "locations" ? (
            <LocationsPanel
              departments={departments}
              rooms={rooms}
              canManage={canManage}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
