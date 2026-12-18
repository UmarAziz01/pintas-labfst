/**
 * @features/members/components/MemberIdentityForm
 *
 * Formulir data pengenal anggota (golongan, NIP/NIM/KTP, dokumen identitas,
 * nomor telepon, alamat). Email ditampilkan dari akun pengguna, bukan diedit
 * di sini. Dipakai dua kali:
 *
 * - oleh admin (dialog "Kelola Data Pengenal") — semua field dapat diubah;
 * - oleh anggota sendiri (halaman "Identitas Saya") — golongan anggota dan
 *   catatan internal dikunci karena milik admin.
 */

import { useState, type ReactNode } from "react"
import { IdCard, Phone, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  IDENTITY_TYPES,
  IDENTITY_TYPE_LABEL,
  MEMBER_GROUP_LABEL,
  PHONE_LABELS,
  PHONE_LABEL_LABEL,
  useUpdateMemberProfile,
  useUpdateMyMemberProfile,
  type MemberGroup,
  type MemberProfile,
  type MemberProfileInput,
} from "@/features/tenants/api/useMemberIdentities"

interface MemberIdentityFormProps {
  member: MemberProfile
  /** true saat anggota mengelola datanya sendiri: golongan & catatan dikunci. */
  selfManaged?: boolean
  /** Aksi tambahan di footer (mis. tombol hapus untuk admin). */
  footerExtra?: ReactNode
  onDone?: () => void
  /**
   * Isi tinggi induk yang tersedia (mis. kolom dialog). Area field ikut
   * tinggi dan menggulir sendiri, sementara footer tetap terlihat.
   */
  fill?: boolean
}

interface IdentityRow {
  identity_type: string
  identity_number: string
  is_primary: boolean
}

interface PhoneRow {
  phone_number: string
  label: string
  is_primary: boolean
}

interface FormValues {
  memberGroup: MemberGroup
  externalId: string
  nip: string
  nim: string
  identities: IdentityRow[]
  phones: PhoneRow[]
  addressLine: string
  village: string
  district: string
  city: string
  province: string
  postalCode: string
  notes: string
}

type IdentifierKey = "externalId" | "nip" | "nim"

const MEMBER_GROUPS = Object.keys(MEMBER_GROUP_LABEL) as MemberGroup[]

/**
 * Kolom identitas utama per golongan. Setiap golongan punya nilai sendiri,
 * sehingga mengganti golongan tidak menimpa nilai golongan lain.
 */
const IDENTIFIER_FIELDS: Partial<
  Record<
    MemberGroup,
    { key: IdentifierKey; id: string; label: string; placeholder: string; maxLength: number }
  >
> = {
  external: {
    key: "externalId",
    id: "member-ktp",
    label: "No. KTP",
    placeholder: "7371xxxxxxxxxxxx",
    maxLength: 50,
  },
  internal_staff: {
    key: "nip",
    id: "member-nip",
    label: "NIP",
    placeholder: "199012345678901234",
    maxLength: 30,
  },
  internal_student: {
    key: "nim",
    id: "member-nim",
    label: "NIM",
    placeholder: "221011000123",
    maxLength: 30,
  },
}

const ADDRESS_FIELDS: {
  key: "village" | "district" | "city" | "province" | "postalCode"
  id: string
  label: string
  maxLength: number
}[] = [
  { key: "village", id: "member-village", label: "Kelurahan", maxLength: 100 },
  { key: "district", id: "member-district", label: "Kecamatan", maxLength: 100 },
  { key: "city", id: "member-city", label: "Kota", maxLength: 100 },
  { key: "province", id: "member-province", label: "Provinsi", maxLength: 100 },
  { key: "postalCode", id: "member-postal", label: "Kode Pos", maxLength: 10 },
]

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm disabled:opacity-60"

/**
 * Select di dalam baris (jenis identitas / label telepon). Tidak boleh memakai
 * `w-full`: bersama `shrink-0` select akan memakan seluruh lebar baris dan
 * input di sebelahnya tersqueeze ke lebar 0.
 */
const rowSelectClass =
  "h-8 w-32 shrink-0 rounded-lg border border-input bg-transparent px-2.5 text-sm"

const textareaClass =
  "w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

const sectionClass = "space-y-2 rounded-lg border p-3"
const sectionTitleClass = "text-xs font-semibold uppercase tracking-wide text-muted-foreground"

/** Pesan galat dari respons API, dengan cadangan jika tidak ada pesan. */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  const e = error as { response?: { data?: { message?: string } }; message?: string } | undefined
  return e?.response?.data?.message ?? e?.message ?? fallback
}

function toFormValues(member: MemberProfile): FormValues {
  return {
    memberGroup: member.member_group,
    externalId: member.external_id ?? "",
    nip: member.nip ?? "",
    nim: member.nim ?? "",
    identities:
      member.identities.length > 0
        ? member.identities.map((i) => ({
            identity_type: i.identity_type,
            identity_number: i.identity_number,
            is_primary: i.is_primary,
          }))
        : [{ identity_type: "ktp", identity_number: "", is_primary: true }],
    phones:
      member.phones.length > 0
        ? member.phones.map((p) => ({
            phone_number: p.phone_number,
            label: p.label,
            is_primary: p.is_primary,
          }))
        : [{ phone_number: "", label: "utama", is_primary: true }],
    addressLine: member.address_line ?? "",
    village: member.village ?? "",
    district: member.district ?? "",
    city: member.city ?? "",
    province: member.province ?? "",
    postalCode: member.postal_code ?? "",
    notes: member.notes ?? "",
  }
}

function buildPayload(v: FormValues): MemberProfileInput {
  return {
    member_group: v.memberGroup,
    external_id: v.memberGroup === "external" ? v.externalId.trim() || null : null,
    nip: v.memberGroup === "internal_staff" ? v.nip.trim() || null : null,
    nim: v.memberGroup === "internal_student" ? v.nim.trim() || null : null,
    address_line: v.addressLine.trim() || null,
    village: v.village.trim() || null,
    district: v.district.trim() || null,
    city: v.city.trim() || null,
    province: v.province.trim() || null,
    postal_code: v.postalCode.trim() || null,
    notes: v.notes.trim() || null,
    identities: v.identities
      .filter((row) => row.identity_number.trim())
      .map((row) => ({
        identity_type: row.identity_type,
        identity_number: row.identity_number.trim(),
        is_primary: row.is_primary,
      })),
    phones: v.phones
      .filter((row) => row.phone_number.trim())
      .map((row) => ({
        phone_number: row.phone_number.trim(),
        label: row.label,
        is_primary: row.is_primary,
      })),
  }
}

function PrimaryToggle({
  checked,
  onChange,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
      <Switch checked={checked} onCheckedChange={onChange} />
      utama
    </label>
  )
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="h-7 w-7 shrink-0 p-0 text-destructive"
      onClick={onClick}
    >
      <Trash2 className="h-3.5 w-3.5" />
    </Button>
  )
}

function AddButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={onClick}>
      <Plus className="mr-1 h-3 w-3" /> Tambah
    </Button>
  )
}

export function MemberIdentityForm({
  member,
  selfManaged = false,
  footerExtra,
  onDone,
  fill = false,
}: MemberIdentityFormProps) {
  const update = useUpdateMemberProfile()
  const updateSelf = useUpdateMyMemberProfile()
  const mutation = selfManaged ? updateSelf : update

  const [values, setValues] = useState<FormValues>(() => toFormValues(member))

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }))

  const updateIdentity = (index: number, patch: Partial<IdentityRow>) =>
    setValues((prev) => ({
      ...prev,
      identities: prev.identities.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    }))

  const updatePhone = (index: number, patch: Partial<PhoneRow>) =>
    setValues((prev) => ({
      ...prev,
      phones: prev.phones.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    }))

  const handleSubmit = async () => {
    const payload = buildPayload(values)
    try {
      if (selfManaged) {
        await updateSelf.mutateAsync(payload)
      } else {
        await update.mutateAsync({ userId: member.user_id, payload })
      }
      onDone?.()
    } catch {
      // Pesan galat ditampilkan dari state mutation.
    }
  }

  const identifierField = IDENTIFIER_FIELDS[values.memberGroup]
  const busy = mutation.isPending
  const errorMessage = mutation.isError
    ? getApiErrorMessage(mutation.error, "Gagal menyimpan data pengenal.")
    : null

  return (
    <div className={fill ? "space-y-4 md:flex md:min-h-0 md:flex-1 md:flex-col md:gap-4" : "space-y-4"}>
      <div
        className={
          fill
            ? "space-y-4 md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-1"
            : "max-h-[65vh] space-y-4 overflow-y-auto pr-1"
        }
      >
        {/* Golongan & nomor identitas utama */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="member-group">Golongan Anggota</Label>
            <select
              id="member-group"
              value={values.memberGroup}
              disabled={selfManaged}
              onChange={(e) => set("memberGroup", e.target.value as MemberGroup)}
              className={selectClass}
            >
              {MEMBER_GROUPS.map((group) => (
                <option key={group} value={group}>
                  {MEMBER_GROUP_LABEL[group]}
                </option>
              ))}
            </select>
            {selfManaged && (
              <p className="text-[11px] text-muted-foreground">
                Golongan anggota ditetapkan oleh admin tenant.
              </p>
            )}
          </div>

          {identifierField && (
            <div className="space-y-1.5">
              <Label htmlFor={identifierField.id}>{identifierField.label}</Label>
              <Input
                id={identifierField.id}
                value={values[identifierField.key]}
                onChange={(e) => set(identifierField.key, e.target.value)}
                placeholder={identifierField.placeholder}
                maxLength={identifierField.maxLength}
              />
            </div>
          )}
        </div>

        {/* Nomor identitas lain */}
        <div className={sectionClass}>
          <div className="flex items-center justify-between">
            <Label className={sectionTitleClass}>Nomor Identitas Lain</Label>
            <AddButton
              onClick={() =>
                set("identities", [
                  ...values.identities,
                  { identity_type: "ktp", identity_number: "", is_primary: false },
                ])
              }
            />
          </div>
          {values.identities.map((row, index) => (
            <div key={index} className="flex items-center gap-2">
              <select
                aria-label="Jenis identitas"
                value={row.identity_type}
                onChange={(e) => updateIdentity(index, { identity_type: e.target.value })}
                className={rowSelectClass}
              >
                {IDENTITY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {IDENTITY_TYPE_LABEL[type]}
                  </option>
                ))}
              </select>
              <Input
                aria-label="Nomor identitas"
                value={row.identity_number}
                onChange={(e) => updateIdentity(index, { identity_number: e.target.value })}
                placeholder="Nomor dokumen"
                maxLength={60}
                className="h-8 flex-1"
              />
              <PrimaryToggle
                checked={row.is_primary}
                onChange={(checked) => updateIdentity(index, { is_primary: checked })}
              />
              <RemoveButton
                onClick={() => set("identities", values.identities.filter((_, i) => i !== index))}
              />
            </div>
          ))}
        </div>

        {/* Nomor telepon */}
        <div className={sectionClass}>
          <div className="flex items-center justify-between">
            <Label className={`flex items-center gap-1 ${sectionTitleClass}`}>
              <Phone className="h-3 w-3" /> Nomor Telepon
            </Label>
            <AddButton
              onClick={() =>
                set("phones", [
                  ...values.phones,
                  { phone_number: "", label: "hp", is_primary: false },
                ])
              }
            />
          </div>
          {values.phones.map((row, index) => (
            <div key={index} className="flex items-center gap-2">
              <Input
                aria-label="Nomor telepon"
                value={row.phone_number}
                onChange={(e) => updatePhone(index, { phone_number: e.target.value })}
                placeholder="0812xxxxxxxx"
                maxLength={30}
                className="h-8 flex-1"
              />
              <select
                aria-label="Label telepon"
                value={row.label}
                onChange={(e) => updatePhone(index, { label: e.target.value })}
                className={rowSelectClass}
              >
                {PHONE_LABELS.map((label) => (
                  <option key={label} value={label}>
                    {PHONE_LABEL_LABEL[label]}
                  </option>
                ))}
              </select>
              <PrimaryToggle
                checked={row.is_primary}
                onChange={(checked) => updatePhone(index, { is_primary: checked })}
              />
              <RemoveButton
                onClick={() => set("phones", values.phones.filter((_, i) => i !== index))}
              />
            </div>
          ))}
        </div>

        {/* Alamat */}
        <div className={sectionClass}>
          <Label className={sectionTitleClass}>Alamat Rumah</Label>
          <div className="space-y-1.5">
            <Label htmlFor="member-address">Alamat</Label>
            <Input
              id="member-address"
              value={values.addressLine}
              onChange={(e) => set("addressLine", e.target.value)}
              placeholder="Jl. Veteran No. 10, RT 02 / RW 05"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {ADDRESS_FIELDS.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <Label htmlFor={f.id}>{f.label}</Label>
                <Input
                  id={f.id}
                  value={values[f.key]}
                  onChange={(e) => set(f.key, e.target.value)}
                  maxLength={f.maxLength}
                />
              </div>
            ))}
            <div className="space-y-1.5">
              <Label htmlFor="member-email">Email Akun</Label>
              <Input id="member-email" value={member.email} readOnly disabled className="opacity-70" />
              <p className="text-[11px] text-muted-foreground">
                Email diambil dari akun pengguna, diubah di menu Akun.
              </p>
            </div>
          </div>
        </div>

        {!selfManaged && (
          <div className="space-y-1.5">
            <Label htmlFor="member-notes">Catatan</Label>
            <textarea
              id="member-notes"
              value={values.notes}
              onChange={(e) => set("notes", e.target.value)}
              rows={2}
              placeholder="Jabatan, keterangan keanggotaan, atau catatan lain."
              className={textareaClass}
            />
          </div>
        )}

        {errorMessage && <p className="text-xs text-destructive">{errorMessage}</p>}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2">
        <div>{footerExtra}</div>
        <div className="flex items-center gap-2">
          {onDone && (
            <Button variant="outline" onClick={onDone} disabled={busy}>
              Batal
            </Button>
          )}
          <Button onClick={handleSubmit} disabled={busy}>
            {busy ? "Menyimpan..." : "Simpan Data Pengenal"}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Ringkasan singkat data pengenal untuk ditampilkan di tabel/kartu. */
export function MemberIdentitySummary({ member }: { member: MemberProfile }) {
  const identifier = member.nip ?? member.nim ?? member.external_id
  const primaryPhone = member.phones.find((p) => p.is_primary) ?? member.phones[0]
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className="inline-flex w-fit items-center rounded border bg-muted/50 px-1.5 py-0.5 text-[10px]">
        <IdCard className="mr-1 h-2.5 w-2.5" />
        {MEMBER_GROUP_LABEL[member.member_group]}
      </span>
      <span className="font-mono text-[11px]">{identifier ?? "—"}</span>
      {primaryPhone && (
        <span className="text-[11px] text-muted-foreground">{primaryPhone.phone_number}</span>
      )}
    </div>
  )
}