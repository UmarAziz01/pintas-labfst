import { Badge } from "@/components/ui/badge"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"
import { CrudLayout } from "@/components/CrudLayout"

interface UserItem {
  id: string
  name: string
  username: string
  email: string
  role: "admin" | "student" | "lecturer"
}

const DUMMY_USERS: UserItem[] = [
  { id: "1", name: "Umar Abdul Aziz", username: "umaraziz", email: "umar@onegate.ac.id", role: "admin" },
  { id: "2", name: "Ahmad Fauzi", username: "afauzi", email: "afauzi@onegate.ac.id", role: "lecturer" },
  { id: "3", name: "Siti Nurhaliza", username: "sitinur", email: "siti.nur@student.onegate.ac.id", role: "student" },
  { id: "4", name: "Budi Santoso", username: "bsantoso", email: "budi.s@onegate.ac.id", role: "lecturer" },
  { id: "5", name: "Dewi Lestari", username: "dewil", email: "dewi.lestari@student.onegate.ac.id", role: "student" },
  { id: "6", name: "Rian Hidayat", username: "rhidayat", email: "rian.h@student.onegate.ac.id", role: "student" },
  { id: "7", name: "Dr. Hendra Wijaya", username: "hwijaya", email: "hendra.w@onegate.ac.id", role: "lecturer" },
  { id: "8", name: "Nabila Putri", username: "nputri", email: "nabila.p@student.onegate.ac.id", role: "student" },
  { id: "9", name: "Fajar Pratama", username: "fpratama", email: "fajar.p@student.onegate.ac.id", role: "student" },
  { id: "10", name: "Super Admin IT", username: "sysadmin", email: "admin.it@onegate.ac.id", role: "admin" },
]

const ROLE_BADGE: Record<
  UserItem["role"],
  { label: string; variant: "default" | "secondary" | "destructive" }
> = {
  admin: { label: "Admin", variant: "destructive" },
  lecturer: { label: "Dosen", variant: "default" },
  student: { label: "Mahasiswa", variant: "secondary" },
}

const COLUMNS: Column<UserItem>[] = [
  {
    key: "name",
    label: "Nama Lengkap",
    render: (u) => (
      <span className="font-medium text-zinc-900 dark:text-zinc-100">
        {u.name}
      </span>
    ),
  },
  {
    key: "username",
    label: "Username",
    render: (u) => (
      <span className="font-mono text-xs text-primary">{u.username}</span>
    ),
  },
  { key: "email", label: "Email", sortable: false },
  {
    key: "role",
    label: "Role",
    render: (u) => {
      const b = ROLE_BADGE[u.role]
      return <Badge variant={b.variant}>{b.label}</Badge>
    },
  },
]

export default function UsersPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Data Pengguna" },
        ]}
        title="Data Pengguna"
        description="Daftar seluruh akun terdaftar di sistem One Gate."
      />
      <CrudLayout>
        <DataTable
          data={DUMMY_USERS}
          columns={COLUMNS}
          searchable
          searchPlaceholder="Cari nama, username, email..."
          searchKeys={["name", "username", "email", "role"]}
          enableExport
          enableImport
          enableTemplate
          csvFilename="users_overview"
          description="Demo view-only: data belum terikat ke store CRUD. Refresh/espor tetap aktif."
        />
      </CrudLayout>
    </div>
  )
}
