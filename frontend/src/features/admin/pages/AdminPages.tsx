import { Building2, ShieldCheck, AppWindow, Settings, Activity, UserCircle } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/PageHeader"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { usePintasAuthStore } from "@/core/auth/authStore"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export function OrgStructurePage() {
  useDocumentTitle("Struktur Organisasi")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Struktur Organisasi & Periode"
        subtitle="Hierarki Fakultas, Program Studi, Laboratorium, dan periode akademik aktif."
        icon={Building2}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pohon Unit Organisasi</CardTitle>
          <CardDescription>Siap dihubungkan dengan `/api/v1/org-units` & `/academic-periods`.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Belum ada unit organisasi dikonfigurasi.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function RolesPermissionsPage() {
  useDocumentTitle("Role & Hak Akses")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Role & Matriks Hak Akses"
        subtitle="Kontrol akses Scoped RBAC, User Override, dan pengajuan role mandiri."
        icon={ShieldCheck}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Matriks Role x Permission</CardTitle>
          <CardDescription>Siap dihubungkan dengan `/api/v1/roles` & `/permissions`.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Konfigurasi role tenant akan tampil di sini.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function PortalLauncherPage() {
  useDocumentTitle("Portal Aplikasi Kampus")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Portal Launcher"
        subtitle="Akses cepat ke aplikasi kampus eksternal sesuai peran Anda."
        icon={AppWindow}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daftar Aplikasi Terhubung</CardTitle>
          <CardDescription>Siap dihubungkan dengan `/api/v1/portal/applications`.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Belum ada aplikasi eksternal yang ditambahkan.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function TenantGeneralSettingsPage() {
  useDocumentTitle("Pengaturan Tenant")
  const { tenant } = usePintasAuthStore()
  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Tenant & SSO"
        subtitle="Profil institusi, konfigurasi domain, serta integrasi IdP OIDC."
        icon={Settings}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Informasi Tenant Aktif</CardTitle>
          <CardDescription>{tenant?.name ?? "Belum ada tenant aktif"}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex justify-between py-1 border-b">
            <span className="text-muted-foreground">Kode</span>
            <span className="font-medium">{tenant?.code ?? "-"}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-muted-foreground">Slug</span>
            <span className="font-medium">{tenant?.slug ?? "-"}</span>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export function AuditLogsPage() {
  useDocumentTitle("Jejak Audit Sistem")
  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Logs"
        subtitle="Riwayat perubahan data sensitif dan aktivitas autentikasi."
        icon={Activity}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Log Audit Append-Only</CardTitle>
          <CardDescription>Siap dihubungkan dengan `/api/v1/audit-logs`.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground py-6 text-center">
            Belum ada log audit yang dimuat.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function UserProfilePage() {
  useDocumentTitle("Profil Pengguna")
  const { user, tenant } = usePintasAuthStore()
  return (
    <div className="space-y-6">
      <PageHeader
        title="Profil Pengguna"
        subtitle="Informasi akun global dan keanggotaan tenant aktif."
        icon={UserCircle}
      />
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle className="text-base">{user?.full_name ?? "Pengguna"}</CardTitle>
          <CardDescription>{user?.email}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5 text-sm">
          <div className="flex justify-between py-1 border-b">
            <span className="text-muted-foreground">Username</span>
            <span className="font-medium">{user?.username ?? "-"}</span>
          </div>
          <div className="flex justify-between py-1 border-b">
            <span className="text-muted-foreground">No. Telepon</span>
            <span className="font-medium">{user?.phone ?? "-"}</span>
          </div>
          <div className="flex justify-between py-1 border-b">
            <span className="text-muted-foreground">Tenant Aktif</span>
            <span className="font-medium">{tenant ? `${tenant.name} (${tenant.slug})` : "-"}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-muted-foreground">Status</span>
            <StatusBadge status={user?.status ?? "active"} />
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
