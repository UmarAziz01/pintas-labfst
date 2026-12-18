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
import { MemberIdentityForm } from "@/features/members/components/MemberIdentityForm"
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

  const errorMessage = remove.isError
    ? ((remove.error as { response?: { data?: { message?: string } } })?.response?.data
        ?.message ??
      (remove.error as Error)?.message ??
      "Gagal menghapus data pengenal.")
    : null

  const handleDelete = async () => {
    if (!member) return
    const confirmed = window.confirm(
      `Hapus data pengenal ${member.full_name}? Nomor identitas, nomor telepon, dan alamat email ikut terhapus.`,
    )
    if (!confirmed) return
    await remove.mutateAsync(member.user_id)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        {member ? (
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

            <MemberIdentityForm
              key={member.user_id}
              member={member}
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
                      <Trash2 className="h-3.5 w-3.5 mr-1" />
                      Hapus Data Pengenal
                    </Button>
                    {errorMessage ? (
                      <p className="text-xs text-destructive">{errorMessage}</p>
                    ) : null}
                  </div>
                ) : null
              }
            />

            <div className="space-y-2 border-t pt-4">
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
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
