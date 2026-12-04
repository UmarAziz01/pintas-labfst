import type { ComponentType } from "react"
import { Link } from "react-router-dom"
import {
  LayoutDashboard,
  FileText,
  CheckSquare,
  CalendarClock,
  DoorOpen,
  Server,
  Calendar,
  Globe,
  Building2,
  Users,
  KeyRound,
  Boxes,
  ShieldCheck,
  AppWindow,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/PageHeader"
import { StatusBadge } from "@/components/shared/StatusBadge"
import { usePintasAuthStore } from "@/core/auth/authStore"
import {
  usePlatformOverview,
  useTenantOverview,
  useWorkspaces,
} from "@/features/auth/api/useAuthMutations"
import { useSystemHealth } from "@/features/public-verify/api/usePublicVerify"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

export default function DashboardPage() {
  useDocumentTitle("Beranda")
  const { user, tenant, activeDepartment } = usePintasAuthStore()
  const workspacesQ = useWorkspaces()
  const healthQ = useSystemHealth()
  const platformQ = usePlatformOverview(Boolean(user?.is_platform_admin))
  const tenantOverviewQ = useTenantOverview(tenant?.slug)

  const activeMembership = (workspacesQ.data?.tenants ?? []).find((t) => t.id === tenant?.id)
  const roleCodes = activeMembership?.role_codes ?? []

  const isPlatform = Boolean(user?.is_platform_admin)
  const isTenantAdmin = roleCodes.includes("TENANT_ADMIN")
  const isUnitOps = roleCodes.some((r) => ["DEKAN_KAPRODI", "KALAB", "ASLAB"].includes(r))
  const isExternal = activeMembership?.member_type === "external" || roleCodes.includes("EXTERNAL_GUEST")
  const isGuestUnassigned = !isPlatform && !tenant

  const tierLabel = isPlatform
    ? "Platform Admin"
    : isTenantAdmin
      ? "Tenant / Org Admin"
      : isUnitOps
        ? roleCodes.join(", ")
        : isGuestUnassigned
          ? "Guest (Belum Terhubung Tenant)"
          : isExternal
            ? "Peserta Eksternal"
            : roleCodes.join(", ") || "Member"

  const displayName = user?.full_name ?? "Pengguna"
  const services = healthQ.data?.services ?? {}

  return (
    <div className="space-y-6">
      <PageHeader
        title="Beranda"
        subtitle={`Selamat datang, ${displayName} (${tierLabel})${tenant ? ` — ${tenant.name}` : ""}${activeDepartment ? ` / ${activeDepartment.name}` : ""}.`}
        icon={LayoutDashboard}
      />

      {/* 1. PLATFORM ADMIN DASHBOARD */}
      {isPlatform && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <QuickAction to="/platform/tenants" icon={Globe} label="Kelola Tenant & Lab" hint="Buat tenant & lihat semua lab" />
            <QuickAction to="/settings/sso" icon={KeyRound} label="Pengaturan SSO" hint="Atur OIDC/Keycloak per tenant" />
            <QuickAction to="/org-units" icon={Building2} label="Struktur Organisasi" hint="Pantau pohon fakultas/prodi/lab" />
            <QuickAction to="/settings/audit-logs" icon={ShieldCheck} label="Audit Logs" hint="Jejak keamanan platform" />
          </div>

          {platformQ.data && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <Globe className="h-4 w-4 text-primary" /> Semua Tenant ({platformQ.data.tenants.length})
                  </CardTitle>
                  <CardDescription>Institusi / kampus terdaftar</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1.5 text-xs">
                  {platformQ.data.tenants.map((t) => (
                    <div key={t.id} className="flex items-center justify-between py-1 border-b last:border-0">
                      <div>
                        <div className="font-semibold">{t.name}</div>
                        <div className="text-muted-foreground">{t.slug} • {t.code}</div>
                      </div>
                      <StatusBadge status={t.is_active ? "active" : "suspended"} />
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-primary" /> Semua Lab & Dept ({platformQ.data.departments.length})
                  </CardTitle>
                  <CardDescription>Unit organisasi lintas tenant</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1.5 text-xs max-h-56 overflow-y-auto">
                  {platformQ.data.departments.map((d) => (
                    <div key={d.id} className="flex items-center justify-between py-1 border-b last:border-0">
                      <div>
                        <div className="font-semibold">{d.name}</div>
                        <div className="text-muted-foreground">{d.code} • {d.type}</div>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" /> Semua Pengguna ({platformQ.data.users.length})
                  </CardTitle>
                  <CardDescription>Identitas global platform</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1.5 text-xs max-h-56 overflow-y-auto">
                  {platformQ.data.users.map((u) => (
                    <div key={u.id} className="flex items-center justify-between py-1 border-b last:border-0">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{u.full_name}</div>
                        <div className="text-muted-foreground truncate">{u.email}</div>
                      </div>
                      <StatusBadge status={u.status} />
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}

      {/* 2. TENANT ADMIN DASHBOARD */}
      {!isPlatform && isTenantAdmin && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <QuickAction to="/settings/sso" icon={KeyRound} label="Pengaturan SSO" hint="Konfigurasi IdP kampus ini" />
          <QuickAction to="/org-units" icon={Building2} label="Organisasi & Dept" hint="Kelola fakultas, prodi, & lab" />
          <QuickAction to="/iam/roles" icon={ShieldCheck} label="Role & Hak Akses" hint="Matriks permission & anggota" />
          <QuickAction to="/approvals" icon={CheckSquare} label="Inbox Persetujuan" hint="Pantau approval tenant" />
        </div>
      )}

      {/* 3. SUB-ORG / DEPARTMENT (DEKAN, KAPRODI, KALAB, ASLAB) DASHBOARD */}
      {!isPlatform && !isTenantAdmin && isUnitOps && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <QuickAction to="/approvals" icon={CheckSquare} label="Persetujuan Tugas" hint="Setujui surat & peminjaman" />
          <QuickAction to="/bookings" icon={CalendarClock} label="Serah Terima Alat" hint="Check-in QR & logistik lab" />
          <QuickAction to="/rooms" icon={DoorOpen} label="Ruang & Jadwal" hint="Kelola blokir & okupansi" />
          <QuickAction to="/inventory" icon={Boxes} label="Inventaris & Stok" hint="Unit alat QR & mutasi stok" />
        </div>
      )}

      {/* 4. MEMBER (DOSEN / MAHASISWA) & REGISTERED EXTERNAL DASHBOARD */}
      {!isPlatform && !isTenantAdmin && !isUnitOps && !isGuestUnassigned && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <QuickAction to="/letters" icon={FileText} label="Pengajuan Surat" hint="Surat izin, lembur, bebas lab" />
          <QuickAction to="/bookings" icon={CalendarClock} label="Pinjam Ruang & Alat" hint="Ajukan peminjaman terpadu" />
          <QuickAction to="/public/calendar" icon={Calendar} label="Kalender Publik" hint="Cek ketersediaan ruang lab" />
          <QuickAction to="/portal" icon={AppWindow} label="Portal Kampus" hint="Launcher aplikasi eksternal" />
        </div>
      )}

      {/* 5. GUEST UNASSIGNED DASHBOARD */}
      {isGuestUnassigned && (
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle className="text-base">Selamat Datang di Pintas (Mode Guest)</CardTitle>
            <CardDescription>
              Akun Anda belum terhubung ke organisasi/tenant manapun. Gunakan menu dropdown di sidebar
              (<strong>Gabung Tenant dengan Kode...</strong>) untuk bergabung menggunakan kode tenant
              seperti <code>sinflab</code> atau <code>labsifst</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-3">
            <Link
              to="/public/calendar"
              className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium hover:bg-accent"
            >
              <Calendar className="h-4 w-4 text-primary" /> Lihat Kalender Lab Publik
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Tenant Overview untuk Tenant Admin & Unit Ops */}
      {tenant && tenantOverviewQ.data && (isTenantAdmin || isUnitOps) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" /> Departemen di {tenant.name}
              </CardTitle>
              <CardDescription>Total {tenantOverviewQ.data.departments.length} unit organisasi</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              {tenantOverviewQ.data.departments.map((d) => (
                <div key={d.id} className="flex items-center justify-between py-1 border-b last:border-0">
                  <span className="font-medium">{d.code} — {d.name}</span>
                  <span className="text-muted-foreground uppercase">{d.type}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" /> Anggota {tenant.name}
              </CardTitle>
              <CardDescription>Total {tenantOverviewQ.data.members.length} anggota terdaftar</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs max-h-56 overflow-y-auto">
              {tenantOverviewQ.data.members.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-1 border-b last:border-0">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{m.full_name}</div>
                    <div className="text-muted-foreground truncate">{m.email}</div>
                  </div>
                  <StatusBadge status={m.member_type} />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Ringkasan Identitas & Status Layanan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div className="space-y-1">
              <CardTitle className="text-sm font-medium">Identitas & Scope Aktif</CardTitle>
              <CardDescription>{user?.email}</CardDescription>
            </div>
            <DoorOpen className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex items-center justify-between py-1 border-b">
              <span className="text-muted-foreground">Tingkat / Role</span>
              <span className="font-medium">{tierLabel}</span>
            </div>
            <div className="flex items-center justify-between py-1 border-b">
              <span className="text-muted-foreground">Tenant / Departemen</span>
              <span className="font-medium">
                {tenant ? `${tenant.name}${activeDepartment ? ` / ${activeDepartment.code}` : ""}` : "Belum dipilih"}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-muted-foreground">Status Akun</span>
              <StatusBadge status={user?.status ?? "active"} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div className="space-y-1">
              <CardTitle className="text-sm font-medium">Status Layanan Sistem</CardTitle>
              <CardDescription>
                {healthQ.isLoading
                  ? "Memeriksa koneksi layanan..."
                  : `Status keseluruhan: ${healthQ.data?.status ?? "unknown"}`}
              </CardDescription>
            </div>
            <Server className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {Object.entries(services).map(([name, info]) => (
                <div
                  key={name}
                  className="flex items-center justify-between rounded-md border px-2.5 py-2 text-xs"
                >
                  <span className="font-medium uppercase">{name}</span>
                  <StatusBadge status={info.status} />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function QuickAction({
  to,
  icon: Icon,
  label,
  hint,
}: {
  to: string
  icon: ComponentType<{ className?: string }>
  label: string
  hint: string
}) {
  return (
    <Link
      to={to}
      className="group rounded-lg border bg-card p-3.5 hover:border-primary/40 hover:bg-accent/40 transition-colors flex flex-col gap-2"
    >
      <div className="h-8 w-8 rounded-md bg-primary/10 text-primary flex items-center justify-center">
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <p className="text-sm font-semibold group-hover:text-primary transition-colors">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
    </Link>
  )
}
