/**
 * @features/members/pages/MemberIdentitiesPage
 *
 * Pengelolaan data pengenal anggota (profil, nomor identitas, nomor telepon,
 * alamat, dan email) untuk admin tenant. Tabel adalah sumber data tunggal:
 * tambah (belum ada profil), ubah, dan hapus dilakukan lewat dialog "Kelola".
 */

import { useMemo, useState, type ReactNode } from "react"
import { IdCard, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { OptionSelect } from "@/components/ui/option-select"
import { PageHeader } from "@/components/PageHeader"
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable"
import { MemberIdentityDialog } from "@/features/admin/components/MemberIdentityDialog"
import { MemberEmailList } from "@/features/members/components/MemberEmailList"
import { hasPermission } from "@/core/auth/navigation"
import { useEffectivePermissions } from "@/core/auth/useEffectivePermissions"
import {
  MEMBER_GROUP_LABEL,
  useMemberProfiles,
  type MemberGroup,
  type MemberProfile,
} from "@/features/tenants/api/useMemberIdentities"
import { useDocumentTitle } from "@/hooks/useDocumentTitle"

type MemberRow = MemberProfile & Record<string, unknown>

const GROUP_ORDER: MemberGroup[] = ["external", "internal_staff", "internal_student"]

const CHIP = "inline-flex w-fit items-center rounded border px-1.5 py-0.5 text-[10px]"
const CHIP_NEUTRAL = "bg-muted/50"
const CHIP_OK = "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
const CHIP_WARN = "bg-amber-500/10 text-amber-600 dark:text-amber-400"

const groupLabel = (group: string) => MEMBER_GROUP_LABEL[group as MemberGroup] ?? group

/** NIP, NIM, KTP, atau nomor identitas pertama, sesuai yang tersedia. */
const getIdentifier = (r: MemberProfile): string | null =>
  r.nip ?? r.nim ?? r.external_id ?? r.identities[0]?.identity_number ?? null

function Chip({ className, children }: { className: string; children: ReactNode }) {
  return <span className={`${CHIP} ${className}`}>{children}</span>
}

function Dash() {
  return <span className="text-muted-foreground">—</span>
}

function PhonesCell({ phones }: { phones: MemberProfile["phones"] }) {
  if (phones.length === 0) return <Dash />
  return (
    <div className="flex flex-col">
      {phones.slice(0, 2).map((p) => (
        <span key={p.id} className="text-[11px]">
          {p.phone_number}
          <span className="text-muted-foreground"> ({p.label})</span>
        </span>
      ))}
      {phones.length > 2 && (
        <span className="text-[11px] text-muted-foreground">+{phones.length - 2} lainnya</span>
      )}
    </div>
  )
}

const COLUMNS: DataTableColumn<MemberRow>[] = [
  {
    key: "full_name",
    label: "Nama Anggota",
    getValue: (r) => r.full_name,
  },
  {
    key: "member_group",
    label: "Golongan",
    getValue: (r) => groupLabel(r.member_group),
    render: (r) => <Chip className={CHIP_NEUTRAL}>{groupLabel(r.member_group)}</Chip>,
  },
  {
    key: "identifier",
    label: "No. Identitas",
    getValue: (r) => getIdentifier(r) ?? "",
    render: (r) => {
      const value = getIdentifier(r)
      return value ? <span className="font-mono text-[11px]">{value}</span> : <Dash />
    },
  },
  {
    key: "phones",
    label: "Telepon",
    getValue: (r) => r.phones.map((p) => p.phone_number).join(" "),
    render: (r) => <PhonesCell phones={r.phones} />,
  },
  {
    key: "emails",
    label: "Email",
    getValue: (r) => [r.email, ...r.emails.map((e) => e.email_address)].join(" "),
    render: (r) => (
      <MemberEmailList
        accountEmail={r.email}
        emails={r.emails}
        notifyAccountEmail={r.notify_account_email}
        compact
      />
    ),
  },
  {
    key: "address",
    label: "Alamat",
    defaultVisible: false,
    getValue: (r) =>
      [r.address_line, r.village, r.district, r.city, r.postal_code].filter(Boolean).join(" "),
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
        <Chip className={CHIP_OK}>Lengkap</Chip>
      ) : (
        <Chip className={CHIP_WARN}>Belum diisi</Chip>
      ),
  },
]

export default function MemberIdentitiesPage() {
  useDocumentTitle("Data Pengenal Anggota")
  const permissions = useEffectivePermissions()
  const canManage = hasPermission(permissions, ["member:manage"])

  const profilesQ = useMemberProfiles()
  const [groupFilter, setGroupFilter] = useState<string>("all")
  const [targetId, setTargetId] = useState<string | null>(null)

  const allProfiles = profilesQ.data ?? []

  const rows = useMemo(
    () =>
      groupFilter === "all"
        ? allProfiles
        : allProfiles.filter((m) => m.member_group === groupFilter),
    [allProfiles, groupFilter],
  )

  const stats = useMemo(
    () => [
      { label: "Total Anggota", value: allProfiles.length },
      { label: "Sudah Terisi", value: allProfiles.filter((m) => m.has_profile).length },
      { label: "Belum Terisi", value: allProfiles.filter((m) => !m.has_profile).length },
    ],
    [allProfiles],
  )

  // Diturunkan dari data terbaru agar perubahan di dalam dialog langsung
  // terlihat tanpa harus menutup dan membuka ulang.
  const target = useMemo(
    () => allProfiles.find((m) => m.user_id === targetId) ?? null,
    [allProfiles, targetId],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Pengenal Anggota"
        subtitle="Kelola profil, nomor identitas (NIP/NIM/KTP), nomor telepon, dan alamat email seluruh anggota tenant."
        icon={IdCard}
        actions={
          canManage ? (
            <span className="text-xs text-muted-foreground">
              Pilih baris lalu klik <span className="font-medium">Kelola</span> untuk menambah atau
              mengubah data.
            </span>
          ) : null
        }
      />

      <div className="grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className="text-xl font-semibold">{s.value}</p>
          </div>
        ))}
      </div>

      <DataTable
        tableId="member_identities"
        columns={COLUMNS}
        data={rows as MemberRow[]}
        getRowId={(r) => r.user_id}
        isLoading={profilesQ.isLoading}
        searchPlaceholder="Cari nama, NIP/NIM/KTP, nomor telepon, atau email..."
        emptyMessage="Belum ada anggota pada tenant ini."
        toolbarExtra={
          <OptionSelect
            aria-label="Filter golongan"
            value={groupFilter}
            onChange={setGroupFilter}
            options={[
              { value: "all", label: "Semua Golongan" },
              ...GROUP_ORDER.map((group) => ({
                value: group,
                label: MEMBER_GROUP_LABEL[group],
              })),
            ]}
            className="h-8 w-auto min-w-[150px]"
          />
        }
        rowActions={(row) =>
          canManage ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => setTargetId(row.user_id)}
            >
              <Pencil className="mr-1 h-3.5 w-3.5" />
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