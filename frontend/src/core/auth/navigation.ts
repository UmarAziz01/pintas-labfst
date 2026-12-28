/**
 * @core/auth/navigation
 *
 * Definisi menu aplikasi sebagai POHLON (group) → ITEM, dengan setiap item
 * dikunci ke sebuah permission dari katalog backend
 * (`backend/app/seeds/permissions_seed.py`).
 *
 * Visibilitas item ditentukan oleh permission efektif user pada tenant aktif
 * (hasil resolusi Scoped RBAC + user override + ABAC di
 * `GET /auth/workspaces`). Platform admin selalu lolos (`*`).
 *
 * Semua rute yang ada di `app/router.tsx` WAJIB punya entri di sini —
 * termasuk sub-rutenya (`/letters/new`, `/letters/config`,
 * `/approvals/flows`, `/platform/users`) yang sebelumnya tidak bisa
 * dijangkau dari sidebar.
 */

import type { ComponentType } from "react"
import {
  Activity,
  AppWindow,
  Bell,
  Boxes,
  Building2,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  CreditCard,
  DoorOpen,
  FilePlus2,
  FileText,
  FlaskConical,
  GitBranch,
  Globe,
  GraduationCap,
  HardDrive,
  Hash,
  IdCard,
  Images,
  KeyRound,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserCircle,
  Users,
} from "lucide-react"

/**
 * Item menu. `permission` boleh berupa array: item terlihat bila user
 * memiliki salah satu dari permission tersebut. `undefined` = selalu tampil.
 */
export interface NavItem {
  label: string
  path: string
  icon: ComponentType<{ className?: string }>
  permission?: string[]
  /**
   * Permission yang WAJIB dimiliki semuanya (AND). Dipakai untuk halaman
   * yang butuh izin baca sekaligus izin kelola — misalnya Pengaturan
   * Aplikasi yang butuh `conf_app:read` *dan* `conf_app:manage`.
   */
  permissionAll?: string[]
  /** Deskripsi singkat, dipakai sebagai tooltip saat sidebar mini. */
  hint?: string
  /**
   * Kunci badge penghitung di samping label. Diisi lewat
   * {@link NAV_BADGE_COUNTERS} supaya angka pada sidebar selalu mengikuti
   * data terbaru (mis. jumlah pengajuan layanan per kategori).
   */
  badgeKey?: string
}

/** Sumber angka badge sidebar — diisi dari data API, bukan dari statis. */
export type NavBadgeCounters = Record<string, number | undefined>

export interface NavGroup {
  /** Kunci stabil — dipakai untuk menyimpan state expand/collapse. */
  id: string
  label: string
  icon: ComponentType<{ className?: string }>
  items: NavItem[]
  /**
   * Grup khusus platform admin. Permission tetap dipakai sebagai pagar
   * tambahan, tapi status platform admin yang memutuskan — menu platform
   * tidak boleh muncul untuk user biasa yang hanya punya izin مثل
   * `member:manage`.
   */
  platformOnly?: boolean
}

/**
 * Item yang selalu tampil (tanpa permission) — tersedia untuk semua level
 * hierarki, termasuk guest yang belum terhubung ke tenant.
 */
export const PERSONAL_ITEMS: NavItem[] = [
  { label: "Beranda", path: "/beranda", icon: LayoutDashboard },
  {
    label: "Notifikasi",
    path: "/notifikasi",
    icon: Bell,
    badgeKey: "notifications.unread",
    hint: "Arsip seluruh notifikasi yang pernah Anda terima",
  },
  {
    label: "Profil",
    path: "/profil",
    icon: UserCircle,
    hint: "Kelola data akun, nomor identitas, telepon, dan alamat Anda",
  },
]

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "platform",
    label: "Platform",
    icon: Globe,
    platformOnly: true,
    items: [
      {
        label: "Kelola Tenant & Lab",
        path: "/platform/tenants",
        icon: Globe,
        permission: ["platform:tenants_manage"],
        hint: "Buat & kelola seluruh organisasi/lab terdaftar",
      },
      {
        label: "Akun & Pengguna Global",
        path: "/platform/users",
        icon: Users,
        permission: ["platform:tenants_manage"],
        hint: "Kelola seluruh akun lintas tenant",
      },
    ],
  },
  {
    id: "pengajuan-layanan",
    label: "Pengajuan Layanan",
    icon: ClipboardList,
    items: [
      {
        label: "Semua Pengajuan",
        path: "/services",
        icon: ClipboardList,
        permission: ["request:list"],
        badgeKey: "requests.all",
        hint: "Tracing terpusat seluruh pengajuan layanan internal & eksternal",
      },
      {
        label: "Layanan Internal",
        path: "/services?category=internal",
        icon: Building2,
        permission: ["request:list"],
        badgeKey: "requests.internal",
        hint: "Praktikum, penelitian, ruang, alat lapangan, dan lembur",
      },
      {
        label: "Layanan Eksternal",
        path: "/services?category=external",
        icon: Globe,
        permission: ["request:list"],
        badgeKey: "requests.external",
        hint: "Praktikum, penelitian, pengujian, dan peminjaman alat eksternal",
      },
      {
        label: "Pengaturan Jenis Layanan",
        path: "/services/settings",
        icon: SlidersHorizontal,
        permission: ["request:admin"],
        hint: "Batas waktu pengajuan dan urutan isian form per jenis layanan",
      },
    ],
  },
  {
    id: "persuratan",
    label: "Persuratan & Persetujuan",
    icon: FileText,
    items: [
      {
        label: "Daftar Surat",
        path: "/letters",
        icon: FileText,
        permission: ["letter:read"],
      },
      {
        label: "Ajukan Surat",
        path: "/letters/new",
        icon: FilePlus2,
        permission: ["letter:create"],
      },
      {
        label: "Konfigurasi Surat",
        path: "/letters/config",
        icon: Settings,
        permission: ["letterhead:manage", "number_format:manage", "letter_type:manage"],
        hint: "Kop surat, pola nomor, dan template surat",
      },
      {
        label: "Penomoran Surat",
        path: "/letters/numbering",
        icon: Hash,
        permission: ["number_format:manage"],
        hint: "Atur nomor mulai dan reset penomoran per jenis layanan",
      },
      {
        label: "Persetujuan Saya",
        path: "/approvals",
        icon: CheckSquare,
        permission: ["approval_task:act"],
      },
      {
        label: "Alur Persetujuan",
        path: "/approvals/flows",
        icon: GitBranch,
        permission: ["approval_flow:manage"],
      },
    ],
  },
  {
    id: "sumber-daya",
    label: "Ruang, Alat & Praktikum",
    icon: DoorOpen,
    items: [
      {
        label: "Ruang & Jadwal Lab",
        path: "/rooms",
        icon: DoorOpen,
        permission: ["room:read_public", "room:manage"],
      },
      {
        label: "Peminjaman",
        path: "/bookings",
        icon: CalendarClock,
        permission: ["booking:read", "booking:create"],
      },
      {
        label: "Praktikum",
        path: "/practicums",
        icon: FlaskConical,
        permission: ["practicum:browse", "practicum:manage"],
      },
      {
        label: "Program Studi",
        path: "/practicums/programs",
        icon: GraduationCap,
        permission: ["study_program:manage", "practicum:browse"],
      },
      {
        label: "Inventaris & Stok Alat",
        path: "/inventory",
        icon: Boxes,
        permission: ["asset:read", "asset:manage", "asset:stock_adjust", "asset:opname_maintenance"],
      },
    ],
  },
  {
    id: "penyimpanan",
    label: "Penyimpanan & Aset",
    icon: HardDrive,
    items: [
      {
        label: "Penyimpanan Berkas",
        path: "/storage",
        icon: HardDrive,
        permission: ["storage:browse"],
        hint: "Kelola seluruh berkas & folder tenant",
      },
      {
        label: "Aset Web",
        path: "/storage/assets",
        icon: Images,
        permission: ["storage:browse", "storage:publish"],
        hint: "Logo, favicon, ilustrasi & aset situs",
      },
    ],
  },
  {
    id: "organisasi",
    label: "Organisasi & Anggota",
    icon: Building2,
    items: [
      {
        label: "Organisasi & Departemen",
        path: "/org-units",
        icon: Building2,
        permission: ["org_unit:manage"],
      },
      {
        label: "Akun & Keanggotaan",
        path: "/users",
        icon: Users,
        permission: ["member:read"],
      },
      {
        label: "Data Pengenal Anggota",
        path: "/members/identities",
        icon: IdCard,
        permission: ["member:read"],
        hint: "Kelola NIP/NIM/KTP, nomor telepon, dan alamat anggota",
      },
      {
        label: "Role & Hak Akses",
        path: "/iam/roles",
        icon: ShieldCheck,
        permission: ["role:read", "role:manage"],
      },
    ],
  },
  {
    id: "pengaturan",
    label: "Pengaturan",
    icon: Settings,
    items: [
      {
        label: "Profil Tenant",
        path: "/settings/tenant",
        icon: Settings,
        permission: ["tenant:manage"],
      },
      {
        label: "Tampilan & Bahasa",
        path: "/settings/general",
        icon: Settings,
      },
      {
        label: "Paket Langganan",
        path: "/settings/subscription",
        icon: CreditCard,
        permission: ["subscription:read"],
      },
      {
        label: "Pengaturan SSO",
        path: "/settings/sso",
        icon: KeyRound,
        permission: ["tenant:manage"],
      },
      {
        label: "Pengaturan Aplikasi",
        path: "/settings/app-config",
        icon: SlidersHorizontal,
        permissionAll: ["conf_app:read", "conf_app:manage"],
        hint: "Branding, halaman login, SSO, logging, CORS, SMTP, dan env",
      },
      {
        label: "Audit Logs",
        path: "/settings/audit-logs",
        icon: Activity,
        permission: ["audit:read"],
      },
    ],
  },
  {
    id: "publik",
    label: "Layanan Publik",
    icon: AppWindow,
    items: [
      {
        label: "Kalender Lab Publik",
        path: "/public/calendar",
        icon: CalendarClock,
      },
      {
        label: "Portal Kampus",
        path: "/portal",
        icon: AppWindow,
        permission: ["portal:manage"],
      },
    ],
  },
]

/**
 * Cek apakah user memiliki salah satu dari permission yang diminta.
 *
 * - `permissions` kosong (mis. guest tanpa tenant, atau data belum
 *   termuat) → hanya `permission: undefined` yang lolos. Menu berbasis
 *   permission disembunyikan sampai data permission tersedia, supaya user
 *   tidak melihat menu yang akhirnya ditolak backend.
 * - `*` (platform admin) → lolos semua.
 * - Wildcard `modul:*` → cocok dengan `modul:apa_saja`.
 */
export function hasPermission(
  permissions: string[] | undefined,
  required: string[] | undefined,
): boolean {
  if (!required || required.length === 0) return true
  if (!permissions || permissions.length === 0) return false
  if (permissions.includes("*")) return true
  return required.some((need) => matchesPermission(permissions, need))
}

/**
 * Cocokkan satu permission dengan daftar permission efektif user.
 *
 * Mendukung wildcard `modul:*` yang cocok dengan `modul:apa_saja`.
 */
export function matchesPermission(permissions: string[], need: string): boolean {
  if (permissions.includes(need)) return true
  return permissions.some((p) => p.endsWith(":*") && need.startsWith(p.slice(0, -1)))
}

/**
 * Cek apakah user memiliki SEMUA permission yang diminta.
 *
 * Berbeda dengan `hasPermission` yang bersifat OR.
 */
export function hasAllPermissions(
  permissions: string[] | undefined,
  required: string[] | undefined,
): boolean {
  if (!required || required.length === 0) return true
  if (!permissions || permissions.length === 0) return false
  if (permissions.includes("*")) return true
  return required.every((need) => matchesPermission(permissions, need))
}

/** Saring item menu berdasarkan permission efektif. */
export function filterItemsByPermission(
  items: NavItem[],
  permissions: string[] | undefined,
): NavItem[] {
  return items.filter(
    (item) =>
      hasPermission(permissions, item.permission) &&
      hasAllPermissions(permissions, item.permissionAll),
  )
}

/**
 * Bangun daftar group yang sudah difilter: group tanpa item yang lolos
 * dibuang seluruhnya (tidak menampilkan group kosong).
 *
 * Grup berflag `platformOnly` hanya tampil untuk platform admin — permission
 * biasa (mis. `member:manage`) tidak cukup untuk membuka menu platform.
 */
export function buildNavGroups(
  groups: NavGroup[],
  permissions: string[] | undefined,
  options: { isPlatformAdmin?: boolean } = {},
): NavGroup[] {
  const isPlatformAdmin = options.isPlatformAdmin ?? false
  return groups
    .filter((group) => !group.platformOnly || isPlatformAdmin)
    .map((group) => ({ ...group, items: filterItemsByPermission(group.items, permissions) }))
    .filter((group) => group.items.length > 0)
}
