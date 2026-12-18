/**
 * @features/members/pages/MemberIdentitiesPage
 *
 * Halaman pengelolaan data pengenal anggota (profil, nomor identitas, nomor
 * telepon) untuk admin tenant.Tabel ini adalah sumber data tunggal untuk
 * CRUD data pengenal: tambah (belum ada profil), ubah, dan hapus.
 */

import { useMemo, useState } from "react"
import { IdCard, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable"
import { MemberIdentityDialog } from "@/features/admin/components/MemberIdentityDialog"
import { hasPermission } from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import {
  MEMBER_GROUP_LABEL,
  useMemberProfiles,
  type MemberProfile,
} from "@/features/tenants/api/useMemberIdentities"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

type MemberRow = MemberProfile & Record<string, unknown>

const GROUP_ORDER = ["external", "internal_staff", "internal_student"] as const

export default function MemberIdentitiesPage() {
  useDocumentTitle("Data Pengenal Anggota")
  const permissions = useEffectivePermissions()
  const canManage = hasPermission(permissions, ["member:manage"])

  const profilesQ = useMemberProfiles()
  const [groupFilter, setGroupFilter] = useState<string>("all")
  const [targetId, setTargetId] = useState<string | null>(null)

  const rows = useMemo(() => {
    const all = profilesQ.data ?? []
    if (groupFilter === "all") return all
    return all.filter((m) => m.member_group === groupFilter)
  }, [profilesQ.data, groupFilter])

  const stats = useMemo(() => {
    const all = profilesQ.data ?? []
    return {
      total: all.length,
      filled: all.filter((m) => m.has_profile).length,
      empty: all.filter((m) => !m.has_profile).length,
    }
  }, [profilesQ.data])

  // Diturunkan dari data terbaru agar perubahan di dalam dialog langsung
  // terlihat tanpa harus menutup dan membuka ulang.
  const target = useMemo(
    () => (profilesQ.data ?? []).find((m) => m.user_id === targetId) ?? null,
    [profilesQ.data, targetId],
  )

  const columns: DataTableColumn<MemberRow>[] = [
    {
      key: "full_name",
      label: "Nama Anggota",
      getValue: (r) => r.full_name,
    },
    {
      key: "member_group",
      label: "Golongan",
      getValue: (r) => MEMBER_GROUP_LABEL[r.member_group] ?? r.member_group,
      render: (r) => (
        <span className="inline-flex w-fit items-center rounded border bg-muted/50 px-1.5 py-0.5 text-[10px]">
          {MEMBER_GROUP_LABEL[r.member_group] ?? r.member_group}
        </span>
      ),
    },
    {
      key: "identifier",
      label: "No. Identitas",
      getValue: (r) =>
        r.nip ?? r.nim ?? r.external_id ?? r.identities[0]?.identity_number ?? "",
      render: (r) => {
        const value = r.nip ?? r.nim ?? r.external_id ?? r.identities[0]?.identity_number
        return value ? (
          <span className="font-mono text-[11px]">{value}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )
      },
    },
    {
      key: "phones",
      label: "Telepon",
      getValue: (r) => r.phones.map((p) => p.phone_number).join(" "),
      render: (r) =>
        r.phones.length > 0 ? (
          <div className="flex flex-col">
            {r.phones.slice(0, 2).map((p) => (
              <span key={p.id} className="text-[11px]">
                {p.phone_number}
                <span className="text-muted-foreground"> ({p.label})</span>
              </span>
            ))}
            {r.phones.length > 2 ? (
              <span className="text-[11px] text-muted-foreground">
                +{r.phones.length - 2} lainnya
              </span>
            ) : null}
          </div>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "emails",
      label: "Email",
      getValue: (r) =>
        [r.email, ...r.emails.map((e) => e.email_address)].join(" "),
      render: (r) => (
        <div className="flex flex-col">
          <span className="text-[11px]">
            {r.email}
            <span className="text-muted-foreground"> (akun)</span>
          </span>
          {r.emails.slice(0, 2).map((e) => (
            <span key={e.id} className="text-[11px]">
              {e.email_address}
              <span className="text-muted-foreground">
                {" "}
                ({e.label})
                {e.is_primary ? " • untuk email" : ""}
              </span>
            </span>
          ))}
          {r.emails.length > 2 ? (
            <span className="text-[11px] text-muted-foreground">
              +{r.emails.length - 2} lainnya
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "address",
      label: "Alamat",
      defaultVisible: false,
      getValue: (r) =>
        [r.address_line, r.village, r.district, r.city, r.postal_code]
          .filter(Boolean)
          .join(" "),
      render: (r) => (
        <span className="text-[11px] text-muted-foreground">
          {r.address_line ? `${r.address_line}, ` : ""}
          {r.city ?? "—"}
        </span>
      ),
    },
    {
      key: "status",
      label: "Kelengkapan",
      getValue: (r) => (r.has_profile ? "Lengkap" : "Belum diisi"),
      render: (r) =>
        r.has_profile ? (
          <span className="inline-flex w-fit items-center rounded border bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-600 dark:text-emerald-400">
            Lengkap
          </span>
        ) : (
          <span className="inline-flex w-fit items-center rounded border bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-600 dark:text-amber-400">
            Belum diisi
          </span>
        ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Pengenal Anggota"
        subtitle="Kelola profil, nomor identitas (NIP/NIM/KTP), nomor telepon, dan alamat email seluruh anggota tenant."
        icon={IdCard}
        actions={
          canManage ? (
            <span className="text-xs text-muted-foreground">
              Pilih baris lalu klik <span className="font-medium">Kelola</span> untuk
              menambah atau mengubah data.
            </span>
          ) : null
        }
      />

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">Total Anggota</p>
          <p className="text-xl font-semibold">{stats.total}</p>
        </div>
        <div className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">Sudah Terisi</p>
          <p className="text-xl font-semibold">{stats.filled}</p>
        </div>
        <div className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">Belum Terisi</p>
          <p className="text-xl font-semibold">{stats.empty}</p>
        </div>
      </div>

      <DataTable
        tableId="member_identities"
        columns={columns}
        data={rows as MemberRow[]}
        getRowId={(r) => r.user_id}
        isLoading={profilesQ.isLoading}
        searchPlaceholder="Cari nama, NIP/NIM/KTP, nomor telepon, atau email..."
        emptyMessage="Belum ada anggota pada tenant ini."
        toolbarExtra={
          <select
            aria-label="Filter golongan"
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="h-8 rounded-md border bg-background px-2 text-xs"
          >
            <option value="all">Semua Golongan</option>
            {GROUP_ORDER.map((group) => (
              <option key={group} value={group}>
                {MEMBER_GROUP_LABEL[group]}
              </option>
            ))}
          </select>
        }
        rowActions={(row) =>
          canManage ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => setTargetId(row.user_id)}
            >
              <Pencil className="h-3.5 w-3.5 mr-1" />
              Kelola
            </Button>
          ) : null
        }
      />

      <MemberIdentityDialog
        member={target}
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) setTargetId(null)
        }}
        canDelete={canManage}
      />
    </div>
  )
}
