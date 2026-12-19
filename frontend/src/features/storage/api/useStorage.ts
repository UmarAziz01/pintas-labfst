/**
 * @features/storage/api/useStorage
 *
 * Hook React Query untuk Object Storage. Semua request memakai `apiClient`
 * (JSON) kecuali upload yang memakai `uploadClient` (multipart).
 */

import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { uploadClient } from "@/core/api/uploadClient"
import { queryKeys } from "@/core/api/queryKeys"

export type StorageVisibility = "private" | "restricted" | "public"
export type StorageShareType = "user" | "role" | "link"
export type StorageAssetCategory =
  | "logo"
  | "favicon"
  | "illustration"
  | "banner"
  | "photo"
  | "icon"
  | "document"

export interface StorageFolder {
  id: string
  parent_id: string | null
  name: string
  slug: string
  category: string
  prefix: string
  is_system: boolean
  is_web_asset: boolean
  default_visibility: StorageVisibility
  object_count: number
}

export interface StorageObject {
  id: string
  folder_id: string | null
  filename: string
  original_filename: string
  content_type: string
  size_bytes: number
  sha256: string | null
  visibility: StorageVisibility
  category: string
  is_web_asset: boolean
  asset_category: string | null
  object_key: string
  public_object_key: string | null
  public_url: string | null
  download_count: number
  uploaded_by: string | null
  created_at: string | null
  updated_at: string | null
}

export interface StorageShare {
  id: string
  object_id: string
  share_type: StorageShareType
  user_id: string | null
  user_name: string | null
  user_email: string | null
  role_id: string | null
  role_code: string | null
  role_name: string | null
  token: string | null
  share_url: string | null
  can_download: boolean
  expires_at: string | null
  max_downloads: number | null
  download_count: number
  revoked_at: string | null
  created_at: string | null
}

export interface StorageUsage {
  used_bytes: number
  max_bytes: number
  object_count: number
  plan_code: string
  max_file_bytes: number
}

export interface StorageShareTargetUser {
  id: string
  full_name: string
  email: string
  status: string
  role_codes: string[]
}

export interface StorageShareTargetRole {
  id: string
  code: string
  name: string
}

export interface StorageShareTargets {
  users: StorageShareTargetUser[]
  roles: StorageShareTargetRole[]
}

export interface StorageObjectFilters {
  folderId?: string | null
  visibility?: StorageVisibility | null
  category?: string | null
  assetCategory?: string | null
  isWebAsset?: boolean | null
  search?: string
  page?: number
  perPage?: number
}

export interface StorageDownloadUrl {
  id: string
  url: string
  kind: "public" | "presigned"
  expires_in: number | null
}

function unwrap<T>(response: { data: { data: T } }): T {
  return response.data.data
}

// ------------------------------------------------------------------ queries

export function useStorageFolders() {
  return useQuery({
    queryKey: queryKeys.storage.folders(),
    queryFn: async () => unwrap<StorageFolder[]>(await apiClient.get("/storage/folders")),
  })
}

export function useStorageObjects(filters: StorageObjectFilters = {}) {
  const params: Record<string, string | number | boolean> = {}
  if (filters.folderId) params.folder_id = filters.folderId
  if (filters.visibility) params.visibility = filters.visibility
  if (filters.category) params.category = filters.category
  if (filters.assetCategory) params.asset_category = filters.assetCategory
  if (filters.isWebAsset !== undefined && filters.isWebAsset !== null) {
    params.is_web_asset = filters.isWebAsset
  }
  if (filters.search) params.search = filters.search
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 20

  return useQuery({
    queryKey: queryKeys.storage.objects(filters),
    queryFn: async () =>
      unwrap<StorageObject[]>(await apiClient.get("/storage/objects", { params })),
  })
}

export function useStorageAssets(filters: StorageObjectFilters = {}) {
  const params: Record<string, string | number> = {}
  if (filters.assetCategory) params.asset_category = filters.assetCategory
  if (filters.search) params.search = filters.search
  params.page = filters.page ?? 1
  params.per_page = filters.perPage ?? 24

  return useQuery({
    queryKey: queryKeys.storage.assets(filters),
    queryFn: async () =>
      unwrap<StorageObject[]>(await apiClient.get("/storage/assets", { params })),
  })
}

export function useStorageUsage() {
  return useQuery({
    queryKey: queryKeys.storage.usage(),
    queryFn: async () => unwrap<StorageUsage>(await apiClient.get("/storage/usage")),
  })
}

export function useStorageShares(objectId: string | null) {
  return useQuery({
    queryKey: queryKeys.storage.shares(objectId),
    queryFn: async () =>
      unwrap<StorageShare[]>(
        await apiClient.get(`/storage/objects/${objectId}/shares`),
      ),
    enabled: Boolean(objectId),
  })
}

export function useStorageShareTargets() {
  return useQuery({
    queryKey: queryKeys.storage.shareTargets(),
    queryFn: async () =>
      unwrap<StorageShareTargets>(await apiClient.get("/storage/share-targets")),
  })
}

// ---------------------------------------------------------------- mutations

export interface StorageUploadInput {
  file: File
  folderId?: string | null
  visibility?: StorageVisibility | null
  isWebAsset?: boolean
  assetCategory?: StorageAssetCategory | null
}

export function useUploadStorageObject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ file, folderId, visibility, isWebAsset, assetCategory }: StorageUploadInput) => {
      const form = new FormData()
      form.append("file", file)
      if (folderId) form.append("folder_id", folderId)
      if (visibility) form.append("visibility", visibility)
      if (isWebAsset) form.append("is_web_asset", "true")
      if (assetCategory) form.append("asset_category", assetCategory)
      return unwrap<StorageObject>(
        await uploadClient.post("/storage/objects", form, {
          headers: { "X-Silent-Feedback": "true" },
        }),
      )
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.storage.all() })
    },
  })
}

export interface StorageObjectUpdate {
  filename?: string
  folderId?: string | null
  visibility?: StorageVisibility | null
  isWebAsset?: boolean | null
  assetCategory?: StorageAssetCategory | null
}

export function useUpdateStorageObject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ objectId, ...payload }: StorageObjectUpdate & { objectId: string }) => {
      const body: Record<string, unknown> = {}
      if (payload.filename !== undefined) body.filename = payload.filename
      if (payload.folderId !== undefined) body.folder_id = payload.folderId
      if (payload.visibility !== undefined) body.visibility = payload.visibility
      if (payload.isWebAsset !== undefined) body.is_web_asset = payload.isWebAsset
      if (payload.assetCategory !== undefined) body.asset_category = payload.assetCategory
      return unwrap<StorageObject>(
        await apiClient.patch(`/storage/objects/${objectId}`, body),
      )
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.storage.all() })
    },
  })
}

export function useDeleteStorageObject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (objectId: string) =>
      unwrap<{ id: string; deleted: boolean }>(
        await apiClient.delete(`/storage/objects/${objectId}`),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.storage.all() })
    },
  })
}

export function useStorageDownloadUrl() {
  return useMutation({
    mutationFn: async (
      input: string | { objectId: string; disposition?: "inline" | "attachment" },
    ) => {
      const objectId = typeof input === "string" ? input : input.objectId
      const disposition =
        typeof input === "string" ? "attachment" : (input.disposition ?? "attachment")
      return unwrap<StorageDownloadUrl>(
        await apiClient.post(`/storage/objects/${objectId}/download-url`, {
          disposition,
        }),
      )
    },
  })
}

export function useStoragePreviewUrl(objectId: string | null) {
  return useQuery({
    queryKey: queryKeys.storage.previewUrl(objectId),
    queryFn: async () =>
      unwrap<StorageDownloadUrl>(
        await apiClient.post(`/storage/objects/${objectId}/download-url`, {
          disposition: "inline",
        }),
      ),
    enabled: Boolean(objectId),
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
}

/**
 * URL pratinjau inline untuk beberapa objek sekaligus.
 *
 * Dipakai desainer template surat yang harus menampilkan gambar-gambar kop
 * surat di kanvas sekaligus, bukan satu per satu.
 */
export function useStoragePreviewUrls(objectIds: string[]) {
  const unique = Array.from(new Set(objectIds.filter(Boolean)))
  const results = useQueries({
    queries: unique.map((objectId) => ({
      queryKey: queryKeys.storage.previewUrl(objectId),
      queryFn: async () =>
        unwrap<StorageDownloadUrl>(
          await apiClient.post(`/storage/objects/${objectId}/download-url`, {
            disposition: "inline",
          }),
        ),
      staleTime: 5 * 60 * 1000,
      retry: false,
    })),
  })
  const map = new Map<string, string>()
  results.forEach((result, index) => {
    if (result.data?.url) map.set(unique[index], result.data.url)
  })
  return map
}

export function useUpdateStorageFolder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      folderId,
      name,
      parentId,
      moveToRoot,
      defaultVisibility,
    }: {
      folderId: string
      name?: string
      parentId?: string | null
      moveToRoot?: boolean
      defaultVisibility?: StorageVisibility
    }) => {
      const body: Record<string, unknown> = {}
      if (name !== undefined) body.name = name
      if (parentId !== undefined) body.parent_id = parentId
      if (moveToRoot !== undefined) body.move_to_root = moveToRoot
      if (defaultVisibility !== undefined) body.default_visibility = defaultVisibility
      return unwrap<StorageFolder>(
        await apiClient.patch(`/storage/folders/${folderId}`, body),
      )
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.storage.all() })
    },
  })
}

export function useDeleteStorageFolder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      folderId,
      force = false,
    }: {
      folderId: string
      force?: boolean
    }) =>
      unwrap<{ id: string; deleted: boolean; deleted_objects: number }>(
        await apiClient.delete(`/storage/folders/${folderId}`, {
          params: { force },
        }),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.storage.all() })
    },
  })
}

export function usePublishStorageObject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (objectId: string) =>
      unwrap<{ id: string; public_url: string; already_published: boolean }>(
        await apiClient.post(`/storage/objects/${objectId}/publish`),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.storage.all() })
    },
  })
}

export function useUnpublishStorageObject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (objectId: string) =>
      unwrap<{ id: string; public_url: string | null; already_published: boolean }>(
        await apiClient.post(`/storage/objects/${objectId}/unpublish`),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.storage.all() })
    },
  })
}

export interface StorageShareInput {
  objectId: string
  shareType: StorageShareType
  userId?: string | null
  roleId?: string | null
  canDownload?: boolean
  expiresInHours?: number | null
  maxDownloads?: number | null
}

export function useCreateStorageShare() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: StorageShareInput) => {
      const body: Record<string, unknown> = { share_type: input.shareType }
      if (input.userId) body.user_id = input.userId
      if (input.roleId) body.role_id = input.roleId
      if (input.canDownload !== undefined) body.can_download = input.canDownload
      if (input.expiresInHours) body.expires_in_hours = input.expiresInHours
      if (input.maxDownloads) body.max_downloads = input.maxDownloads
      return unwrap<StorageShare>(
        await apiClient.post(`/storage/objects/${input.objectId}/shares`, body),
      )
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.storage.all() })
    },
  })
}

export function useRevokeStorageShare() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (shareId: string) =>
      unwrap<{ id: string; revoked: boolean }>(
        await apiClient.delete(`/storage/shares/${shareId}`),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.storage.all() })
    },
  })
}

export function useCreateStorageFolder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: {
      name: string
      parentId?: string | null
      category?: string
      defaultVisibility?: StorageVisibility
    }) => {
      const body: Record<string, unknown> = { name: input.name }
      if (input.parentId) body.parent_id = input.parentId
      if (input.category) body.category = input.category
      if (input.defaultVisibility) body.default_visibility = input.defaultVisibility
      return unwrap<StorageFolder>(await apiClient.post("/storage/folders", body))
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.storage.all() })
    },
  })
}
