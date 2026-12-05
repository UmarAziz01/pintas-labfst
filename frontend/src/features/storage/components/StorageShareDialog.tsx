import { useMemo, useState } from "react"
import { Copy, Link2, Loader2, ShieldOff, UserPlus, Users } from "lucide-react"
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
import {
  useCreateStorageShare,
  useRevokeStorageShare,
  useStorageShareTargets,
  useStorageShares,
  type StorageObject,
  type StorageShareType,
} from "@/features/storage/api/useStorage"
import { useFeedbackStore } from "@/core/feedback/feedbackStore"
import { formatDate } from "@/features/storage/utils/format"

type ShareTab = "user" | "role" | "link"

const TABS: { value: ShareTab; label: string; icon: typeof UserPlus }[] = [
  { value: "user", label: "Pengguna", icon: UserPlus },
  { value: "role", label: "Role", icon: Users },
  { value: "link", label: "Tautan", icon: Link2 },
]

interface StorageShareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  object: StorageObject | null
}

export function StorageShareDialog({
  open,
  onOpenChange,
  object,
}: StorageShareDialogProps) {
  const objectId = object?.id ?? null
  const sharesQ = useStorageShares(objectId)
  const targetsQ = useStorageShareTargets()
  const createShare = useCreateStorageShare()
  const revokeShare = useRevokeStorageShare()

  const [tab, setTab] = useState<ShareTab>("user")
  const [userId, setUserId] = useState("")
  const [roleId, setRoleId] = useState("")
  const [expiresInHours, setExpiresInHours] = useState("")
  const [maxDownloads, setMaxDownloads] = useState("")
  const [busy, setBusy] = useState(false)

  const users = useMemo(() => targetsQ.data?.users ?? [], [targetsQ.data])
  const roles = useMemo(() => targetsQ.data?.roles ?? [], [targetsQ.data])
  const shares = useMemo(
    () => (sharesQ.data ?? []).filter((s) => !s.revoked_at),
    [sharesQ.data],
  )

  const resetForm = () => {
    setUserId("")
    setRoleId("")
    setExpiresInHours("")
    setMaxDownloads("")
  }

  const handleCreate = async () => {
    if (!objectId) return
    const shareType = tab as StorageShareType
    if (shareType === "user" && !userId) return
    if (shareType === "role" && !roleId) return
    setBusy(true)
    try {
      await createShare.mutateAsync({
        objectId,
        shareType,
        userId: shareType === "user" ? userId : null,
        roleId: shareType === "role" ? roleId : null,
        expiresInHours: expiresInHours ? Number(expiresInHours) : null,
        maxDownloads: maxDownloads ? Number(maxDownloads) : null,
      })
      resetForm()
    } catch {
      // Toast dari interceptor axios.
    } finally {
      setBusy(false)
    }
  }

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

  const handleRevoke = async (shareId: string) => {
    try {
      await revokeShare.mutateAsync(shareId)
    } catch {
      // Toast dari interceptor axios.
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Bagikan Berkas</DialogTitle>
          <DialogDescription>
            {object
              ? `Tentukan siapa saja yang boleh mengakses “${object.filename}”.`
              : "Pilih berkas terlebih dahulu."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex gap-1 rounded-lg bg-muted p-1">
            {TABS.map((t) => {
              const Icon = t.icon
              return (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setTab(t.value)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors ${
                    tab === t.value
                      ? "bg-background font-medium shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              )
            })}
          </div>

          {tab === "user" && (
            <div className="space-y-1.5">
              <Label htmlFor="storage-share-user">Pilih pengguna</Label>
              <select
                id="storage-share-user"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="">— pilih anggota tenant —</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.email})
                  </option>
                ))}
              </select>
            </div>
          )}

          {tab === "role" && (
            <div className="space-y-1.5">
              <Label htmlFor="storage-share-role">Pilih role</Label>
              <select
                id="storage-share-role"
                value={roleId}
                onChange={(e) => setRoleId(e.target.value)}
                className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="">— pilih role tenant —</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {tab === "link" && (
            <p className="rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
              Tautan publik bisa dibuka siapa pun tanpa login. Tambahkan masa berlaku
              atau batas unduhan agar tautan tidak aktif selamanya.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="storage-share-expires">Berlaku (jam)</Label>
              <Input
                id="storage-share-expires"
                type="number"
                min={1}
                placeholder="Tanpa batas"
                value={expiresInHours}
                onChange={(e) => setExpiresInHours(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="storage-share-max">Maks unduhan</Label>
              <Input
                id="storage-share-max"
                type="number"
                min={1}
                placeholder="Tanpa batas"
                value={maxDownloads}
                onChange={(e) => setMaxDownloads(e.target.value)}
              />
            </div>
          </div>

          <Button
            onClick={handleCreate}
            disabled={busy || (tab === "user" && !userId) || (tab === "role" && !roleId)}
            className="w-full"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {tab === "link" ? "Buat tautan" : "Bagikan"}
          </Button>

          <div className="space-y-2">
            <p className="text-sm font-medium">Akses yang sudah diberikan</p>
            {sharesQ.isLoading ? (
              <p className="text-xs text-muted-foreground">Memuat…</p>
            ) : shares.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Belum ada share aktif untuk berkas ini.
              </p>
            ) : (
              <ul className="space-y-2">
                {shares.map((share) => (
                  <li
                    key={share.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-border p-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {share.share_type === "user"
                          ? (share.user_name ?? share.user_email ?? "Pengguna")
                          : share.share_type === "role"
                            ? (share.role_name ?? share.role_code ?? "Role")
                            : "Tautan publik"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {share.share_type === "link" && share.expires_at
                          ? `Berlaku sampai ${formatDate(share.expires_at)}`
                          : share.max_downloads
                            ? `${share.download_count}/${share.max_downloads} unduhan`
                            : "Tanpa batas unduhan"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {share.share_url && (
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Salin tautan"
                          onClick={() => copyText(share.share_url!, "Tautan")}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Cabut akses"
                        onClick={() => handleRevoke(share.id)}
                      >
                        <ShieldOff className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
