import { useMemo, useState } from "react"
import { Check, Loader2, RefreshCw, Unlink } from "lucide-react"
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
import { Switch } from "@/components/ui/switch"
import {
  useConnectStorageDrive,
  useDisconnectStorageDrive,
  useStorageDriveStatus,
  useSyncStorageDrive,
  type StorageFolder,
} from "@/features/storage/api/useStorage"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"

interface StorageDriveDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  folders: StorageFolder[]
}

/**
 * Dialog integrasi Google Drive.
 *
 * Koneksi memakai API token (access token atau refresh token) yang disimpan
 * per tenant. Folder yang dicentang di panel kiri ikut tersinkron saat
 * tombol "Sinkronkan sekarang" ditekan.
 */
export function StorageDriveDialog({ open, onOpenChange, folders }: StorageDriveDialogProps) {
  const statusQ = useStorageDriveStatus()
  const connect = useConnectStorageDrive()
  const disconnect = useDisconnectStorageDrive()
  const sync = useSyncStorageDrive()

  const [token, setToken] = useState("")
  const [refreshToken, setRefreshToken] = useState("")
  const [rootFolderId, setRootFolderId] = useState("")
  const [autoUpload, setAutoUpload] = useState(true)
  const [keepStructure, setKeepStructure] = useState(true)

  const status = statusQ.data
  const connected = Boolean(status?.connected)

  const syncedFolders = useMemo(
    () => folders.filter((folder) => folder.sync_to_drive),
    [folders],
  )

  const toast = (
    severity: "success" | "error" | "info",
    title: string,
    message: string,
  ) => useFeedbackStore.getState().pushToast({ severity, title, message })

  const handleConnect = async () => {
    try {
      const result = await connect.mutateAsync({
        token: token.trim(),
        refreshToken: refreshToken.trim() || null,
        rootFolderId: rootFolderId.trim() || null,
      })
      setToken("")
      setRefreshToken("")
      setRootFolderId("")
      toast(
        "success",
        "Google Drive Terhubung",
        result.account_email
          ? `Akun ${result.account_email} kini terhubung.`
          : "Akun Google kini terhubung.",
      )
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const handleDisconnect = async () => {
    try {
      await disconnect.mutateAsync()
      toast("info", "Google Drive Dilepas", "Koneksi akun Google dilepas.")
    } catch {
      // Toast dari interceptor axios.
    }
  }

  const handleSync = async () => {
    try {
      const result = await sync.mutateAsync()
      toast(
        "success",
        "Sinkronisasi Selesai",
        `${result.uploaded} berkas diunggah, ${result.skipped} dilewati, ${result.failed} gagal.`,
      )
    } catch {
      // Toast dari interceptor axios.
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Integrasi Google Drive</DialogTitle>
          <DialogDescription>
            Atur folder SIMLAB yang disinkronkan ke Google Drive.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="flex items-center justify-between rounded-md border bg-muted/40 p-3.5">
            <div className="flex items-center gap-3">
              <span
                className={`h-2.5 w-2.5 rounded-full ${connected ? "bg-emerald-500" : "bg-red-500"}`}
              />
              <div>
                <p className="text-sm font-medium">
                  {connected ? "Terhubung ke Google Drive" : "Belum terhubung"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {connected
                    ? `${status?.account_email ?? "Akun Google"} · ${
                        status?.token_source === "environment" ? "token server" : "OAuth2"
                      }`
                    : "Masukkan API token Google Drive"}
                </p>
              </div>
            </div>
            {connected ? (
              <Button
                variant="outline"
                size="xs"
                onClick={handleDisconnect}
                disabled={disconnect.isPending}
              >
                <Unlink className="h-3.5 w-3.5" />
                Putuskan
              </Button>
            ) : null}
          </div>

          {!connected && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="drive-token">API Token</Label>
                <Input
                  id="drive-token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="ya29.a0Af... (access token)"
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="drive-refresh-token">Refresh Token (opsional)</Label>
                <Input
                  id="drive-refresh-token"
                  value={refreshToken}
                  onChange={(e) => setRefreshToken(e.target.value)}
                  placeholder="1//0g..."
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="drive-root">ID Folder Root Drive (opsional)</Label>
                <Input
                  id="drive-root"
                  value={rootFolderId}
                  onChange={(e) => setRootFolderId(e.target.value)}
                  placeholder="Kosongkan untuk memakai folder “Pintas Lab FST”"
                  className="font-mono text-xs"
                />
              </div>
            </div>
          )}

          <div>
            <p className="mb-2 text-sm font-medium">
              Folder aktif ({syncedFolders.length})
            </p>
            {syncedFolders.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Belum ada folder. Centang folder di panel kiri untuk menandainya.
              </p>
            ) : (
              <div className="max-h-40 space-y-1.5 overflow-y-auto">
                {syncedFolders.map((folder) => (
                  <div
                    key={folder.id}
                    className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
                  >
                    <span className="truncate font-mono text-xs">{folder.name}</span>
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Sinkronkan berkas baru otomatis</p>
                <p className="text-xs text-muted-foreground">
                  Berkas yang diunggah ke folder aktif langsung disalin ke Drive.
                </p>
              </div>
              <Switch
                checked={autoUpload}
                onCheckedChange={setAutoUpload}
                aria-label="Sinkronkan berkas baru otomatis"
              />
            </div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Pertahankan struktur sub-folder</p>
                <p className="text-xs text-muted-foreground">
                  Struktur Drive mengikuti hierarki folder SIMLAB.
                </p>
              </div>
              <Switch
                checked={keepStructure}
                onCheckedChange={setKeepStructure}
                aria-label="Pertahankan struktur sub-folder"
              />
            </div>
          </div>

          {status?.last_sync_at && (
            <p className="text-xs text-muted-foreground">
              Sinkronisasi terakhir:{" "}
              <span className="font-medium text-foreground">
                {new Date(status.last_sync_at).toLocaleString("id-ID")}
              </span>
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
          {!connected ? (
            <Button
              onClick={handleConnect}
              disabled={!token.trim() || connect.isPending}
            >
              {connect.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Hubungkan
            </Button>
          ) : (
            <Button
              onClick={handleSync}
              disabled={sync.isPending || syncedFolders.length === 0}
            >
              {sync.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Sinkronkan sekarang
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
