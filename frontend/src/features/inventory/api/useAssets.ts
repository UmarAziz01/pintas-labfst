/**
 * @features/inventory/api/useAssets
 *
 * Hook React Query untuk inventaris bahan & alat: kategori, lokasi penyimpanan,
 * katalog item, unit fisik, dan stok per lokasi.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"

export type TrackingMode = "individual" | "quantity" | "consumable"
export type StockPool = "praktikum" | "penelitian"
export type StockStatus =
  | "available"
  | "partially_borrowed"
  | "low_stock"
  | "out_of_stock"
  | "has_damaged"
export type LifecycleStatus =
  | "available"
  | "reserved"
  | "borrowed"
  | "in_repair"
  | "disposed"
  | "lost"
export type ConditionStatus = "good" | "light_damage" | "heavy_damage"
export type ChangeType =
  | "stock_in"
  | "stock_out"
  | "adjustment"
  | "transfer_in"
  | "transfer_out"
  | "opname"
  | "loan_out"
  | "loan_return"

export const TRACKING_MODE_LABEL: Record<TrackingMode, string> = {
  individual: "Individual (per unit)",
  quantity: "Kuantitas (per lokasi)",
  consumable: "Habis Pakai",
}

/** Alokasi stok: kebutuhan praktikum versus penelitian. */
export const POOL_LABEL: Record<StockPool, string> = {
  praktikum: "Praktikum",
  penelitian: "Penelitian",
}

export const STOCK_STATUS_LABEL: Record<StockStatus, string> = {
  available: "Tersedia",
  partially_borrowed: "Sebagian Dipinjam",
  low_stock: "Stok Menipis",
  out_of_stock: "Habus / Dipinjam Semua",
  has_damaged: "Ada Unit Rusak-Terkunci",
}

export const LIFECYCLE_LABEL: Record<LifecycleStatus, string> = {
  available: "Tersedia",
  reserved: "Dipesan",
  borrowed: "Dipinjam",
  in_repair: "Perbaikan",
  disposed: "Dilepas",
  lost: "Hilang",
}

export const CONDITION_LABEL: Record<ConditionStatus, string> = {
  good: "Baik",
  light_damage: "Rusak Ringan",
  heavy_damage: "Rusak Berat",
}

export const CHANGE_TYPE_LABEL: Record<ChangeType, string> = {
  stock_in: "Stok Masuk",
  stock_out: "Stok Keluar",
  adjustment: "Penyesuaian",
  transfer_in: "Transfer Masuk",
  transfer_out: "Transfer Keluar",
  opname: "Stock Opname",
  loan_out: "Peminjaman",
  loan_return: "Pengembalian",
}

export interface AssetCategory {
  id: string
  tenant_id: string
  parent_id: string | null
  parent_name: string | null
  code: string
  name: string
  item_count: number
}

export interface StorageLocation {
  id: string
  tenant_id: string
  org_unit_id: string | null
  org_unit_name: string | null
  room_id: string | null
  room_name: string | null
  code: string
  name: string
  unit_count: number
}

export interface AssetItem {
  id: string
  tenant_id: string
  category_id: string
  category_name: string | null
  code: string | null
  name: string
  brand: string | null
  model: string | null
  description: string | null
  tracking_mode: TrackingMode
  pool: StockPool
  unit_name: string | null
  min_stock_threshold: number | null
  is_loanable: boolean
  loan_rules: Record<string, unknown>
  is_active: boolean
  unit_count: number
  stock_quantity: number
  available_qty: number
  borrowed_qty: number
  damaged_qty: number
  stock_status: StockStatus
  created_at: string | null
  updated_at: string | null
}

/** Unit fisik yang sedang dipinjam beserta konteks peminjaman terakhir. */
export interface AssetBorrower extends AssetUnit {
  loaned_at: string | null
}

/** Ringkasan KPI inventaris untuk tab Status Barang. */
export interface InventorySummary {
  total_items: number
  available_units: number
  borrowed_units: number
  damaged_units: number
  stock_quantity: number
}

export interface AssetUnit {
  id: string
  tenant_id: string
  item_id: string
  item_name: string | null
  location_id: string
  location_name: string | null
  asset_code: string | null
  serial_number: string | null
  lifecycle_status: LifecycleStatus
  condition_status: ConditionStatus
  purchase_date: string | null
  purchase_price: number | null
  supplier: string | null
  funding_source: string | null
  warranty_expires_at: string | null
  useful_life_years: number | null
  notes: string | null
  created_at: string | null
  updated_at: string | null
}

export interface AssetStock {
  id: string
  tenant_id: string
  item_id: string
  item_name: string | null
  unit_name: string | null
  location_id: string
  location_name: string | null
  quantity: number
  min_stock_threshold: number | null
  is_below_threshold: boolean
  updated_at: string | null
}

export interface AssetStockLog {
  id: string
  stock_id: string
  actor_id: string
  change_type: ChangeType
  quantity: number
  quantity_after: number
  ref_type: string | null
  ref_id: string | null
  notes: string | null
  created_at: string | null
}

export interface AssetListMeta {
  page: number
  per_page: number
  total: number
  total_pages: number
}

export interface ItemFilters {
  categoryId?: string | null
  trackingMode?: TrackingMode | null
  pool?: StockPool | null
  isActive?: boolean | null
  isLoanable?: boolean | null
  search?: string
  page?: number
  perPage?: number
  /** Nonaktif untuk melewati pemanggilan API bila halaman tak butuh daftar item. */
  enabled?: boolean
}

export interface UnitFilters {
  itemId?: string | null
  locationId?: string | null
  lifecycleStatus?: LifecycleStatus | null
  conditionStatus?: ConditionStatus | null
  search?: string
  page?: number
  perPage?: number
}

export interface StockFilters {
  itemId?: string | null
  locationId?: string | null
  belowThresholdOnly?: boolean
  page?: number
  perPage?: number
}

export interface CategoryInput {
  code: string
  name: string
  parent_id?: string | null
}

export interface LocationInput {
  code: string
  name: string
  org_unit_id?: string | null
  room_id?: string | null
}

export interface ItemInput {
  category_id: string
  name: string
  code?: string | null
  brand?: string | null
  model?: string | null
  description?: string | null
  tracking_mode: TrackingMode
  pool?: StockPool
  unit_name?: string | null
  min_stock_threshold?: number | null
  is_loanable?: boolean
  loan_rules?: Record<string, unknown>
  is_active?: boolean
}

export interface UnitInput {
  item_id: string
  location_id: string
  asset_code?: string | null
  serial_number?: string | null
  lifecycle_status?: LifecycleStatus
  condition_status?: ConditionStatus
  purchase_date?: string | null
  purchase_price?: number | null
  supplier?: string | null
  funding_source?: string | null
  warranty_expires_at?: string | null
  useful_life_years?: number | null
  notes?: string | null
}

export interface StockInput {
  item_id: string
  location_id: string
  quantity: number
  notes?: string | null
}

export interface StockAdjustInput {
  change_type: ChangeType
  quantity: number
  notes?: string | null
}

function unwrap<T>(response: { data: { data: T } }): T {
  return response.data.data
}

function metaOf(response: { data: { meta?: AssetListMeta | null } }): AssetListMeta | null {
  return response.data.meta ?? null
}

// ------------------------------------------------------------------ queries

export function useAssetCategories(enabled = true) {
  return useQuery({
    queryKey: queryKeys.inventory.categories(),
    queryFn: async () => unwrap<AssetCategory[]>(await apiClient.get("/assets/categories")),
    enabled,
  })
}

export function useStorageLocations(enabled = true) {
  return useQuery({
    queryKey: queryKeys.inventory.locations(),
    queryFn: async () => unwrap<StorageLocation[]>(await apiClient.get("/assets/locations")),
    enabled,
  })
}

export function useAssetItems(filters: ItemFilters = {}) {
  const params: Record<string, string | number | boolean> = {}
  if (filters.categoryId) params.category_id = filters.categoryId
  if (filters.trackingMode) params.tracking_mode = filters.trackingMode
  if (filters.pool) params.pool = filters.pool
  if (filters.isActive !== undefined && filters.isActive !== null) {
    params.is_active = filters.isActive
  }
  if (filters.isLoanable !== undefined && filters.isLoanable !== null) {
    params.is_loanable = filters.isLoanable
  }
  if (filters.search) params.search = filters.search
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 50

  return useQuery({
    queryKey: queryKeys.inventory.items(filters),
    queryFn: async () => {
      const resp = await apiClient.get("/assets/items", { params })
      return { items: unwrap<AssetItem[]>(resp), meta: metaOf(resp) }
    },
    enabled: filters.enabled ?? true,
  })
}

export function useAssetUnits(filters: UnitFilters = {}) {
  const params: Record<string, string | number | boolean> = {}
  if (filters.itemId) params.item_id = filters.itemId
  if (filters.locationId) params.location_id = filters.locationId
  if (filters.lifecycleStatus) params.lifecycle_status = filters.lifecycleStatus
  if (filters.conditionStatus) params.condition_status = filters.conditionStatus
  if (filters.search) params.search = filters.search
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 50

  return useQuery({
    queryKey: queryKeys.inventory.units(filters),
    queryFn: async () => {
      const resp = await apiClient.get("/assets/units", { params })
      return { items: unwrap<AssetUnit[]>(resp), meta: metaOf(resp) }
    },
  })
}

export function useAssetStocks(filters: StockFilters = {}) {
  const params: Record<string, string | number | boolean> = {}
  if (filters.itemId) params.item_id = filters.itemId
  if (filters.locationId) params.location_id = filters.locationId
  if (filters.belowThresholdOnly) params.below_threshold_only = true
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 50

  return useQuery({
    queryKey: queryKeys.inventory.stocks(filters),
    queryFn: async () => {
      const resp = await apiClient.get("/assets/stocks", { params })
      return { items: unwrap<AssetStock[]>(resp), meta: metaOf(resp) }
    },
  })
}

export function useAssetStockLogs(stockId: string | null) {
  return useQuery({
    queryKey: queryKeys.inventory.stockLogs(stockId),
    queryFn: async () =>
      unwrap<AssetStockLog[]>(await apiClient.get(`/assets/stocks/${stockId}/logs`)),
    enabled: Boolean(stockId),
  })
}

/** Ringkasan KPI inventaris: total item, unit tersedia, dipinjam, dan terkunci. */
export function useInventorySummary(enabled = true) {
  return useQuery({
    queryKey: queryKeys.inventory.summary(),
    queryFn: async () =>
      unwrap<InventorySummary>(await apiClient.get("/assets/summary")),
    enabled,
  })
}

/** Daftar peminjam aktif untuk satu item (unit berstatus dipinjam). */
export function useItemBorrowers(itemId: string | null) {
  return useQuery({
    queryKey: queryKeys.inventory.borrowers(itemId),
    queryFn: async () =>
      unwrap<AssetBorrower[]>(
        await apiClient.get(`/assets/items/${itemId}/borrowers`),
      ),
    enabled: Boolean(itemId),
  })
}

/** Minta kode barang berikutnya dari server (tombol "Generate Kode Otomatis"). */
export function useGenerateItemCode() {
  return useMutation({
    mutationFn: async (prefix: string) =>
      unwrap<{ code: string }>(
        await apiClient.get("/assets/items/next-code", { params: { prefix } }),
      ),
  })
}

// ---------------------------------------------------------------- mutations

export function useCreateAssetCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: CategoryInput) =>
      unwrap<AssetCategory>(await apiClient.post("/assets/categories", input)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useUpdateAssetCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: Partial<CategoryInput> }) =>
      unwrap<AssetCategory>(await apiClient.patch(`/assets/categories/${id}`, payload)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useDeleteAssetCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(await apiClient.delete(`/assets/categories/${id}`)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useCreateStorageLocation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: LocationInput) =>
      unwrap<StorageLocation>(await apiClient.post("/assets/locations", input)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useUpdateStorageLocation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: Partial<LocationInput> }) =>
      unwrap<StorageLocation>(await apiClient.patch(`/assets/locations/${id}`, payload)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useDeleteStorageLocation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(await apiClient.delete(`/assets/locations/${id}`)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useCreateAssetItem() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: ItemInput) =>
      unwrap<AssetItem>(await apiClient.post("/assets/items", input)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useUpdateAssetItem() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: Partial<ItemInput> }) =>
      unwrap<AssetItem>(await apiClient.patch(`/assets/items/${id}`, payload)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useDeleteAssetItem() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(await apiClient.delete(`/assets/items/${id}`)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useCreateAssetUnit() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: UnitInput) =>
      unwrap<AssetUnit>(await apiClient.post("/assets/units", input)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useUpdateAssetUnit() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: Partial<UnitInput> }) =>
      unwrap<AssetUnit>(await apiClient.patch(`/assets/units/${id}`, payload)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useDeleteAssetUnit() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(await apiClient.delete(`/assets/units/${id}`)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useCreateAssetStock() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: StockInput) =>
      unwrap<AssetStock>(await apiClient.post("/assets/stocks", input)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useAdjustAssetStock() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: StockAdjustInput }) =>
      unwrap<AssetStock>(await apiClient.post(`/assets/stocks/${id}/adjust`, payload)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}

export function useDeleteAssetStock() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<{ id: string; deleted: boolean }>(await apiClient.delete(`/assets/stocks/${id}`)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.inventory.all() })
    },
  })
}
