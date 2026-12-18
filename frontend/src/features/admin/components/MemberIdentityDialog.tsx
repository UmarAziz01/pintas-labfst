import { IdCard, Trash2 } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { MemberEmailManager } from "@/features/members/components/MemberEmailManager"
import {
  MemberIdentityForm,
  getApiErrorMessage,
} from "@/features/members/components/MemberIdentityForm"
import {
  useDeleteMemberProfile,
  type MemberProfile,
} from "@/features/tenants/api/useMemberIdentities"

interface MemberIdentityDialogProps {
  member: MemberProfile | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Tampilkan tombol hapus data pengenal (butuh izin `member:manage`). */
  canDelete?: boolean
}

export function MemberIdentityDialog({
  member,
  open,
  onOpenChange,
  canDelete = false,
}: MemberIdentityDialogProps) {
  const remove = useDeleteMemberProfile()

  const deleteError = remove.isError
    ? getApiErrorMessage(remove.error, "Gagal menghapus data pengenal.")
    : null

  const handleDelete = async () => {
    if (!member) return
    const confirmed = window.confirm(
      `Hapus data pengenal ${member.full_name}? Nomor identitas, nomor telepon, dan alamat email ikut terhapus.`,
    )
    if (!confirmed) return
    try {
      await remove.mutateAsync(member.user_id)
      onOpenChange(false)
    } catch {
      // Pesan galat ditampilkan dari state mutation.
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {member && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <IdCard className="h-4 w-4" />
                Data Pengenal Anggota
              </DialogTitle>
              <DialogDescription>
                {member.full_name} — {member.email}
              </DialogDescription>
            </DialogHeader>

            <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-2 md:grid-rows-[minmax(0,1fr)] md:overflow-hidden">
              {/* Kolom kiri: form data pengenal */}
              <div className="flex min-h-0 flex-col md:overflow-hidden md:pr-6">
                <MemberIdentityForm
                  key={member.user_id}
                  member={member}
                  fill
                  onDone={() => onOpenChange(false)}
                  footerExtra={
                    canDelete ? (
                      <div className="flex flex-col gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-xs text-destructive"
                          disabled={remove.isPending}
                          onClick={handleDelete}
                        >
                          <Trash2 className="mr-1 h-3.5 w-3.5" />
                          Hapus Data Pengenal
                        </Button>
                        {deleteError && (
                          <p className="text-xs text-destructive">{deleteError}</p>
                        )}
                      </div>
                    ) : null
                  }
                />
              </div>

              {/* Kolom kanan: alamat email */}
              <div className="min-h-0 space-y-2 border-t pt-4 md:overflow-y-auto md:border-t-0 md:border-l md:pl-6 md:pt-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Alamat Email
                </p>
                <MemberEmailManager
                  accountEmail={member.email}
                  emails={member.emails}
                  notifyAccountEmail={member.notify_account_email}
                  userId={member.user_id}
                />
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}