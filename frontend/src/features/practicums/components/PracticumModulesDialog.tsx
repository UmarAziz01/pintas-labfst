import { useMemo, useRef, useState } from "react"
import {
  FileText,
  FolderOpen,
  Loader2,
  Package,
  Paperclip,
  Plus,
  Trash2,
  Upload,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import {
  useAddPracticumModuleFile,
  useAddPracticumModuleItem,
  useCreatePracticumModule,
  useDeletePracticumModule,
  useRemovePracticumModuleFile,
  useDeletePracticumModuleItem,
  usePracticumModules,
  type PracticumCourse,
} from "@/features/practicums/api/usePracticums"
import { useAssetItems } from "@/features/inventory/api/useAssets"
import { useStorageFolders, useUploadStorageObject } from "@/features/storage/api/useStorage"

interface PracticumModulesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  course: PracticumCourse | null
}

export function PracticumModulesDialog({
  open,
  onOpenChange,
  course,
}: PracticumModulesDialogProps) {
  const modulesQ = usePracticumModules(open && course ? course.id : null)
  const foldersQ = useStorageFolders()
  const upload = useUploadStorageObject()
  const createModule = useCreatePracticumModule()
  const deleteModule = useDeletePracticumModule()
  const addFile = useAddPracticumModuleFile()
  const removeFile = useRemovePracticumModuleFile()
  const addItem = useAddPracticumModuleItem()
  const removeItem = useDeletePracticumModuleItem()

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [targetModuleId, setTargetModuleId] = useState<string | null>(null)
  const [moduleTitle, setModuleTitle] = useState("")
  const [moduleDescription, setModuleDescription] = useState("")
  const [assetItemId, setAssetItemId] = useState("")
  const [itemName, setItemName] = useState("")
  const [itemQuantity, setItemQuantity] = useState("1")
  const [itemUnit, setItemUnit] = useState("unit")

  const modules = useMemo(() => modulesQ.data ?? [], [modulesQ.data])
  const assetsQ = useAssetItems({ perPage: 100, enabled: open })

  const practicumFolder = useMemo(
    () =>
      (foldersQ.data ?? []).find((f) => f.prefix.endsWith("/practicums/items")) ?? null,
    [foldersQ.data],
  )

  const assetOptions = useMemo(
    () =>
      (assetsQ.data?.items ?? []).map((asset) => ({
        value: asset.id,
        label: asset.name,
        description: `${asset.code ?? "-"} • ${asset.pool}`,
      })),
    [assetsQ.data],
  )

  const handleCreateModule = async () => {
    if (!course || !moduleTitle.trim()) return
    await createModule.mutateAsync({
      courseId: course.id,
      payload: { title: moduleTitle.trim(), description: moduleDescription.trim() || null },
    })
    setModuleTitle("")
    setModuleDescription("")
  }

  const handleUpload = async (files: FileList | null) => {
    if (!files || !targetModuleId) return
    for (const file of Array.from(files)) {
      try {
        const uploaded = await upload.mutateAsync({
          file,
          folderId: practicumFolder?.id ?? null,
          visibility: "private",
        })
        await addFile.mutateAsync({
          moduleId: targetModuleId,
          storageObjectId: uploaded.id,
          label: file.name,
        })
      } catch {
        // Toast dari interceptor axios.
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  const handleAssetPick = (id: string) => {
    setAssetItemId(id)
    const asset = (assetsQ.data?.items ?? []).find((a) => a.id === id)
    if (asset) setItemName(asset.name)
  }

  const handleAddItem = async (moduleId: string) => {
    if (!itemName.trim()) return
    await addItem.mutateAsync({
      moduleId,
      payload: {
        asset_item_id: assetItemId || null,
        item_name: itemName.trim(),
        quantity: Number(itemQuantity) > 0 ? Number(itemQuantity) : 1,
        unit: itemUnit.trim() || "unit",
      },
    })
    setAssetItemId("")
    setItemName("")
    setItemQuantity("1")
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4" />
            Modul Praktikum — {course?.title ?? ""}
          </DialogTitle>
          <DialogDescription>
            Satu modul bisa punya banyak berkas (PDF, gambar, video) dan preset
            alat/bahan yang mengisi form pengajuan secara otomatis.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
          {/* Tambah modul */}
          <div className="space-y-2 rounded-lg border p-3">
            <Label className="text-xs font-semibold">Tambah Modul</Label>
            <div className="grid grid-cols-2 gap-2">
              <Input
                value={moduleTitle}
                onChange={(e) => setModuleTitle(e.target.value)}
                placeholder="Judul modul, mis. Modul 1 — Pengantar Laboratorium"
                maxLength={200}
              />
              <div className="flex items-center gap-2">
                <Input
                  value={moduleDescription}
                  onChange={(e) => setModuleDescription(e.target.value)}
                  placeholder="Deskripsi (opsional)"
                />
                <Button
                  onClick={handleCreateModule}
                  disabled={createModule.isPending || !moduleTitle.trim() || !course}
                >
                  {createModule.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  Tambah
                </Button>
              </div>
            </div>
          </div>

          {modulesQ.isLoading && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memuat modul...
              </span>
            </p>
          )}
          {!modulesQ.isLoading && modules.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Belum ada modul pada acara ini.
            </p>
          )}

          {modules.map((module) => (
            <div key={module.id} className="space-y-3 rounded-lg border p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">{module.title}</div>
                  {module.description ? (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {module.description}
                    </p>
                  ) : null}
                </div>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => deleteModule.mutateAsync(module.id)}
                  aria-label="Hapus modul"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              {/* Berkas modul */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <Paperclip className="h-3 w-3" />
                    Berkas Modul ({module.files.length})
                  </Label>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setTargetModuleId(module.id)
                      fileInputRef.current?.click()
                    }}
                    disabled={upload.isPending}
                  >
                    {upload.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    Unggah
                  </Button>
                </div>
                {module.files.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    Belum ada berkas. Bisa berupa PDF, gambar, atau video.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {module.files.map((file) => (
                      <li
                        key={file.id}
                        className="flex items-center gap-2 rounded border px-2 py-1.5 text-xs"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="flex-1 truncate font-medium">
                          {file.label ?? file.filename}
                        </span>
                        {file.content_type ? (
                          <Badge variant="outline" className="text-[10px]">
                            {file.content_type}
                          </Badge>
                        ) : null}
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          onClick={() => removeFile.mutateAsync(file.id)}
                          aria-label="Hapus berkas"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Preset alat/bahan */}
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <Package className="h-3 w-3" />
                  Preset Alat &amp; Bahan ({module.items.length})
                </Label>
                {module.items.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    Belum ada preset. Baris yang ditambahkan di sini akan otomatis terisi
                    di form pengajuan dan tetap bisa diubah pemohon.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {module.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center gap-2 rounded border px-2 py-1.5 text-xs"
                      >
                        <span className="flex-1 truncate font-medium">{item.item_name}</span>
                        {item.item_code ? (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {item.item_code}
                          </span>
                        ) : null}
                        <span className="text-[10px] text-muted-foreground">
                          {item.quantity ?? 1} {item.unit}
                        </span>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          onClick={() => removeItem.mutateAsync(item.id)}
                          aria-label="Hapus baris alat"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="space-y-1.5 rounded border p-2">
                  <div className="grid grid-cols-[1fr_5rem_5rem] gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground">
                        Alat dari inventaris (opsional)
                      </Label>
                      <OptionSelect
                        value={assetItemId}
                        onChange={handleAssetPick}
                        options={assetOptions}
                        placeholder="Pilih dari katalog inventaris"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground">Jumlah</Label>
                      <Input
                        type="number"
                        min={1}
                        value={itemQuantity}
                        onChange={(e) => setItemQuantity(e.target.value)}
                        aria-label="Jumlah"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground">Satuan</Label>
                      <Input
                        value={itemUnit}
                        onChange={(e) => setItemUnit(e.target.value)}
                        placeholder="unit"
                        aria-label="Satuan"
                      />
                    </div>
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1 space-y-1">
                      <Label className="text-[10px] text-muted-foreground">
                        Nama alat/bahan
                      </Label>
                      <Input
                        value={itemName}
                        onChange={(e) => setItemName(e.target.value)}
                        placeholder="Mikroskop"
                      />
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleAddItem(module.id)}
                      disabled={addItem.isPending || !itemName.trim()}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
        </DialogFooter>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => void handleUpload(e.target.files)}
        />
      </DialogContent>
    </Dialog>
  )
}
