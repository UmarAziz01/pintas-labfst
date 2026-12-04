import { useState } from "react"
import {  } from "lucide-react"
import { Mail, Phone, MapPin, Calendar, Plus } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type Column } from "@/components/DataTable"
import { CrudLayout } from "@/components/CrudLayout"
import { SplitEditor } from "@/components/SplitEditor"
import { useCrudMutation } from "@/lib/queryAdapter"
import { splitEditorStore } from "@/stores/useSplitEditorStore"
import { useUserStore, type UserItem } from "@/stores/useUserStore"


const EMPTY_FORM: Omit<UserItem, "id"> = {
  username: "",
  email: "",
  full_name: "",
  first_name: "",
  last_name: "",
  gender: "",
  birth_date: "",
  phone: "",
  address: "",
  year_enrolled: "",
  user_type: "Internal",
  institution_id: "",
  status_id: "ACTIVE",
}

const STATUS_BADGE: Record<
  string,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  ACTIVE: { label: "Aktif", variant: "default" },
  INACTIVE: { label: "Non-Aktif", variant: "secondary" },
  SUSPENDED: { label: "Suspended", variant: "destructive" },
  PENDING_VERIFICATION: { label: "Pending", variant: "outline" },
}

export const USER_COLUMNS: Column<UserItem>[] = [
  {
    key: "avatar_url",
    label: "Avatar",
    sortable: false,
    width: 60,
    render: (u) => (
      <Avatar className="h-8 w-8">
        <AvatarImage src={u.avatar_url || ""} alt={u.full_name} />
        <AvatarFallback className="text-xs bg-primary/10 text-primary font-medium">
          {u.full_name?.slice(0, 2).toUpperCase() || "?"}
        </AvatarFallback>
      </Avatar>
    ),
  },
  {
    key: "full_name",
    label: "Nama Lengkap",
    render: (u) => (
      <span className="font-medium text-zinc-900 dark:text-zinc-100">
        {u.full_name}
      </span>
    ),
  },
  {
    key: "username",
    label: "Username",
    render: (u) => (
      <span className="font-mono text-xs text-primary font-medium">
        {u.username}
      </span>
    ),
  },
  {
    key: "gender",
    label: "Jenis Kelamin",
    render: (u) => (
      <span className="text-xs text-zinc-600 dark:text-zinc-400">
        {u.gender ? (u.gender === "L" || u.gender === "Male" ? "Laki-laki" : "Perempuan") : "—"}
      </span>
    ),
  },
  {
    key: "email",
    label: "Email",
    render: (u) => (
      <span className="text-xs text-zinc-600 dark:text-zinc-300 inline-flex items-center gap-1.5">
        <Mail className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
        {u.email}
      </span>
    ),
  },
  {
    key: "phone",
    label: "No. Telp",
    render: (u) =>
      u.phone ? (
        <span className="text-xs text-zinc-600 dark:text-zinc-300 inline-flex items-center gap-1.5 font-mono">
          <Phone className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
          {u.phone}
        </span>
      ) : (
        "—"
      ),
  },
  {
    key: "address",
    label: "Alamat",
    render: (u) =>
      u.address ? (
        <span className="text-xs text-zinc-600 dark:text-zinc-400 inline-flex items-center gap-1 max-w-[200px] truncate" title={u.address}>
          <MapPin className="h-3 w-3 text-zinc-400 shrink-0" />
          {u.address}
        </span>
      ) : (
        "—"
      ),
  },
  {
    key: "birth_date",
    label: "Tanggal Lahir",
    render: (u) =>
      u.birth_date ? (
        <span className="text-xs text-zinc-600 dark:text-zinc-400 inline-flex items-center gap-1 font-mono">
          <Calendar className="h-3 w-3 text-zinc-400 shrink-0" />
          {new Date(u.birth_date).toLocaleDateString("id-ID")}
        </span>
      ) : (
        "—"
      ),
  },
  {
    key: "year_enrolled",
    label: "Angkatan",
    render: (u) => (
      <span className="text-xs font-mono text-zinc-600 dark:text-zinc-400">
        {u.year_enrolled ?? "—"}
      </span>
    ),
  },
  {
    key: "user_type",
    label: "Tipe",
    render: (u) => (
      <Badge variant={u.user_type === "Internal" ? "default" : "secondary"}>
        {u.user_type ?? "Internal"}
      </Badge>
    ),
  },
  {
    key: "status_id",
    label: "Status",
    sortable: false,
    render: (u) => {
      const b = STATUS_BADGE[u.status_id || "ACTIVE"] || STATUS_BADGE.ACTIVE
      return <Badge variant={b.variant}>{b.label}</Badge>
    },
  },
]

export default function UsersAdminPage() {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const store = useUserStore({ page, page_size: pageSize })
  const users = store.users

  const addMut = useCrudMutation({
    mutator: (u: Omit<UserItem, "id">) => store.addUser(u),
    invalidateKey: ["users"],
  })
  const updateMut = useCrudMutation({
    mutator: (p: { id: string; item: Partial<UserItem> }) =>
      store.updateUser(p.id, p.item),
    invalidateKey: ["users"],
  })
  const deleteMut = useCrudMutation({
    mutator: (id: string) => store.deleteUser(id),
    invalidateKey: ["users"],
  })

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Omit<UserItem, "id">>(EMPTY_FORM)

  const isOpen = splitEditorStore.isOpen
  const isAdd = editingId === ""

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.username || !form.email || !form.full_name) return

    const cleaned: Omit<UserItem, "id"> = {
      ...form,
      first_name: form.first_name?.trim() || undefined,
      last_name: form.last_name?.trim() || undefined,
      gender: form.gender === "" ? undefined : (form.gender as "L" | "P"),
    }

    if (editingId) {
      updateMut.mutate({ id: editingId, item: cleaned })
    } else {
      addMut.mutate(cleaned)
    }
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  const handleEdit = (u: UserItem) => {
    setEditingId(u.id)
    setForm({
      username: u.username,
      email: u.email,
      full_name: u.full_name,
      first_name: u.first_name || "",
      last_name: u.last_name || "",
      gender: u.gender || "",
      birth_date: u.birth_date || "",
      phone: u.phone || "",
      address: u.address || "",
      year_enrolled: u.year_enrolled || "",
      user_type: u.user_type,
      institution_id: u.institution_id || "",
      status_id: u.status_id || "ACTIVE",
    })
  }

  const close = () => { setEditingId(null); setForm(EMPTY_FORM) }
  const openAdd = () => { splitEditorStore.openPanel(); setEditingId(""); setForm(EMPTY_FORM) }
  const openEdit = (u: UserItem) => { splitEditorStore.openPanel(); handleEdit(u) }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "One Gate", href: "/dashboard" },
          { label: "Master Data Core", href: "/admin/users" },
          { label: "Pengguna System" },
        ]}
        title="Pengguna System"
        description="Master data seluruh akun yang terdaftar di platform One Gate."
      />

      <CrudLayout
        panel={
          <SplitEditor
            open={isOpen}
            title={isAdd ? "Tambah Pengguna" : "Edit Pengguna"}
            onClose={close}
            saveLabel={isAdd ? "Simpan" : "Perbarui"}
            footerActions={
              <Button type="submit" form="editor-form" size="sm">
                {isAdd ? "Simpan" : "Perbarui"}
              </Button>
            }
          >
            <form id="editor-form" onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Username *
                  </label>
                  <Input
                    value={form.username}
                    onChange={(e) =>
                      setForm({ ...form, username: e.target.value })
                    }
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Email *
                  </label>
                  <Input
                    type="email"
                    value={form.email}
                    onChange={(e) =>
                      setForm({ ...form, email: e.target.value })
                    }
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Nama Lengkap *
                </label>
                <Input
                  value={form.full_name}
                  onChange={(e) =>
                    setForm({ ...form, full_name: e.target.value })
                  }
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Nama Depan
                  </label>
                  <Input
                    value={form.first_name}
                    onChange={(e) =>
                      setForm({ ...form, first_name: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Nama Belakang
                  </label>
                  <Input
                    value={form.last_name}
                    onChange={(e) =>
                      setForm({ ...form, last_name: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Gender
                  </label>
                  <select
                    className="mt-1 w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                    value={form.gender}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        gender: e.target.value as "" | "L" | "P",
                      })
                    }
                  >
                    <option value="">-</option>
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Tgl Lahir
                  </label>
                  <Input
                    type="date"
                    value={form.birth_date}
                    onChange={(e) =>
                      setForm({ ...form, birth_date: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    No. HP
                  </label>
                  <Input
                    value={form.phone}
                    onChange={(e) =>
                      setForm({ ...form, phone: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Thn Masuk
                  </label>
                  <Input
                    value={form.year_enrolled}
                    onChange={(e) =>
                      setForm({ ...form, year_enrolled: e.target.value })
                    }
                    placeholder="2024"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Tipe User
                </label>
                <select
                  className="mt-1 w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                  value={form.user_type}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      user_type: e.target.value as "Internal" | "External",
                    })
                  }
                >
                  <option value="Internal">Internal (Sivitas)</option>
                  <option value="External">External (Pihak Luar)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Status Akun
                </label>
                <select
                  className="mt-1 w-full h-9 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-primary"
                  value={form.status_id}
                  onChange={(e) =>
                    setForm({ ...form, status_id: e.target.value })
                  }
                >
                  <option value="ACTIVE">Aktif</option>
                  <option value="INACTIVE">Non-Aktif</option>
                  <option value="SUSPENDED">Suspended</option>
                  <option value="PENDING_VERIFICATION">Pending Verification</option>
                </select>
              </div>
            </form>
          </SplitEditor>
        }
      >
        <DataTable
          data={users}
          columns={USER_COLUMNS}
          searchable
          searchPlaceholder="Cari nama, username, email..."
          searchKeys={["full_name", "username", "email", "user_type"]}
          enableExport
          enableImport
          enableTemplate
          csvFilename="users"
          serverSide
          currentPage={page}
          pageSize={pageSize}
          total={store.total}
          onPageChange={setPage}
          onPageSizeChange={(n) => {
            setPageSize(n)
            setPage(1)
          }}
          actions={
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center justify-center h-9 px-3 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors gap-1.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah</span>
            </button>
          }
          onImport={(rows) => {
            rows.forEach((r) => {
              if (!r.Username || !r.Email || !r["Nama Lengkap"]) return
              addMut.mutate({
                username: r.Username,
                email: r.Email,
                full_name: r["Nama Lengkap"],
                first_name: r["Nama Depan"] ?? "",
                last_name: r["Nama Belakang"] ?? "",
                gender: (r.Gender as "L" | "P" | "") ?? "",
                birth_date: r["Tgl Lahir"] ?? "",
                phone: r["No. HP"] ?? "",
                address: r.Alamat ?? "",
                year_enrolled: r["Thn Masuk"] ?? "",
                user_type:
                  (r["Tipe User"] as "Internal" | "External") ?? "Internal",
                institution_id: r.Instansi ?? "",
                status_id: r.Status ?? "ACTIVE",
              })
            })
          }}
          onEdit={openEdit}
          onDelete={(u) => {
            if (confirm(`Hapus pengguna ${u.full_name}?`))
              deleteMut.mutate(u.id)
          }}
        />
      </CrudLayout>
    </div>
  )
}
