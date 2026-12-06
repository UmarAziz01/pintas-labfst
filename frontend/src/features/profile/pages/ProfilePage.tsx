/**
 * @features/profile/pages/ProfilePage
 *
 * Satu halaman untuk seluruh data pengguna: data akun (nama, email, status)
 * dan data pengenal anggota (golongan, NIP/NIM/KTP, nomor telepon, alamat).
 *
 * Email hanya ada satu — di akun — dan email itulah yang dipakai sebagai
 * alamat tujuan informasi & notifikasi. Nomor telepon disimpan pada data
 * pengenal; nomor yang ditandai "utama" adalah kontak telephone utama.
 */

import { useState } from "react"
import { KeyRound, Mail, Phone, UserCircle } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/PageHeader"
import { Spinner } from "@/components/Spinner"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { MemberIdentityForm } from "@/features/members/components/MemberIdentityForm"
import { useChangePassword, useUpdateMyProfile } from "@/features/auth/api/useAuthMutations"
import { useMyMemberProfile } from "@/features/tenants/api/useMemberIdentities"
import { normalizeApiError } from "@/core/api/errorHandler"
import { usePintasAuthStore, type AuthUser } from "@/core/auth/authStore"
import { useWorkspaces } from "@/core/auth/useWorkspaces"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export default function ProfilePage() {
  useDocumentTitle("Profil Saya")
  const { user, tenant } = usePintasAuthStore()
  const hasTenant = Boolean(tenant?.id)
  const profileQ = useMyMemberProfile(hasTenant)

  const primaryPhone =
    profileQ.data?.phones.find((p) => p.is_primary)?.phone_number ??
    profileQ.data?.phones[0]?.phone_number ??
    null

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profil Saya"
        subtitle="Data akun dan data pengenal Anda dalam satu halaman."
        icon={UserCircle}
      />

      <AccountCard user={user} tenantName={tenant ? `${tenant.name} (${tenant.slug})` : null} />

      <MembershipCard />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Kontak Notifikasi</CardTitle>
          <CardDescription>
            Semua informasi dan notifikasi dikirim ke email di bawah. Nomor telepon
            adalah kontak telephone utama Anda.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5 text-sm">
          <div className="flex justify-between gap-4 border-b py-1">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Mail className="h-3.5 w-3.5" /> Email notifikasi
            </span>
            <span className="font-medium">{user?.email ?? "-"}</span>
          </div>
          <div className="flex justify-between gap-4 py-1">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Phone className="h-3.5 w-3.5" /> Nomor utama
            </span>
            <span className="font-medium">{primaryPhone ?? "-"}</span>
          </div>
        </CardContent>
      </Card>

      <IdentityCard hasTenant={hasTenant} profileQ={profileQ} />

      <PasswordCard />
    </div>
  )
}

function MembershipCard() {
  const { tenant, activeDepartment } = usePintasAuthStore()
  const workspacesQ = useWorkspaces()
  const membership = (workspacesQ.data?.tenants ?? []).find((t) => t.id === tenant?.id)
  const roleCodes = membership?.role_codes ?? []
  const memberType = membership?.member_type ?? "internal"

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Keanggotaan</CardTitle>
        <CardDescription>
          Ringkasan keanggotaan Anda: tipe anggota, tenant, unit terhubung, dan role
          yang dipakai.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2.5 text-sm">
        <div className="flex justify-between gap-4 border-b py-1">
          <span className="text-muted-foreground">Tipe Anggota</span>
          <StatusBadge status={memberType === "external" ? "external" : "internal"} />
        </div>
        <div className="flex justify-between gap-4 border-b py-1">
          <span className="text-muted-foreground">Tenant / Institusi</span>
          <span className="font-medium">{tenant?.name ?? "Belum terhubung"}</span>
        </div>
        <div className="flex justify-between gap-4 border-b py-1">
          <span className="text-muted-foreground">Organisasi / Departemen</span>
          <span className="font-medium">
            {activeDepartment?.name ?? "Semua Unit Terbuka"}
          </span>
        </div>
        <div className="flex justify-between gap-4 py-1">
          <span className="text-muted-foreground">Role</span>
          <span className="font-mono text-xs">
            {roleCodes.length > 0 ? roleCodes.join(", ") : "-"}
          </span>
        </div>
      </CardContent>
    </Card>
  )
}

function AccountCard({
  user,
  tenantName,
}: {
  user: AuthUser | null
  tenantName: string | null
}) {
  const updateProfile = useUpdateMyProfile()
  const [fullName, setFullName] = useState(user?.full_name ?? "")
  const [email, setEmail] = useState(user?.email ?? "")

  const error = updateProfile.isError ? normalizeApiError(updateProfile.error) : null

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const updated = await updateProfile.mutateAsync({
      full_name: fullName.trim(),
      email: email.trim(),
    })
    setFullName(updated.full_name)
    setEmail(updated.email)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Data Akun</CardTitle>
        <CardDescription>
          Email di sini sekaligus menjadi alamat tujuan notifikasi — tidak ada
          email lain yang tersimpan di sistem.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="profile-name">Nama Lengkap</Label>
              <Input
                id="profile-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                minLength={2}
                maxLength={150}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-email">Email</Label>
              <Input
                id="profile-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between border-b py-1">
              <span className="text-muted-foreground">Username</span>
              <span className="font-medium">{user?.username ?? "-"}</span>
            </div>
            <div className="flex justify-between border-b py-1">
              <span className="text-muted-foreground">Tenant Aktif</span>
              <span className="font-medium">{tenantName ?? "-"}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-muted-foreground">Status</span>
              <StatusBadge status={user?.status ?? "active"} />
            </div>
          </div>

          {error ? <p className="text-xs text-destructive">{error.message}</p> : null}

          <Button type="submit" disabled={updateProfile.isPending}>
            {updateProfile.isPending ? "Menyimpan..." : "Simpan Data Akun"}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

function IdentityCard({
  hasTenant,
  profileQ,
}: {
  hasTenant: boolean
  profileQ: ReturnType<typeof useMyMemberProfile>
}) {
  if (!hasTenant) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Data Pengenal</CardTitle>
          <CardDescription>
            Golongan anggota dan dokumen identitas tercatat pada keanggotaan tenant.
          </CardDescription>
        </CardHeader>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          Anda belum terhubung ke tenant aktif. Pilih tenant terlebih dahulu untuk
          mengelola data pengenal.
        </CardContent>
      </Card>
    )
  }

  if (profileQ.isLoading) {
    return (
      <Card>
        <CardContent className="py-10">
          <div className="flex justify-center">
            <Spinner size="md" />
          </div>
        </CardContent>
      </Card>
    )
  }

  const error = profileQ.error ? normalizeApiError(profileQ.error) : null
  const profile = profileQ.data ?? null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Data Pengenal</CardTitle>
        <CardDescription>
          Nomor identitas, nomor telepon, dan alamat rumah pada keanggotaan tenant
          aktif. Tandai satu nomor telepon sebagai "utama" untuk kontak utama Anda.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <p className="text-xs text-destructive">
            {error.status === 403
              ? "Anda belum memiliki izin untuk mengelola data pengenal pada tenant ini."
              : error.message}
          </p>
        ) : null}
        {profile ? <MemberIdentityForm member={profile} selfManaged /> : null}
      </CardContent>
    </Card>
  )
}

function PasswordCard() {
  const changePassword = useChangePassword()
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [mismatch, setMismatch] = useState(false)

  const error = changePassword.isError ? normalizeApiError(changePassword.error) : null

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setMismatch(false)
    if (newPassword !== confirmPassword) {
      setMismatch(true)
      return
    }
    await changePassword.mutateAsync({
      current_password: currentPassword,
      new_password: newPassword,
    })
    setCurrentPassword("")
    setNewPassword("")
    setConfirmPassword("")
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Keamanan</CardTitle>
        <CardDescription>Ganti password akun Anda.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-3" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <Label htmlFor="current-password">Password Saat Ini</Label>
            <Input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="new-password">Password Baru</Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={8}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm-password">Ulangi Password Baru</Label>
              <Input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={8}
              />
            </div>
          </div>

          {mismatch ? <p className="text-xs text-destructive">Konfirmasi password tidak cocok.</p> : null}
          {error ? <p className="text-xs text-destructive">{error.message}</p> : null}

          <Button type="submit" variant="outline" disabled={changePassword.isPending}>
            <KeyRound className="h-4 w-4 mr-1" />
            {changePassword.isPending ? "Menyimpan..." : "Ganti Password"}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
