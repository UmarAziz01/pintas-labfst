import { useMemo, useState } from "react"
import { Copy, Globe, Images, Link2, Loader2, Undo2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import { StorageUploadDialog } from "@/features/storage/components/StorageUploadDialog"
import { StorageVisibilityBadge } from "@/features/storage/components/StorageVisibilityBadge"
import {
  usePublishStorageObject,
  useStorageAssets,
  useStorageFolders,
  useUnpublishStorageObject,
  type StorageAssetCategory,
} from "@/features/storage/api/useStorage"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import { hasPermission } from "@/core/auth/navigation"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import { ASSET_CATEGORY_LABEL, formatBytes } from "@/features/storage/utils/format"

const CATEGORIES: StorageAssetCategory[] = [
  "logo",
  "favicon",
  "illustration",
  "banner",
  "photo",
  "icon",
  "document",
]

export default function StorageAssetsPage() {
  useDocumentTitle("Aset Web")
  const permissions = useEffectivePermissions()
  const canUpload = hasPermission(permissions, ["storage:upload"])
  const canPublish = hasPermission(permissions, ["storage:publish"])

  const [category, setCategory] = useState<StorageAssetCategory | "">("")
  const [search, setSearch] = useState("")
  const [uploadOpen, setUploadOpen] = useState(false)

  const foldersQ = useStorageFolders()
  const assetsQ = useStorageAssets({
    assetCategory: category || null,
    search: search.trim() || undefined,
    perPage: 60,
  })
  const publish = usePublishStorageObject()
  const unpublish = useUnpublishStorageObject()

  const assets = useMemo(() => assetsQ.data ?? [], [assetsQ.data])
  const webAssetFolder = useMemo(
    () => (foldersQ.data ?? []).find((f) => f.is_web_asset) ?? null,
    [foldersQ.data],
  )

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      useFeedbackStore.getState().pushToast({
        severity: "success",
        title: "Disalin",
        message: `${label} berhasil disalin ke clipboard.`,
      })
    } catch {
      useFeedbackStore.getState().pushToast({
        severity: "error",
        title: "Gagal Menyalin",
        message: "Browser menolak akses clipboard.",
      })
    }
  }

  const handlePublish = async (objectId: string) => {
    try {
      const result = await publish.mutateAsync(objectId)
      if (result.public_url) {
        await copyText(result.public_url, "Link publik")
      }
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const handleUnpublish = async (objectId: string) => {
    try {
      await unpublish.mutateAsync(objectId)
    } catch {
      // Toast dari interceptor axios.
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Aset Web"
        description="Logo, favicon, ilustrasi, dan banner yang dipakai langsung di halaman web tanpa perlu login."
        // icon={Images}
        actions={
          canUpload ? (
            <Button onClick={() => setUploadOpen(true)}>
              <Upload className="h-4 w-4" />
              Unggah Aset
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pustaka Aset</CardTitle>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari aset..."
              className="h-8 max-w-xs"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as StorageAssetCategory | "")}
              className="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="">Semua kategori</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {ASSET_CATEGORY_LABEL[c] ?? c}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {assetsQ.isLoading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : assets.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Belum ada aset web. Unggah gambar lalu publish untuk mendapat link
              permanen.
            </p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {assets.map((asset) => (
                <li
                  key={asset.id}
                  className="group overflow-hidden rounded-lg border border-border"
                >
                  <div className="flex h-32 items-center justify-center bg-muted">
                    {asset.public_url ? (
                      <img
                        src={asset.public_url}
                        alt={asset.filename}
                        className="h-full w-full object-contain p-2"
                      />
                    ) : (
                      <span className="px-3 text-center text-xs text-muted-foreground">
                        Belum dipublikasikan — pratinjau tidak tersedia
                      </span>
                    )}
                  </div>
                  <div className="space-y-2 p-3">
                    <p className="truncate text-sm font-medium">{asset.filename}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatBytes(asset.size_bytes)}
                      {asset.asset_category
                        ? ` · ${ASSET_CATEGORY_LABEL[asset.asset_category] ?? asset.asset_category}`
                        : ""}
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <StorageVisibilityBadge visibility={asset.visibility} />
                      <div className="flex gap-1">
                        {asset.public_url && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Salin link publik"
                            onClick={() => copyText(asset.public_url!, "Link publik")}
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                        )}
                        {canPublish &&
                          (asset.public_object_key ? (
                            <Button
                              variant="outline"
                              size="xs"
                              title="Tarik dari publik"
                              onClick={() => handleUnpublish(asset.id)}
                            >
                              <Undo2 className="h-3.5 w-3.5" />
                              Tarik dari publik
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="xs"
                              title="Publish ke link publik"
                              onClick={() => handlePublish(asset.id)}
                            >
                              <Globe className="h-3.5 w-3.5" />
                              Publish
                            </Button>
                          ))}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cara Pakai</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p className="flex items-start gap-2">
            <Link2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Aset yang sudah dipublish punya <em>link permanen</em> — bisa langsung
              dipakai di <code>&lt;img src="..."&gt;</code> tanpa login.
            </span>
          </p>
          <p className="flex items-start gap-2">
            <Globe className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Aset yang belum dipublish hanya bisa diunduh lewat tautan sementara yang
              dibuat server setelah pemeriksaan hak akses.
            </span>
          </p>
        </CardContent>
      </Card>

      <StorageUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        fixedFolderId={webAssetFolder?.id ?? null}
      />
    </div>
  )
}
