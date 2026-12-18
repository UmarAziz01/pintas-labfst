import { useState } from "react"
import { Loader2, Mail, Plus, Star, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionSelect } from "@/components/ui/option-select"
import {
  EMAIL_LABEL_LABEL,
  EMAIL_LABELS,
  useAddMemberEmail,
  useDeleteMemberEmail,
  useSetMemberNotificationEmails,
  useUpdateMemberEmail,
  type MemberEmail,
} from "@/features/tenants/api/useMemberIdentities"
import { normalizeApiError } from "@/core/api/errorHandler"

export interface MemberEmailManagerProps {
  /** Email akun anggota (dipakai untuk login). */
  accountEmail: string
  /** Alamat email tambahan milik anggota. */
  emails: MemberEmail[]
  /** Apakah email akun dipakai sebagai tujuan notifikasi. */
  notifyAccountEmail: boolean
  /** User yang dikelola; kosongkan untuk data milik user yang sedang login. */
  userId?: string
}

/**
 * Kelola alamat email anggota: tambah/hapus alamat, tandai satu alamat
 * sebagai "email utama", dan centang alamat mana saja yang dipakai
 * sebagai tujuan notifikasi.
 */
export function MemberEmailManager({
  accountEmail,
  emails,
  notifyAccountEmail,
  userId,
}: MemberEmailManagerProps) {
  const addEmail = useAddMemberEmail()
  const updateEmail = useUpdateMemberEmail()
  const deleteEmail = useDeleteMemberEmail()
  const setNotifications = useSetMemberNotificationEmails()

  const [address, setAddress] = useState("")
  const [label, setLabel] = useState<string>(EMAIL_LABELS[1] ?? "pribadi")
  const [error, setError] = useState<string | null>(null)

  const busy =
    addEmail.isPending ||
    updateEmail.isPending ||
    deleteEmail.isPending ||
    setNotifications.isPending

  const checkedIds = emails.filter((e) => e.use_for_notification).map((e) => e.id)

  /** Simpan daftar tujuan notifikasi (email akun + alamat yang dicentang). */
  const saveNotifications = async (nextIds: string[], includeAccount: boolean) => {
    setError(null)
    try {
      await setNotifications.mutateAsync({
        userId,
        emailIds: nextIds,
        includeAccount: includeAccount,
      })
    } catch (err) {
      setError(normalizeApiError(err).message)
    }
  }

  const toggleAddress = async (emailId: string, checked: boolean) => {
    const next = new Set(checkedIds)
    if (checked) next.add(emailId)
    else next.delete(emailId)
    await saveNotifications([...next], notifyAccountEmail)
  }

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault()
    const value = address.trim()
    if (!value) return
    setError(null)
    try {
      await addEmail.mutateAsync({
        userId,
        payload: {
          email_address: value,
          label,
          is_primary: emails.length === 0,
          use_for_notification: false,
        },
      })
      setAddress("")
    } catch (err) {
      setError(normalizeApiError(err).message)
    }
  }

  const handleSetPrimary = async (emailId: string) => {
    setError(null)
    try {
      await updateEmail.mutateAsync({
        userId,
        emailId,
        payload: { is_primary: true },
      })
    } catch (err) {
      setError(normalizeApiError(err).message)
    }
  }

  const handleDelete = async (emailId: string, value: string) => {
    if (!window.confirm(`Hapus alamat email ${value}?`)) return
    setError(null)
    try {
      await deleteEmail.mutateAsync({ userId, emailId })
    } catch (err) {
      setError(normalizeApiError(err).message)
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Centang alamat yang dipakai untuk menerima notifikasi — boleh lebih dari
        satu. Alamat <strong>utama</strong> dipakai pada form pengajuan layanan.
      </p>

      <ul className="divide-y rounded-md border">
        <li className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm">
          <div className="flex min-w-0 items-center gap-2">
            <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="truncate font-medium">{accountEmail}</span>
            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
              Akun
            </span>
          </div>
          <NotificationCheckbox
            id="notify-account-email"
            label={`Kirim notifikasi ke ${accountEmail}`}
            checked={notifyAccountEmail}
            disabled={busy}
            onChange={(checked) => saveNotifications(checkedIds, checked)}
          />
        </li>

        {emails.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="truncate font-medium">{item.email_address}</span>
              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                {EMAIL_LABEL_LABEL[item.label] ?? item.label}
              </span>
              {item.is_primary ? (
                <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">
                  Utama
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-3">
              {!item.is_primary ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => handleSetPrimary(item.id)}
                >
                  <Star className="mr-1 h-3.5 w-3.5" />
                  Jadikan utama
                </Button>
              ) : null}
              <NotificationCheckbox
                id={`notify-${item.id}`}
                label={`Kirim notifikasi ke ${item.email_address}`}
                checked={item.use_for_notification}
                disabled={busy}
                onChange={(checked) => toggleAddress(item.id, checked)}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                disabled={busy}
                onClick={() => handleDelete(item.id, item.email_address)}
                aria-label={`Hapus ${item.email_address}`}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </li>
        ))}
      </ul>

      {emails.length === 0 ? (
        <p className="rounded-md border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
          Belum ada alamat email tambahan.
        </p>
      ) : null}

      <form onSubmit={handleAdd} className="space-y-2">
        <Label htmlFor="member-email-address">Tambah alamat email</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="member-email-address"
            type="email"
            placeholder="contoh@domain.ac.id"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            required
            className="flex-1"
          />
          <OptionSelect
            value={label}
            onChange={setLabel}
            aria-label="Label alamat email"
            className="sm:w-36"
            options={EMAIL_LABELS.map((value) => ({
              value,
              label: EMAIL_LABEL_LABEL[value] ?? value,
            }))}
          />
          <Button type="submit" disabled={busy || !address.trim()}>
            {addEmail.isPending ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Plus className="mr-1.5 h-4 w-4" />
            )}
            Tambah
          </Button>
        </div>
      </form>

      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}

/** Kotak centang "kirim notifikasi" untuk satu alamat email. */
function NotificationCheckbox({
  id,
  label,
  checked,
  disabled,
  onChange,
}: {
  id: string
  label: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label
      htmlFor={id}
      className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-muted-foreground"
    >
      <input
        id={id}
        type="checkbox"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-input accent-primary"
      />
      Notifikasi
    </label>
  )
}
