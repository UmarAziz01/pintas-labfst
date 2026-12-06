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

const MEMBER_GROUPS = Object.keys(MEMBER_GROUP_LABEL) as MemberGroup[]

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"

/**
 * Select di dalam baris (jenis identitas / label telepon). Tidak boleh memakai
 * `w-full`: bersama `shrink-0` select akan memakan seluruh lebar baris dan
 * input di sebelahnya tersqueeze ke lebar 0.
 */
const rowSelectClass =
  "h-8 w-32 shrink-0 rounded-lg border border-input bg-transparent px-2.5 text-sm"

export function MemberIdentityForm({
  member,
  selfManaged = false,
  footerExtra,
  onDone,
}: MemberIdentityFormProps) {
  const update = useUpdateMemberProfile()
  const updateSelf = useUpdateMyMemberProfile()
  const mutation = selfManaged ? updateSelf : update

  const [memberGroup, setMemberGroup] = useState<MemberGroup>(member.member_group)
  const [externalId, setExternalId] = useState(member.external_id ?? "")
  const [nip, setNip] = useState(member.nip ?? "")
  const [nim, setNim] = useState(member.nim ?? "")
  const [identities, setIdentities] = useState<IdentityRow[]>(
    member.identities.length > 0
      ? member.identities.map((i) => ({
          identity_type: i.identity_type,
          identity_number: i.identity_number,
          is_primary: i.is_primary,
        }))
      : [{ identity_type: "ktp", identity_number: "", is_primary: true }],
  )
  const [phones, setPhones] = useState<PhoneRow[]>(
    member.phones.length > 0
      ? member.phones.map((p) => ({
          phone_number: p.phone_number,
          label: p.label,
          is_primary: p.is_primary,
        }))
      : [{ phone_number: "", label: "utama", is_primary: true }],
  )
  const [addressLine, setAddressLine] = useState(member.address_line ?? "")
  const [village, setVillage] = useState(member.village ?? "")
  const [district, setDistrict] = useState(member.district ?? "")
  const [city, setCity] = useState(member.city ?? "")
  const [province, setProvince] = useState(member.province ?? "")
  const [postalCode, setPostalCode] = useState(member.postal_code ?? "")
  const [notes, setNotes] = useState(member.notes ?? "")

  const errorMessage = mutation.isError
    ? ((mutation.error as { response?: { data?: { message?: string } } })?.response?.data
        ?.message ??
      (mutation.error as Error)?.message ??
      "Gagal menyimpan data pengenal.")
    : null

  const updateIdentity = (index: number, patch: Partial<IdentityRow>) => {
    setIdentities((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    )
  }

  const updatePhone = (index: number, patch: Partial<PhoneRow>) => {
    setPhones((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    )
  }

  const handleSubmit = async () => {
    const payload: MemberProfileInput = {
      member_group: memberGroup,
      external_id: memberGroup === "external" ? externalId.trim() || null : null,
      nip: memberGroup === "internal_staff" ? nip.trim() || null : null,
      nim: memberGroup === "internal_student" ? nim.trim() || null : null,
      address_line: addressLine.trim() || null,
      village: village.trim() || null,
      district: district.trim() || null,
      city: city.trim() || null,
      province: province.trim() || null,
      postal_code: postalCode.trim() || null,
      notes: notes.trim() || null,
      identities: identities
        .filter((row) => row.identity_number.trim())
        .map((row) => ({
          identity_type: row.identity_type,
          identity_number: row.identity_number.trim(),
          is_primary: row.is_primary,
        })),
      phones: phones
        .filter((row) => row.phone_number.trim())
        .map((row) => ({
          phone_number: row.phone_number.trim(),
          label: row.label,
          is_primary: row.is_primary,
        })),
    }

    if (selfManaged) {
      await updateSelf.mutateAsync(payload)
    } else {
      await update.mutateAsync({ userId: member.user_id, payload })
    }
    onDone?.()
  }

  const busy = mutation.isPending

  return (
    <div className="space-y-4">
      <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="member-group">Golongan Anggota</Label>
            <select
              id="member-group"
              value={memberGroup}
              disabled={selfManaged}
              onChange={(e) => setMemberGroup(e.target.value as MemberGroup)}
              className={`${selectClass} disabled:opacity-60`}
            >
              {MEMBER_GROUPS.map((group) => (
                <option key={group} value={group}>
                  {MEMBER_GROUP_LABEL[group]}
                </option>
              ))}
            </select>
            {selfManaged ? (
              <p className="text-[11px] text-muted-foreground">
                Golongan anggota ditetapkan oleh admin tenant.
              </p>
            ) : null}
          </div>

          {memberGroup === "external" ? (
            <div className="space-y-1.5">
              <Label htmlFor="member-ktp">No. KTP</Label>
              <Input
                id="member-ktp"
                value={externalId}
                onChange={(e) => setExternalId(e.target.value)}
                placeholder="7371xxxxxxxxxxxx"
                maxLength={50}
              />
            </div>
          ) : null}

          {memberGroup === "internal_staff" ? (
            <div className="space-y-1.5">
              <Label htmlFor="member-nip">NIP</Label>
              <Input
                id="member-nip"
                value={nip}
                onChange={(e) => setNip(e.target.value)}
                placeholder="199012345678901234"
                maxLength={30}
              />
            </div>
          ) : null}

          {memberGroup === "internal_student" ? (
            <div className="space-y-1.5">
              <Label htmlFor="member-nim">NIM</Label>
              <Input
                id="member-nim"
                value={nim}
                onChange={(e) => setNim(e.target.value)}
                placeholder="221011000123"
                maxLength={30}
              />
            </div>
          ) : null}
        </div>

        {/* Nomor identitas lain */}
        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Nomor Identitas Lain
            </Label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() =>
                setIdentities((rows) => [
                  ...rows,
                  { identity_type: "ktp", identity_number: "", is_primary: false },
                ])
              }
            >
              <Plus className="h-3 w-3 mr-1" /> Tambah
            </Button>
          </div>
          {identities.map((row, index) => (
            <div key={index} className="flex items-center gap-2">
              <select
                aria-label="Jenis identitas"
                value={row.identity_type}
                onChange={(e) =>
                  updateIdentity(index, { identity_type: e.target.value })
                }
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
                onChange={(e) =>
                  updateIdentity(index, { identity_number: e.target.value })
                }
                placeholder="Nomor dokumen"
                maxLength={60}
                className="h-8 flex-1"
              />
              <label className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                <Switch
                  checked={row.is_primary}
                  onCheckedChange={(checked) =>
                    updateIdentity(index, { is_primary: checked })
                  }
                />
                utama
              </label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 w-7 shrink-0 p-0 text-destructive"
                onClick={() =>
                  setIdentities((rows) => rows.filter((_, i) => i !== index))
                }
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>

        {/* Nomor telepon */}
        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <Label className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Phone className="h-3 w-3" /> Nomor Telepon
            </Label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() =>
                setPhones((rows) => [
                  ...rows,
                  { phone_number: "", label: "hp", is_primary: false },
                ])
              }
            >
              <Plus className="h-3 w-3 mr-1" /> Tambah
            </Button>
          </div>
          {phones.map((row, index) => (
            <div key={index} className="flex items-center gap-2">
              <Input
                aria-label="Nomor telepon"
                value={row.phone_number}
                onChange={(e) =>
                  updatePhone(index, { phone_number: e.target.value })
                }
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
              <label className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                <Switch
                  checked={row.is_primary}
                  onCheckedChange={(checked) =>
                    updatePhone(index, { is_primary: checked })
                  }
                />
                utama
              </label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 w-7 shrink-0 p-0 text-destructive"
                onClick={() => setPhones((rows) => rows.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>

        {/* Alamat */}
        <div className="space-y-2 rounded-lg border p-3">
          <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Alamat Rumah
          </Label>
          <div className="space-y-1.5">
            <Label htmlFor="member-address">Alamat</Label>
            <Input
              id="member-address"
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
              placeholder="Jl. Veteran No. 10, RT 02 / RW 05"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="member-village">Kelurahan</Label>
              <Input
                id="member-village"
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                maxLength={100}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="member-district">Kecamatan</Label>
              <Input
                id="member-district"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                maxLength={100}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="member-city">Kota</Label>
              <Input
                id="member-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                maxLength={100}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="member-province">Provinsi</Label>
              <Input
                id="member-province"
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                maxLength={100}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="member-postal">Kode Pos</Label>
              <Input
                id="member-postal"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                maxLength={10}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="member-email">Email Akun</Label>
              <Input
                id="member-email"
                value={member.email}
                readOnly
                disabled
                className="opacity-70"
              />
              <p className="text-[11px] text-muted-foreground">
                Email diambil dari akun pengguna, diubah di menu Akun.
              </p>
            </div>
          </div>
        </div>

        {selfManaged ? null : (
          <div className="space-y-1.5">
            <Label htmlFor="member-notes">Catatan</Label>
            <textarea
              id="member-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Jabatan, keterangan keanggotaan, atau catatan lain."
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 outline-none"
            />
          </div>
        )}

        {errorMessage ? (
          <p className="text-xs text-destructive">{errorMessage}</p>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-2">
        <div>{footerExtra}</div>
        <div className="flex items-center gap-2">
          {onDone ? (
            <Button variant="outline" onClick={onDone} disabled={busy}>
              Batal
            </Button>
          ) : null}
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
        <IdCard className="h-2.5 w-2.5 mr-1" />
        {MEMBER_GROUP_LABEL[member.member_group]}
      </span>
      <span className="font-mono text-[11px]">{identifier ?? "—"}</span>
      {primaryPhone ? (
        <span className="text-[11px] text-muted-foreground">
          {primaryPhone.phone_number}
        </span>
      ) : null}
    </div>
  )
}
