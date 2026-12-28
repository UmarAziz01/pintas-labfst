import { useEffect, useMemo, useState } from "react"
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FolderPlus,
  Globe,
  Grid2X2,
  HardDrive,
  Info,
  LayoutList,
  Loader2,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Share2,
  Trash2,
  Undo2,
  Unlink,
  Upload,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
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
import { StorageDriveDialog } from "@/features/storage/components/StorageDriveDialog"
import { StorageFolderPanel } from "@/features/storage/components/StorageFolderPanel"
import { StoragePreviewDialog } from "@/features/storage/components/StoragePreviewDialog"
import { StorageShareDialog } from "@/features/storage/components/StorageShareDialog"
import { StorageThumb } from "@/features/storage/components/StorageThumb"
import { StorageUploadDialog } from "@/features/storage/components/StorageUploadDialog"
import { StorageVisibilityBadge } from "@/features/storage/components/StorageVisibilityBadge"
import {
  useCreateStorageFolder,
  useDeleteStorageFolder,
  useDeleteStorageObject,
  usePublishStorageObject,
  useStorageDownloadUrl,
  useStorageDriveStatus,
  useStorageFolders,
  useStorageObjects,
  useStorageUsage,
  useSyncStorageDrive,
  useUnlinkStorageDriveObject,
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

type ViewMode = "grid" | "list"
type DriveFilter = "all" | "synced" | "local"

export default function StorageBrowserPage() {
  useDocumentTitle("Penyimpanan Berkas")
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
  const [driveFilter, setDriveFilter] = useState<DriveFilter>("all")
  const [view, setView] = useState<ViewMode>("grid")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const [uploadOpen, setUploadOpen] = useState(false)
  const [driveOpen, setDriveOpen] = useState(false)
  const [shareTarget, setShareTarget] = useState<StorageObject | null>(null)
  const [renameTarget, setRenameTarget] = useState<StorageObject | null>(null)
  const [renameValue, setRenameValue] = useState("")
  const [deleteTarget, setDeleteTarget] = useState<StorageObject | null>(null)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [folderDialogOpen, setFolderDialogOpen] = useState(false)
  const [folderParent, setFolderParent] = useState<StorageFolder | null>(null)
  const [folderName, setFolderName] = useState("")
  const [folderSyncToDrive, setFolderSyncToDrive] = useState(false)
  const [previewTarget, setPreviewTarget] = useState<StorageObject | null>(null)
  const [renameFolderTarget, setRenameFolderTarget] = useState<StorageFolder | null>(null)
  const [renameFolderValue, setRenameFolderValue] = useState("")
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<StorageFolder | null>(null)
  const [forceDeleteFolder, setForceDeleteFolder] = useState(false)

  const foldersQ = useStorageFolders()
  const objectsQ = useStorageObjects({
    folderId,
    includeDescendants: Boolean(folderId),
    visibility: visibilityFilter || null,
    search: search.trim() || undefined,
    page,
    perPage: 40,
  })
  const usageQ = useStorageUsage()
  const driveStatusQ = useStorageDriveStatus()
  const downloadUrl = useStorageDownloadUrl()
  const publish = usePublishStorageObject()
  const unpublish = useUnpublishStorageObject()
  const remove = useDeleteStorageObject()
  const updateObject = useUpdateStorageObject()
  const createFolder = useCreateStorageFolder()
  const syncDrive = useSyncStorageDrive()
  const unlinkDrive = useUnlinkStorageDriveObject()

  const folders = useMemo(() => foldersQ.data ?? [], [foldersQ.data])
  const usage = usageQ.data
  const driveStatus = driveStatusQ.data
  const selectedFolder = folders.find((f) => f.id === folderId) ?? null

  const objects = useMemo(() => {
    const rows = objectsQ.data ?? []
    if (driveFilter === "all") return rows
    return rows.filter((row) =>
      driveFilter === "synced" ? Boolean(row.drive_file_id) : !row.drive_file_id,
    )
  }, [objectsQ.data, driveFilter])

  const selected = objects.find((o) => o.id === selectedId) ?? null

  /** Folder anak yang mewarisi status sinkron dari induknya. */
  const inheritedDriveIds = useMemo(() => {
    const byId = new Map(folders.map((f) => [f.id, f]))
    const inherited = new Set<string>()
    folders.forEach((folder) => {
      let parentId = folder.parent_id
      while (parentId) {
        const parent = byId.get(parentId)
        if (!parent) break
        if (parent.sync_to_drive) {
          inherited.add(folder.id)
          break
        }
        parentId = parent.parent_id
      }
    })
    return inherited
  }, [folders])

  const folderPath = useMemo(() => {
    const byId = new Map(folders.map((f) => [f.id, f]))
    const parts: string[] = []
    let current = selectedFolder
    while (current) {
      parts.unshift(current.name)
      current = current.parent_id ? (byId.get(current.parent_id) ?? null) : null
    }
    return parts.join(" / ")
  }, [folders, selectedFolder])

  useEffect(() => {
    setSelectedIds(new Set())
  }, [folderId, visibilityFilter, driveFilter, search, page])

  const allOnPageSelected = objects.length > 0 && objects.every((o) => selectedIds.has(o.id))
  const someSelected = selectedIds.size > 0 && !allOnPageSelected

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAllOnPage = () => {
    setSelectedIds(allOnPageSelected ? new Set() : new Set(objects.map((o) => o.id)))
  }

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

  const handlePublish = async (obj: StorageObject) => {
    try {
      const result = await publish.mutateAsync(obj.id)
      if (result.public_url) await copyText(result.public_url, "Link publik")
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

  const handleBulkDelete = async () => {
    const ids = [...selectedIds]
    if (ids.length === 0) return
    setBulkDeleting(true)
    const results = await Promise.allSettled(ids.map((id) => remove.mutateAsync(id)))
    setBulkDeleting(false)

    const failed = results.filter((r) => r.status === "rejected").length
    const ok = ids.length - failed
    toast(
      failed === 0 ? "success" : "info",
      "Hapus Massal Selesai",
      failed === 0
        ? `${ok} berkas dihapus dari storage.`
        : `${ok} berkas dihapus, ${failed} gagal.`,
    )
    setSelectedIds(new Set())
    setBulkDeleteOpen(false)
  }

  const handleCreateFolder = async () => {
    if (!folderName.trim()) return
    try {
      const created = await createFolder.mutateAsync({
        name: folderName.trim(),
        parentId: folderParent?.id ?? null,
      })
      if (folderSyncToDrive && created?.id) {
        await updateFolder.mutateAsync({
          folderId: created.id,
          syncToDrive: true,
        })
      }
      setFolderDialogOpen(false)
      setFolderName("")
      setFolderParent(null)
      setFolderSyncToDrive(false)
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const openFolderDialog = (parent: StorageFolder | null) => {
    setFolderParent(parent)
    setFolderName("")
    setFolderSyncToDrive(false)
    setFolderDialogOpen(true)
  }

  const handleToggleDrive = async (folder: StorageFolder, enabled: boolean) => {
    try {
      await updateFolder.mutateAsync({ folderId: folder.id, syncToDrive: enabled })
      toast(
        "success",
        enabled ? "Sinkronisasi Aktif" : "Sinkronisasi Nonaktif",
        `Folder “${folder.name}” ${enabled ? "akan disinkronkan" : "tidak lagi disinkronkan"} ke Google Drive.`,
      )
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const handleSyncDrive = async () => {
    try {
      const result = await syncDrive.mutateAsync()
      toast(
        "success",
        "Sinkronisasi Selesai",
        `${result.uploaded} berkas diunggah, ${result.skipped} dilewati, ${result.failed} gagal.`,
      )
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const handleUnlinkDrive = async (obj: StorageObject) => {
    try {
      await unlinkDrive.mutateAsync(obj.id)
      toast("info", "Dilepas dari Drive", `Salinan Drive untuk ${obj.filename} dihapus.`)
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const activeName = selectedFolder ? selectedFolder.name : "Semua Berkas"
  const driveConnected = Boolean(driveStatus?.connected)
  const driveState = !driveStatus?.enabled
    ? { label: "Nonaktif", variant: "secondary" as const }
    : !driveConnected
      ? { label: "Terputus", variant: "destructive" as const }
      : { label: "Tersinkron", variant: "default" as const }

  const extOf = (obj: StorageObject) =>
    obj.filename.split(".").pop()?.slice(0, 4).toUpperCase() ?? "?"

  return (
    <div className="space-y-4">
      <PageHeader
        title="Penyimpanan Berkas"
        description="Kelola seluruh berkas tenant: privat, restricted per penerima, atau publik lewat link permanen."
        actions={
          <>
            <Button variant="outline" onClick={() => setDriveOpen(true)}>
              <HardDrive className="h-4 w-4" />
              Integrasi Google Drive
            </Button>
            {canManage && (
              <Button variant="outline" onClick={() => openFolderDialog(null)}>
                <FolderPlus className="h-4 w-4" />
                Folder Baru
              </Button>
            )}
            {canUpload && (
              <Button onClick={() => setUploadOpen(true)}>
                <Upload className="h-4 w-4" />
                Unggah
              </Button>
            )}
          </>
        }
      />

      {/* Ringkasan kuota + status Drive */}
      <div className="flex flex-wrap gap-4">
        {usage && (
          <Card className="flex min-w-[280px] flex-1 flex-wrap items-center gap-x-8 gap-y-3 px-5 py-3.5">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Terpakai
              </p>
              <p className="text-sm font-semibold">{formatBytes(usage.used_bytes)}</p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Kuota
              </p>
              <p className="text-sm font-semibold">{formatBytes(usage.max_bytes)}</p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Jumlah berkas
              </p>
              <p className="text-sm font-semibold">{usage.object_count}</p>
            </div>
            <Badge variant="secondary" className="ml-auto">
              Paket {usage.plan_code}
            </Badge>
          </Card>
        )}

        <Card className="flex min-w-[280px] flex-1 items-center gap-4 px-5 py-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border bg-background">
            <HardDrive className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold">Google Drive</p>
              <Badge variant={driveState.variant}>{driveState.label}</Badge>
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {driveConnected
                ? `${driveStatus?.synced_folders ?? 0} folder · ${
                    driveStatus?.synced_objects ?? 0
                  } berkas tersinkron`
                : "Hubungkan akun Google untuk menyalin folder ke Drive."}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" size="xs" onClick={() => setDriveOpen(true)}>
              Kelola
            </Button>
            <Button
              size="xs"
              onClick={handleSyncDrive}
              disabled={!driveConnected || syncDrive.isPending}
            >
              {syncDrive.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Sinkronkan
            </Button>
          </div>
        </Card>
      </div>

      <div className="grid min-h-[520px] grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Panel folder */}
        <Card className="flex min-h-0 flex-col overflow-hidden lg:col-span-3">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="text-sm font-semibold">Folder</h2>
            <button
              type="button"
              onClick={() => setFolderId(null)}
              className={`text-xs ${
                folderId === null
                  ? "font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Semua berkas
            </button>
          </div>
          <p className="border-b bg-muted/30 px-4 py-2 text-[11px] text-muted-foreground">
            Centang untuk sinkronisasi ke Drive. Sub folder ikut otomatis.
          </p>
          <StorageFolderPanel
            folders={folders}
            selectedFolderId={folderId}
            onSelect={(id) => {
              setFolderId(id)
              setSelectedId(null)
              setPage(1)
            }}
            onToggleDrive={canManage ? handleToggleDrive : undefined}
            inheritedDriveIds={inheritedDriveIds}
            canManage={canManage}
          />
        </Card>

        {/* Panel berkas */}
        <Card className="flex min-h-0 flex-col overflow-hidden lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
            <h2 className="mr-auto text-sm font-semibold">
              {activeName}{" "}
              <span className="font-normal text-muted-foreground">
                · {objects.length} berkas
              </span>
            </h2>
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Cari nama berkas..."
              aria-label="Cari berkas"
              className="h-8 w-44 text-xs"
            />
            <select
              value={visibilityFilter}
              onChange={(e) => {
                setVisibilityFilter(e.target.value as StorageVisibility | "")
                setPage(1)
              }}
              aria-label="Filter visibilitas"
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">Semua visibilitas</option>
              <option value="private">Privat</option>
              <option value="restricted">Restricted</option>
              <option value="public">Publik</option>
            </select>
            <select
              value={driveFilter}
              onChange={(e) => {
                setDriveFilter(e.target.value as DriveFilter)
                setPage(1)
              }}
              aria-label="Filter sinkronisasi"
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">Semua status</option>
              <option value="synced">Tersinkron Drive</option>
              <option value="local">Lokal saja</option>
            </select>
            <div
              className="inline-flex rounded-md border border-input p-0.5"
              role="group"
              aria-label="Tampilan"
            >
              <button
                type="button"
                aria-label="Tampilan grid"
                aria-pressed={view === "grid"}
                onClick={() => setView("grid")}
                className={`flex h-7 w-7 items-center justify-center rounded ${
                  view === "grid"
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Grid2X2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Tampilan daftar"
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
                className={`flex h-7 w-7 items-center justify-center rounded ${
                  view === "list"
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <LayoutList className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {objects.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-primary cursor-pointer"
                  checked={allOnPageSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someSelected
                  }}
                  onChange={toggleAllOnPage}
                />
                {selectedIds.size > 0
                  ? `${selectedIds.size} dipilih`
                  : "Pilih semua di halaman ini"}
              </label>
              {selectedIds.size > 0 && (
                <div className="flex items-center gap-2">
                  {canDelete && (
                    <Button
                      variant="destructive"
                      size="xs"
                      onClick={() => setBulkDeleteOpen(true)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus terpilih
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => setSelectedIds(new Set())}
                  >
                    Batal pilih
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="flex-1 overflow-y-auto">
            {objectsQ.isLoading ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : objects.length === 0 ? (
              <div className="flex flex-col items-center py-16 text-center">
                <Info className="mb-3 h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-medium">Tidak ada berkas di sini</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Ubah pencarian atau filter, atau unggah berkas baru.
                </p>
              </div>
            ) : view === "grid" ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3 p-4">
                {objects.map((obj) => {
                  const active = selectedId === obj.id
                  return (
                    <div
                      key={obj.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedId(obj.id)}
                      onDoubleClick={() => setPreviewTarget(obj)}
                      onKeyDown={(e) => e.key === "Enter" && setPreviewTarget(obj)}
                      className={`group relative cursor-pointer rounded-lg border bg-card p-3 transition-colors hover:bg-muted/40 ${
                        active ? "border-foreground ring-1 ring-foreground" : "border-border"
                      }`}
                    >
                      <div className="relative">
                        {isImage(obj.content_type) ? (
                          <StorageThumb obj={obj} className="h-24 w-full" />
                        ) : (
                          <div className="flex h-24 w-full items-center justify-center rounded border bg-muted/50 text-[10px] font-semibold uppercase text-muted-foreground">
                            {extOf(obj)}
                          </div>
                        )}
                        <div
                          className={`absolute left-1.5 top-1.5 rounded bg-card ${
                            selectedIds.has(obj.id)
                              ? ""
                              : "opacity-0 group-hover:opacity-100"
                          }`}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Pilih ${obj.filename}`}
                            checked={selectedIds.has(obj.id)}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => toggleOne(obj.id)}
                            className="h-4 w-4 cursor-pointer accent-primary"
                          />
                        </div>
                      </div>
                      <p
                        className="mt-2.5 truncate text-xs font-medium"
                        title={obj.filename}
                      >
                        {obj.filename}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatBytes(obj.size_bytes)}
                      </p>
                      <div className="mt-2 flex items-center gap-1.5">
                        <StorageVisibilityBadge visibility={obj.visibility} />
                        {obj.drive_file_id ? (
                          <Badge variant="outline" className="text-[10px]">
                            <Check className="h-3 w-3" />
                            Drive
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px]">
                            Lokal
                          </Badge>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div>
                <div className="sticky top-0 z-10 grid grid-cols-[20px_1fr_90px_180px] items-center gap-3 border-b bg-card px-4 py-2 text-[11px] font-medium text-muted-foreground">
                  <span />
                  <span>Nama</span>
                  <span>Ukuran</span>
                  <span>Status</span>
                </div>
                {objects.map((obj) => {
                  const active = selectedId === obj.id
                  return (
                    <div
                      key={obj.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedId(obj.id)}
                      onDoubleClick={() => setPreviewTarget(obj)}
                      onKeyDown={(e) => e.key === "Enter" && setPreviewTarget(obj)}
                      className={`grid cursor-pointer grid-cols-[20px_1fr_90px_180px] items-center gap-3 border-b px-4 py-2.5 text-xs hover:bg-muted/40 ${
                        active ? "bg-accent" : ""
                      }`}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${obj.filename}`}
                        checked={selectedIds.has(obj.id)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleOne(obj.id)}
                        className="h-4 w-4 cursor-pointer accent-primary"
                      />
                      <div className="flex min-w-0 items-center gap-3">
                        {isImage(obj.content_type) ? (
                          <StorageThumb obj={obj} className="h-8 w-8 shrink-0" />
                        ) : (
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-muted text-[9px] font-semibold uppercase text-muted-foreground">
                            {extOf(obj)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-medium">{obj.filename}</p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {formatDate(obj.created_at)}
                            {obj.asset_category ? ` · ${obj.asset_category}` : ""}
                          </p>
                        </div>
                      </div>
                      <span className="text-muted-foreground">
                        {formatBytes(obj.size_bytes)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <StorageVisibilityBadge visibility={obj.visibility} />
                        {obj.drive_file_id ? (
                          <Badge variant="outline" className="text-[10px]">
                            Drive
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px]">
                            Lokal
                          </Badge>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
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
                disabled={objects.length < 40}
                onClick={() => setPage((p) => p + 1)}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        </Card>

        {/* Panel informasi */}
        <Card className="flex min-h-0 flex-col overflow-hidden lg:col-span-3">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="text-sm font-semibold">Informasi</h2>
            {selected && (
              <ObjectActions
                obj={selected}
                canShare={canShare}
                canPublish={canPublish}
                canManage={canManage}
                canDelete={canDelete}
                canDownload={canDownload}
                onPreview={() => setPreviewTarget(selected)}
                onDownload={() => handleDownload(selected)}
                onOpenTab={() => handleOpenNewTab(selected)}
                onShare={() => setShareTarget(selected)}
                onPublish={() => handlePublish(selected)}
                onUnpublish={() => handleUnpublish(selected)}
                onRename={() => {
                  setRenameTarget(selected)
                  setRenameValue(selected.filename)
                }}
                onDelete={() => setDeleteTarget(selected)}
                onCopyPublic={() =>
                  selected.public_url && copyText(selected.public_url, "Link publik")
                }
              />
            )}
          </div>
          {selected ? (
            <div className="flex-1 space-y-5 overflow-y-auto p-4">
              {isImage(selected.content_type) ? (
                <StorageThumb obj={selected} className="h-32 w-full" />
              ) : (
                <div className="flex h-32 w-full items-center justify-center rounded border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                  {extOf(selected)}
                </div>
              )}

              <div>
                <p className="break-words text-sm font-semibold">{selected.filename}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {folderPath || "Semua Berkas"}
                </p>
              </div>

              <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-3 text-sm">
                <dt className="text-muted-foreground">Ukuran</dt>
                <dd className="font-medium">{formatBytes(selected.size_bytes)}</dd>
                <dt className="text-muted-foreground">Diunggah</dt>
                <dd className="font-medium">{formatDate(selected.created_at)}</dd>
                <dt className="text-muted-foreground">Kategori</dt>
                <dd className="font-medium">
                  {selected.asset_category ?? selected.category ?? "-"}
                </dd>
                <dt className="text-muted-foreground">Lokasi</dt>
                <dd className="min-w-0 break-words font-medium">
                  {folders.find((f) => f.id === selected.folder_id)?.name ?? "-"}
                </dd>
                <dt className="text-muted-foreground">Visibilitas</dt>
                <dd>
                  <StorageVisibilityBadge visibility={selected.visibility} />
                </dd>
                <dt className="text-muted-foreground">Google Drive</dt>
                <dd>
                  {selected.drive_file_id ? (
                    <Badge variant="outline" className="text-[10px]">
                      <Check className="h-3 w-3" />
                      Tersinkron
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[10px]">
                      Lokal
                    </Badge>
                  )}
                </dd>
              </dl>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="xs"
                  className="flex-1"
                  onClick={() => setPreviewTarget(selected)}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Pratinjau
                </Button>
                {canDownload && (
                  <Button
                    size="xs"
                    variant="outline"
                    className="flex-1"
                    onClick={() => handleDownload(selected)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Unduh
                  </Button>
                )}
                {canShare && (
                  <Button
                    size="xs"
                    variant="outline"
                    className="flex-1"
                    onClick={() => setShareTarget(selected)}
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Bagikan
                  </Button>
                )}
                {canPublish &&
                  (selected.public_object_key ? (
                    <Button
                      size="xs"
                      variant="outline"
                      className="flex-1"
                      onClick={() => handleUnpublish(selected)}
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                      Tarik dari publik
                    </Button>
                  ) : (
                    <Button
                      size="xs"
                      variant="outline"
                      className="flex-1"
                      onClick={() => handlePublish(selected)}
                    >
                      <Globe className="h-3.5 w-3.5" />
                      Publish
                    </Button>
                  ))}
                {canManage && selected.drive_file_id && (
                  <Button
                    size="xs"
                    variant="outline"
                    className="flex-1"
                    onClick={() => handleUnlinkDrive(selected)}
                  >
                    <Unlink className="h-3.5 w-3.5" />
                    Lepas dari Drive
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
              <p className="text-sm font-medium">Tidak ada berkas dipilih</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Klik sekali untuk melihat informasi. Klik dua kali untuk pratinjau.
              </p>
            </div>
          )}
        </Card>
      </div>

      <StoragePreviewDialog
        object={previewTarget}
        onOpenChange={(open) => !open && setPreviewTarget(null)}
        onDownload={canDownload ? handleDownload : undefined}
      />

      <StorageDriveDialog
        open={driveOpen}
        onOpenChange={setDriveOpen}
        folders={folders}
      />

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
              <span className="font-medium text-foreground">
                {deleteFolderTarget?.name}
              </span>
              ?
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

      <Dialog open={bulkDeleteOpen} onOpenChange={(open) => !bulkDeleting && setBulkDeleteOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus {selectedIds.size} Berkas</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Berkas yang dipilih beserta salinan publiknya akan dihapus permanen. Tindakan ini tidak
            bisa dibatalkan.
          </p>
          <DialogFooter>
            <Button variant="outline" disabled={bulkDeleting} onClick={() => setBulkDeleteOpen(false)}>
              Batal
            </Button>
            <Button variant="destructive" disabled={bulkDeleting} onClick={handleBulkDelete}>
              {bulkDeleting && <Loader2 className="h-4 w-4 animate-spin" />}
              Hapus Semua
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
            <label className="flex items-center gap-2 pt-1 text-sm">
              <input
                type="checkbox"
                checked={folderSyncToDrive}
                onChange={(e) => setFolderSyncToDrive(e.target.checked)}
              />
              Langsung sinkronkan ke Drive
            </label>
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

interface ObjectActionsProps {
  obj: StorageObject
  canShare: boolean
  canPublish: boolean
  canManage: boolean
  canDelete: boolean
  canDownload: boolean
  onPreview: () => void
  onDownload: () => void
  onOpenTab: () => void
  onShare: () => void
  onPublish: () => void
  onUnpublish: () => void
  onRename: () => void
  onDelete: () => void
  onCopyPublic: () => void
}

/** Menu aksi berkas (dipakai di panel informasi). */
function ObjectActions({
  obj,
  canShare,
  canPublish,
  canManage,
  canDelete,
  canDownload,
  onPreview,
  onDownload,
  onOpenTab,
  onShare,
  onPublish,
  onUnpublish,
  onRename,
  onDelete,
  onCopyPublic,
}: ObjectActionsProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="icon" aria-label={`Aksi ${obj.filename}`}>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onPreview}>
          <Eye className="h-4 w-4" />
          Pratinjau
        </DropdownMenuItem>
        {canDownload && (
          <DropdownMenuItem onClick={onDownload}>
            <Download className="h-4 w-4" />
            Unduh
          </DropdownMenuItem>
        )}
        {canDownload && (
          <DropdownMenuItem onClick={onOpenTab}>
            <ExternalLink className="h-4 w-4" />
            Buka di Tab Baru
          </DropdownMenuItem>
        )}
        {obj.public_url && (
          <DropdownMenuItem onClick={onCopyPublic}>
            <Copy className="h-4 w-4" />
            Salin link publik
          </DropdownMenuItem>
        )}
        {canShare && (
          <DropdownMenuItem onClick={onShare}>
            <Share2 className="h-4 w-4" />
            Bagikan…
          </DropdownMenuItem>
        )}
        {canPublish &&
          (obj.public_object_key ? (
            <DropdownMenuItem onClick={onUnpublish}>
              <Undo2 className="h-4 w-4" />
              Tarik dari publik
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={onPublish}>
              <Globe className="h-4 w-4" />
              Publish (link publik)
            </DropdownMenuItem>
          ))}
        {canManage && (
          <DropdownMenuItem onClick={onRename}>
            <Pencil className="h-4 w-4" />
            Ubah nama
          </DropdownMenuItem>
        )}
        {canDelete && (
          <DropdownMenuItem className="text-destructive" onClick={onDelete}>
            <Trash2 className="h-4 w-4" />
            Hapus
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
