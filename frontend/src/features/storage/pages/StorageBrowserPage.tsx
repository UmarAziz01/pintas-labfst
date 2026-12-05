import { useMemo, useState } from "react"
import {
  Copy,
  Download,
  ExternalLink,
  Eye,
  FolderPlus,
  Globe,
  HardDrive,
  Loader2,
  MoreHorizontal,
  Pencil,
  Share2,
  Trash2,
  Upload,
  Undo2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { PageHeader } from "@/components/PageHeader"
import { StorageFolderTree } from "@/features/storage/components/StorageFolderTree"
import { StorageUploadDialog } from "@/features/storage/components/StorageUploadDialog"
import { StorageShareDialog } from "@/features/storage/components/StorageShareDialog"
import { StoragePreviewDialog } from "@/features/storage/components/StoragePreviewDialog"
import { StorageVisibilityBadge } from "@/features/storage/components/StorageVisibilityBadge"
import {
  useCreateStorageFolder,
  useDeleteStorageFolder,
  useDeleteStorageObject,
  usePublishStorageObject,
  useStorageDownloadUrl,
  useStorageFolders,
  useStorageObjects,
  useStorageUsage,
  useUnpublishStorageObject,
  useUpdateStorageFolder,
  useUpdateStorageObject,
  type StorageFolder,
  type StorageObject,
  type StorageVisibility,
} from "@/features/storage/api/useStorage"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import { hasPermission } from "@/core/auth/navigation"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"
import { formatBytes, formatDate, isImage } from "@/features/storage/utils/format"

export default function StorageBrowserPage() {
  useDocumentTitle("Object Storage")
  const permissions = useEffectivePermissions()
  const updateFolder = useUpdateStorageFolder()
  const deleteFolder = useDeleteStorageFolder()
  const canUpload = hasPermission(permissions, ["storage:upload"])
  const canManage = hasPermission(permissions, ["storage:manage"])
  const canPublish = hasPermission(permissions, ["storage:publish"])
  const canShare = hasPermission(permissions, ["storage:share"])
  const canDelete = hasPermission(permissions, ["storage:delete"])
  const canDownload = hasPermission(permissions, ["storage:download"])

  const [folderId, setFolderId] = useState<string | null>(null)
  const [visibilityFilter, setVisibilityFilter] = useState<StorageVisibility | "">("")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)

  const [uploadOpen, setUploadOpen] = useState(false)
  const [shareTarget, setShareTarget] = useState<StorageObject | null>(null)
  const [renameTarget, setRenameTarget] = useState<StorageObject | null>(null)
  const [renameValue, setRenameValue] = useState("")
  const [deleteTarget, setDeleteTarget] = useState<StorageObject | null>(null)
  const [folderDialogOpen, setFolderDialogOpen] = useState(false)
  const [folderParent, setFolderParent] = useState<StorageFolder | null>(null)
  const [folderName, setFolderName] = useState("")
  const [previewTarget, setPreviewTarget] = useState<StorageObject | null>(null)
  const [renameFolderTarget, setRenameFolderTarget] = useState<StorageFolder | null>(
    null,
  )
  const [renameFolderValue, setRenameFolderValue] = useState("")
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<StorageFolder | null>(
    null,
  )
  const [forceDeleteFolder, setForceDeleteFolder] = useState(false)

  const foldersQ = useStorageFolders()
  const objectsQ = useStorageObjects({
    folderId,
    visibility: visibilityFilter || null,
    search: search.trim() || undefined,
    page,
    perPage: 20,
  })
  const usageQ = useStorageUsage()
  const downloadUrl = useStorageDownloadUrl()
  const publish = usePublishStorageObject()
  const unpublish = useUnpublishStorageObject()
  const remove = useDeleteStorageObject()
  const updateObject = useUpdateStorageObject()
  const createFolder = useCreateStorageFolder()

  const folders = useMemo(() => foldersQ.data ?? [], [foldersQ.data])
  const objects = useMemo(() => objectsQ.data ?? [], [objectsQ.data])
  const usage = usageQ.data
  const selectedFolder = folders.find((f) => f.id === folderId) ?? null

  const toast = (
    severity: "success" | "error" | "info",
    title: string,
    message: string,
  ) => useFeedbackStore.getState().pushToast({ severity, title, message })

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast("success", "Disalin", `${label} berhasil disalin ke clipboard.`)
    } catch {
      toast("error", "Gagal Menyalin", "Browser menolak akses clipboard.")
    }
  }

  const handleDownload = async (obj: StorageObject) => {
    try {
      const result = await downloadUrl.mutateAsync(obj.id)
      window.open(result.url, "_blank", "noopener")
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const handlePublish = async (obj: StorageObject) => {
    try {
      const result = await publish.mutateAsync(obj.id)
      if (result.public_url) {
        await copyText(result.public_url, "Link publik")
      }
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const handleUnpublish = async (obj: StorageObject) => {
    try {
      await unpublish.mutateAsync(obj.id)
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await remove.mutateAsync(deleteTarget.id)
      toast("success", "Berkas Dihapus", `${deleteTarget.filename} dihapus dari storage.`)
      setDeleteTarget(null)
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const handleCreateFolder = async () => {
    if (!folderName.trim()) return
    try {
      await createFolder.mutateAsync({
        name: folderName.trim(),
        parentId: folderParent?.id ?? null,
      })
      setFolderDialogOpen(false)
      setFolderName("")
      setFolderParent(null)
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const openFolderDialog = (parent: StorageFolder | null) => {
    setFolderParent(parent)
    setFolderName("")
    setFolderDialogOpen(true)
  }

  const handleMoveFolder = async (
    sourceFolderId: string,
    targetParentId: string | null,
  ) => {
    try {
      await updateFolder.mutateAsync({
        folderId: sourceFolderId,
        parentId: targetParentId,
        moveToRoot: targetParentId === null,
      })
      toast("success", "Folder Dipindahkan", "Struktur folder berhasil diperbarui.")
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const handleMoveObjectToFolder = async (
    objectId: string,
    targetFolderId: string,
  ) => {
    try {
      await updateObject.mutateAsync({ objectId, folderId: targetFolderId })
      toast("success", "Berkas Dipindahkan", "Berkas dipindahkan ke folder tujuan.")
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const handleOpenNewTab = async (obj: StorageObject) => {
    try {
      const result = await downloadUrl.mutateAsync({
        objectId: obj.id,
        disposition: "inline",
      })
      window.open(result.url, "_blank", "noopener")
    } catch {
      // Toast dari interceptor axios.
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Object Storage"
        description="Kelola seluruh berkas tenant: privat, restricted per penerima, atau publik lewat link permanen."
        icon={HardDrive}
        actions={
          <>
            {canUpload && (
              <Button onClick={() => setUploadOpen(true)}>
                <Upload className="h-4 w-4" />
                Unggah
              </Button>
            )}
            {canManage && (
              <Button variant="outline" onClick={() => openFolderDialog(null)}>
                <FolderPlus className="h-4 w-4" />
                Folder Baru
              </Button>
            )}
          </>
        }
      />

      {usage && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 text-sm">
            <span>
              <span className="text-muted-foreground">Terpakai:</span>{" "}
              <span className="font-medium">{formatBytes(usage.used_bytes)}</span>
            </span>
            <span>
              <span className="text-muted-foreground">Kuota:</span>{" "}
              <span className="font-medium">{formatBytes(usage.max_bytes)}</span>
            </span>
            <span>
              <span className="text-muted-foreground">Jumlah berkas:</span>{" "}
              <span className="font-medium">{usage.object_count}</span>
            </span>
            <span>
              <span className="text-muted-foreground">Paket:</span>{" "}
              <span className="font-medium">{usage.plan_code}</span>
            </span>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Folder</CardTitle>
          </CardHeader>
          <CardContent>
            <StorageFolderTree
              folders={folders}
              selectedFolderId={folderId}
              onSelect={(id) => {
                setFolderId(id)
                setPage(1)
              }}
              onCreateChild={canManage ? (parent) => openFolderDialog(parent) : undefined}
              onRename={
                canManage
                  ? (folder) => {
                      setRenameFolderTarget(folder)
                      setRenameFolderValue(folder.name)
                    }
                  : undefined
              }
              onDelete={
                canManage
                  ? (folder) => {
                      setDeleteFolderTarget(folder)
                      setForceDeleteFolder(false)
                    }
                  : undefined
              }
              onMoveFolder={canManage ? handleMoveFolder : undefined}
              onMoveObject={canManage ? handleMoveObjectToFolder : undefined}
              canManage={canManage}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {selectedFolder ? selectedFolder.name : "Semua Berkas"}
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Cari nama berkas..."
                className="h-8 max-w-xs"
              />
              <select
                value={visibilityFilter}
                onChange={(e) => {
                  setVisibilityFilter(e.target.value as StorageVisibility | "")
                  setPage(1)
                }}
                className="h-8 rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="">Semua visibilitas</option>
                <option value="private">Privat</option>
                <option value="restricted">Restricted</option>
                <option value="public">Publik</option>
              </select>
            </div>
          </CardHeader>
          <CardContent>
            {objectsQ.isLoading ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : objects.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Belum ada berkas di lokasi ini.
              </p>
            ) : (
              <ul className="divide-y">
                {objects.map((obj) => (
                  <li
                    key={obj.id}
                    draggable={canManage}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("application/x-storage-object", obj.id)
                      e.dataTransfer.effectAllowed = "move"
                    }}
                    className="flex items-center gap-3 py-2.5"
                  >
                    {isImage(obj.content_type) && obj.public_url ? (
                      <img
                        src={obj.public_url}
                        alt={obj.filename}
                        className="h-9 w-9 shrink-0 rounded object-cover"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-muted text-[10px] font-medium uppercase text-muted-foreground">
                        {obj.filename.split(".").pop()?.slice(0, 4) ?? "?"}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewTarget(obj)}
                      className="min-w-0 flex-1 text-left hover:underline"
                    >
                      <p className="truncate text-sm font-medium">{obj.filename}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatBytes(obj.size_bytes)} · {formatDate(obj.created_at)}
                        {obj.asset_category ? ` · ${obj.asset_category}` : ""}
                      </p>
                    </button>
                    <StorageVisibilityBadge visibility={obj.visibility} />
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        }
                      />
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setPreviewTarget(obj)}>
                          <Eye className="h-4 w-4" />
                          Pratinjau
                        </DropdownMenuItem>
                        {canDownload && (
                          <DropdownMenuItem onSelect={() => handleDownload(obj)}>
                            <Download className="h-4 w-4" />
                            Unduh
                          </DropdownMenuItem>
                        )}
                        {canDownload && (
                          <DropdownMenuItem onSelect={() => handleOpenNewTab(obj)}>
                            <ExternalLink className="h-4 w-4" />
                            Buka di Tab Baru
                          </DropdownMenuItem>
                        )}
                        {obj.public_url && (
                          <DropdownMenuItem
                            onSelect={() => copyText(obj.public_url!, "Link publik")}
                          >
                            <Copy className="h-4 w-4" />
                            Salin link publik
                          </DropdownMenuItem>
                        )}
                        {canShare && (
                          <DropdownMenuItem onSelect={() => setShareTarget(obj)}>
                            <Share2 className="h-4 w-4" />
                            Bagikan…
                          </DropdownMenuItem>
                        )}
                        {canPublish &&
                          (obj.public_object_key ? (
                            <DropdownMenuItem onSelect={() => handleUnpublish(obj)}>
                              <Undo2 className="h-4 w-4" />
                              Tarik dari publik
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem onSelect={() => handlePublish(obj)}>
                              <Globe className="h-4 w-4" />
                              Publish (link publik)
                            </DropdownMenuItem>
                          ))}
                        {canManage && (
                          <DropdownMenuItem
                            onSelect={() => {
                              setRenameTarget(obj)
                              setRenameValue(obj.filename)
                            }}
                          >
                            <Pencil className="h-4 w-4" />
                            Ubah nama
                          </DropdownMenuItem>
                        )}
                        {canDelete && (
                          <DropdownMenuItem
                            className="text-destructive"
                            onSelect={() => setDeleteTarget(obj)}
                          >
                            <Trash2 className="h-4 w-4" />
                            Hapus
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
              <span>Halaman {page}</span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="xs"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Sebelumnya
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={objects.length < 20}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      
      <StoragePreviewDialog
        object={previewTarget}
        onOpenChange={(open) => !open && setPreviewTarget(null)}
        onDownload={canDownload ? handleDownload : undefined}
      />

      <Dialog
        open={Boolean(renameFolderTarget)}
        onOpenChange={(open) => !open && setRenameFolderTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ubah Nama Folder</DialogTitle>
          </DialogHeader>
          <Input
            value={renameFolderValue}
            onChange={(e) => setRenameFolderValue(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameFolderTarget(null)}>
              Batal
            </Button>
            <Button
              disabled={!renameFolderValue.trim() || updateFolder.isPending}
              onClick={async () => {
                if (!renameFolderTarget) return
                await updateFolder.mutateAsync({
                  folderId: renameFolderTarget.id,
                  name: renameFolderValue.trim(),
                })
                setRenameFolderTarget(null)
              }}
            >
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteFolderTarget)}
        onOpenChange={(open) => !open && setDeleteFolderTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Folder</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              Yakin ingin menghapus folder{" "}
              <span className="font-medium text-foreground">{deleteFolderTarget?.name}</span>?
            </p>
            <label className="flex items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={forceDeleteFolder}
                onChange={(e) => setForceDeleteFolder(e.target.checked)}
              />
              Hapus paksa beserta seluruh sub-folder dan berkas di dalamnya
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteFolderTarget(null)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={deleteFolder.isPending}
              onClick={async () => {
                if (!deleteFolderTarget) return
                await deleteFolder.mutateAsync({
                  folderId: deleteFolderTarget.id,
                  force: forceDeleteFolder,
                })
                if (folderId === deleteFolderTarget.id) setFolderId(null)
                setDeleteFolderTarget(null)
              }}
            >
              Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <StorageUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        defaultFolderId={folderId}
      />

      <StorageShareDialog
        open={Boolean(shareTarget)}
        onOpenChange={(open) => !open && setShareTarget(null)}
        object={shareTarget}
      />

      <Dialog open={Boolean(renameTarget)} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ubah Nama Berkas</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="storage-rename">Nama baru</Label>
            <Input
              id="storage-rename"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameTarget(null)}>
              Batal
            </Button>
            <Button
              disabled={!renameValue.trim() || updateObject.isPending}
              onClick={async () => {
                if (!renameTarget) return
                try {
                  await updateObject.mutateAsync({
                    objectId: renameTarget.id,
                    filename: renameValue.trim(),
                  })
                  setRenameTarget(null)
                } catch {
                  // Toast dari interceptor axios.
                }
              }}
            >
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Berkas</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Berkas <span className="font-medium">{deleteTarget?.filename}</span> dan
            salinan publiknya akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Batal
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={folderDialogOpen} onOpenChange={setFolderDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Buat Folder</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="storage-folder-name">Nama folder</Label>
            <Input
              id="storage-folder-name"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder="Contoh: Proposal 2026"
            />
            {folderParent && (
              <p className="text-xs text-muted-foreground">
                Dibuat di dalam “{folderParent.name}”.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFolderDialogOpen(false)}>
              Batal
            </Button>
            <Button
              disabled={!folderName.trim() || createFolder.isPending}
              onClick={handleCreateFolder}
            >
              {createFolder.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Buat
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
