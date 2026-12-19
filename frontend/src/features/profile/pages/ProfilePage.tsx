/**
 * @features/profile/pages/ProfilePage
 */

import { useState } from "react"
import { KeyRound, Mail, PenLine, Phone, ShieldCheck, UserCircle, IdCard } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PageHeader } from "@/components/PageHeader"
import { Spinner } from "@/components/Spinner"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { MemberEmailManager } from "@/features/members/components/MemberEmailManager"
import { MemberIdentityForm } from "@/features/members/components/MemberIdentityForm"
import { useChangePassword, useUpdateMyProfile } from "@/features/auth/api/useAuthMutations"
import { useMyMemberProfile } from "@/features/tenants/api/useMemberIdentities"
import { SignatureManager } from "@/features/signatures/components/SignatureManager"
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

  const primaryEmail = profileQ.data?.primary_email ?? user?.email ?? "-"
  const notificationEmails = profileQ.data?.notification_emails ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profil Saya"
        subtitle="Ringkasan keanggotaan dan pengaturan akun Anda."
        // icon={UserCircle}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* KOLOM KIRI: Ringkasan Read-Only */}
        <div className="space-y-6 lg:col-span-4">
          <MembershipSummaryCard user={user} />

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Kontak Notifikasi</CardTitle>
              <CardDescription>
                Alamat email utama dipakai di form layanan; notifikasi dikirim ke
                semua alamat yang dicentang.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-start gap-2.5">
                <Mail className="mt-0.5 h-4 w-4 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Email Utama</p>
                  <p className="truncate font-medium">{primaryEmail}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Phone className="mt-0.5 h-4 w-4 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Nomor Telepon Utama</p>
                  <p className="font-medium">{primaryPhone ?? "-"}</p>
                </div>
              </div>
              <div className="border-t pt-3">
                <p className="text-xs text-muted-foreground">
                  Tujuan Notifikasi ({notificationEmails.length})
                </p>
                {notificationEmails.length > 0 ? (
                  <ul className="mt-1 space-y-0.5 text-sm">
                    {notificationEmails.map((email) => (
                      <li key={email} className="truncate">
                        {email}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">-</p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* KOLOM KANAN: Pengaturan & Form dalam Tab */}
        <div className="lg:col-span-8">
          <Tabs defaultValue="account" className="w-full">
            {/* Daftar tab digulir horizontal di layar sempit supaya label
                tidak saling menimpa. */}
            <div className="mb-4 overflow-x-auto">
              <TabsList className="w-max min-w-full h-auto gap-1">
                <TabsTrigger value="account" className="flex-none h-auto gap-1.5 px-3">
                  <UserCircle className="h-4 w-4" />
                  Data Akun
                </TabsTrigger>
                <TabsTrigger value="identity" className="flex-none h-auto gap-1.5 px-3">
                  <IdCard className="h-4 w-4" />
                  Identitas &amp; Email
                </TabsTrigger>
                <TabsTrigger value="signature" className="flex-none h-auto gap-1.5 px-3">
                  <PenLine className="h-4 w-4" />
                  Tanda Tangan
                </TabsTrigger>
                <TabsTrigger value="security" className="flex-none h-auto gap-1.5 px-3">
                  <ShieldCheck className="h-4 w-4" />
                  Keamanan
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="account" className="mt-0">
              <AccountCard
                user={user}
                tenantName={tenant ? `${tenant.name} (${tenant.slug})` : null}
              />
            </TabsContent>

            <TabsContent value="identity" className="mt-0 space-y-6">
              <EmailCard hasTenant={hasTenant} profileQ={profileQ} />
              <IdentityCard hasTenant={hasTenant} profileQ={profileQ} />
            </TabsContent>

            <TabsContent value="signature" className="mt-0">
              <SignatureManager />
            </TabsContent>

            <TabsContent value="security" className="mt-0">
              <PasswordCard />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  )
}

function MembershipSummaryCard({ user }: { user: AuthUser | null }) {
  const { tenant, activeDepartment } = usePintasAuthStore()
  const workspacesQ = useWorkspaces()
  const membership = (workspacesQ.data?.tenants ?? []).find((t) => t.id === tenant?.id)
  const roleCodes = membership?.role_codes ?? []
  const memberType = membership?.member_type ?? "internal"

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">{user?.full_name ?? "Pengguna"}</CardTitle>
            <CardDescription className="font-mono text-xs">
              @{user?.username ?? "-"}
            </CardDescription>
          </div>
          <StatusBadge status={user?.status ?? "active"} />
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5 text-sm">
        <div className="flex justify-between gap-4 border-t pt-2.5">
          <span className="shrink-0 text-muted-foreground">Tipe Anggota</span>
          <StatusBadge status={memberType === "external" ? "external" : "internal"} />
        </div>
        <div className="flex justify-between gap-4 border-t pt-2.5">
          <span className="shrink-0 text-muted-foreground">Tenant</span>
          <span className="min-w-0 break-words text-right font-medium">
            {tenant?.name ?? "Belum terhubung"}
          </span>
        </div>
        <div className="flex justify-between gap-4 border-t pt-2.5">
          <span className="shrink-0 text-muted-foreground">Unit / Dept</span>
          <span className="min-w-0 break-words text-right font-medium">
            {activeDepartment?.name ?? "Semua Unit"}
          </span>
        </div>
        <div className="flex justify-between gap-4 border-t pt-2.5">
          <span className="shrink-0 text-muted-foreground">Role</span>
          <span className="min-w-0 break-words text-right font-mono text-xs">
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
          Email ini dipakai untuk login. Alamat tujuan notifikasi diatur di tab{" "}
          <strong>Identitas &amp; Email</strong>.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              <Label htmlFor="profile-email">Email Login</Label>
              <Input
                id="profile-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            Tenant Aktif: <span className="font-medium text-foreground">{tenantName ?? "-"}</span>
          </div>

          {error ? <p className="text-xs text-destructive">{error.message}</p> : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={updateProfile.isPending}>
              {updateProfile.isPending ? "Menyimpan..." : "Simpan Perubahan"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

function EmailCard({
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
          <CardTitle className="text-base">Alamat Email & Notifikasi</CardTitle>
          <CardDescription>Alamat email lain untuk menerima notifikasi.</CardDescription>
        </CardHeader>
        <CardContent className="py-6 text-center text-sm text-muted-foreground">
          Pilih tenant aktif terlebih dahulu untuk mengelola alamat email tambahan.
        </CardContent>
      </Card>
    )
  }

  if (profileQ.isLoading) {
    return (
      <Card>
        <CardContent className="flex justify-center py-10">
          <Spinner size="md" />
        </CardContent>
      </Card>
    )
  }

  const error = profileQ.error ? normalizeApiError(profileQ.error) : null
  const profile = profileQ.data ?? null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Alamat Email & Notifikasi</CardTitle>
        <CardDescription>
          Tambahkan alamat email lain, tandai satu sebagai &quot;utama&quot;, lalu
          centang alamat yang dipakai untuk notifikasi.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="mb-3 text-xs text-destructive">
            {error.status === 403
              ? "Anda belum memiliki izin untuk mengelola data pengenal pada tenant ini."
              : error.message}
          </p>
        ) : null}
        {profile ? (
          <MemberEmailManager
            accountEmail={profile.email}
            emails={profile.emails}
            notifyAccountEmail={profile.notify_account_email}
          />
        ) : null}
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
          <CardTitle className="text-base">Data Pengenal & Kontak</CardTitle>
          <CardDescription>Golongan, nomor identitas, telepon, dan alamat rumah.</CardDescription>
        </CardHeader>
        <CardContent className="py-6 text-center text-sm text-muted-foreground">
          Pilih tenant aktif terlebih dahulu untuk mengelola data pengenal.
        </CardContent>
      </Card>
    )
  }

  if (profileQ.isLoading) {
    return (
      <Card>
        <CardContent className="flex justify-center py-10">
          <Spinner size="md" />
        </CardContent>
      </Card>
    )
  }

  const error = profileQ.error ? normalizeApiError(profileQ.error) : null
  const profile = profileQ.data ?? null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Data Pengenal & Kontak</CardTitle>
        <CardDescription>
          Nomor identitas (NIP/NIM/KTP), alamat, dan nomor telepon. Tandai satu nomor sebagai &quot;utama&quot;.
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
        <CardTitle className="text-base">Ganti Password</CardTitle>
        <CardDescription>Gunakan minimal 8 karakter untuk keamanan akun Anda.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={handleSubmit}>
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

          <div className="flex justify-end">
            <Button type="submit" variant="outline" disabled={changePassword.isPending}>
              <KeyRound className="mr-1.5 h-4 w-4" />
              {changePassword.isPending ? "Menyimpan..." : "Ganti Password"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
